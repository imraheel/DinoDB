import { describe, expect, it } from 'vitest';
import { buildMongoUri, isJsonObject, parseMongoUri } from './mongo-uri';
import type { UriSource } from './mongo-uri';

const base: UriSource = {
  host: 'localhost',
  port: 27017,
  defaultDatabase: '',
  username: '',
  password: '',
  authMechanism: '',
  authSource: '',
  authMechanismProperties: '',
  extraOptions: ''
};

describe('isJsonObject', () => {
  it('returns true for plain objects', () => {
    expect(isJsonObject('{"a":1}')).toBe(true);
    expect(isJsonObject('{}')).toBe(true);
  });

  it('returns false for arrays, primitives, and invalid JSON', () => {
    expect(isJsonObject('[1,2]')).toBe(false);
    expect(isJsonObject('1')).toBe(false);
    expect(isJsonObject('null')).toBe(false);
    expect(isJsonObject('true')).toBe(false);
    expect(isJsonObject('"str"')).toBe(false);
    expect(isJsonObject('{oops')).toBe(false);
  });
});

describe('buildMongoUri', () => {
  it('builds a plain local URI', () => {
    expect(buildMongoUri(base)).toBe('mongodb://localhost:27017/');
  });

  it('includes the default database path', () => {
    expect(buildMongoUri({ ...base, defaultDatabase: 'mydb' })).toBe(
      'mongodb://localhost:27017/mydb'
    );
  });

  it('encodes credentials and includes authSource', () => {
    const uri = buildMongoUri({
      ...base,
      username: 'p@ss/w:rd',
      password: 's3cr:t',
      authSource: 'admin'
    });
    expect(uri).toBe('mongodb://p%40ss%2Fw%3Ard:s3cr%3At@localhost:27017/?authSource=admin');
  });

  it('adds authMechanism only when non-default', () => {
    const withDefault = buildMongoUri({
      ...base,
      username: 'u',
      authMechanism: 'DEFAULT',
      authSource: 'admin'
    });
    expect(withDefault).toBe('mongodb://u@localhost:27017/?authSource=admin');

    const x509 = buildMongoUri({
      ...base,
      username: 'u',
      authMechanism: 'MONGODB-X509',
      authSource: '$external'
    });
    expect(x509).toBe(
      'mongodb://u@localhost:27017/?authSource=%24external&authMechanism=MONGODB-X509'
    );
  });

  it('encodes authMechanismProperties JSON pairs', () => {
    const uri = buildMongoUri({
      ...base,
      username: 'u',
      authMechanism: 'GSSAPI',
      authMechanismProperties: '{"SERVICE_NAME":"mongodb"}'
    });
    expect(uri).toContain('authMechanismProperties=SERVICE_NAME%3Amongodb');
  });

  it('merges extraOptions as encoded query params', () => {
    const uri = buildMongoUri({ ...base, extraOptions: '{"replicaSet":"rs0","ssl":true}' });
    expect(uri).toBe('mongodb://localhost:27017/?replicaSet=rs0&ssl=true');
  });

  it('throws on non-JSON or array extraOptions', () => {
    expect(() => buildMongoUri({ ...base, extraOptions: 'not-json' })).toThrow(
      'extraOptions must be a JSON object'
    );
    expect(() => buildMongoUri({ ...base, extraOptions: '[1]' })).toThrow(
      'extraOptions must be a JSON object'
    );
  });

  it('throws on invalid extra option names', () => {
    expect(() => buildMongoUri({ ...base, extraOptions: '{"bad-name":"x"}' })).toThrow(
      'Invalid extra option name: bad-name'
    );
  });

  it('throws on non-JSON authMechanismProperties', () => {
    expect(() =>
      buildMongoUri({ ...base, username: 'u', authMechanismProperties: 'oops' })
    ).toThrow('authMechanismProperties must be a JSON object');
  });

  it('accepts hostnames, IPv4 and bracketed IPv6 hosts', () => {
    expect(buildMongoUri({ ...base, host: 'db-1.example.com' })).toBe(
      'mongodb://db-1.example.com:27017/'
    );
    expect(buildMongoUri({ ...base, host: '10.0.0.5' })).toBe('mongodb://10.0.0.5:27017/');
    expect(buildMongoUri({ ...base, host: '[::1]' })).toBe('mongodb://[::1]:27017/');
  });

  it('rejects hosts that would change the URI structure', () => {
    for (const host of [
      'evil.com/admin?tls=false#',
      'user@evil.com',
      'a.com,b.com',
      'localhost:27018',
      'local host',
      '',
      'host?x=1'
    ]) {
      expect(() => buildMongoUri({ ...base, host }), host).toThrow(/Host must be/);
    }
  });

  it('rejects database names that would inject URI options', () => {
    expect(() => buildMongoUri({ ...base, defaultDatabase: 'x?tls=false' })).toThrow(
      /Default database name/
    );
    expect(() => buildMongoUri({ ...base, defaultDatabase: 'a/b' })).toThrow(
      /Default database name/
    );
  });

  it('rejects auth mechanisms outside the supported list', () => {
    expect(() =>
      buildMongoUri({
        ...base,
        username: 'u',
        authMechanism: 'PLAIN&tlsInsecure=true' as UriSource['authMechanism']
      })
    ).toThrow(/Unsupported auth mechanism/);
  });

  it('rejects auth mechanism properties containing separators', () => {
    expect(() =>
      buildMongoUri({
        ...base,
        username: 'u',
        authMechanismProperties: '{"SERVICE_NAME":"a,CANONICALIZE_HOST_NAME:true"}'
      })
    ).toThrow(/cannot contain/);
    expect(() =>
      buildMongoUri({ ...base, username: 'u', authMechanismProperties: '{"A:B":"c"}' })
    ).toThrow(/cannot contain/);
  });
});

