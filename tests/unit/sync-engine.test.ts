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

import { DEFAULT_ROUTING_POLICY } from '../../src/main/providers/router';
import { SecureStorage, type SecretKeyStore } from '../../src/main/providers/secure-storage';
import {
  buildConflictResolution,
  computeRecordChecksum,
  reconcileRecords,
} from '../../src/main/sync/conflict-resolver';
import {
  CloudSyncService,
  type CloudSyncTransport,
  type SyncStoreBackend,
} from '../../src/main/sync/sync-engine';
import type { SyncRecordSnapshot } from '../../src/shared/types';

function makeSecureStorage(): SecureStorage {
  const map = new Map<string, string>();
  const store: SecretKeyStore = {
    get: (k) => map.get(k),
    set: (k, v) => void map.set(k, v),
    delete: (k) => void map.delete(k),
    has: (k) => map.has(k),
  };
  return new SecureStorage({
    store,
    encryption: {
      isEncryptionAvailable: () => true,
      encryptString: (plain) => Buffer.from(plain, 'utf8'),
      decryptString: (buf) => buf.toString('utf8'),
    },
  });
}

function makeMemBackend(): SyncStoreBackend {
  const store = new Map<string, unknown>();
  return {
    get: (k) => store.get(k),
    set: (k, v) => void store.set(k, v),
  };
}

function createFakeTransport(initialRemote: SyncRecordSnapshot[] = []): {
  transport: CloudSyncTransport;
  remoteRecords: Map<string, SyncRecordSnapshot>;
  pushedLog: string[];
} {
  const remoteRecords = new Map(initialRemote.map((r) => [`${r.entityType}:${r.id}`, r]));
  const pushedLog: string[] = [];
  const seenKeys = new Set<string>();

  const transport: CloudSyncTransport = {
    async signIn({ email }) {
      return {
        userId: 'user-1',
        email,
        accessToken: 'tok-access',
        refreshToken: 'tok-refresh',
      };
    },
    async signUp({ email }) {
      return {
        userId: 'user-1',
        email,
        accessToken: 'tok-access',
        refreshToken: 'tok-refresh',
        confirmationRequired: false,
      };
    },
    async signOut() {},
    async pushRecord({ item, deletedAt }) {
      if (seenKeys.has(item.idempotencyKey)) {
        return { serverVersion: item.version };
      }
      seenKeys.add(item.idempotencyKey);
      pushedLog.push(`${item.entityType}:${item.entityId}`);
      remoteRecords.set(`${item.entityType}:${item.entityId}`, {
        id: item.entityId,
        entityType: item.entityType,
        version: item.version,
        checksum: item.checksum,
        updatedAt: Date.now(),
        deletedAt: deletedAt ?? null,
        payload: item.payload,
      });
      return { serverVersion: item.version };
    },
    async pullAll() {
      return { records: Array.from(remoteRecords.values()) };
    },
  };

  return { transport, remoteRecords, pushedLog };
}

