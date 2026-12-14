import { afterEach, describe, expect, it } from 'vitest';
import Database from 'better-sqlite3';
import type { ConnectionInput } from '../../shared/types';
import {
  deleteConnection,
  getConnection,
  listConnections,
  migrateConnectionSecrets,
  resolveConnectionInput,
  saveConnection,
  toPublicConnection,
  touchLastConnected
} from './connections.repo';
import { configureSecretStorage, type SecretStorage } from './secret-codec';
import { runMigrations } from './database';
import type { DatabaseHandle } from './database';

function makeDb(): DatabaseHandle {
  const db = new Database(':memory:');
  runMigrations(db);
  return db;
}

function baseInput(): ConnectionInput {
  return {
    name: 'Local',
    host: '127.0.0.1',
    port: 27017,
    defaultDatabase: 'test',
    username: 'admin',
    password: 'secret',
    authMechanism: '',
    authSource: 'admin',
    authMechanismProperties: '',
    extraOptions: ''
  };
}

describe('connections.repo', () => {
  it('inserts a connection and reads it back', () => {
    const db = makeDb();
    const input = baseInput();
    const saved = saveConnection(db, input);
    expect(saved.id).toBeTruthy();
    expect(saved).toEqual({
      ...input,
      id: saved.id,
      srv: false,
      tls: false,
      tlsAllowInvalidCertificates: false,
      createdAt: expect.any(Number),
      updatedAt: expect.any(Number),
      lastConnectedAt: null
    });
    expect(getConnection(db, saved.id)).toEqual(saved);
  });

  it('saves and updates the SRV and TLS options', () => {
    const db = makeDb();
    const saved = saveConnection(db, {
      ...baseInput(),
      host: 'cluster0.example.net',
      srv: true,
      tls: true,
      tlsAllowInvalidCertificates: true
    });
    expect(getConnection(db, saved.id)).toMatchObject({
      srv: true,
      tls: true,
      tlsAllowInvalidCertificates: true
    });
    const updated = saveConnection(db, {
      ...saved,
      srv: false,
      tlsAllowInvalidCertificates: false
    });
    expect(updated).toMatchObject({ srv: false, tls: true, tlsAllowInvalidCertificates: false });
  });

  it('saves, updates and clears the connection color', () => {
    const db = makeDb();
    const saved = saveConnection(db, { ...baseInput(), color: 'red' });
    expect(saved.color).toBe('red');
    expect(getConnection(db, saved.id)?.color).toBe('red');
    const updated = saveConnection(db, { ...saved, color: 'green' });
    expect(updated.color).toBe('green');
    const { color: _color, ...withoutColor } = updated;
    const cleared = saveConnection(db, withoutColor);
    expect(cleared.color).toBeUndefined();
  });

  it('keeps empty authMechanism as empty string', () => {
    const db = makeDb();
    const saved = saveConnection(db, baseInput());
    expect(saved.authMechanism).toBe('');
    const updated = saveConnection(db, { ...saved, authMechanism: 'PLAIN' });
    expect(updated.authMechanism).toBe('PLAIN');
    const restored = saveConnection(db, { ...updated, authMechanism: '' });
    expect(restored.authMechanism).toBe('');
  });

  it('updates an existing connection and returns a fresh read', () => {
    const db = makeDb();
    const saved = saveConnection(db, baseInput());
    const updated = saveConnection(db, { ...saved, name: 'Prod', port: 27018 });
    expect(updated.id).toBe(saved.id);
    expect(updated.name).toBe('Prod');
    expect(updated.port).toBe(27018);
    expect(updated.createdAt).toBe(saved.createdAt);
    expect(getConnection(db, saved.id)?.name).toBe('Prod');
    expect(listConnections(db)).toHaveLength(1);
  });

  it('throws when updating a missing id', () => {
    const db = makeDb();
    expect(() => saveConnection(db, { ...baseInput(), id: 'missing-id' })).toThrow(
      /Connection not found/
    );
  });

  it('lists connections ordered by name case-insensitively', () => {
    const db = makeDb();
    saveConnection(db, { ...baseInput(), name: 'charlie' });
    saveConnection(db, { ...baseInput(), name: 'Alpha' });
    saveConnection(db, { ...baseInput(), name: 'bravo' });
    const names = listConnections(db).map((connection) => connection.name);
    expect(names).toEqual(['Alpha', 'bravo', 'charlie']);
  });

  it('deletes a connection', () => {
    const db = makeDb();
    const saved = saveConnection(db, baseInput());
    deleteConnection(db, saved.id);
    expect(getConnection(db, saved.id)).toBeNull();
    expect(listConnections(db)).toEqual([]);
    deleteConnection(db, saved.id);
  });

  it('returns null for an unknown connection', () => {
    const db = makeDb();
    expect(getConnection(db, 'nope')).toBeNull();
  });

  it('starts with null lastConnectedAt and records touch time', () => {
    const db = makeDb();
    const saved = saveConnection(db, baseInput());
    expect(saved.lastConnectedAt).toBeNull();
    const before = Date.now();
    touchLastConnected(db, saved.id);
    const after = Date.now();
    const touched = getConnection(db, saved.id);
    expect(touched?.lastConnectedAt).not.toBeNull();
    expect(touched!.lastConnectedAt!).toBeGreaterThanOrEqual(before);
    expect(touched!.lastConnectedAt!).toBeLessThanOrEqual(after);
  });
});

