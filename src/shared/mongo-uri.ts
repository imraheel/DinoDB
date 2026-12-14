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
  | 'srv'
  | 'tls'
  | 'tlsAllowInvalidCertificates'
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

  // SRV connections turn TLS on by default; only non-SRV ones need tls=true.
  if (cfg.tls && !cfg.srv) params.push('tls=true');
  if (cfg.tlsAllowInvalidCertificates && (cfg.tls || cfg.srv)) {
    params.push('tlsAllowInvalidCertificates=true');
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
  if (cfg.srv) return `mongodb+srv://${auth}${cfg.host}${path}${query}`;
  return `mongodb://${auth}${cfg.host}:${cfg.port}${path}${query}`;
}

/** The connection fields a pasted connection string can fill in. */
export type ParsedMongoUri = Pick<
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
> & { srv: boolean; tls: boolean; tlsAllowInvalidCertificates: boolean };

function decodePart(value: string, what: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    throw new Error(`The ${what} in the connection string is not valid URL encoding`);
  }
}

function isTrue(value: string): boolean {
  return value.toLowerCase() === 'true';
}

/**
 * Parses a `mongodb://` or `mongodb+srv://` connection string into
 * connection dialog fields. Only single-host strings are supported; options
 * without a dedicated field go to `extraOptions`.
 */
export function parseMongoUri(input: string): ParsedMongoUri {
  const text = input.trim();
  const match = /^(mongodb(?:\+srv)?):\/\/([^/?#]*)(?:\/([^?#]*))?(?:\?([^#]*))?$/.exec(text);
  if (match === null) {
    throw new Error('Connection string must start with mongodb:// or mongodb+srv://');
  }
  const [, scheme, authority, rawPath = '', rawQuery = ''] = match;
  const srv = scheme === 'mongodb+srv';

  const at = authority.lastIndexOf('@');
  const credentials = at >= 0 ? authority.slice(0, at) : '';
  const hostPart = at >= 0 ? authority.slice(at + 1) : authority;
  if (hostPart.includes(',')) {
    throw new Error(
      'Connection strings with several hosts are not supported yet; use one host of the replica set'
    );
  }
  let username = '';
  let password = '';
  if (credentials) {
    const colon = credentials.indexOf(':');
    username = decodePart(colon >= 0 ? credentials.slice(0, colon) : credentials, 'username');
    password = colon >= 0 ? decodePart(credentials.slice(colon + 1), 'password') : '';
  }

  // A bracketed IPv6 address contains colons, so only a ":port" after "]" counts.
  const hostMatch = /^(\[[^\]]*\]|[^:]*)(?::(\d*))?$/.exec(hostPart);
  if (hostMatch === null || !HOST_PATTERN.test(hostMatch[1])) {
    throw new Error('The host in the connection string is not valid');
  }
  const host = hostMatch[1];
  const port = hostMatch[2] ? Number(hostMatch[2]) : 27017;
  if (srv && hostMatch[2] !== undefined) {
    throw new Error('mongodb+srv:// connection strings cannot have a port');
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('The port in the connection string must be between 1 and 65535');
  }

  const result: ParsedMongoUri = {
    host,
    port,
    defaultDatabase: decodePart(rawPath, 'database name'),
    username,
    password,
    authMechanism: '',
    authSource: '',
    authMechanismProperties: '',
    extraOptions: '',
    srv,
    tls: srv,
    tlsAllowInvalidCertificates: false
  };

  const extra: Record<string, string> = {};
  for (const pair of rawQuery.split('&')) {
    if (!pair) continue;
    const eq = pair.indexOf('=');
    const key = decodePart(eq >= 0 ? pair.slice(0, eq) : pair, 'option name');
    const value = decodePart(
      (eq >= 0 ? pair.slice(eq + 1) : '').replace(/\+/g, ' '),
      `${key} option`
    );
    switch (key.toLowerCase()) {
      case 'authsource':
        result.authSource = value;
        break;
      case 'authmechanism': {
        // DEFAULT negotiates SCRAM-SHA-256 or SCRAM-SHA-1 with the server.
        const mechanism = /^SCRAM-SHA-(1|256)$/i.test(value) ? 'DEFAULT' : value.toUpperCase();
        const known = AUTH_MECHANISMS.find((m) => m === mechanism);
        if (known === undefined) {
          throw new Error(`Unsupported auth mechanism in connection string: ${value}`);
        }
        result.authMechanism = known;
        break;
      }
      case 'authmechanismproperties': {
        const props: Record<string, string> = {};
        for (const item of value.split(',')) {
          const colon = item.indexOf(':');
          if (colon > 0) props[item.slice(0, colon)] = item.slice(colon + 1);
        }
        result.authMechanismProperties = Object.keys(props).length ? JSON.stringify(props) : '';
        break;
      }
      case 'tls':
      case 'ssl':
        result.tls = isTrue(value);
        break;
      case 'tlsallowinvalidcertificates':
      case 'tlsinsecure':
        result.tlsAllowInvalidCertificates = isTrue(value);
        break;
      default:
        extra[key] = value;
    }
  }
  if (result.username && !result.authMechanism) result.authMechanism = 'DEFAULT';
  if (Object.keys(extra).length) result.extraOptions = JSON.stringify(extra);
  return result;
}

/** The address shown for a connection: `host:port`, or the SRV host name. */
export function connectionAddress(
  connection: Pick<ConnectionConfig, 'host' | 'port' | 'srv'>
): string {
  return connection.srv ? `${connection.host} (SRV)` : `${connection.host}:${connection.port}`;
}
