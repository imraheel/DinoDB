import type { AdminUtilityRequest, UtilityResponses } from '../../shared/ipc';
import type { ConnectionConfig } from '../../shared/types';
import { UtilityClient } from './utility-client';
import type { UtilityClientDeps } from './utility-client';

interface PendingConnect {
  client: UtilityClient;
  promise: Promise<{ databases: string[] }>;
  cancelled: boolean;
}

export class SessionManager {
  private readonly sessions = new Map<string, UtilityClient>();
  // Connects in progress. A second connect for the same connection joins the
  // first instead of starting another process, and a disconnect during the
  // connect cancels it so no live session is stored afterwards.
  private readonly connecting = new Map<string, PendingConnect>();

  constructor(
    private readonly deps: UtilityClientDeps,
    private readonly getConnection: (id: string) => ConnectionConfig | null
  ) {}

  async connect(connectionId: string): Promise<{ databases: string[] }> {
    const existing = this.sessions.get(connectionId);
    if (existing) {
      const result = await existing.request(
        { kind: 'listDatabases' },
        { timeoutMs: 10000, maxTimeMs: 10000 }
      );
      return { databases: result.databases };
    }
    const pending = this.connecting.get(connectionId);
    if (pending) return pending.promise;
    const connection = this.getConnection(connectionId);
    if (connection === null) throw new Error(`Connection not found: ${connectionId}`);
    const client = new UtilityClient(`session:${connectionId}`, this.deps);
    const entry: PendingConnect = {
      client,
      cancelled: false,
      promise: Promise.resolve({ databases: [] })
    };
    entry.promise = (async () => {
      try {
        await client.start({ role: 'session', connection }, 20000);
        const result = await client.request(
          { kind: 'listDatabases' },
          { timeoutMs: 10000, maxTimeMs: 10000 }
        );
        if (entry.cancelled) throw new Error('Connection was cancelled.');
        this.sessions.set(connectionId, client);
        return { databases: result.databases };
      } catch (error) {
        client.dispose();
        throw entry.cancelled ? new Error('Connection was cancelled.') : error;
      } finally {
        if (this.connecting.get(connectionId) === entry) this.connecting.delete(connectionId);
      }
    })();
    this.connecting.set(connectionId, entry);
    return entry.promise;
  }

  async listCollections(connectionId: string, database: string): Promise<string[]> {
    const client = this.sessions.get(connectionId);
    if (!client) throw new Error('Session is not connected');
    const result = await client.request(
      { kind: 'listCollections', database },
      { timeoutMs: 10000, maxTimeMs: 10000 }
    );
    return result.collections;
  }

  async admin<K extends AdminUtilityRequest['kind']>(
    connectionId: string,
    request: Extract<AdminUtilityRequest, { kind: K }>
  ): Promise<UtilityResponses[K]> {
    const client = this.sessions.get(connectionId);
    if (!client) throw new Error('Session is not connected');
    return client.request(request, { timeoutMs: 60000, maxTimeMs: 60000 });
  }

  disconnect(connectionId: string): void {
    const pending = this.connecting.get(connectionId);
    if (pending) {
      pending.cancelled = true;
      pending.client.dispose();
      this.connecting.delete(connectionId);
    }
    const client = this.sessions.get(connectionId);
    if (!client) return;
    client.dispose();
    this.sessions.delete(connectionId);
  }

  disposeAll(): void {
    for (const connectionId of this.connecting.keys()) this.disconnect(connectionId);
    for (const [, client] of this.sessions) client.dispose();
    this.sessions.clear();
  }
}