describe('buildMongoUri with SRV and TLS', () => {
  it('builds a mongodb+srv URI without a port', () => {
    expect(buildMongoUri({ ...base, host: 'cluster0.abcde.mongodb.net', srv: true })).toBe(
      'mongodb+srv://cluster0.abcde.mongodb.net/'
    );
  });

  it('adds tls=true only for non-SRV connections', () => {
    expect(buildMongoUri({ ...base, tls: true })).toBe('mongodb://localhost:27017/?tls=true');
    expect(buildMongoUri({ ...base, host: 'c.example.net', srv: true, tls: true })).toBe(
      'mongodb+srv://c.example.net/'
    );
  });

  it('adds tlsAllowInvalidCertificates only when TLS is on', () => {
    expect(buildMongoUri({ ...base, tlsAllowInvalidCertificates: true })).toBe(
      'mongodb://localhost:27017/'
    );
    expect(buildMongoUri({ ...base, tls: true, tlsAllowInvalidCertificates: true })).toBe(
      'mongodb://localhost:27017/?tls=true&tlsAllowInvalidCertificates=true'
    );
    expect(
      buildMongoUri({
        ...base,
        host: 'c.example.net',
        srv: true,
        tlsAllowInvalidCertificates: true
      })
    ).toBe('mongodb+srv://c.example.net/?tlsAllowInvalidCertificates=true');
  });
});

describe('parseMongoUri', () => {
  it('parses a plain URI with defaults', () => {
    expect(parseMongoUri('mongodb://localhost')).toEqual({
      host: 'localhost',
      port: 27017,
      defaultDatabase: '',
      username: '',
      password: '',
      authMechanism: '',
      authSource: '',
      authMechanismProperties: '',
      extraOptions: '',
      srv: false,
      tls: false,
      tlsAllowInvalidCertificates: false
    });
  });

  it('parses an Atlas SRV string with credentials and options', () => {
    const parsed = parseMongoUri(
      'mongodb+srv://app%40user:p%40ss%3Aw0rd@cluster0.abcde.mongodb.net/shop?retryWrites=true&w=majority&appName=Cluster0'
    );
    expect(parsed).toMatchObject({
      host: 'cluster0.abcde.mongodb.net',
      srv: true,
      tls: true,
      username: 'app@user',
      password: 'p@ss:w0rd',
      authMechanism: 'DEFAULT',
      defaultDatabase: 'shop'
    });
    expect(JSON.parse(parsed.extraOptions)).toEqual({
      retryWrites: 'true',
      w: 'majority',
      appName: 'Cluster0'
    });
  });

  it('maps auth and TLS options to their fields', () => {
    const parsed = parseMongoUri(
      'mongodb://u:p@db.example.com:27018/?authSource=admin&authMechanism=scram-sha-256&ssl=true&tlsInsecure=true&authMechanismProperties=SERVICE_NAME:mongodb,CANONICALIZE_HOST_NAME:true'
    );
    expect(parsed).toMatchObject({
      host: 'db.example.com',
      port: 27018,
      authSource: 'admin',
      tls: true,
      tlsAllowInvalidCertificates: true
    });
    expect(JSON.parse(parsed.authMechanismProperties)).toEqual({
      SERVICE_NAME: 'mongodb',
      CANONICALIZE_HOST_NAME: 'true'
    });
  });

  it('parses IPv6 hosts', () => {
    expect(parseMongoUri('mongodb://[::1]:27019')).toMatchObject({ host: '[::1]', port: 27019 });
    expect(parseMongoUri('mongodb://[::1]/')).toMatchObject({ host: '[::1]', port: 27017 });
  });

  it('round-trips through buildMongoUri', () => {
    const uri = 'mongodb+srv://c.example.net/app?tlsAllowInvalidCertificates=true';
    expect(buildMongoUri(parseMongoUri(uri))).toBe(uri);
  });

  it('rejects unsupported or malformed strings', () => {
    expect(() => parseMongoUri('postgres://x')).toThrow(/must start with/);
    expect(() => parseMongoUri('mongodb://a:27017,b:27017/')).toThrow(/several hosts/);
    expect(() => parseMongoUri('mongodb+srv://c.example.net:27017/')).toThrow(/cannot have a port/);
    expect(() => parseMongoUri('mongodb://bad host/')).toThrow(/host/);
    expect(() => parseMongoUri('mongodb://h:99999/')).toThrow(/port/);
    expect(() => parseMongoUri('mongodb://u@h/?authMechanism=MAGIC')).toThrow(/auth mechanism/);
  });
});
