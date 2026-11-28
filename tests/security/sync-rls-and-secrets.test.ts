import fs from 'fs';
import path from 'path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('electron-log', () => ({
  default: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

vi.mock('electron', () => ({
  safeStorage: { isEncryptionAvailable: () => true },
}));

vi.mock('electron-store', () => ({
  default: class MockStore {},
}));

import { SecureStorage, type SecretKeyStore } from '../../src/main/providers/secure-storage';
import { assertNotServiceRoleJwt } from '../../src/main/sync/conflict-resolver';
import { CloudSyncService, type SyncStoreBackend } from '../../src/main/sync/sync-engine';

function makeFakeJwt(payloadObj: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  return `${header}.${payload}.sig`;
}

function makeSecureStorage(): { secrets: SecureStorage; rawStore: Map<string, string> } {
  const rawStore = new Map<string, string>();
  const store: SecretKeyStore = {
    get: (k) => rawStore.get(k),
    set: (k, v) => void rawStore.set(k, v),
    delete: (k) => void rawStore.delete(k),
    has: (k) => rawStore.has(k),
  };
  const secrets = new SecureStorage({
    store,
    encryption: {
      isEncryptionAvailable: () => true,
      encryptString: (plain) => Buffer.from(`ENC(${plain})`, 'utf8'),
      decryptString: (buf) => buf.toString('utf8').replace(/^ENC\(([\s\S]*)\)$/, '$1'),
    },
  });
  return { secrets, rawStore };
}

describe('Phase 9 Security: Supabase RLS SQL, service_role blocking & secret isolation', () => {
  it('blocks service_role keys while accepting anon keys cleanly', () => {
    const serviceRoleJwt = makeFakeJwt({ role: 'service_role', iss: 'supabase' });
    const anonJwt = makeFakeJwt({ role: 'anon', iss: 'supabase' });

    expect(() => assertNotServiceRoleJwt(serviceRoleJwt)).toThrow(/service_role/);
    expect(() => assertNotServiceRoleJwt(anonJwt)).not.toThrow();

    const { secrets } = makeSecureStorage();
    const rawSyncStore = new Map<string, unknown>();
    const backend: SyncStoreBackend = {
      get: (k) => rawSyncStore.get(k),
      set: (k, v) => void rawSyncStore.set(k, v),
    };
    const sync = new CloudSyncService({ secrets, backend });

    expect(() =>
      sync.configure({
        supabaseUrl: 'https://demo.supabase.co',
        anonKey: serviceRoleJwt,
        enabled: true,
      })
    ).toThrow(/service_role/);

    sync.configure({
      supabaseUrl: 'https://demo.supabase.co',
      anonKey: anonJwt,
      enabled: true,
    });

    // Verify anon key was NOT written into unencrypted sync store
    const serializedSyncState = JSON.stringify(Array.from(rawSyncStore.entries()));
    expect(serializedSyncState).not.toContain(anonJwt);
  });

  it('never enqueues local-only memories into the cloud sync queue', () => {
    const { secrets } = makeSecureStorage();
    const rawSyncStore = new Map<string, unknown>();
    const sync = new CloudSyncService({
      secrets,
      backend: {
        get: (k) => rawSyncStore.get(k),
        set: (k, v) => void rawSyncStore.set(k, v),
      },
    });

    sync.enqueueMutation({
      entityType: 'memory',
      entityId: 'local-only-mem',
      operation: 'upsert',
      payload: { id: 'local-only-mem', title: 'Private', content: 'Local only', syncScope: 'local' },
    });
    expect(sync.getStatus().pendingCount).toBe(0);

    sync.enqueueMutation({
      entityType: 'memory',
      entityId: 'cloud-mem',
      operation: 'upsert',
      payload: {
        id: 'cloud-mem',
        title: 'Shared Project Fact',
        content: 'Vite build target',
        syncScope: 'cloud_eligible',
      },
    });
    expect(sync.getStatus().pendingCount).toBe(1);
  });

  it('defines strict RLS policies and conversation ownership consistency in SQL migration', () => {
    const sqlPath = path.resolve(
      __dirname,
      '../../supabase/migrations/0001_initial_sync_schema.sql'
    );
    const sql = fs.readFileSync(sqlPath, 'utf8');

    expect(sql).toContain('alter table public.zack_conversations enable row level security;');
    expect(sql).toContain('alter table public.zack_messages enable row level security;');
    expect(sql).toContain('alter table public.zack_memories enable row level security;');
    expect(sql).toContain('auth.uid() = user_id');
    // Messages must verify ownership of parent conversation
    expect(sql).toMatch(/c\.id\s*=\s*conversation_id\s+and\s+c\.user_id\s*=\s*auth\.uid\(\)/i);
    // Cloud memories must enforce cloud_eligible scope
    expect(sql).toContain("sync_scope = 'cloud_eligible'");
  });
});
