import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BSON } from 'mongodb';
import {
  csvCell,
  csvRows,
  escapeCsvFormula,
  unescapeCsvFormula,
  jsonDocuments,
  jsonText,
  simpleJsonText,
  simpleValue,
  readDocuments
} from './transfer-codecs';

async function* chunks(text: string, size = 1) {
  for (let i = 0; i < text.length; i += size) yield text.slice(i, i + size);
}
async function collect<T>(items: AsyncIterable<T>): Promise<T[]> {
  const values: T[] = [];
  for await (const value of items) values.push(value);
  return values;
}
const directories: string[] = [];
async function file(content: string | Uint8Array) {
  const dir = await mkdtemp(join(tmpdir(), 'dinodb-codec-'));
  directories.push(dir);
  const path = join(dir, 'data');
  await writeFile(path, content);
  return path;
}
afterEach(async () => {
  await Promise.all(directories.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('streaming JSON', () => {
  it('reads arrays, escaped strings and NDJSON across one-character chunks', async () => {
    const doc = { text: 'quote " slash \\ braces {} []', nested: { values: [1, 2] } };
    const parsed = await collect(jsonDocuments(chunks(`[${JSON.stringify(doc)},{}]`)));
    expect(JSON.parse(jsonText(parsed[0]))).toMatchObject({ text: doc.text });
    expect(parsed).toHaveLength(2);
    expect(await collect(jsonDocuments(chunks('\uFEFF{}\n{}\r\n')))).toEqual([{}, {}]);
    expect(await collect(jsonDocuments(chunks('[]')))).toEqual([]);
  });
  it.each(['', '[{}', '[{},]', '[{}{}]', '{}{}', '[1]', '{"broken":}', '[]{}', '{"a":[]'])(
    'rejects malformed JSON %j',
    async (text) => {
      await expect(collect(jsonDocuments(chunks(text)))).rejects.toThrow();
    }
  );
  it('round-trips canonical BSON types through JSON', async () => {
    const doc = {
      _id: new BSON.ObjectId(),
      long: BSON.Long.fromString('9007199254740993'),
      date: new Date(),
      decimal: BSON.Decimal128.fromString('1.25'),
      binary: new BSON.Binary(Buffer.from([1, 2])),
      int: new BSON.Int32(42),
      double: new BSON.Double(1.5)
    };
    const [result] = await collect(jsonDocuments(chunks(jsonText(doc), 7)));
    expect(jsonText(result)).toBe(jsonText(doc));
  });
});

describe('streaming CSV', () => {
  it('handles BOM, escaped quotes, multiline fields and split CRLF', async () => {
    const rows = await collect(csvRows(chunks('\uFEFFa,b\r\n"line\nnext","a""b"\r\nlast,\r\n')));
    expect(rows).toEqual([
      ['a', 'b'],
      ['line\nnext', 'a"b'],
      ['last', '']
    ]);
    expect(csvCell('a,"b\n')).toBe('"a,""b\n"');
  });
  it.each(['a\n"broken', 'a\n"closed"extra', 'a\nno"quote'])(
    'rejects malformed quoting %j',
    async (text) => {
      await expect(collect(csvRows(chunks(text)))).rejects.toThrow();
    }
  );
  it('preserves scalar strings and reads nested JSON without inferring BSON types', async () => {
    const path = await file(
      'id,empty,nested,oid\n001,,"{""a"":1}","{""$oid"":""507f1f77bcf86cd799439011""}"\n'
    );
    const [doc] = await collect(readDocuments(path, 'csv', () => {}, new AbortController().signal));
    expect(doc.id).toBe('001');
    expect(doc.empty).toBe('');
    expect(doc.oid).toEqual({ $oid: '507f1f77bcf86cd799439011' });
    expect(doc.nested.a).toBe(1);
  });
  it.each(['a,a\n1,2', ',b\n1,2', 'a,b\n1', ''])(
    'rejects invalid headers/row widths %j',
    async (text) => {
      const path = await file(text);
      await expect(
        collect(readDocuments(path, 'csv', () => {}, new AbortController().signal))
      ).rejects.toThrow();
    }
  );
});

describe('BSON files', () => {
  it('reads concatenated BSON documents and reports bytes', async () => {
    const docs = [
      { _id: new BSON.ObjectId(), n: BSON.Long.fromString('9007199254740993') },
      { empty: [] }
    ];
    const bytes = Buffer.concat(docs.map((doc) => BSON.serialize(doc)));
    const path = await file(bytes);
    let read = 0;
    const result = await collect(
      readDocuments(
        path,
        'bson',
        (value) => {
          read = value;
        },
        new AbortController().signal
      )
    );
    expect(result.map(jsonText)).toEqual(docs.map(jsonText));
    expect(read).toBe(bytes.length);
  });
  it.each([Buffer.from([1]), Buffer.from([4, 0, 0, 0]), Buffer.from([10, 0, 0, 0, 0])])(
    'rejects truncated or invalid BSON',
    async (bytes) => {
      const path = await file(bytes);
      await expect(
        collect(readDocuments(path, 'bson', () => {}, new AbortController().signal))
      ).rejects.toThrow();
    }
  );
  it('accepts an empty BSON collection and honours cancellation', async () => {
    const path = await file(Buffer.alloc(0));
    expect(
      await collect(readDocuments(path, 'bson', () => {}, new AbortController().signal))
    ).toEqual([]);
    const abort = new AbortController();
    abort.abort();
    await expect(collect(readDocuments(path, 'bson', () => {}, abort.signal))).rejects.toThrow();
  });
});

it('rejects Extended JSON scalar wrappers at the document root', async () => {
  await expect(
    collect(jsonDocuments(chunks('{"$oid":"507f1f77bcf86cd799439011"}')))
  ).rejects.toThrow('Expected a document object');
});

describe('readable BSON values', () => {
  const id = new BSON.ObjectId('66901fb06e1ab4190a7bd102');
  const date = new Date('2026-10-27T10:30:00.000Z');
  it('recursively converts scalars and preserves Long/Decimal128 digits', () => {
    const input = {
      _id: id,
      date,
      int: new BSON.Int32(42),
      double: new BSON.Double(1.25),
      long: BSON.Long.fromString('9223372036854775807'),
      decimal: BSON.Decimal128.fromString('123456789.1234567890123456789'),
      nested: { items: [id, date, new BSON.Int32(7), true, null] },
      literal: { $oid: 'literal' }
    };
    expect(JSON.parse(simpleJsonText(input))).toEqual({
      _id: '66901fb06e1ab4190a7bd102',
      date: '2026-10-27T10:30:00.000Z',
      int: 42,
      double: 1.25,
      long: '9223372036854775807',
      decimal: '123456789.1234567890123456789',
      nested: { items: ['66901fb06e1ab4190a7bd102', '2026-10-27T10:30:00.000Z', 7, true, null] },
      literal: { $oid: 'literal' }
    });
    expect(input._id).toBeInstanceOf(BSON.ObjectId);
  });
  it('exports readable CSV scalars and plain JSON for nested cells', async () => {
    expect(csvCell(id)).toBe('66901fb06e1ab4190a7bd102');
    expect(csvCell(date)).toBe('2026-10-27T10:30:00.000Z');
    expect(csvCell(new BSON.Int32(42))).toBe('42');
    expect(csvCell(new BSON.Double(1.25))).toBe('1.25');
    expect(csvCell(BSON.Long.fromString('9223372036854775807'))).toBe('9223372036854775807');
    const [row] = await collect(
      csvRows(chunks(csvCell({ id, values: [new BSON.Int32(7), date] })))
    );
    expect(JSON.parse(row[0])).toEqual({ id: id.toHexString(), values: [7, date.toISOString()] });
  });
  it('gives uncommon BSON values readable JSON representations', () => {
    const uuid = new BSON.UUID('00112233-4455-6677-8899-aabbccddeeff');
    expect(
      simpleValue({
        uuid,
        binary: new BSON.Binary(Buffer.from([1, 2])),
        regex: new BSON.BSONRegExp('hello', 'i'),
        code: new BSON.Code('x', { n: new BSON.Int32(2) }),
        symbol: new BSON.BSONSymbol('name'),
        min: new BSON.MinKey(),
        max: new BSON.MaxKey(),
        timestamp: new BSON.Timestamp({ t: 10, i: 3 }),
        ref: new BSON.DBRef('col', id),
        nonfinite: [new BSON.Double(NaN), Infinity, -Infinity]
      })
    ).toEqual({
      uuid: '00112233-4455-6677-8899-aabbccddeeff',
      binary: 'AQI=',
      regex: '/hello/i',
      code: { code: 'x', scope: { n: 2 } },
      symbol: 'name',
      min: 'MinKey',
      max: 'MaxKey',
      timestamp: new BSON.Timestamp({ t: 10, i: 3 }).toString(),
      ref: { $ref: 'col', $id: id.toHexString() },
      nonfinite: ['NaN', 'Infinity', '-Infinity']
    });
  });
  it('imports Simple JSON as plain values without recognising Extended JSON wrappers', async () => {
    const text =
      '[{"_id":"66901fb06e1ab4190a7bd102","date":"2026-10-27T10:30:00.000Z","n":42,"literal":{"$oid":"66901fb06e1ab4190a7bd102"}}]';
    const path = await file(text);
    const docs = await collect(
      readDocuments(path, 'simple-json', () => {}, new AbortController().signal)
    );
    expect(docs).toEqual(JSON.parse(text));
    expect(typeof docs[0]._id).toBe('string');
    expect(typeof docs[0].n).toBe('number');
  });
  it('supports streamed Simple JSON objects and NDJSON and rejects malformed input', async () => {
    expect(await collect(jsonDocuments(chunks('{"n":1}\n{"n":2}'), false))).toEqual([
      { n: 1 },
      { n: 2 }
    ]);
    await expect(collect(jsonDocuments(chunks('[{},]'), false))).rejects.toThrow();
    await expect(collect(jsonDocuments(chunks('[null]'), false))).rejects.toThrow();
  });
});

describe('CSV formula injection', () => {
  it('neutralises text cells that spreadsheets would run as formulas', () => {
    expect(csvCell('=HYPERLINK("http://evil","x")')).toBe(`"'=HYPERLINK(""http://evil"",""x"")"`);
    expect(csvCell('+cmd')).toBe("'+cmd");
    expect(csvCell('-2+3')).toBe("'-2+3");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('\tx')).toBe("'\tx");
  });

  it('leaves numbers, numeric text and ordinary text alone', () => {
    expect(csvCell(-5)).toBe('-5');
    expect(csvCell('-5')).toBe('-5');
    expect(csvCell('+1.5e3')).toBe('+1.5e3');
    expect(csvCell(BSON.Long.fromString('-9223372036854775808'))).toBe('-9223372036854775808');
    expect(csvCell('hello')).toBe('hello');
    expect(csvCell("it's")).toBe("it's");
  });

  it('round-trips every string exactly', () => {
    const samples = ['=1+1', "'=1+1", "''=x", "'plain", "'", '-', '-5', '@', 'a=b', '', "'-5"];
    for (const text of samples) {
      expect(unescapeCsvFormula(escapeCsvFormula(text)), text).toBe(text);
    }
  });

  it('restores escaped cells and headers on CSV import', async () => {
    const path = await file(`${csvCell('=h')},b\n${csvCell('=1+1')},${csvCell("'plain")}\n`);
    const [doc] = await collect(readDocuments(path, 'csv', () => {}, new AbortController().signal));
    expect(doc['=h']).toBe('=1+1');
    expect(doc.b).toBe("'plain");
  });
});

describe('large-file readers', () => {
  it('parses JSON identically for any chunk size, including escapes and brackets in strings', async () => {
    const docs = [
      { a: 'x "quoted" {not} [an] array \\ backslash', b: [1, { c: '}' }] },
      { emoji: '😀 ünïcode', nested: { deep: { deeper: '"]' } } },
      { long: 'z'.repeat(5000) }
    ];
    const text = `[\n${docs.map((doc) => JSON.stringify(doc)).join(',\n')}\n]`;
    for (const size of [1, 2, 3, 7, 64, 100000]) {
      const parsed = await collect(jsonDocuments(chunks(text, size), false));
      expect(
        parsed.map((doc) => ({ ...doc })),
        `chunk size ${size}`
      ).toEqual(docs);
    }
  });

  it('reads BSON documents that straddle the 1 MiB read blocks', async () => {
    const docs = [0, 1, 2, 3].map((i) => ({ i, payload: 'p'.repeat(700 * 1024) }));
    const path = await file(Buffer.concat(docs.map((doc) => Buffer.from(BSON.serialize(doc)))));
    let lastBytes = 0;
    const read = await collect(
      readDocuments(path, 'bson', (bytes) => (lastBytes = bytes), new AbortController().signal)
    );
    expect(read.map((doc) => Number(doc.i))).toEqual([0, 1, 2, 3]);
    expect(read.every((doc) => doc.payload.length === 700 * 1024)).toBe(true);
    expect(lastBytes).toBeGreaterThan(4 * 700 * 1024);
  });

  it('reports a truncated BSON document', async () => {
    const bytes = Buffer.from(BSON.serialize({ a: 1 }));
    const path = await file(bytes.subarray(0, bytes.length - 2));
    await expect(
      collect(readDocuments(path, 'bson', () => {}, new AbortController().signal))
    ).rejects.toThrow(/Truncated BSON document/);
  });
});
