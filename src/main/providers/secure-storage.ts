/**
 * Secure Storage — OS-level encryption wrapper for provider API keys.
 *
 * Uses Electron `safeStorage` (DPAPI on Windows) backed by `electron-store`
 * in a dedicated secrets store. Keys remain strictly inside the Main Process.
 *
 * @module main/providers/secure-storage
 */

import { safeStorage } from 'electron';
import Store from 'electron-store';
import log from 'electron-log';

export interface SecretKeyStore {
  get(key: string): string | undefined;
  set(key: string, value: string): void;
  delete(key: string): void;
  has(key: string): boolean;
}

export interface EncryptionProvider {
  isEncryptionAvailable(): boolean;
  encryptString(plainText: string): Buffer;
  decryptString(encrypted: Buffer): string;
}

interface SecretStoreSchema {
  secrets: Record<string, string>;
}

/**
 * Default adapter wrapping `electron-store` under a `secrets` record.
 */
function createDefaultStore(): SecretKeyStore {
  const store = new Store<SecretStoreSchema>({
    name: 'zack-secrets',
    defaults: { secrets: {} },
  });

  return {
    get: (key: string) => store.get(`secrets.${key}`) as string | undefined,
    set: (key: string, value: string) => store.set(`secrets.${key}`, value),
    delete: (key: string) => store.delete(`secrets.${key}` as keyof SecretStoreSchema),
    has: (key: string) => store.has(`secrets.${key}`),
  };
}

/**
 * Encrypts and stores API keys in the Main Process using Electron `safeStorage`.
 */
export class SecureStorage {
  private readonly store: SecretKeyStore;
  private readonly cryptoBackend: EncryptionProvider;

  constructor(deps?: { store?: SecretKeyStore; encryption?: EncryptionProvider }) {
    this.store = deps?.store ?? createDefaultStore();
    this.cryptoBackend = deps?.encryption ?? safeStorage;
  }

  /**
   * Check whether OS-level encryption is available.
   */
  isAvailable(): boolean {
    try {
      return this.cryptoBackend.isEncryptionAvailable();
    } catch {
      return false;
    }
  }

  /**
   * Encrypt and persist a secret string.
   * Throws if OS encryption is unavailable — never stores plaintext keys silently.
   */
  storeSecret(key: string, value: string): void {
    const cleanKey = key.trim();
    const cleanVal = value.trim();
    if (!cleanKey || !cleanVal) {
      throw new Error('Secret key and value must be non-empty');
    }

    if (!this.isAvailable()) {
      log.error('[SecureStorage] OS encryption (safeStorage) is unavailable; refusing insecure key storage');
      throw new Error('OS-level encryption (safeStorage) is unavailable on this system');
    }

    const encrypted = this.cryptoBackend.encryptString(cleanVal);
    this.store.set(cleanKey, encrypted.toString('base64'));
  }

  /**
   * Retrieve and decrypt a stored secret string, or `null` if missing/corrupt.
   */
  retrieveSecret(key: string): string | null {
    const cleanKey = key.trim();
    if (!cleanKey || !this.store.has(cleanKey)) {
      return null;
    }

    const encoded = this.store.get(cleanKey);
    if (!encoded) return null;

    if (!this.isAvailable()) {
      log.warn('[SecureStorage] Cannot decrypt secret while safeStorage is unavailable');
      return null;
    }

    try {
      const buffer = Buffer.from(encoded, 'base64');
      return this.cryptoBackend.decryptString(buffer);
    } catch (err) {
      log.error(`[SecureStorage] Failed to decrypt key "${cleanKey}"`, err);
      return null;
    }
  }

  /**
   * Remove a stored secret.
   */
  removeSecret(key: string): void {
    const cleanKey = key.trim();
    if (!cleanKey) return;
    this.store.delete(cleanKey);
  }

  /**
   * Check whether a key exists in the secret store.
   */
  hasSecret(key: string): boolean {
    const cleanKey = key.trim();
    if (!cleanKey) return false;
    return this.store.has(cleanKey);
  }
}