/** Reversible stand-in for Electron safeStorage. */
const fakeStorage: SecretStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (plain) => Buffer.from(`sealed:${plain}`, 'utf8'),
  decryptString: (sealed) => {
    const text = sealed.toString('utf8');
    if (!text.startsWith('sealed:')) throw new Error('bad ciphertext');
    return text.slice('sealed:'.length);
  }
};

function rawRow(db: DatabaseHandle, id: string) {
  return db
    .prepare<
      [string],
      { password: string; auth_mechanism_properties: string; extra_options: string }
    >('SELECT password, auth_mechanism_properties, extra_options FROM connections WHERE id = ?')
    .get(id);
}

describe('connection secrets', () => {
  afterEach(() => configureSecretStorage(null));

  it('encrypts secrets at rest and decrypts them on read', () => {
    configureSecretStorage(fakeStorage);
    const db = makeDb();
    const saved = saveConnection(db, {
      ...baseInput(),
      authMechanismProperties: '{"AWS_SESSION_TOKEN":"t"}',
      extraOptions: '{"tls":true}'
    });
    const row = rawRow(db, saved.id)!;
    expect(row.password.startsWith('enc:v1:')).toBe(true);
    expect(row.password).not.toContain('secret');
    expect(row.auth_mechanism_properties.startsWith('enc:v1:')).toBe(true);
    expect(row.extra_options.startsWith('enc:v1:')).toBe(true);
    expect(saved.password).toBe('secret');
    expect(getConnection(db, saved.id)?.authMechanismProperties).toBe('{"AWS_SESSION_TOKEN":"t"}');
    expect(listConnections(db)[0].extraOptions).toBe('{"tls":true}');
  });

  it('keeps empty secrets empty', () => {
    configureSecretStorage(fakeStorage);
    const db = makeDb();
    const saved = saveConnection(db, { ...baseInput(), password: '' });
    expect(rawRow(db, saved.id)!.password).toBe('');
    expect(saved.password).toBe('');
  });

  it('migrates legacy plain-text rows once encryption is available', () => {
    const db = makeDb();
    const saved = saveConnection(db, baseInput());
    expect(rawRow(db, saved.id)!.password).toBe('secret');
    configureSecretStorage(fakeStorage);
    expect(migrateConnectionSecrets(db)).toBe(1);
    expect(rawRow(db, saved.id)!.password.startsWith('enc:v1:')).toBe(true);
    expect(getConnection(db, saved.id)?.password).toBe('secret');
    expect(migrateConnectionSecrets(db)).toBe(0);
  });

  it('does not migrate when encryption is unavailable', () => {
    const db = makeDb();
    saveConnection(db, baseInput());
    configureSecretStorage({ ...fakeStorage, isEncryptionAvailable: () => false });
    expect(migrateConnectionSecrets(db)).toBe(0);
  });

  it('returns an empty secret when decryption fails instead of throwing', () => {
    configureSecretStorage(fakeStorage);
    const db = makeDb();
    const saved = saveConnection(db, baseInput());
    db.prepare('UPDATE connections SET password = ? WHERE id = ?').run('enc:v1:AAAA', saved.id);
    expect(getConnection(db, saved.id)?.password).toBe('');
  });

  it('removes the password from connections sent to the renderer', () => {
    const db = makeDb();
    const withPassword = toPublicConnection(saveConnection(db, baseInput()));
    expect(withPassword.password).toBe('');
    expect(withPassword.hasPassword).toBe(true);
    const without = toPublicConnection(saveConnection(db, { ...baseInput(), password: '' }));
    expect(without.hasPassword).toBe(false);
  });

  it('reuses a saved password via passwordFrom', () => {
    configureSecretStorage(fakeStorage);
    const db = makeDb();
    const original = saveConnection(db, baseInput());
    // Editing with an empty password field keeps the saved password.
    const edited = saveConnection(db, {
      ...baseInput(),
      id: original.id,
      name: 'Renamed',
      password: '',
      passwordFrom: original.id
    });
    expect(edited.password).toBe('secret');
    // Duplicating copies it.
    const copy = saveConnection(db, { ...baseInput(), password: '', passwordFrom: original.id });
    expect(copy.id).not.toBe(original.id);
    expect(copy.password).toBe('secret');
    // A typed password wins; an empty password without passwordFrom clears it.
    expect(
      saveConnection(db, {
        ...baseInput(),
        id: original.id,
        password: 'new',
        passwordFrom: original.id
      }).password
    ).toBe('new');
    expect(saveConnection(db, { ...baseInput(), id: original.id, password: '' }).password).toBe('');
    expect(resolveConnectionInput(db, { ...baseInput(), password: '' })).not.toHaveProperty(
      'passwordFrom'
    );
  });
});
