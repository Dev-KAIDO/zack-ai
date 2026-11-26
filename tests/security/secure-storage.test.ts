import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => false,
    encryptString: () => Buffer.from(''),
    decryptString: () => '',
  },
}));

vi.mock('electron-store', () => ({
  default: class MockStore {},
}));

vi.mock('electron-log', () => ({
  default: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

import {
  SecureStorage,
  type EncryptionProvider,
  type SecretKeyStore,
} from '../../src/main/providers/secure-storage';

function createMemoryStore(): SecretKeyStore {
  const map = new Map<string, string>();
  return {
    get: (k) => map.get(k),
    set: (k, v) => {
      map.set(k, v);
    },
    delete: (k) => {
      map.delete(k);
    },
    has: (k) => map.has(k),
  };
}

function createMockEncryption(available = true): EncryptionProvider {
  return {
    isEncryptionAvailable: () => available,
    encryptString: (plainText: string) => Buffer.from(`ENC:${plainText}`, 'utf8'),
    decryptString: (buf: Buffer) => {
      const text = buf.toString('utf8');
      if (!text.startsWith('ENC:')) throw new Error('Corrupt payload');
      return text.slice(4);
    },
  };
}

describe('SecureStorage', () => {
  it('encrypts secrets before storing and never stores plaintext', () => {
    const store = createMemoryStore();
    const storage = new SecureStorage({ store, encryption: createMockEncryption(true) });

    storage.storeSecret('gemini', 'AIzaTestSecretKey123');

    const rawStored = store.get('gemini');
    expect(rawStored).toBeDefined();
    expect(rawStored).not.toContain('AIzaTestSecretKey123');
    expect(storage.retrieveSecret('gemini')).toBe('AIzaTestSecretKey123');
  });

  it('refuses storing secrets when OS encryption is unavailable', () => {
    const store = createMemoryStore();
    const storage = new SecureStorage({ store, encryption: createMockEncryption(false) });

    expect(() => storage.storeSecret('gemini', 'AIzaSecret')).toThrow();
    expect(storage.hasSecret('gemini')).toBe(false);
  });

  it('returns null safely when stored data cannot be decrypted', () => {
    const store = createMemoryStore();
    store.set('gemini', Buffer.from('not-valid-cipher', 'utf8').toString('base64'));
    const storage = new SecureStorage({ store, encryption: createMockEncryption(true) });

    expect(storage.retrieveSecret('gemini')).toBeNull();
  });

  it('removes secrets cleanly', () => {
    const store = createMemoryStore();
    const storage = new SecureStorage({ store, encryption: createMockEncryption(true) });

    storage.storeSecret('gemini', 'secret-value');
    expect(storage.hasSecret('gemini')).toBe(true);
    storage.removeSecret('gemini');
    expect(storage.hasSecret('gemini')).toBe(false);
    expect(storage.retrieveSecret('gemini')).toBeNull();
  });
});
