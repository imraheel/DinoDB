import {
  BSON,
  type Document,
  type FindOptions,
  type IndexSpecification,
  type MongoClient
} from 'mongodb';
import type { CollectionIndexInfo, UtilityRequest, UtilityResponses } from '../shared/ipc';
import { inferSchema } from './schema';

export function toWire(value: unknown): unknown {
  return BSON.EJSON.serialize(value, { relaxed: true });
}

export function fromWire(value: unknown): unknown {
  return BSON.EJSON.deserialize(value as Document, { relaxed: true });
}

export function clampLimit(limit: number): number {
  return Math.min(1000, Math.max(1, limit));
}

const MAX_NESTED_READ_BYTES = 64 * 1024 * 1024;

async function nestedReadValues(
  source: Iterable<unknown> | AsyncIterable<unknown>
): Promise<{ values: unknown[] }> {
  const values: unknown[] = [];
  let bytes = 2;
  for await (const value of source) {
    const wire = toWire(value);
    bytes += Buffer.byteLength(JSON.stringify(wire)) + (values.length > 0 ? 1 : 0);
    if (bytes > MAX_NESTED_READ_BYTES) {
      throw new Error('Nested read result exceeds 64 MiB; narrow the inner query.');
    }
    values.push(wire);
  }
  return { values };
}

