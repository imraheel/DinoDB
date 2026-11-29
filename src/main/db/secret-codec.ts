/*
 * Encryption for connection secrets stored in SQLite (password, auth mechanism
 * properties, extra URI options).
 *
 * Values are encrypted with Electron `safeStorage` (Keychain on macOS, DPAPI
 * on Windows, the Secret Service/kwallet on Linux) and stored as
 * `enc:v1:<base64>`. Values without the prefix are legacy plain text; they
 * still load and are re-encrypted by `migrateConnectionSecrets`.
 *
 * The storage backend is injected with `configureSecretStorage` once the app
 * is ready. Until then (and in unit tests) values pass through unchanged.
 */

export interface SecretStorage {
  isEncryptionAvailable(): boolean;
  encryptString(plainText: string): Buffer;
  decryptString(encrypted: Buffer): string;
}

const PREFIX = 'enc:v1:';

let storage: SecretStorage | null = null;

export function configureSecretStorage(next: SecretStorage | null): void {
  storage = next;
}

export function isEncryptedSecret(stored: string): boolean {
  return stored.startsWith(PREFIX);
}

export function canEncryptSecrets(): boolean {
  return storage !== null && storage.isEncryptionAvailable();
}

/** Encrypts a secret for storage. Empty strings stay empty. */
export function encodeSecret(plainText: string): string {
  if (plainText === '' || !canEncryptSecrets() || storage === null) return plainText;
  return PREFIX + storage.encryptString(plainText).toString('base64');
}

/**
 * Decrypts a stored secret. Legacy plain-text values are returned as is. If an
 * encrypted value cannot be decrypted (for example the OS keychain entry was
 * reset), an empty string is returned so the user can re-enter the secret
 * instead of the whole connection list failing to load.
 */
export function decodeSecret(stored: string): string {
  if (!isEncryptedSecret(stored)) return stored;
  if (storage === null || !storage.isEncryptionAvailable()) {
    console.warn(
      'DinoDB: a saved connection secret cannot be decrypted (secure storage unavailable)'
    );
    return '';
  }
  try {
    return storage.decryptString(Buffer.from(stored.slice(PREFIX.length), 'base64'));
  } catch (error) {
    console.warn('DinoDB: failed to decrypt a saved connection secret', error);
    return '';
  }
}
