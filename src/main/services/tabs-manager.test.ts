import { describe, expect, it } from 'vitest';
import type { MainToUtility, UtilityToMain } from '../../shared/ipc';
import type { ConnectionConfig } from '../../shared/types';
import { SessionManager } from './sessions-manager';
import { TabManager, type TabOwner } from './tabs-manager';
import type { ForkedProcess, UtilityClientDeps } from './utility-client';

/** Fake utility process: answers init with `ready` and requests with `respond`. */
class FakeProcess implements ForkedProcess {
  readonly posted: MainToUtility[] = [];
  killed = false;
  /** Requests are held here when `hold` is true. */
  readonly held = new Map<number, MainToUtility & { kind: 'request' }>();
  private readonly messageListeners: Array<(message: UtilityToMain) => void> = [];
  private readonly exitListeners: Array<(code: number | null) => void> = [];

  constructor(private readonly harness: Harness) {}

  postMessage(message: MainToUtility): void {
    this.posted.push(message);
    if (message.kind === 'init') {
      if (this.harness.autoReady) queueMicrotask(() => this.emit({ kind: 'ready' }));
      return;
    }
    if (message.kind === 'request') {
      if (this.harness.hold(message)) {
        this.held.set(message.id, message);
        return;
      }
      queueMicrotask(() => this.reply(message.id, this.harness.respond(message)));
    }
  }

  reply(id: number, result: unknown): void {
    this.held.delete(id);
    this.emit({ kind: 'response', id, ok: true, result });
  }

  on(event: 'message', listener: (message: UtilityToMain) => void): void;
  on(event: 'exit', listener: (code: number | null) => void): void;
  on(
    event: 'message' | 'exit',
    listener: ((message: UtilityToMain) => void) | ((code: number | null) => void)
  ): void {
    if (event === 'message')
      this.messageListeners.push(listener as (message: UtilityToMain) => void);
    else this.exitListeners.push(listener as (code: number | null) => void);
  }

  kill(): boolean {
    if (this.killed) return true;
    this.killed = true;
    queueMicrotask(() => this.crash(null));
    return true;
  }

  emit(message: UtilityToMain): void {
    for (const listener of this.messageListeners) listener(message);
  }

  crash(code: number | null = 1): void {
    for (const listener of this.exitListeners) listener(code);
  }
}

class Harness {
  readonly processes: FakeProcess[] = [];
  autoReady = true;
  hold: (message: MainToUtility & { kind: 'request' }) => boolean = () => false;
  respond: (message: MainToUtility & { kind: 'request' }) => unknown = (message) =>
    message.request.kind === 'inferSchema' ? { fields: [] } : { documents: [], truncated: false };

  readonly deps: UtilityClientDeps = {
    resolveScriptPath: () => '/fake/utility.js',
    fork: () => {
      const proc = new FakeProcess(this);
      this.processes.push(proc);
      return proc;
    }
  };

  get live(): FakeProcess[] {
    return this.processes.filter((proc) => !proc.killed);
  }
}

function connection(id = 'conn-1', updatedAt = 1): ConnectionConfig {
  return {
    id,
    name: id,
    host: '127.0.0.1',
    port: 27017,
    defaultDatabase: '',
    username: '',
    password: '',
    authMechanism: '',
    authSource: '',
    authMechanismProperties: '',
    extraOptions: '',
    createdAt: 0,
    updatedAt,
    lastConnectedAt: null
  };
}

function owner(id = 1): TabOwner & { destroy(): void } {
  const listeners: Array<() => void> = [];
  return {
    id,
    once: (_event, listener) => listeners.push(listener),
    destroy: () => listeners.splice(0).forEach((listener) => listener())
  };
}

const findRequest = {
  kind: 'find' as const,
  database: 'db',
  collection: 'c',
  filter: {},
  limit: 10
};

