import Database from 'better-sqlite3';
import { chmodSync, existsSync } from 'node:fs';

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

export function runMigrations(db: DatabaseHandle): void {
  db.exec(SCHEMA);
  const columns = db.prepare<[], { name: string }>('PRAGMA table_info(connections)').all();
  if (!columns.some((column) => column.name === 'last_connected_at')) {
    db.exec('ALTER TABLE connections ADD COLUMN last_connected_at INTEGER');
  }
  if (!columns.some((column) => column.name === 'color')) {
    db.exec("ALTER TABLE connections ADD COLUMN color TEXT NOT NULL DEFAULT ''");
  }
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
  db.pragma('journal_mode = WAL');
  runMigrations(db);
  restrictPermissions(file);
  singleton = db;
  return db;
}

export function closeDb(): void {
  if (singleton !== null) {
    singleton.close();
    singleton = null;
  }
}
