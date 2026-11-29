import type { FindResult } from '../../../shared/ipc';
import type { ExportRead } from '../lib/transfers';
import type {
  AppSettings,
  ColorTag,
  ConnectionConfig,
  QueryInput,
  SchemaField,
  TabKind
} from '../../../shared/types';
import { DEFAULT_SETTINGS } from '../../../shared/types';

export interface SessionState {
  status: 'idle' | 'connecting' | 'connected' | 'error';
  error?: string;
  databases: string[];
  expanded: Record<string, boolean>;
  collections: Record<string, string[] | 'loading'>;
}

export type TabColor = ColorTag;

export interface TabMeta {
  id: string;
  connectionId: string;
  connectionName: string;
  database: string;
  collection: string;
  title: string;
  kind?: TabKind;
  pinned?: boolean;
  color?: TabColor;
  transferScope?: string;
}

export type ResultCard =
  | { kind: 'count'; count: number }
  | {
      kind: 'write';
      op: string;
      matched: number;
      modified: number;
      deleted: number;
      inserted: number;
      insertedId: unknown | null;
      message?: string;
    }
  | { kind: 'explain'; op: string; plan: unknown };

export interface TabData {
  query: QueryInput;
  fields: SchemaField[];
  loading: boolean;
  findResults?: FindResult;
  exportRead?: ExportRead;
  card?: ResultCard;
  lastRead?: string;
  error?: string;
}

export interface AppStateState {
  settings: AppSettings;
  connections: ConnectionConfig[];
  sessions: Record<string, SessionState>;
  tabs: TabMeta[];
  activeTabId: string | null;
  tabData: Record<string, TabData>;
}

export type AppAction =
  | { type: 'settings/loaded'; settings: AppSettings }
  | { type: 'settings/patched'; patch: Partial<AppSettings> }
  | { type: 'connections/loaded'; connections: ConnectionConfig[] }
  | { type: 'connections/upserted'; connection: ConnectionConfig }
  | { type: 'connections/removed'; id: string }
  | { type: 'session/connecting'; connectionId: string }
  | { type: 'session/connected'; connectionId: string; databases: string[] }
  | { type: 'session/errored'; connectionId: string; error: string }
  | { type: 'session/disconnected'; connectionId: string }
  | { type: 'session/expand'; connectionId: string; database: string }
  | { type: 'session/collections'; connectionId: string; database: string; collections: string[] }
  | { type: 'session/databaseRemoved'; connectionId: string; database: string }
  | { type: 'tab/added'; tab: TabMeta; fields: SchemaField[] }
  | { type: 'tab/removed'; tabId: string }
  | { type: 'tab/activated'; tabId: string }
  | { type: 'tab/pinned'; tabId: string; pinned: boolean }
  | { type: 'tab/colored'; tabId: string; color: TabColor | null }
  | { type: 'tab/retitled'; tabId: string; title: string }
  | { type: 'tab/reordered'; tabId: string; targetId: string; position: 'before' | 'after' }
  | { type: 'tab/query'; tabId: string; patch: Partial<QueryInput> }
  | { type: 'tab/loading'; tabId: string; loading: boolean }
  | { type: 'tab/results'; tabId: string; results: FindResult; exportRead?: ExportRead }
  | { type: 'tab/card'; tabId: string; card: ResultCard }
  | { type: 'tab/read'; tabId: string; text: string }
  | { type: 'tab/errored'; tabId: string; error: string }
  | { type: 'tab/errorCleared'; tabId: string };

export function emptySession(): SessionState {
  return { status: 'idle', databases: [], expanded: {}, collections: {} };
}

export function createDefaultQuery(defaultLimit: number, collection: string): QueryInput {
  return {
    text: `db.getCollection(${JSON.stringify(collection)}).find({\n  \n})`,
    skip: '0',
    limit: String(defaultLimit)
  };
}

export const initialState: AppStateState = {
  settings: DEFAULT_SETTINGS,
  connections: [],
  sessions: {},
  tabs: [],
  activeTabId: null,
  tabData: {}
};

function neighborTabId(tabs: TabMeta[], index: number): string | null {
  if (index > 0) return tabs[index - 1].id;
  return tabs[1]?.id ?? null;
}

