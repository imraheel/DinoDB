import { randomUUID } from 'node:crypto';
import {
  isColorTag,
  type AuthMechanism,
  type ConnectionConfig,
  type ConnectionInput
} from '../../shared/types';
import type { DatabaseHandle } from './database';
import { canEncryptSecrets, decodeSecret, encodeSecret, isEncryptedSecret } from './secret-codec';

interface ConnectionRow {
  id: string;
  name: string;
  host: string;
  port: number;
  default_database: string;
  username: string;
  password: string;
  auth_mechanism: string;
  auth_source: string;
  auth_mechanism_properties: string;
  extra_options: string;
  created_at: number;
  updated_at: number;
  last_connected_at: number | null;
  color: string;
  srv: number;
  tls: number;
  tls_allow_invalid_certificates: number;
}

function toConnection(row: ConnectionRow): ConnectionConfig {
  return {
    id: row.id,
    name: row.name,
    host: row.host,
    port: row.port,
    defaultDatabase: row.default_database,
    username: row.username,
    password: decodeSecret(row.password),
    authMechanism: row.auth_mechanism as AuthMechanism,
    authSource: row.auth_source,
    authMechanismProperties: decodeSecret(row.auth_mechanism_properties),
    extraOptions: decodeSecret(row.extra_options),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastConnectedAt: row.last_connected_at,
    srv: row.srv === 1,
    tls: row.tls === 1,
    tlsAllowInvalidCertificates: row.tls_allow_invalid_certificates === 1,
    ...(isColorTag(row.color) ? { color: row.color } : {})
  };
}

export function listConnections(db: DatabaseHandle): ConnectionConfig[] {
  const rows = db
    .prepare<[], ConnectionRow>('SELECT * FROM connections ORDER BY name COLLATE NOCASE')
    .all();
  return rows.map(toConnection);
}

export function getConnection(db: DatabaseHandle, id: string): ConnectionConfig | null {
  const row = db.prepare<[string], ConnectionRow>('SELECT * FROM connections WHERE id = ?').get(id);
  return row === undefined ? null : toConnection(row);
}

/** The connection as sent to the renderer: never includes the saved password. */
export function toPublicConnection(connection: ConnectionConfig): ConnectionConfig {
  return { ...connection, password: '', hasPassword: connection.password !== '' };
}

/**
 * Applies `passwordFrom`: an empty password with `passwordFrom` set means
 * "use the password saved for that connection". Returns an input without
 * `passwordFrom`.
 */
export function resolveConnectionInput(
  db: DatabaseHandle,
  input: ConnectionInput
): ConnectionInput {
  const { passwordFrom, ...rest } = input;
  if (rest.password !== '' || passwordFrom === undefined || passwordFrom === '') return rest;
  const source = getConnection(db, passwordFrom);
  return { ...rest, password: source?.password ?? '' };
}

/** Encrypts any connection secrets still stored as plain text. */
export function migrateConnectionSecrets(db: DatabaseHandle): number {
  if (!canEncryptSecrets()) return 0;
  const rows = db
    .prepare<
      [],
      Pick<ConnectionRow, 'id' | 'password' | 'auth_mechanism_properties' | 'extra_options'>
    >('SELECT id, password, auth_mechanism_properties, extra_options FROM connections')
    .all();
  const update = db.prepare(
    'UPDATE connections SET password = ?, auth_mechanism_properties = ?, extra_options = ? WHERE id = ?'
  );
  const reencode = (value: string) => (isEncryptedSecret(value) ? value : encodeSecret(value));
  let migrated = 0;
  const run = db.transaction(() => {
    for (const row of rows) {
      const next = [row.password, row.auth_mechanism_properties, row.extra_options].map(reencode);
      if (
        next[0] === row.password &&
        next[1] === row.auth_mechanism_properties &&
        next[2] === row.extra_options
      ) {
        continue;
      }
      update.run(next[0], next[1], next[2], row.id);
      migrated += 1;
    }
  });
  run();
  return migrated;
}

export function saveConnection(db: DatabaseHandle, rawInput: ConnectionInput): ConnectionConfig {
  const input = resolveConnectionInput(db, rawInput);
  const now = Date.now();
  const password = encodeSecret(input.password);
  const authMechanismProperties = encodeSecret(input.authMechanismProperties);
  const extraOptions = encodeSecret(input.extraOptions);
  const color = isColorTag(input.color) ? input.color : '';
  const srv = input.srv === true ? 1 : 0;
  const tls = input.tls === true ? 1 : 0;
  const tlsAllowInvalidCertificates = input.tlsAllowInvalidCertificates === true ? 1 : 0;
  let id = input.id;
  if (id === undefined || id === '') {
    id = randomUUID();
    db.prepare(
      'INSERT INTO connections (id, name, host, port, default_database, username, password, auth_mechanism, auth_source, auth_mechanism_properties, extra_options, color, srv, tls, tls_allow_invalid_certificates, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      id,
      input.name,
      input.host,
      input.port,
      input.defaultDatabase,
      input.username,
      password,
      input.authMechanism,
      input.authSource,
      authMechanismProperties,
      extraOptions,
      color,
      srv,
      tls,
      tlsAllowInvalidCertificates,
      now,
      now
    );
  } else {
    const result = db
      .prepare(
        'UPDATE connections SET name = ?, host = ?, port = ?, default_database = ?, username = ?, password = ?, auth_mechanism = ?, auth_source = ?, auth_mechanism_properties = ?, extra_options = ?, color = ?, srv = ?, tls = ?, tls_allow_invalid_certificates = ?, updated_at = ? WHERE id = ?'
      )
      .run(
        input.name,
        input.host,
        input.port,
        input.defaultDatabase,
        input.username,
        password,
        input.authMechanism,
        input.authSource,
        authMechanismProperties,
        extraOptions,
        color,
        srv,
        tls,
        tlsAllowInvalidCertificates,
        now,
        id
      );
    if (result.changes === 0) throw new Error(`Connection not found: ${id}`);
  }
  const saved = getConnection(db, id);
  if (saved === null) throw new Error(`Connection not found: ${id}`);
  return saved;
}

export function deleteConnection(db: DatabaseHandle, id: string): void {
  db.prepare('DELETE FROM connections WHERE id = ?').run(id);
}

export function touchLastConnected(db: DatabaseHandle, id: string): void {
  db.prepare('UPDATE connections SET last_connected_at = ? WHERE id = ?').run(Date.now(), id);
}
