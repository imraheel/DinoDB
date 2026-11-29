import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { restrictPermissions } from './database';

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