export function reducer(state: AppStateState, action: AppAction): AppStateState {
  switch (action.type) {
    case 'settings/loaded':
      return { ...state, settings: action.settings };
    case 'settings/patched':
      return { ...state, settings: { ...state.settings, ...action.patch } };
    case 'connections/loaded':
      return { ...state, connections: action.connections };
    case 'connections/upserted': {
      const exists = state.connections.some((c) => c.id === action.connection.id);
      return {
        ...state,
        connections: exists
          ? state.connections.map((c) => (c.id === action.connection.id ? action.connection : c))
          : [...state.connections, action.connection]
      };
    }
    case 'connections/removed': {
      const removedTabIds = new Set(
        state.tabs.filter((t) => t.connectionId === action.id).map((t) => t.id)
      );
      const tabs = state.tabs.filter((t) => t.connectionId !== action.id);
      let activeTabId = state.activeTabId;
      if (activeTabId !== null && removedTabIds.has(activeTabId)) {
        const oldIndex = state.tabs.findIndex((t) => t.id === activeTabId);
        activeTabId = null;
        for (let i = oldIndex - 1; i >= 0; i--) {
          if (!removedTabIds.has(state.tabs[i].id)) {
            activeTabId = state.tabs[i].id;
            break;
          }
        }
        if (activeTabId === null) {
          for (let i = oldIndex + 1; i < state.tabs.length; i++) {
            if (!removedTabIds.has(state.tabs[i].id)) {
              activeTabId = state.tabs[i].id;
              break;
            }
          }
        }
      }
      const sessions = { ...state.sessions };
      delete sessions[action.id];
      const tabData = { ...state.tabData };
      for (const tabId of removedTabIds) delete tabData[tabId];
      return {
        ...state,
        connections: state.connections.filter((c) => c.id !== action.id),
        sessions,
        tabs,
        activeTabId,
        tabData
      };
    }
    case 'session/connecting': {
      const session = state.sessions[action.connectionId] ?? emptySession();
      const next: SessionState = { ...session, status: 'connecting', error: undefined };
      return { ...state, sessions: { ...state.sessions, [action.connectionId]: next } };
    }
    case 'session/connected': {
      const session = state.sessions[action.connectionId] ?? emptySession();
      const next: SessionState = {
        ...session,
        status: 'connected',
        error: undefined,
        databases: action.databases
      };
      return { ...state, sessions: { ...state.sessions, [action.connectionId]: next } };
    }
    case 'session/errored': {
      const session = state.sessions[action.connectionId] ?? emptySession();
      const next: SessionState = { ...session, status: 'error', error: action.error };
      return { ...state, sessions: { ...state.sessions, [action.connectionId]: next } };
    }
    case 'session/disconnected':
      return { ...state, sessions: { ...state.sessions, [action.connectionId]: emptySession() } };
    case 'session/expand': {
      const session = state.sessions[action.connectionId] ?? emptySession();
      const next: SessionState = {
        ...session,
        expanded: {
          ...session.expanded,
          [action.database]: !(session.expanded[action.database] ?? false)
        }
      };
      return { ...state, sessions: { ...state.sessions, [action.connectionId]: next } };
    }
    case 'session/collections': {
      const session = state.sessions[action.connectionId] ?? emptySession();
      const next: SessionState = {
        ...session,
        collections: { ...session.collections, [action.database]: action.collections }
      };
      return { ...state, sessions: { ...state.sessions, [action.connectionId]: next } };
    }
    case 'session/databaseRemoved': {
      const session = state.sessions[action.connectionId] ?? emptySession();
      const expanded = { ...session.expanded };
      const collections = { ...session.collections };
      delete expanded[action.database];
      delete collections[action.database];
      const next: SessionState = {
        ...session,
        databases: session.databases.filter((d) => d !== action.database),
        expanded,
        collections
      };
      const removedTabIds = new Set(
        state.tabs
          .filter((t) => t.connectionId === action.connectionId && t.database === action.database)
          .map((t) => t.id)
      );
      const sessions = { ...state.sessions, [action.connectionId]: next };
      if (removedTabIds.size === 0) {
        return { ...state, sessions };
      }
      const tabs = state.tabs.filter((t) => !removedTabIds.has(t.id));
      const tabData = { ...state.tabData };
      for (const tabId of removedTabIds) delete tabData[tabId];
      let activeTabId = state.activeTabId;
      if (activeTabId !== null && removedTabIds.has(activeTabId)) {
        const oldIndex = state.tabs.findIndex((t) => t.id === activeTabId);
        activeTabId = tabs[Math.min(oldIndex, tabs.length - 1)]?.id ?? null;
      }
      return { ...state, sessions, tabs, activeTabId, tabData };
    }
    case 'tab/added': {
      const tabData: Record<string, TabData> = {
        ...state.tabData,
        [action.tab.id]: {
          query: createDefaultQuery(state.settings.defaultLimit, action.tab.collection),
          fields: action.fields,
          loading: false
        }
      };
      return { ...state, tabs: [...state.tabs, action.tab], activeTabId: action.tab.id, tabData };
    }
    case 'tab/removed': {
      const index = state.tabs.findIndex((t) => t.id === action.tabId);
      if (index === -1) return state;
      const activeTabId =
        state.activeTabId === action.tabId ? neighborTabId(state.tabs, index) : state.activeTabId;
      const tabData = { ...state.tabData };
      delete tabData[action.tabId];
      return {
        ...state,
        tabs: state.tabs.filter((t) => t.id !== action.tabId),
        activeTabId,
        tabData
      };
    }
    case 'tab/activated':
      return { ...state, activeTabId: action.tabId };
    case 'tab/pinned':
      return {
        ...state,
        tabs: state.tabs.map((t) => (t.id === action.tabId ? { ...t, pinned: action.pinned } : t))
      };
    case 'tab/colored':
      return {
        ...state,
        tabs: state.tabs.map((t) => {
          if (t.id !== action.tabId) return t;
          if (action.color === null) {
            const { color: _removed, ...rest } = t;
            return rest;
          }
          return { ...t, color: action.color };
        })
      };
    case 'tab/retitled':
      return {
        ...state,
        tabs: state.tabs.map((t) => (t.id === action.tabId ? { ...t, title: action.title } : t))
      };
    case 'tab/reordered': {
      if (action.tabId === action.targetId) return state;
      const from = state.tabs.findIndex((t) => t.id === action.tabId);
      if (from === -1) return state;
      const moving = state.tabs[from];
      const rest = state.tabs.filter((t) => t.id !== action.tabId);
      const to = rest.findIndex((t) => t.id === action.targetId);
      if (to === -1) return state;
      const insertAt = action.position === 'before' ? to : to + 1;
      const tabs = [...rest.slice(0, insertAt), moving, ...rest.slice(insertAt)];
      return { ...state, tabs };
    }
    case 'tab/query': {
      const data = state.tabData[action.tabId];
      if (!data) return state;
      const next: TabData = { ...data, query: { ...data.query, ...action.patch } };
      return { ...state, tabData: { ...state.tabData, [action.tabId]: next } };
    }
    case 'tab/loading': {
      const data = state.tabData[action.tabId];
      if (!data) return state;
      const next: TabData = { ...data, loading: action.loading };
      return { ...state, tabData: { ...state.tabData, [action.tabId]: next } };
    }
    case 'tab/results': {
      const data = state.tabData[action.tabId];
      if (!data) return state;
      const next: TabData = { ...data, findResults: action.results, exportRead: action.exportRead };
      delete next.card;
      return { ...state, tabData: { ...state.tabData, [action.tabId]: next } };
    }
    case 'tab/card': {
      const data = state.tabData[action.tabId];
      if (!data) return state;
      const next: TabData = { ...data, card: action.card };
      return { ...state, tabData: { ...state.tabData, [action.tabId]: next } };
    }
    case 'tab/read': {
      const data = state.tabData[action.tabId];
      if (!data) return state;
      const next: TabData = { ...data, lastRead: action.text };
      return { ...state, tabData: { ...state.tabData, [action.tabId]: next } };
    }
    case 'tab/errored': {
      const data = state.tabData[action.tabId];
      if (!data) return state;
      const next: TabData = { ...data, error: action.error };
      return { ...state, tabData: { ...state.tabData, [action.tabId]: next } };
    }
    case 'tab/errorCleared': {
      const data = state.tabData[action.tabId];
      if (!data) return state;
      const next: TabData = { ...data };
      delete next.error;
      return { ...state, tabData: { ...state.tabData, [action.tabId]: next } };
    }
    default:
      return state;
  }
}