describe('CloudSyncService offline queue, dependency ordering, conflicts, and backup', () => {
  it('stays completely usable locally when not signed in and preserves durable queue across restarts', async () => {
    const secrets = makeSecureStorage();
    const backend = makeMemBackend();
    const fake = createFakeTransport();

    const syncA = new CloudSyncService({ secrets, backend, transport: fake.transport });
    expect(syncA.getStatus().signedIn).toBe(false);

    // Works locally cleanly without throwing
    const offlineRun = await syncA.syncNow();
    expect(offlineRun.pushed).toBe(0);
    expect(offlineRun.error).toContain('محلياً');

    // Enqueue message BEFORE conversation to test dependency sort (conversation -> message)
    syncA.enqueueMutation({
      entityType: 'message',
      entityId: 'msg-1',
      operation: 'upsert',
      payload: { id: 'msg-1', conversationId: 'conv-1', role: 'user', content: 'Hi offline', timestamp: 10 },
    });
    syncA.enqueueMutation({
      entityType: 'conversation',
      entityId: 'conv-1',
      operation: 'upsert',
      payload: { id: 'conv-1', title: 'Offline Chat', createdAt: 10, updatedAt: 10 },
    });

    // Simulate restart using same persisted backend & secrets
    const syncB = new CloudSyncService({ secrets, backend, transport: fake.transport });
    expect(syncB.getStatus().pendingCount).toBe(2);

    syncB.configure({
      supabaseUrl: 'https://demo.supabase.co',
      anonKey: 'sb_publishable_demo_key',
      enabled: true,
    });
    await syncB.signIn('user@example.com', 'password123');

    const res = await syncB.syncNow([
      {
        id: 'conv-1',
        entityType: 'conversation',
        version: 1,
        checksum: computeRecordChecksum({ id: 'conv-1', title: 'Offline Chat', createdAt: 10, updatedAt: 10 }),
        updatedAt: 10,
        payload: { id: 'conv-1', title: 'Offline Chat', createdAt: 10, updatedAt: 10 },
      },
      {
        id: 'msg-1',
        entityType: 'message',
        version: 1,
        checksum: computeRecordChecksum({
          id: 'msg-1',
          conversationId: 'conv-1',
          role: 'user',
          content: 'Hi offline',
          timestamp: 10,
        }),
        updatedAt: 10,
        payload: { id: 'msg-1', conversationId: 'conv-1', role: 'user', content: 'Hi offline', timestamp: 10 },
      },
    ]);

    expect(res.pushed).toBe(2);
    expect(fake.pushedLog).toEqual(['conversation:conv-1', 'message:msg-1']);
    expect(syncB.getStatus().pendingCount).toBe(0);
  });

  it('detects multi-device concurrent edit conflicts without silent overwrites and supports keep_local / keep_remote / preserve_both', async () => {
    const secrets = makeSecureStorage();
    const backend = makeMemBackend();
    const initialRemote: SyncRecordSnapshot = {
      id: 'conv-shared',
      entityType: 'conversation',
      version: 1,
      checksum: computeRecordChecksum({ id: 'conv-shared', title: 'Initial' }),
      updatedAt: 100,
      deletedAt: null,
      payload: { id: 'conv-shared', title: 'Initial' },
    };
    const fake = createFakeTransport([initialRemote]);
    const sync = new CloudSyncService({ secrets, backend, transport: fake.transport });

    sync.configure({ supabaseUrl: 'https://demo.supabase.co', anonKey: 'sb_anon_demo', enabled: true });
    await sync.signIn('a@example.com', 'pw123456');

    // Device A initial sync establishes baseVersion = 1
    await sync.syncNow([initialRemote]);

    // Meanwhile Device B pushes version 2 to remote
    fake.remoteRecords.set('conversation:conv-shared', {
      id: 'conv-shared',
      entityType: 'conversation',
      version: 2,
      checksum: computeRecordChecksum({ id: 'conv-shared', title: 'Remote Device B Edit' }),
      updatedAt: 200,
      deletedAt: null,
      payload: { id: 'conv-shared', title: 'Remote Device B Edit' },
    });

    // Offline edit on Device A tries to push its conflicting v2 change
    sync.enqueueMutation({
      entityType: 'conversation',
      entityId: 'conv-shared',
      operation: 'upsert',
      payload: { id: 'conv-shared', title: 'Local Device A Edit', updatedAt: 190 },
    });

    const syncRes = await sync.syncNow();
    expect(syncRes.conflicts).toHaveLength(1);
    expect(syncRes.conflicts[0].reason).toBe('concurrent_edit');
    expect(syncRes.conflicts[0].local.payload.title).toBe('Local Device A Edit');
    expect(syncRes.conflicts[0].remote.payload.title).toBe('Remote Device B Edit');

    // Resolving with 'preserve_both' must create an independent conflict-copy while preserving local
    const resolution = sync.resolveConflict('conversation:conv-shared', 'preserve_both');
    expect(resolution.conflicts).toHaveLength(0);
    expect(resolution.resolvedRecord?.payload.title).toContain('Conflict Copy');
    // Both updated primary + conflict copy are queued cleanly
    expect(sync.getStatus().pendingCount).toBe(2);
  });

  it('propagates delete vs edit conflict cleanly in reconcileRecords & buildConflictResolution', () => {
    const localDeleted: SyncRecordSnapshot = {
      id: 'm1',
      entityType: 'memory',
      version: 2,
      checksum: computeRecordChecksum({ id: 'm1' }, 500),
      updatedAt: 500,
      deletedAt: 500,
      payload: { id: 'm1' },
    };
    const remoteEdited: SyncRecordSnapshot = {
      id: 'm1',
      entityType: 'memory',
      version: 2,
      checksum: computeRecordChecksum({ id: 'm1', content: 'Updated remotely' }, null),
      updatedAt: 400, // Note: earlier wall-clock time must NOT override conflict detection!
      deletedAt: null,
      payload: { id: 'm1', content: 'Updated remotely' },
    };

    const outcome = reconcileRecords({ local: localDeleted, remote: remoteEdited, baseVersion: 1 });
    expect(outcome.kind).toBe('conflict');
    if (outcome.kind === 'conflict') {
      expect(outcome.conflict.reason).toBe('delete_vs_edit');
      const keepRemote = buildConflictResolution(outcome.conflict, 'keep_remote');
      expect(keepRemote.winningRecord.deletedAt).toBeNull();
      expect(keepRemote.winningRecord.version).toBe(3);
    }
  });

  it('exports secret-free backups and validates imported bundles safely', () => {
    const secrets = makeSecureStorage();
    const sync = new CloudSyncService({ secrets, backend: makeMemBackend() });

    const bundle = sync.buildBackupBundle({
      appVersion: '0.1.0',
      conversations: [{ id: 'c1', title: 'Test', messages: [], personality: 'playful', createdAt: 1, updatedAt: 1 }],
      studyBookmarks: [],
      studyNotes: [],
      memories: [
        {
          id: 'mem1',
          category: 'project',
          title: 'Stack',
          content: 'Electron + React',
          source: 'manual',
          syncScope: 'local',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      memorySettings: {
        captureEnabled: true,
        retrievalEnabled: true,
        defaultProjectScope: 'local',
        excludedConversationIds: [],
        excludedFolders: [],
      },
      petSettings: { visible: true, mode: 'normal', muted: false, reducedMotion: false },
      voiceSettings: {
        sttProviderId: 'gemini-stt',
        ttsProviderId: 'windows-sapi',
        voiceId: '',
        speed: 1.0,
        volume: 0.9,
        autoSpeak: false,
        pushToTalk: false,
        bargeIn: true,
        noiseSuppression: true,
        inputDeviceId: 'default',
        outputDeviceId: 'default',
      },
      routingPolicy: DEFAULT_ROUTING_POLICY,
    });

    expect(bundle.containsSecrets).toBe(false);
    const parsed = sync.parseAndValidateBackup(JSON.stringify(bundle));
    expect(parsed.conversations).toHaveLength(1);

    // Tampered backup containing an API key pattern must be rejected
    const poisoned = {
      ...bundle,
      memories: [
        {
          ...bundle.memories[0],
          content: 'Leaked key AIzaSyAbcdefGhijkLmnoPqrsTuVwxyz1234',
        },
      ],
    };
    expect(() => sync.parseAndValidateBackup(JSON.stringify(poisoned))).toThrow();
  });
});
