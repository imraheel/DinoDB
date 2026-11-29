import { describe, expect, it } from 'vitest';
import { parseShellLiteral, ShellLiteralSyntaxError } from './shell-literal';

const parse = parseShellLiteral;

describe('parseShellLiteral', () => {
  it('parses objects, arrays and primitive literals', () => {
    expect(parse('{ a: 1, "b": "two", \'c\': true, $d: null, e: [1, 2.5, -3, .5, 1e3] }')).toEqual({
      a: 1,
      b: 'two',
      c: true,
      $d: null,
      e: [1, 2.5, -3, 0.5, 1000]
    });
    expect(parse('undefined')).toBeUndefined();
    expect(parse('  ')).toBeUndefined();
    expect(parse('[Infinity, -Infinity]')).toEqual([Infinity, -Infinity]);
    expect(Number.isNaN(parse('NaN'))).toBe(true);
    expect(parse('{ "a.b": 1, 10: "x" }')).toEqual({ 'a.b': 1, '10': 'x' });
  });

  it('accepts comments, trailing commas and whitespace', () => {
    expect(parse('{\n  // note\n  a: 1, /* inline */ b: [1, 2,],\n}')).toEqual({ a: 1, b: [1, 2] });
  });

  it('parses numbers in hex, octal, binary and exponent forms', () => {
    expect(parse('[0x1F, 0o17, 0b101, 2E-2]')).toEqual([31, 15, 5, 0.02]);
  });

  it('decodes string escapes and plain template strings', () => {
    expect(parse('"a\\nb\\t\\"c\\" \\u0041 \\x42 \\u{1F600}"')).toBe('a\nb\t"c" A B 😀');
    expect(parse("'it\\'s'")).toBe("it's");
    expect(parse('`plain`')).toBe('plain');
  });

  it('evaluates arithmetic and string concatenation', () => {
    expect(parse('{ ms: 1000 * 60 * 60, n: (2 + 3) * -2, r: 7 % 4, d: 9 / 3 }')).toEqual({
      ms: 3600000,
      n: -10,
      r: 3,
      d: 3
    });
    expect(parse('"a" + 1 + "b"')).toBe('a1b');
  });

  it('parses regex literals, including slashes inside character classes', () => {
    const value = parse('{ name: /jo+[/]x/gi }') as { name: RegExp };
    expect(value.name).toBeInstanceOf(RegExp);
    expect(value.name.source).toBe('jo+[/]x');
    expect(value.name.flags).toBe('gi');
    expect(parse('RegExp("^a", "i")')).toEqual(/^a/i);
  });

  it('supports BSON helpers with and without new', () => {
    expect(parse('ObjectId("6a74885a453f37313482b83c")')).toEqual({
      $oid: '6a74885a453f37313482b83c'
    });
    expect(parse('new ObjectId("6a74885a453f37313482b83c")')).toEqual({
      $oid: '6a74885a453f37313482b83c'
    });
    expect(parse('ISODate("2024-01-01T00:00:00Z")')).toEqual({
      $date: '2024-01-01T00:00:00.000Z'
    });
    expect(parse('new Date("2024-01-01T00:00:00Z")')).toEqual(new Date('2024-01-01T00:00:00Z'));
    expect(parse('new Date(0)')).toEqual(new Date(0));
    expect(parse('NumberInt(5)')).toEqual({ $numberInt: '5' });
    expect(parse('NumberLong("9007199254740993")')).toEqual({ $numberLong: '9007199254740993' });
    expect(parse('NumberDecimal("1.10")')).toEqual({ $numberDecimal: '1.10' });
    expect(parse('Timestamp(1, 2)')).toEqual({ $timestamp: { t: 1, i: 2 } });
    expect(parse('MinKey()')).toEqual({ $minKey: 1 });
    expect(parse('BinData(4, "AAAA")')).toEqual({ $binary: { base64: 'AAAA', subType: '04' } });
  });

  it('supports Date.now() and relative dates', () => {
    const before = Date.now();
    const value = parse('Date.now() - 1000') as number;
    expect(value).toBeGreaterThanOrEqual(before - 1000);
    const date = parse('new Date(Date.now() - 86400000)') as Date;
    expect(date).toBeInstanceOf(Date);
    expect(parse('new Date') instanceof Date).toBe(true);
  });

  it('maps arrays with a field-path arrow function', () => {
    expect(parse('[{ _id: 1 }, { _id: 2 }].map(u => u._id)')).toEqual([1, 2]);
    expect(parse('[{ a: { b: "x" } }].map((d) => d.a["b"])')).toEqual(['x']);
    expect(parse('[{ a: 1 }, {}].map(d => d.a)')).toEqual([1, undefined]);
    expect(parse('[{ a: 1 }].map(d => d.constructor)')).toEqual([undefined]);
  });

  it('keeps __proto__ keys as plain data', () => {
    const value = parse('{ "__proto__": { polluted: true } }') as Record<string, unknown>;
    expect(Object.getPrototypeOf(value)).toBe(Object.prototype);
    expect(Object.hasOwn(value, '__proto__')).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('rejects code instead of executing it', () => {
    const attacks = [
      'window.api.startShell("x", "y")',
      'window',
      'globalThis',
      'this',
      'process.exit(1)',
      'fetch("https://example.com")',
      'Function("return 1")()',
      'eval("1")',
      'alert(1)',
      '(() => 1)()',
      '{ a: (window.api, 1) }',
      '{ a: window.api.listConnections() }',
      '"x".constructor.constructor("return 1")()',
      '[].constructor',
      '[1].filter(x => x)',
      '[1].map(x => window)',
      '[1].map(x => x.a())',
      '`${window}`',
      'Date.constructor',
      'ObjectId.prototype',
      'new Function("return 1")',
      'import("x")',
      'a = 1'
    ];
    for (const source of attacks) {
      expect(() => parse(source), source).toThrow();
    }
  });

  it('reports syntax errors with a position', () => {
    expect(() => parse('{ a: 1')).toThrow(ShellLiteralSyntaxError);
    expect(() => parse('{ a: 1')).toThrow(/position/);
    expect(() => parse('"unterminated')).toThrow(/Unterminated string/);
    expect(() => parse('{ a }')).toThrow(/Expected ":"/);
  });

  it('reports invalid helper arguments as value errors', () => {
    expect(() => parse('ISODate("not a date")')).toThrow(/Invalid date/);
    expect(() => parse('NumberInt(1.5)')).toThrow(/32-bit integer/);
    expect(() => parse('ObjectId()')).toThrow(/takes 1 argument/);
    expect(() => parse('ObjectId("a", "b")')).toThrow(/takes 1 argument/);
  });

  it('limits nesting depth', () => {
    expect(() => parse('['.repeat(500) + ']'.repeat(500))).toThrow(/nested too deeply/);
    expect(parse('['.repeat(50) + ']'.repeat(50))).toBeDefined();
  });
});
