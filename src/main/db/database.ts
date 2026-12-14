import Database from 'better-sqlite3';
import { chmodSync, existsSync, rmSync } from 'node:fs';

export type DatabaseHandle = Database.Database;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS connections (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  host TEXT NOT NULL,
  port INTEGER NOT NULL,
  default_database TEXT NOT NULL DEFAULT '',
  username TEXT NOT NULL DEFAULT '',
  password TEXT NOT NULL DEFAULT '',
  auth_mechanism TEXT NOT NULL DEFAULT '',
  auth_source TEXT NOT NULL DEFAULT '',
  auth_mechanism_properties TEXT NOT NULL DEFAULT '',
  extra_options TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_connected_at INTEGER,
  color TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

function hasColumn(db: DatabaseHandle, table: string, column: string): boolean {
  const columns = db.prepare<[], { name: string }>(`PRAGMA table_info(${table})`).all();
  return columns.some((info) => info.name === column);
}

function addColumn(db: DatabaseHandle, table: string, column: string, definition: string): void {
  if (!hasColumn(db, table, column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

/**
 * Schema migrations, applied in order. Entry `i` upgrades the database from
 * `PRAGMA user_version` i to i + 1. Never edit or reorder a released entry:
 * add a new one at the end.
 */
const MIGRATIONS: readonly ((db: DatabaseHandle) => void)[] = [
  // 1: the schema of every release up to 0.2.0-beta.1. Databases from those
  // releases have user_version 0 and may lack the later columns.
  (db) => {
    db.exec(SCHEMA);
    addColumn(db, 'connections', 'last_connected_at', 'INTEGER');
    addColumn(db, 'connections', 'color', "TEXT NOT NULL DEFAULT ''");
  },
  // 2: SRV and TLS connection options.
  (db) => {
    addColumn(db, 'connections', 'srv', 'INTEGER NOT NULL DEFAULT 0');
    addColumn(db, 'connections', 'tls', 'INTEGER NOT NULL DEFAULT 0');
    addColumn(db, 'connections', 'tls_allow_invalid_certificates', 'INTEGER NOT NULL DEFAULT 0');
  }
];

export const SCHEMA_VERSION = MIGRATIONS.length;

export function schemaVersion(db: DatabaseHandle): number {
  return db.pragma('user_version', { simple: true }) as number;
}

function hasUserData(db: DatabaseHandle): boolean {
  const row = db
    .prepare<[], { n: number }>(
      "SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'connections'"
    )
    .get();
  return (row?.n ?? 0) > 0;
}

export interface MigrationOptions {
  /**
   * Where to copy the database before upgrading it, given the version it is
   * upgraded from. Not called for a new, empty database.
   */
  backupPath?: (fromVersion: number) => string;
}

/**
 * Brings the schema up to SCHEMA_VERSION. Each step runs in a transaction, so
 * a failed step leaves the database at the previous version. Returns the
 * version the database was at before.
 */
export function runMigrations(db: DatabaseHandle, options: MigrationOptions = {}): number {
  const from = schemaVersion(db);
  if (from >= SCHEMA_VERSION) return from;
  if (options.backupPath !== undefined && (from > 0 || hasUserData(db))) {
    const target = options.backupPath(from);
    rmSync(target, { force: true });
    // VACUUM INTO writes a consistent copy, including pages still in the WAL.
    db.prepare('VACUUM INTO ?').run(target);
    restrictPermissions(target);
  }
  for (let version = from; version < SCHEMA_VERSION; version += 1) {
    db.transaction(() => {
      MIGRATIONS[version](db);
      db.pragma(`user_version = ${version + 1}`);
    })();
  }
  return from;
}

/**
 * Makes the database and its WAL/SHM files readable by the current user only.
 * They hold connection details; chmod is a no-op on Windows, where the profile
 * folder ACL already restricts access.
 */
export function restrictPermissions(file: string): void {
  for (const path of [file, `${file}-wal`, `${file}-shm`]) {
    try {
      if (existsSync(path)) chmodSync(path, 0o600);
    } catch (error) {
      console.warn(`DinoDB: could not restrict permissions on ${path}`, error);
    }
  }
}

let singleton: DatabaseHandle | null = null;

export function getDb(file: string): DatabaseHandle {
  if (singleton !== null) return singleton;
  const db = new Database(file);
  try {
    db.pragma('journal_mode = WAL');
    restrictPermissions(file);
    runMigrations(db, { backupPath: (from) => `${file}.backup-v${from}` });
  } catch (error) {
    db.close();
    throw error;
  }
  singleton = db;
  return db;
}

export function closeDb(): void {
  if (singleton !== null) {
    singleton.close();
    singleton = null;
  }
}