export function toIndexCount(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (
    value !== null &&
    typeof value === 'object' &&
    'toNumber' in value &&
    typeof (value as { toNumber: unknown }).toNumber === 'function'
  ) {
    return (value as { toNumber(): number }).toNumber();
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function hasOutputStage(pipeline: unknown): boolean {
  if (!Array.isArray(pipeline)) return false;
  return pipeline.some(
    (stage) =>
      stage !== null &&
      typeof stage === 'object' &&
      !Array.isArray(stage) &&
      ('$out' in stage || '$merge' in stage)
  );
}

export function buildPipeline(pipeline: unknown, limit: number): Document[] {
  const stages = (Array.isArray(pipeline) ? pipeline : []).map(
    (stage) => fromWire(stage) as Document
  );
  if (!hasOutputStage(pipeline)) stages.push({ $limit: clampLimit(limit) });
  return stages;
}

export interface FindOptionsInput {
  projection?: unknown;
  sort?: unknown;
  skip?: number;
  limit: number;
}

export function buildFindOptions(input: FindOptionsInput): FindOptions {
  const options: FindOptions = { limit: clampLimit(input.limit) };
  if (input.projection !== undefined) {
    options.projection = fromWire(input.projection) as Document;
  }
  if (input.sort !== undefined) {
    options.sort = fromWire(input.sort) as NonNullable<FindOptions['sort']>;
  }
  if (input.skip !== undefined && input.skip > 0) {
    options.skip = input.skip;
  }
  return options;
}

function assertNever(value: never): never {
  throw new Error(`Unexpected request kind: ${JSON.stringify(value)}`);
}

export async function executeRequest(
  ctx: { client: MongoClient; signal?: AbortSignal },
  request: UtilityRequest,
  maxTimeMs: number
): Promise<UtilityResponses[UtilityRequest['kind']]> {
  // Read operations accept an AbortSignal (driver 7): aborting closes the
  // cursor/command so a closed tab stops its own queries. Writes are short and
  // bounded by maxTimeMS.
  const abort = ctx.signal ? { signal: ctx.signal } : {};
  switch (request.kind) {
    case 'ping': {
      try {
        // A client-side limit, so a stalled connection cannot hold up the ping.
        const timeout = AbortSignal.timeout(Math.min(maxTimeMs, 5000));
        const signal = ctx.signal ? AbortSignal.any([ctx.signal, timeout]) : timeout;
        const info = await ctx.client.db('admin').command({ buildInfo: 1 }, { signal });
        return { version: typeof info.version === 'string' ? info.version : 'unknown' };
      } catch {
        return { version: 'unknown' };
      }
    }
    case 'listDatabases': {
      const result = await ctx.client.db().admin().listDatabases({ maxTimeMS: maxTimeMs });
      return { databases: result.databases.map((database) => database.name) };
    }
    case 'listCollections': {
      const cursor = ctx.client
        .db(request.database)
        .listCollections({}, { nameOnly: true, maxTimeMS: maxTimeMs });
      const collections = await cursor.toArray();
      return {
        collections: collections
          .map((info) => info.name)
          .filter((name) => !name.startsWith('system.'))
      };
    }
    case 'find': {
      const limit = clampLimit(request.limit);
      const options: FindOptions = {
        ...buildFindOptions({
          projection: request.projection,
          sort: request.sort,
          skip: request.skip,
          limit: request.limit
        }),
        maxTimeMS: maxTimeMs
      };
      const documents = await ctx.client
        .db(request.database)
        .collection(request.collection)
        .find(fromWire(request.filter) as Document, { ...options, ...abort })
        .limit(limit)
        .toArray();
      return {
        documents: documents.map((doc) => toWire(doc)),
        truncated: documents.length >= limit
      };
    }
    case 'insertOne': {
      const result = await ctx.client
        .db(request.database)
        .collection(request.collection)
        .insertOne(fromWire(request.document) as Document, { maxTimeMS: maxTimeMs });
      return {
        matched: 0,
        modified: 0,
        deleted: 0,
        insertedId: result.insertedId != null ? toWire(result.insertedId) : null
      };
    }
    case 'replaceOne': {
      const result = await ctx.client
        .db(request.database)
        .collection(request.collection)
        .replaceOne(fromWire(request.target) as Document, fromWire(request.document) as Document, {
          upsert: request.upsert ?? false,
          maxTimeMS: maxTimeMs
        });
      return {
        matched: result.matchedCount,
        modified: result.modifiedCount,
        deleted: 0,
        insertedId: result.upsertedId != null ? toWire(result.upsertedId) : null
      };
    }
    case 'deleteOne': {
      const result = await ctx.client
        .db(request.database)
        .collection(request.collection)
        .deleteOne(fromWire(request.target) as Document, { maxTimeMS: maxTimeMs });
      return { matched: 0, modified: 0, deleted: result.deletedCount, insertedId: null };
    }
    case 'insertMany': {
      const result = await ctx.client
        .db(request.database)
        .collection(request.collection)
        .insertMany(
          request.documents.map((doc) => fromWire(doc) as Document),
          { maxTimeMS: maxTimeMs }
        );
      const first = result.insertedIds[0];
      return {
        matched: 0,
        modified: 0,
        deleted: 0,
        insertedId: first != null ? toWire(first) : null
      };
    }
    case 'deleteMany': {
      const result = await ctx.client
        .db(request.database)
        .collection(request.collection)
        .deleteMany(fromWire(request.filter) as Document, { maxTimeMS: maxTimeMs });
      return { matched: 0, modified: 0, deleted: result.deletedCount, insertedId: null };
    }
    case 'updateOne':
    case 'updateMany': {
      const collection = ctx.client.db(request.database).collection(request.collection);
      const filter = fromWire(request.filter) as Document;
      const update = fromWire(request.update) as Document;
      const options = { upsert: request.upsert, maxTimeMS: maxTimeMs };
      const result =
        request.kind === 'updateOne'
          ? await collection.updateOne(filter, update, options)
          : await collection.updateMany(filter, update, options);
      return {
        matched: result.matchedCount,
        modified: result.modifiedCount,
        deleted: 0,
        insertedId: result.upsertedId != null ? toWire(result.upsertedId) : null
      };
    }
    case 'countDocuments': {
      const count = await ctx.client
        .db(request.database)
        .collection(request.collection)
        .countDocuments(fromWire(request.filter) as Document, { maxTimeMS: maxTimeMs, ...abort });
      return { count };
    }
    case 'nestedRead': {
      const collection = ctx.client.db(request.database).collection(request.collection);
      if (request.method === 'distinct') {
        if (!request.field) throw new Error('distinct() requires a field name.');
        const values = await collection.distinct(
          request.field,
          fromWire(request.filter ?? {}) as Document,
          { maxTimeMS: maxTimeMs }
        );
        return nestedReadValues(values);
      }
      if (request.method === 'find') {
        const options: FindOptions = { maxTimeMS: maxTimeMs };
        if (request.projection !== undefined)
          options.projection = fromWire(request.projection) as Document;
        if (request.sort !== undefined)
          options.sort = fromWire(request.sort) as NonNullable<FindOptions['sort']>;
        if (request.skip !== undefined) options.skip = request.skip;
        const cursor = collection.find(fromWire(request.filter ?? {}) as Document, {
          ...options,
          ...abort
        });
        if (request.limit !== undefined && request.limit > 0) cursor.limit(request.limit);
        return nestedReadValues(cursor);
      }
      if (!Array.isArray(request.pipeline))
        throw new Error('aggregate() requires a pipeline array.');
      if (hasOutputStage(request.pipeline))
        throw new Error('Nested aggregate() must be read-only.');
      const pipeline = request.pipeline.map((stage) => fromWire(stage) as Document);
      return nestedReadValues(collection.aggregate(pipeline, { maxTimeMS: maxTimeMs, ...abort }));
    }
    case 'aggregate': {
      const guarded = !hasOutputStage(request.pipeline);
      const documents = await ctx.client
        .db(request.database)
        .collection(request.collection)
        .aggregate(buildPipeline(request.pipeline, request.limit), {
          maxTimeMS: maxTimeMs,
          ...abort
        })
        .toArray();
      return {
        documents: documents.map((doc) => toWire(doc)),
        truncated: guarded && documents.length >= clampLimit(request.limit)
      };
    }
    case 'explainFind': {
      const options: FindOptions = {
        ...buildFindOptions({
          projection: request.projection,
          sort: request.sort,
          skip: request.skip,
          limit: request.limit
        }),
        maxTimeMS: maxTimeMs
      };
      const plan = await ctx.client
        .db(request.database)
        .collection(request.collection)
        .find(fromWire(request.filter) as Document, { ...options, ...abort })
        .limit(clampLimit(request.limit))
        .explain('executionStats');
      return { plan: toWire(plan) };
    }
    case 'explainAggregate': {
      const plan = await ctx.client
        .db(request.database)
        .collection(request.collection)
        .aggregate(buildPipeline(request.pipeline, request.limit), {
          maxTimeMS: maxTimeMs,
          ...abort
        })
        .explain('executionStats');
      return { plan: toWire(plan) };
    }
    case 'inferSchema': {
      const limit = clampLimit(request.sampleSize);
      const documents = await ctx.client
        .db(request.database)
        .collection(request.collection)
        .find({}, { maxTimeMS: maxTimeMs, ...abort })
        .limit(limit)
        .toArray();
      return { fields: inferSchema(documents) };
    }
    case 'dropCollection': {
      await ctx.client
        .db(request.database)
        .dropCollection(request.collection, { maxTimeMS: maxTimeMs });
      return { ok: true };
    }
    case 'renameCollection': {
      // command() takes maxTimeMS in the command itself, not in its options.
      await ctx.client.db('admin').command({
        renameCollection: `${request.database}.${request.collection}`,
        to: `${request.database}.${request.newName}`,
        maxTimeMS: maxTimeMs
      });
      return { ok: true };
    }
    case 'duplicateCollection': {
      await ctx.client
        .db(request.database)
        .collection(request.collection)
        .aggregate([{ $out: request.newName }], { maxTimeMS: maxTimeMs })
        .toArray();
      return { ok: true };
    }
    case 'clearCollection': {
      const result = await ctx.client
        .db(request.database)
        .collection(request.collection)
        .deleteMany({}, { maxTimeMS: maxTimeMs });
      return { deleted: result.deletedCount };
    }
    case 'createCollection': {
      await ctx.client.db(request.database).createCollection(request.name);
      return { ok: true };
    }
    case 'dropDatabase': {
      await ctx.client.db(request.database).dropDatabase({ maxTimeMS: maxTimeMs });
      return { ok: true };
    }
    case 'listIndexes': {
      const collection = ctx.client.db(request.database).collection(request.collection);
      const specs = await collection.listIndexes({ maxTimeMS: maxTimeMs }).toArray();
      let sizes: Record<string, number> = {};
      try {
        const stats = await ctx.client
          .db(request.database)
          .command({ collStats: request.collection, scale: 1 });
        const rawSizes = (stats.indexSizes ?? {}) as Record<string, unknown>;
        for (const [name, value] of Object.entries(rawSizes)) {
          sizes[name] = toIndexCount(value);
        }
      } catch {
        sizes = {};
      }
      let usage: Record<string, number> = {};
      let usageSince: Record<string, string> = {};
      try {
        const statRows = await collection
          .aggregate([{ $indexStats: {} }], { maxTimeMS: maxTimeMs })
          .toArray();
        for (const row of statRows) {
          const name = (row as Record<string, unknown>).name;
          if (typeof name !== 'string') continue;
          const accesses = (row as Record<string, unknown>).accesses;
          if (accesses !== null && typeof accesses === 'object') {
            const accessRecord = accesses as Record<string, unknown>;
            usage[name] = toIndexCount(accessRecord.ops);
            const since = accessRecord.since;
            if (since instanceof Date) usageSince[name] = since.toISOString();
            else if (typeof since === 'string') usageSince[name] = since;
            continue;
          }
          usage[name] = toIndexCount((row as Record<string, unknown>).accessOps);
        }
      } catch {
        usage = {};
        usageSince = {};
      }
      const indexes: CollectionIndexInfo[] = specs.map((spec) => {
        const record = spec as Record<string, unknown>;
        const name = String(record.name ?? '');
        return {
          name,
          key: toWire(record.key ?? {}) as Record<string, unknown>,
          unique: record.unique === true,
          sparse: record.sparse === true,
          hidden: record.hidden === true,
          expireAfterSeconds:
            typeof record.expireAfterSeconds === 'number' ? record.expireAfterSeconds : undefined,
          partialFilterExpression:
            record.partialFilterExpression !== undefined
              ? (toWire(record.partialFilterExpression) as Record<string, unknown>)
              : undefined,
          sizeBytes: sizes[name],
          usageCount: usage[name],
          usageSince: usageSince[name]
        };
      });
      return { indexes };
    }
    case 'createIndex': {
      const key = fromWire(request.key) as IndexSpecification;
      const options = fromWire(request.options) as Record<string, unknown>;
      const name = await ctx.client
        .db(request.database)
        .collection(request.collection)
        .createIndex(key, { ...options, maxTimeMS: maxTimeMs });
      return { ok: true, name };
    }
    case 'dropIndex': {
      await ctx.client
        .db(request.database)
        .collection(request.collection)
        .dropIndex(request.name, { maxTimeMS: maxTimeMs });
      return { ok: true };
    }
    case 'hideIndex': {
      const specs = await ctx.client
        .db(request.database)
        .collection(request.collection)
        .listIndexes({ maxTimeMS: maxTimeMs })
        .toArray();
      const spec = specs.find(
        (candidate) => (candidate as Record<string, unknown>).name === request.name
      );
      if (spec === undefined) throw new Error(`Index not found: ${request.name}`);
      const keyPattern = fromWire((spec as Record<string, unknown>).key ?? {});
      await ctx.client.db(request.database).command({
        collMod: request.collection,
        index: { keyPattern, hidden: request.hidden }
      });
      return { ok: true };
    }
    default:
      return assertNever(request);
  }
}
