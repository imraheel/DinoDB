import { randomUUID } from 'node:crypto';
import type { ConnectionConfig } from '../../shared/types';
import type {
  CreateTabInput,
  CreateTabResult,
  UtilityRequest,
  UtilityResponses
} from '../../shared/ipc';
import { UtilityClient } from './utility-client';
import type { UtilityClientDeps } from './utility-client';

/** The renderer (webContents) that created a tab. */
export interface TabOwner {
  readonly id: number;
  once(event: 'destroyed', listener: () => void): unknown;
}

/**
 * One utility process (one MongoClient) shared by every query/index tab on a
 * connection. The driver is async and pools connections, so a long query in
 * one tab does not delay another tab's query. Pools are keyed by connection id
 * and `updatedAt`: after a connection is edited, new tabs use a fresh process
 * with the new settings while existing tabs keep theirs until they close.
 */
interface ConnectionPool {
  key: string;
  connectionId: string;
  connection: ConnectionConfig;
  client: UtilityClient;
  /** Resolves when `client` is connected; replaced when the process restarts. */
  ready: Promise<void>;
  tabs: Set<string>;
  /** Tabs being created against this pool (not yet in `tabs`). */
  pending: number;
  disposed: boolean;
}

interface TabRecord {
  owner: TabOwner;
  pool: ConnectionPool;
  connectionId: string;
  database: string;
  collection: string;
  /** In-flight requests, aborted when the tab closes. */
  requests: Set<AbortController>;
}

const START_TIMEOUT_MS = 20000;
const SCHEMA_TIMEOUT_MS = 15000;

export class TabManager {
  private readonly tabs = new Map<string, TabRecord>();
  private readonly pools = new Map<string, ConnectionPool>();
  private readonly owners = new Set<number>();

  constructor(private readonly deps: UtilityClientDeps) {}

  /** Number of live utility processes (for diagnostics and tests). */
  get processCount(): number {
    return this.pools.size;
  }

  async create(
    input: CreateTabInput,
    connection: ConnectionConfig,
    sampleSize: number,
    owner: TabOwner
  ): Promise<CreateTabResult> {
    this.watchOwner(owner);
    const pool = this.acquirePool(connection);
    pool.pending += 1;
    try {
      await pool.ready;
      // The connection may have been removed or disconnected while starting.
      this.assertOpen(pool);
      let fields: CreateTabResult['fields'] = [];
      if (input.kind !== 'indexes') {
        const result = await pool.client.request(
          {
            kind: 'inferSchema',
            database: input.database,
            collection: input.collection,
            sampleSize
          },
          { timeoutMs: SCHEMA_TIMEOUT_MS, maxTimeMs: SCHEMA_TIMEOUT_MS }
        );
        this.assertOpen(pool);
        fields = result.fields;
      }
      const tabId = randomUUID();
      this.tabs.set(tabId, {
        owner,
        pool,
        connectionId: input.connectionId,
        database: input.database,
        collection: input.collection,
        requests: new Set()
      });
      pool.tabs.add(tabId);
      return { tabId, fields };
    } finally {
      pool.pending -= 1;
      this.releaseIfUnused(pool);
    }
  }

  owns(tabId: string, owner: TabOwner): boolean {
    return this.tabs.get(tabId)?.owner === owner;
  }

  async execute<K extends UtilityRequest['kind']>(
    tabId: string,
    request: Extract<UtilityRequest, { kind: K }>,
    maxTimeMs: number,
    owner: TabOwner
  ): Promise<UtilityResponses[K]> {
    const record = this.tabs.get(tabId);
    if (!record || record.owner !== owner) throw new Error(`Tab is closed: ${tabId}`);
    const { pool } = record;
    // Restart the shared process if it exited (crash, OOM); only requests that
    // were in flight at that moment failed.
    if (!pool.client.running) this.restart(pool);
    await pool.ready;
    if (!this.tabs.has(tabId)) throw new Error(`Tab is closed: ${tabId}`);
    const controller = new AbortController();
    record.requests.add(controller);
    try {
      return await pool.client.request(request, {
        timeoutMs: maxTimeMs + 5000,
        maxTimeMs,
        signal: controller.signal
      });
    } finally {
      record.requests.delete(controller);
    }
  }

  close(tabId: string): void {
    const record = this.tabs.get(tabId);
    if (!record) return;
    this.tabs.delete(tabId);
    for (const controller of record.requests) controller.abort();
    record.pool.tabs.delete(tabId);
    this.releaseIfUnused(record.pool);
  }

  closeForConnection(connectionId: string): void {
    for (const [tabId, record] of this.tabs) {
      if (record.connectionId === connectionId) this.close(tabId);
    }
    // Also stop pools that only have tabs still being created (M7).
    for (const pool of this.pools.values()) {
      if (pool.connectionId === connectionId) this.disposePool(pool);
    }
  }

  disposeAll(): void {
    for (const tabId of this.tabs.keys()) this.close(tabId);
    for (const pool of this.pools.values()) this.disposePool(pool);
  }

  /** Closes a renderer's tabs when it is destroyed (e.g. its window closed). */
  private watchOwner(owner: TabOwner): void {
    if (this.owners.has(owner.id)) return;
    this.owners.add(owner.id);
    owner.once('destroyed', () => {
      this.owners.delete(owner.id);
      for (const [tabId, record] of this.tabs) if (record.owner === owner) this.close(tabId);
    });
  }

  private acquirePool(connection: ConnectionConfig): ConnectionPool {
    const key = `${connection.id}:${connection.updatedAt}`;
    const existing = this.pools.get(key);
    if (existing && !existing.disposed) {
      if (!existing.client.running) this.restart(existing);
      return existing;
    }
    const pool: ConnectionPool = {
      key,
      connectionId: connection.id,
      connection,
      client: new UtilityClient(`tabs:${connection.id}`, this.deps),
      ready: Promise.resolve(),
      tabs: new Set(),
      pending: 0,
      disposed: false
    };
    pool.ready = this.startClient(pool);
    this.pools.set(key, pool);
    return pool;
  }

  private startClient(pool: ConnectionPool): Promise<void> {
    const ready = pool.client.start({ role: 'tab', connection: pool.connection }, START_TIMEOUT_MS);
    // Callers await `ready`; this only prevents an unhandled rejection when
    // nobody is waiting (e.g. the pool was disposed meanwhile).
    ready.catch(() => {});
    return ready;
  }

  private restart(pool: ConnectionPool): void {
    pool.client.dispose();
    pool.client = new UtilityClient(`tabs:${pool.connectionId}`, this.deps);
    pool.ready = this.startClient(pool);
  }

  private assertOpen(pool: ConnectionPool): void {
    if (pool.disposed) throw new Error('The connection was closed while the tab was opening.');
  }

  private releaseIfUnused(pool: ConnectionPool): void {
    if (pool.tabs.size === 0 && pool.pending === 0) this.disposePool(pool);
  }

  private disposePool(pool: ConnectionPool): void {
    if (pool.disposed) return;
    pool.disposed = true;
    pool.client.dispose();
    if (this.pools.get(pool.key) === pool) this.pools.delete(pool.key);
  }
}
