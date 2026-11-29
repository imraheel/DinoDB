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

interface TabRecord {
  client: UtilityClient;
  owner: TabOwner;
  connectionId: string;
  database: string;
  collection: string;
}

export class TabManager {
  private readonly tabs = new Map<string, TabRecord>();
  private readonly owners = new Set<number>();

  constructor(private readonly deps: UtilityClientDeps) {}

  async create(
    input: CreateTabInput,
    connection: ConnectionConfig,
    sampleSize: number,
    owner: TabOwner
  ): Promise<CreateTabResult> {
    this.watchOwner(owner);
    const tabId = randomUUID();
    const client = new UtilityClient(`tab:${tabId}`, this.deps);
    try {
      await client.start(
        { role: 'tab', connection, database: input.database, collection: input.collection },
        20000
      );
      if (input.kind === 'indexes') {
        this.tabs.set(tabId, {
          client,
          owner,
          connectionId: input.connectionId,
          database: input.database,
          collection: input.collection
        });
        return { tabId, fields: [] };
      }
      const result = await client.request(
        { kind: 'inferSchema', database: input.database, collection: input.collection, sampleSize },
        { timeoutMs: 15000, maxTimeMs: 15000 }
      );
      this.tabs.set(tabId, {
        client,
        owner,
        connectionId: input.connectionId,
        database: input.database,
        collection: input.collection
      });
      return { tabId, fields: result.fields };
    } catch (error) {
      client.dispose();
      throw error;
    }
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
    return record.client.request(request, { timeoutMs: maxTimeMs + 5000, maxTimeMs });
  }

  close(tabId: string): void {
    const record = this.tabs.get(tabId);
    if (!record) return;
    record.client.dispose();
    this.tabs.delete(tabId);
  }

  closeForConnection(connectionId: string): void {
    for (const [tabId, record] of this.tabs) {
      if (record.connectionId === connectionId) {
        record.client.dispose();
        this.tabs.delete(tabId);
      }
    }
  }

  disposeAll(): void {
    for (const [, record] of this.tabs) record.client.dispose();
    this.tabs.clear();
  }
}
