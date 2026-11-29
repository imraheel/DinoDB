import type { AuthMechanism, ConnectionConfig } from './types';

const AUTH_MECHANISMS: readonly AuthMechanism[] = [
  '',
  'DEFAULT',
  'MONGODB-X509',
  'MONGODB-AWS',
  'GSSAPI',
  'PLAIN'
];

/**
 * A hostname, IPv4 address or bracketed IPv6 address. Anything that could
 * change the URI structure (`@`, `/`, `?`, `#`, `,`, `:` outside brackets,
 * whitespace) is rejected.
 */
const HOST_PATTERN = /^(?:[A-Za-z0-9_](?:[A-Za-z0-9_.-]*[A-Za-z0-9_])?|\[[0-9A-Fa-f:.]+\])$/;

/** Characters MongoDB does not allow in database names (any platform). */
const INVALID_DATABASE_CHARS = /[/\\. "$*<>:|?\0]/;

function assertUriParts(cfg: UriSource): void {
  if (!HOST_PATTERN.test(cfg.host)) {
    throw new Error('Host must be a hostname or IP address (put a port in the Port field)');
  }
  if (cfg.defaultDatabase && INVALID_DATABASE_CHARS.test(cfg.defaultDatabase)) {
    throw new Error('Default database name contains characters MongoDB does not allow');
  }
  if (!AUTH_MECHANISMS.includes(cfg.authMechanism)) {
    throw new Error(`Unsupported auth mechanism: ${String(cfg.authMechanism)}`);
  }
}

export type UriSource = Pick<
  ConnectionConfig,
  | 'host'
  | 'port'
  | 'defaultDatabase'
  | 'username'
  | 'password'
  | 'authMechanism'
  | 'authSource'
  | 'authMechanismProperties'
  | 'extraOptions'
>;

export function isJsonObject(text: string): boolean {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  } catch {
    return false;
  }
}

export function buildMongoUri(cfg: UriSource): string {
  assertUriParts(cfg);
  const auth = cfg.username
    ? `${encodeURIComponent(cfg.username)}${cfg.password ? `:${encodeURIComponent(cfg.password)}` : ''}@`
    : '';
  const params: string[] = [];

  if (cfg.username) {
    if (cfg.authSource) params.push(`authSource=${encodeURIComponent(cfg.authSource)}`);
    if (cfg.authMechanism && cfg.authMechanism !== 'DEFAULT')
      params.push(`authMechanism=${encodeURIComponent(cfg.authMechanism)}`);
    const props = cfg.authMechanismProperties.trim();
    if (props) {
      if (!isJsonObject(props)) throw new Error('authMechanismProperties must be a JSON object');
      const pairs = Object.entries(JSON.parse(props) as Record<string, unknown>).map(([k, v]) => {
        // The URI form is KEY:VALUE,KEY:VALUE, so either character would add
        // or truncate properties.
        if (/[,:]/.test(k) || /[,:]/.test(String(v))) {
          throw new Error(`authMechanismProperties "${k}" cannot contain "," or ":"`);
        }
        return `${k}:${String(v)}`;
      });
      params.push(`authMechanismProperties=${encodeURIComponent(pairs.join(','))}`);
    }
  }

  const extra = cfg.extraOptions.trim();
  if (extra) {
    if (!isJsonObject(extra)) throw new Error('extraOptions must be a JSON object');
    for (const [k, v] of Object.entries(JSON.parse(extra) as Record<string, unknown>)) {
      if (!/^[A-Za-z][A-Za-z0-9]*$/.test(k)) throw new Error(`Invalid extra option name: ${k}`);
      params.push(`${k}=${encodeURIComponent(String(v))}`);
    }
  }

  const path = cfg.defaultDatabase ? `/${encodeURIComponent(cfg.defaultDatabase)}` : '/';
  const query = params.length ? `?${params.join('&')}` : '';
  return `mongodb://${auth}${cfg.host}:${cfg.port}${path}${query}`;
}