function tabInput(connectionId = 'conn-1', kind?: 'indexes') {
  return { connectionId, database: 'db', collection: 'c', ...(kind ? { kind } : {}) };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('TabManager (one process per connection)', () => {
  it('shares one process between tabs on the same connection', async () => {
    const harness = new Harness();
    const tabs = new TabManager(harness.deps);
    const me = owner();
    const [a, b] = await Promise.all([
      tabs.create(tabInput(), connection(), 10, me),
      tabs.create(tabInput(), connection(), 10, me)
    ]);
    await tabs.create(tabInput('conn-1', 'indexes'), connection(), 10, me);
    expect(a.tabId).not.toBe(b.tabId);
    expect(harness.processes).toHaveLength(1);
    expect(tabs.processCount).toBe(1);
    await tabs.create(tabInput('conn-2'), connection('conn-2'), 10, me);
    expect(harness.processes).toHaveLength(2);
  });

  it('keeps the process while tabs remain and disposes it with the last tab', async () => {
    const harness = new Harness();
    const tabs = new TabManager(harness.deps);
    const me = owner();
    const a = await tabs.create(tabInput(), connection(), 10, me);
    const b = await tabs.create(tabInput(), connection(), 10, me);
    tabs.close(a.tabId);
    expect(harness.live).toHaveLength(1);
    await expect(tabs.execute(b.tabId, findRequest, 1000, me)).resolves.toEqual({
      documents: [],
      truncated: false
    });
    tabs.close(b.tabId);
    expect(harness.live).toHaveLength(0);
    expect(tabs.processCount).toBe(0);
  });

  it('runs concurrent queries independently and cancels only the closed tab', async () => {
    const harness = new Harness();
    const tabs = new TabManager(harness.deps);
    const me = owner();
    const a = await tabs.create(tabInput(), connection(), 10, me);
    const b = await tabs.create(tabInput(), connection(), 10, me);
    harness.hold = (message) => message.request.kind === 'find';
    const slow = tabs.execute(a.tabId, findRequest, 60000, me);
    const other = tabs.execute(b.tabId, findRequest, 60000, me);
    await tick();
    const proc = harness.processes[0];
    expect(proc.held.size).toBe(2);
    const [slowId, otherId] = [...proc.held.keys()];

    tabs.close(a.tabId);
    await expect(slow).rejects.toThrow('Operation cancelled');
    expect(proc.posted).toContainEqual({ kind: 'cancel', id: slowId });
    expect(proc.posted).not.toContainEqual({ kind: 'cancel', id: otherId });
    expect(proc.killed).toBe(false);

    proc.reply(otherId, { documents: [{ ok: 1 }], truncated: false });
    await expect(other).resolves.toEqual({ documents: [{ ok: 1 }], truncated: false });
  });

  it('fails only in-flight requests on a crash and restarts on the next request', async () => {
    const harness = new Harness();
    const tabs = new TabManager(harness.deps);
    const me = owner();
    const a = await tabs.create(tabInput(), connection(), 10, me);
    harness.hold = () => true;
    const inFlight = tabs.execute(a.tabId, findRequest, 60000, me);
    await tick();
    harness.processes[0].crash(1);
    await expect(inFlight).rejects.toThrow(/exited/);
    harness.hold = () => false;
    await expect(tabs.execute(a.tabId, findRequest, 1000, me)).resolves.toBeDefined();
    expect(harness.processes).toHaveLength(2);
  });

  it('uses a new process for tabs opened after the connection was edited', async () => {
    const harness = new Harness();
    const tabs = new TabManager(harness.deps);
    const me = owner();
    const oldTab = await tabs.create(tabInput(), connection('conn-1', 1), 10, me);
    await tabs.create(tabInput(), connection('conn-1', 2), 10, me);
    expect(harness.live).toHaveLength(2);
    tabs.close(oldTab.tabId);
    expect(harness.live).toHaveLength(1);
  });

  it('rejects other owners and closes tabs when their owner is destroyed', async () => {
    const harness = new Harness();
    const tabs = new TabManager(harness.deps);
    const me = owner(1);
    const someoneElse = owner(2);
    const a = await tabs.create(tabInput(), connection(), 10, me);
    expect(tabs.owns(a.tabId, me)).toBe(true);
    expect(tabs.owns(a.tabId, someoneElse)).toBe(false);
    await expect(tabs.execute(a.tabId, findRequest, 1000, someoneElse)).rejects.toThrow(
      'Tab is closed'
    );
    me.destroy();
    expect(tabs.owns(a.tabId, me)).toBe(false);
    expect(harness.live).toHaveLength(0);
  });

  it('does not keep a process when the connection is removed while a tab opens (M7)', async () => {
    const harness = new Harness();
    harness.autoReady = false;
    const tabs = new TabManager(harness.deps);
    const opening = tabs.create(tabInput(), connection(), 10, owner());
    await tick();
    tabs.closeForConnection('conn-1');
    await expect(opening).rejects.toThrow();
    expect(harness.live).toHaveLength(0);
    expect(tabs.processCount).toBe(0);
  });
});

describe('SessionManager connect race (M6)', () => {
  it('joins a connect already in progress instead of starting a second process', async () => {
    const harness = new Harness();
    harness.respond = () => ({ databases: ['a'] });
    const sessions = new SessionManager(harness.deps, () => connection());
    const [first, second] = await Promise.all([
      sessions.connect('conn-1'),
      sessions.connect('conn-1')
    ]);
    expect(first).toEqual({ databases: ['a'] });
    expect(second).toEqual({ databases: ['a'] });
    expect(harness.processes).toHaveLength(1);
  });

  it('cancels a connect when disconnecting during it', async () => {
    const harness = new Harness();
    harness.autoReady = false;
    const sessions = new SessionManager(harness.deps, () => connection());
    const connecting = sessions.connect('conn-1');
    await tick();
    sessions.disconnect('conn-1');
    await expect(connecting).rejects.toThrow('Connection was cancelled.');
    expect(harness.live).toHaveLength(0);
    await expect(sessions.listCollections('conn-1', 'db')).rejects.toThrow('not connected');
  });
});
