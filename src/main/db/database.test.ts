import Database from 'better-sqlite3';
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION, restrictPermissions, runMigrations, schemaVersion } from './database';

describe('restrictPermissions', () => {
  it.skipIf(process.platform === 'win32')(
    'makes the database, WAL and SHM files owner-only',
    () => {
      const dir = mkdtempSync(join(tmpdir(), 'dinodb-db-'));
      try {
        const file = join(dir, 'dinodb.db');
        for (const path of [file, `${file}-wal`, `${file}-shm`]) {
          writeFileSync(path, '', { mode: 0o644 });
        }
        restrictPermissions(file);
        for (const path of [file, `${file}-wal`, `${file}-shm`]) {
          expect(statSync(path).mode & 0o777).toBe(0o600);
        }
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  );

  it('ignores files that do not exist', () => {
    expect(() => restrictPermissions(join(tmpdir(), 'dinodb-missing', 'none.db'))).not.toThrow();
  });
});

/** The connections table as 0.2.0-beta.1 left it (user_version 0). */
const LEGACY_SCHEMA = `
CREATE TABLE connections (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, host TEXT NOT NULL, port INTEGER NOT NULL,
  default_database TEXT NOT NULL DEFAULT '', username TEXT NOT NULL DEFAULT '',
  password TEXT NOT NULL DEFAULT '', auth_mechanism TEXT NOT NULL DEFAULT '',
  auth_source TEXT NOT NULL DEFAULT '', auth_mechanism_properties TEXT NOT NULL DEFAULT '',
  extra_options TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
INSERT INTO connections (id, name, host, port, created_at, updated_at)
  VALUES ('c1', 'Legacy', 'localhost', 27017, 1, 1);
`;

function columns(db: Database.Database): string[] {
  return db
    .prepare<[], { name: string }>('PRAGMA table_info(connections)')
    .all()
    .map((c) => c.name);
}

describe('runMigrations', () => {
  it('creates a new database at the latest version without a backup', () => {
    const db = new Database(':memory:');
    const backupPath = (): string => {
      throw new Error('should not back up an empty database');
    };
    expect(runMigrations(db, { backupPath })).toBe(0);
    expect(schemaVersion(db)).toBe(SCHEMA_VERSION);
    expect(columns(db)).toEqual(
      expect.arrayContaining([
        'color',
        'last_connected_at',
        'srv',
        'tls',
        'tls_allow_invalid_certificates'
      ])
    );
  });

  it('upgrades a legacy database, keeps its rows and writes a backup first', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dinodb-migrate-'));
    try {
      const file = join(dir, 'dinodb.db');
      const legacy = new Database(file);
      legacy.exec(LEGACY_SCHEMA);
      legacy.close();

      const db = new Database(file);
      const backup = join(dir, 'dinodb.db.backup-v0');
      expect(runMigrations(db, { backupPath: () => backup })).toBe(0);
      expect(schemaVersion(db)).toBe(SCHEMA_VERSION);
      expect(db.prepare('SELECT name, color, srv FROM connections').get()).toEqual({
        name: 'Legacy',
        color: '',
        srv: 0
      });
      db.close();

      expect(existsSync(backup)).toBe(true);
      const copy = new Database(backup, { readonly: true });
      expect(schemaVersion(copy)).toBe(0);
      expect(columns(copy)).not.toContain('color');
      copy.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('does nothing for a database that is already current', () => {
    const db = new Database(':memory:');
    runMigrations(db);
    const backupPath = (): string => {
      throw new Error('should not back up');
    };
    expect(runMigrations(db, { backupPath })).toBe(SCHEMA_VERSION);
  });
});
