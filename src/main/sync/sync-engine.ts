/**
 * Cloud Sync Engine & Backup/Restore Service (§14.2 - §14.5, §17 Phase 9).
 *
 * Manages:
 *  - Optional Supabase authentication & session tokens in `SecureStorage`
 *  - Durable offline mutation queue, monotonic versioning, and tombstones
 *  - Version/checksum conflict detection without silent overwrites
 *  - Local JSON backup/export/restore (strictly excluding API keys & auth secrets)
 *
 * @module main/sync/sync-engine
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import Store from 'electron-store';
import log from 'electron-log';
import type {
  ConflictResolutionStrategy,
  Conversation,
  MemoryEntry,
  MemorySettings,
  PetSettings,
  RoutingPolicy,
  StudyBookmark,
  StudyNote,
  SyncConflict,
  SyncEntityType,
  SyncQueueItem,
  SyncRecordSnapshot,
  SyncRunResult,
  SyncStatus,
  VoiceSettings,
  ZackBackupBundle,
} from '../../shared/types';
import { containsSensitiveSecret } from '../memory/service';
import { validateHttpEndpointUrl } from '../providers/adapters/sse-utils';
import type { SecureStorage } from '../providers/secure-storage';
import type { PermissionPolicyService } from '../security/permission-policy';
import {
  assertNotServiceRoleJwt,
  buildConflictResolution,
  computeRecordChecksum,
  reconcileRecords,
} from './conflict-resolver';

const SECRET_ANON_KEY = 'sync.supabase.anonKey';
const SECRET_ACCESS_TOKEN = 'sync.supabase.accessToken';
const SECRET_REFRESH_TOKEN = 'sync.supabase.refreshToken';

const ENTITY_ORDER: Record<SyncEntityType, number> = {
  conversation: 1,
  message: 2,
  memory: 3,
};

const TABLE_FOR_ENTITY: Record<SyncEntityType, string> = {
  conversation: 'zack_conversations',
  message: 'zack_messages',
  memory: 'zack_memories',
};

export interface SyncTombstone {
  entityType: SyncEntityType;
  entityId: string;
  version: number;
  deletedAt: number;
  checksum: string;
}

export interface SyncPersistedState {
  supabaseUrl: string;
  enabled: boolean;
  userId?: string;
  userEmail?: string;
  lastSyncedAt?: number;
  lastError?: string;
  queue: SyncQueueItem[];
  tombstones: Record<string, SyncTombstone>;
  baseVersions: Record<string, number>;
  conflicts: SyncConflict[];
}

const DEFAULT_SYNC_STATE: SyncPersistedState = {
  supabaseUrl: '',
  enabled: false,
  queue: [],
  tombstones: {},
  baseVersions: {},
  conflicts: [],
};

export interface SyncStoreBackend {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
}

function createDefaultSyncBackend(): SyncStoreBackend {
  const store = new Store<{ state: SyncPersistedState }>({
    name: 'zack-sync',
    defaults: { state: DEFAULT_SYNC_STATE },
  });
  return {
    get: (k) => store.get(k),
    set: (k, v) => store.set(k, v),
  };
}

export interface CloudSyncTransport {
  signIn(params: {
    url: string;
    anonKey: string;
    email: string;
    password: string;
  }): Promise<{
    userId: string;
    email: string;
    accessToken: string;
    refreshToken: string;
  }>;
  signUp(params: {
    url: string;
    anonKey: string;
    email: string;
    password: string;
  }): Promise<{
    userId?: string;
    email: string;
    accessToken?: string;
    refreshToken?: string;
    confirmationRequired: boolean;
  }>;
  signOut(params: { url: string; anonKey: string; accessToken?: string }): Promise<void>;
  pushRecord(params: {
    url: string;
    anonKey: string;
    accessToken: string;
    refreshToken: string;
    userId: string;
    item: SyncQueueItem;
    deletedAt?: number | null;
  }): Promise<{ serverVersion: number; updatedTokens?: { accessToken: string; refreshToken: string } }>;
  pullAll(params: {
    url: string;
    anonKey: string;
    accessToken: string;
    refreshToken: string;
    userId: string;
  }): Promise<{
    records: SyncRecordSnapshot[];
    updatedTokens?: { accessToken: string; refreshToken: string };
  }>;
}

function mapSnapshotToRow(
  item: SyncQueueItem,
  userId: string,
  deletedAt: number | null
): Record<string, unknown> {
  const p = item.payload;
  const base = {
    id: item.entityId,
    user_id: userId,
    version: item.version,
    checksum: item.checksum,
    deleted_at: deletedAt,
    updated_at: Number(p.updatedAt ?? Date.now()),
    last_idempotency_key: item.idempotencyKey,
  };

  if (item.entityType === 'conversation') {
    return {
      ...base,
      title: String(p.title ?? 'Untitled'),
      personality: String(p.personality ?? 'playful'),
      model: p.model ? String(p.model) : null,
      provider_id: p.providerId ? String(p.providerId) : null,
      created_at: Number(p.createdAt ?? base.updated_at),
    };
  }
  if (item.entityType === 'message') {
    return {
      ...base,
      conversation_id: String(p.conversationId),
      role: String(p.role ?? 'user'),
      content: String(p.content ?? ''),
      mood: p.mood ? String(p.mood) : null,
      timestamp_ms: Number(p.timestamp ?? base.updated_at),
    };
  }
  return {
    ...base,
    category: String(p.category ?? 'project'),
    title: String(p.title ?? ''),
    content: String(p.content ?? ''),
    source: String(p.source ?? 'manual'),
    sync_scope: 'cloud_eligible',
    created_at: Number(p.createdAt ?? base.updated_at),
  };
}

function mapRowToSnapshot(entityType: SyncEntityType, row: Record<string, unknown>): SyncRecordSnapshot {
  let payload: Record<string, unknown>;
  if (entityType === 'conversation') {
    payload = {
      id: row.id,
      title: row.title,
      personality: row.personality,
      model: row.model ?? undefined,
      providerId: row.provider_id ?? undefined,
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
    };
  } else if (entityType === 'message') {
    payload = {
      id: row.id,
      conversationId: row.conversation_id,
      role: row.role,
      content: row.content,
      mood: row.mood ?? undefined,
      timestamp: Number(row.timestamp_ms),
    };
  } else {
    payload = {
      id: row.id,
      category: row.category,
      title: row.title,
      content: row.content,
      source: row.source,
      syncScope: row.sync_scope,
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
    };
  }

  const deletedAt = row.deleted_at != null ? Number(row.deleted_at) : null;
  return {
    id: String(row.id),
    entityType,
    version: Number(row.version ?? 1),
    checksum: String(row.checksum ?? computeRecordChecksum(payload, deletedAt)),
    updatedAt: Number(row.updated_at ?? Date.now()),
    deletedAt,
    payload,
  };
}

function createSupabaseTransport(): CloudSyncTransport {
  const authedClient = async (
    url: string,
    anonKey: string,
    accessToken: string,
    refreshToken: string
  ): Promise<{ client: SupabaseClient; updatedTokens?: { accessToken: string; refreshToken: string } }> => {
    const client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await client.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    if (error || !data.session) {
      throw new Error(error?.message || 'انتهت جلسة Supabase. سجل الدخول مرة أخرى.');
    }
    const updatedTokens =
      data.session.access_token !== accessToken
        ? {
            accessToken: data.session.access_token,
            refreshToken: data.session.refresh_token,
          }
        : undefined;
    return { client, updatedTokens };
  };

  return {
    async signIn({ url, anonKey, email, password }) {
      const client = createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error || !data.session || !data.user) {
        throw new Error(error?.message || 'فشل تسجيل الدخول.');
      }
      return {
        userId: data.user.id,
        email: data.user.email ?? email,
        accessToken: data.session.access_token,
        refreshToken: data.session.refresh_token,
      };
    },

    async signUp({ url, anonKey, email, password }) {
      const client = createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data, error } = await client.auth.signUp({ email, password });
      if (error) {
        throw new Error(error.message);
      }
      return {
        userId: data.user?.id,
        email: data.user?.email ?? email,
        accessToken: data.session?.access_token,
        refreshToken: data.session?.refresh_token,
        confirmationRequired: !data.session,
      };
    },

    async signOut({ url, anonKey, accessToken }) {
      if (!accessToken) return;
      const client = createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${accessToken}` } },
      });
      await client.auth.signOut().catch(() => {});
    },

    async pushRecord({ url, anonKey, accessToken, refreshToken, userId, item, deletedAt }) {
      const { client, updatedTokens } = await authedClient(url, anonKey, accessToken, refreshToken);
      const table = TABLE_FOR_ENTITY[item.entityType];

      // Idempotency guard: if this exact key was already processed on server, succeed idempotently
      const existing = await client
        .from(table)
        .select('id, version, last_idempotency_key')
        .eq('id', item.entityId)
        .maybeSingle();

      if (existing.data?.last_idempotency_key === item.idempotencyKey) {
        return { serverVersion: Number(existing.data.version ?? item.version), updatedTokens };
      }

      const row = mapSnapshotToRow(item, userId, deletedAt ?? null);
      const { error } = await client.from(table).upsert(row, { onConflict: 'id' });
      if (error) {
        throw new Error(error.message);
      }
      return { serverVersion: item.version, updatedTokens };
    },

    async pullAll({ url, anonKey, accessToken, refreshToken }) {
      const { client, updatedTokens } = await authedClient(url, anonKey, accessToken, refreshToken);
      const [convs, msgs, mems] = await Promise.all([
        client.from('zack_conversations').select('*'),
        client.from('zack_messages').select('*'),
        client.from('zack_memories').select('*'),
      ]);

      if (convs.error) throw new Error(convs.error.message);
      if (msgs.error) throw new Error(msgs.error.message);
      if (mems.error) throw new Error(mems.error.message);

      const records: SyncRecordSnapshot[] = [
        ...(convs.data ?? []).map((r) => mapRowToSnapshot('conversation', r)),
        ...(msgs.data ?? []).map((r) => mapRowToSnapshot('message', r)),
        ...(mems.data ?? []).map((r) => mapRowToSnapshot('memory', r)),
      ];

      return { records, updatedTokens };
    },
  };
}

export class CloudSyncService {
  private readonly backend: SyncStoreBackend;
  private readonly secrets: SecureStorage;
  private readonly transport: CloudSyncTransport;
  private readonly permissions?: PermissionPolicyService;

  constructor(deps: {
    secrets: SecureStorage;
    backend?: SyncStoreBackend;
    transport?: CloudSyncTransport;
    permissions?: PermissionPolicyService;
  }) {
    this.secrets = deps.secrets;
    this.backend = deps.backend ?? createDefaultSyncBackend();
    this.transport = deps.transport ?? createSupabaseTransport();
    this.permissions = deps.permissions;
  }

  private getState(): SyncPersistedState {
    const raw = this.backend.get('state') as Partial<SyncPersistedState> | undefined;
    return {
      supabaseUrl: typeof raw?.supabaseUrl === 'string' ? raw.supabaseUrl : '',
      enabled: Boolean(raw?.enabled),
      userId: typeof raw?.userId === 'string' ? raw.userId : undefined,
      userEmail: typeof raw?.userEmail === 'string' ? raw.userEmail : undefined,
      lastSyncedAt: typeof raw?.lastSyncedAt === 'number' ? raw.lastSyncedAt : undefined,
      lastError: typeof raw?.lastError === 'string' ? raw.lastError : undefined,
      queue: Array.isArray(raw?.queue) ? raw.queue : [],
      tombstones:
        typeof raw?.tombstones === 'object' && raw.tombstones !== null ? raw.tombstones : {},
      baseVersions:
        typeof raw?.baseVersions === 'object' && raw.baseVersions !== null ? raw.baseVersions : {},
      conflicts: Array.isArray(raw?.conflicts) ? raw.conflicts : [],
    };
  }

  private saveState(next: SyncPersistedState): void {
    this.backend.set('state', next);
  }

  getStatus(): SyncStatus {
    const s = this.getState();
    const hasAnonKey = this.secrets.retrieveSecret(SECRET_ANON_KEY) !== null;
    const hasAccess = this.secrets.retrieveSecret(SECRET_ACCESS_TOKEN) !== null;

    return {
      configured: Boolean(s.supabaseUrl && hasAnonKey),
      supabaseUrl: s.supabaseUrl,
      enabled: s.enabled,
      signedIn: Boolean(s.userId && hasAccess),
      userId: s.userId,
      userEmail: s.userEmail,
      pendingCount: s.queue.length,
      conflictCount: s.conflicts.length,
      tombstoneCount: Object.keys(s.tombstones).length,
      lastSyncedAt: s.lastSyncedAt,
      lastError: s.lastError,
      safeStorageAvailable: this.secrets.isAvailable(),
    };
  }

  configure(input: { supabaseUrl: string; anonKey?: string; enabled: boolean }): SyncStatus {
    const cleanUrl = input.supabaseUrl.trim() ? validateHttpEndpointUrl(input.supabaseUrl) : '';
    const state = this.getState();

    if (input.anonKey?.trim()) {
      assertNotServiceRoleJwt(input.anonKey);
      this.secrets.storeSecret(SECRET_ANON_KEY, input.anonKey.trim());
    }

    this.saveState({
      ...state,
      supabaseUrl: cleanUrl,
      enabled: Boolean(input.enabled),
      lastError: undefined,
    });

    this.permissions?.logAudit({
      category: 'permission',
      action: 'sync_configured',
      riskLevel: 'low',
      outcome: 'success',
      detail: `enabled=${Boolean(input.enabled)} hasUrl=${Boolean(cleanUrl)}`,
    });

    return this.getStatus();
  }

  async signIn(email: string, password: string): Promise<SyncStatus> {
    const s = this.getState();
    const anonKey = this.secrets.retrieveSecret(SECRET_ANON_KEY);
    if (!s.supabaseUrl || !anonKey) {
      throw new Error('أدخل رابط Supabase ومفتاح Anon أولاً.');
    }

    const session = await this.transport.signIn({
      url: s.supabaseUrl,
      anonKey,
      email: email.trim(),
      password,
    });

    this.secrets.storeSecret(SECRET_ACCESS_TOKEN, session.accessToken);
    this.secrets.storeSecret(SECRET_REFRESH_TOKEN, session.refreshToken);

    this.saveState({
      ...s,
      enabled: true,
      userId: session.userId,
      userEmail: session.email,
      lastError: undefined,
    });

    this.permissions?.logAudit({
      category: 'permission',
      action: 'sync_signed_in',
      riskLevel: 'low',
      outcome: 'allowed',
      detail: session.email,
    });

    return this.getStatus();
  }

  async signUp(
    email: string,
    password: string
  ): Promise<{ status: SyncStatus; message: string }> {
    const s = this.getState();
    const anonKey = this.secrets.retrieveSecret(SECRET_ANON_KEY);
    if (!s.supabaseUrl || !anonKey) {
      throw new Error('أدخل رابط Supabase ومفتاح Anon أولاً.');
    }

    const res = await this.transport.signUp({
      url: s.supabaseUrl,
      anonKey,
      email: email.trim(),
      password,
    });

    if (res.accessToken && res.refreshToken && res.userId) {
      this.secrets.storeSecret(SECRET_ACCESS_TOKEN, res.accessToken);
      this.secrets.storeSecret(SECRET_REFRESH_TOKEN, res.refreshToken);
      this.saveState({
        ...s,
        enabled: true,
        userId: res.userId,
        userEmail: res.email,
        lastError: undefined,
      });
      return {
        status: this.getStatus(),
        message: 'تم إنشاء الحساب وتسجيل الدخول بنجاح.',
      };
    }

    return {
      status: this.getStatus(),
      message: 'تم إنشاء الحساب؛ تحقّق من بريدك الإلكتروني لتأكيد التسجيل ثم سجّل الدخول.',
    };
  }

  async signOut(): Promise<SyncStatus> {
    const s = this.getState();
    const anonKey = this.secrets.retrieveSecret(SECRET_ANON_KEY);
    const accessToken = this.secrets.retrieveSecret(SECRET_ACCESS_TOKEN);
    if (s.supabaseUrl && anonKey && accessToken) {
      await this.transport.signOut({ url: s.supabaseUrl, anonKey, accessToken }).catch(() => {});
    }

    this.secrets.removeSecret(SECRET_ACCESS_TOKEN);
    this.secrets.removeSecret(SECRET_REFRESH_TOKEN);

    this.saveState({
      ...s,
      userId: undefined,
      userEmail: undefined,
      enabled: false,
    });

    return this.getStatus();
  }

  /**
   * Durably enqueue a local mutation (survives restarts/offline periods).
   */
  enqueueMutation(input: {
    entityType: SyncEntityType;
    entityId: string;
    operation: 'upsert' | 'delete';
    payload: Record<string, unknown>;
  }): SyncStatus {
    if (
      input.entityType === 'memory' &&
      input.operation === 'upsert' &&
      input.payload.syncScope !== 'cloud_eligible'
    ) {
      // Strictly never queue local-only or non-eligible memories (§9.3 & §14.2)
      return this.getStatus();
    }

    const state = this.getState();
    const key = `${input.entityType}:${input.entityId}`;
    const existingItem = state.queue.find(
      (q) => q.entityType === input.entityType && q.entityId === input.entityId
    );
    const prevBase = state.baseVersions[key] ?? 0;
    const prevTombstone = state.tombstones[key]?.version ?? 0;
    const nextVersion = Math.max(prevBase, prevTombstone, existingItem?.version ?? 0) + 1;

    const deletedAt = input.operation === 'delete' ? Date.now() : null;
    const checksum = computeRecordChecksum(input.payload, deletedAt);

    const nextTombstones = { ...state.tombstones };
    if (deletedAt) {
      nextTombstones[key] = {
        entityType: input.entityType,
        entityId: input.entityId,
        version: nextVersion,
        deletedAt,
        checksum,
      };
    } else {
      delete nextTombstones[key];
    }

    const item: SyncQueueItem = {
      id: crypto.randomUUID(),
      entityType: input.entityType,
      entityId: input.entityId,
      operation: input.operation,
      idempotencyKey: crypto.randomUUID(),
      version: nextVersion,
      checksum,
      payload: input.payload,
      enqueuedAt: Date.now(),
      attempts: 0,
    };

    const nextQueue = [
      ...state.queue.filter(
        (q) => !(q.entityType === input.entityType && q.entityId === input.entityId)
      ),
      item,
    ];

    this.saveState({
      ...state,
      queue: nextQueue,
      tombstones: nextTombstones,
    });

    return this.getStatus();
  }

  listConflicts(): SyncConflict[] {
    return this.getState().conflicts;
  }

  resolveConflict(
    conflictId: string,
    strategy: ConflictResolutionStrategy
  ): { conflicts: SyncConflict[]; resolvedRecord?: SyncRecordSnapshot } {
    const state = this.getState();
    const target = state.conflicts.find((c) => c.id === conflictId);
    if (!target) {
      return { conflicts: state.conflicts };
    }

    const { winningRecord, duplicatedCopy } = buildConflictResolution(target, strategy);
    const nextConflicts = state.conflicts.filter((c) => c.id !== conflictId);
    const key = `${target.entityType}:${target.entityId}`;

    const nextBase = {
      ...state.baseVersions,
      [key]: Math.max(target.remote.version, target.local.version),
    };

    this.saveState({
      ...state,
      conflicts: nextConflicts,
      baseVersions: nextBase,
    });

    if (strategy === 'keep_local' || strategy === 'preserve_both') {
      this.enqueueMutation({
        entityType: winningRecord.entityType,
        entityId: winningRecord.id,
        operation: winningRecord.deletedAt ? 'delete' : 'upsert',
        payload: winningRecord.payload,
      });
    }
    if (duplicatedCopy) {
      this.enqueueMutation({
        entityType: duplicatedCopy.entityType,
        entityId: duplicatedCopy.id,
        operation: 'upsert',
        payload: duplicatedCopy.payload,
      });
    }

    this.permissions?.logAudit({
      category: 'permission',
      action: 'sync_conflict_resolved',
      riskLevel: 'low',
      outcome: 'success',
      detail: `${conflictId} via ${strategy}`,
    });

    return {
      conflicts: nextConflicts,
      resolvedRecord: strategy === 'keep_remote' ? winningRecord : duplicatedCopy,
    };
  }

  /**
   * Flush queued local mutations & tombstones and pull/reconcile remote state.
   */
  async syncNow(localSnapshots: SyncRecordSnapshot[] = []): Promise<SyncRunResult> {
    const state = this.getState();
    const anonKey = this.secrets.retrieveSecret(SECRET_ANON_KEY);
    let accessToken = this.secrets.retrieveSecret(SECRET_ACCESS_TOKEN);
    let refreshToken = this.secrets.retrieveSecret(SECRET_REFRESH_TOKEN) ?? '';

    if (!state.enabled || !state.supabaseUrl || !anonKey || !state.userId || !accessToken) {
      return {
        pushed: 0,
        pulled: 0,
        conflicts: state.conflicts,
        appliedRemote: [],
        error: 'المزامنة السحابية غير مفعّلة أو لم يتم تسجيل الدخول (يعمل التطبيق محلياً بالكامل).',
      };
    }

    let pushed = 0;
    const remainingQueue: SyncQueueItem[] = [];
    const nextBaseVersions = { ...state.baseVersions };
    const nextConflicts = [...state.conflicts];
    const nextTombstones = { ...state.tombstones };

    // Sort queue so conversations precede messages (FK constraint safety)
    const sortedQueue = [...state.queue].sort(
      (a, b) => ENTITY_ORDER[a.entityType] - ENTITY_ORDER[b.entityType] || a.enqueuedAt - b.enqueuedAt
    );

    try {
      // Pull remote snapshot state first for pre-push conflict visibility
      const pulled = await this.transport.pullAll({
        url: state.supabaseUrl,
        anonKey,
        accessToken,
        refreshToken,
        userId: state.userId,
      });
      if (pulled.updatedTokens) {
        accessToken = pulled.updatedTokens.accessToken;
        refreshToken = pulled.updatedTokens.refreshToken;
        this.secrets.storeSecret(SECRET_ACCESS_TOKEN, accessToken);
        this.secrets.storeSecret(SECRET_REFRESH_TOKEN, refreshToken);
      }

      const remoteByKey = new Map(
        pulled.records.map((r) => [`${r.entityType}:${r.id}`, r])
      );

      // Push queued items when not conflicting with newer remote mutations
      for (const item of sortedQueue) {
        const key = `${item.entityType}:${item.entityId}`;
        const remote = remoteByKey.get(key);
        const baseVer = nextBaseVersions[key] ?? 0;

        if (remote && remote.version > baseVer && remote.checksum !== item.checksum) {
          // Concurrent remote modification detected! Preserve both in conflict queue.
          const localSnap: SyncRecordSnapshot = {
            id: item.entityId,
            entityType: item.entityType,
            version: item.version,
            checksum: item.checksum,
            updatedAt: item.enqueuedAt,
            deletedAt: item.operation === 'delete' ? nextTombstones[key]?.deletedAt ?? item.enqueuedAt : null,
            payload: item.payload,
          };
          if (!nextConflicts.some((c) => c.id === key)) {
            nextConflicts.push({
              id: key,
              entityType: item.entityType,
              entityId: item.entityId,
              reason: item.operation === 'delete' || remote.deletedAt ? 'delete_vs_edit' : 'concurrent_edit',
              local: localSnap,
              remote,
              detectedAt: Date.now(),
            });
          }
          continue;
        }

        try {
          const pushRes = await this.transport.pushRecord({
            url: state.supabaseUrl,
            anonKey,
            accessToken,
            refreshToken,
            userId: state.userId,
            item,
            deletedAt: item.operation === 'delete' ? nextTombstones[key]?.deletedAt ?? Date.now() : null,
          });
          if (pushRes.updatedTokens) {
            accessToken = pushRes.updatedTokens.accessToken;
            refreshToken = pushRes.updatedTokens.refreshToken;
            this.secrets.storeSecret(SECRET_ACCESS_TOKEN, accessToken);
            this.secrets.storeSecret(SECRET_REFRESH_TOKEN, refreshToken);
          }
          nextBaseVersions[key] = pushRes.serverVersion;
          pushed++;
        } catch (err) {
          remainingQueue.push({
            ...item,
            attempts: item.attempts + 1,
            lastError: err instanceof Error ? err.message : String(err),
          });
        }
      }

      // Reconcile remote records against local snapshots & tombstones
      const localByKey = new Map(
        localSnapshots.map((l) => [`${l.entityType}:${l.id}`, l])
      );
      const appliedRemote: SyncRecordSnapshot[] = [];

      for (const remote of pulled.records) {
        const key = `${remote.entityType}:${remote.id}`;
        // Skip items already queued (still waiting retry or resolved)
        if (remainingQueue.some((q) => `${q.entityType}:${q.entityId}` === key)) continue;

        const tombstone = nextTombstones[key];
        const localSnap: SyncRecordSnapshot | undefined =
          localByKey.get(key) ??
          (tombstone
            ? {
                id: tombstone.entityId,
                entityType: tombstone.entityType,
                version: tombstone.version,
                checksum: tombstone.checksum,
                updatedAt: tombstone.deletedAt,
                deletedAt: tombstone.deletedAt,
                payload: {},
              }
            : undefined);

        const baseVersion = nextBaseVersions[key] ?? 0;
        const outcome = reconcileRecords({ local: localSnap, remote, baseVersion });

        if (outcome.kind === 'apply_remote') {
          appliedRemote.push(outcome.record);
          nextBaseVersions[key] = outcome.record.version;
          if (outcome.record.deletedAt) {
            nextTombstones[key] = {
              entityType: outcome.record.entityType,
              entityId: outcome.record.id,
              version: outcome.record.version,
              deletedAt: outcome.record.deletedAt,
              checksum: outcome.record.checksum,
            };
          } else {
            delete nextTombstones[key];
          }
        } else if (outcome.kind === 'in_sync') {
          nextBaseVersions[key] = Math.max(nextBaseVersions[key] ?? 0, remote.version);
        } else if (outcome.kind === 'conflict') {
          if (!nextConflicts.some((c) => c.id === outcome.conflict.id)) {
            nextConflicts.push(outcome.conflict);
          }
        }
      }

      this.saveState({
        ...state,
        queue: remainingQueue,
        tombstones: nextTombstones,
        baseVersions: nextBaseVersions,
        conflicts: nextConflicts,
        lastSyncedAt: Date.now(),
        lastError: undefined,
      });

      this.permissions?.logAudit({
        category: 'permission',
        action: 'sync_completed',
        riskLevel: 'low',
        outcome: 'success',
        detail: `pushed=${pushed}, pulled=${pulled.records.length}, conflicts=${nextConflicts.length}`,
      });

      return {
        pushed,
        pulled: pulled.records.length,
        conflicts: nextConflicts,
        appliedRemote,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذرت المزامنة السحابية.';
      log.warn('[CloudSyncService] sync failed:', msg);
      this.saveState({
        ...state,
        lastError: msg,
      });
      return {
        pushed,
        pulled: 0,
        conflicts: nextConflicts,
        appliedRemote: [],
        error: msg,
      };
    }
  }

  /**
   * Assemble an encrypted-secret-free local backup JSON bundle (§14.5).
   */
  buildBackupBundle(params: {
    appVersion: string;
    conversations: Conversation[];
    studyBookmarks: StudyBookmark[];
    studyNotes: StudyNote[];
    memories: MemoryEntry[];
    memorySettings: MemorySettings;
    petSettings: PetSettings;
    voiceSettings: VoiceSettings;
    routingPolicy: RoutingPolicy;
  }): ZackBackupBundle {
    return {
      schemaVersion: 1,
      exportedAt: Date.now(),
      appVersion: params.appVersion,
      containsSecrets: false,
      conversations: params.conversations,
      studyBookmarks: params.studyBookmarks,
      studyNotes: params.studyNotes,
      memories: params.memories,
      memorySettings: params.memorySettings,
      petSettings: params.petSettings,
      voiceSettings: params.voiceSettings,
      routingPolicy: params.routingPolicy,
    };
  }

  parseAndValidateBackup(rawJson: string): ZackBackupBundle {
    const parsed = JSON.parse(rawJson) as Partial<ZackBackupBundle>;
    if (
      !parsed ||
      parsed.schemaVersion !== 1 ||
      parsed.containsSecrets !== false ||
      !Array.isArray(parsed.conversations) ||
      !Array.isArray(parsed.memories)
    ) {
      throw new Error('ملف النسخ الاحتياطي غير صالح أو بإصدار غير مدعوم.');
    }

    for (const mem of parsed.memories) {
      if (containsSensitiveSecret(`${mem.title ?? ''}\n${mem.content ?? ''}`)) {
        throw new Error('تم رفض استيراد النسخة الاحتياطية لاحتواء سجل ذاكرة على نمط سري غير مسموح.');
      }
    }

    return {
      schemaVersion: 1,
      exportedAt: Number(parsed.exportedAt ?? Date.now()),
      appVersion: String(parsed.appVersion ?? '0.1.0'),
      containsSecrets: false,
      conversations: parsed.conversations,
      studyBookmarks: Array.isArray(parsed.studyBookmarks) ? parsed.studyBookmarks : [],
      studyNotes: Array.isArray(parsed.studyNotes) ? parsed.studyNotes : [],
      memories: parsed.memories,
      memorySettings: parsed.memorySettings as MemorySettings,
      petSettings: parsed.petSettings as PetSettings,
      voiceSettings: parsed.voiceSettings as VoiceSettings,
      routingPolicy: parsed.routingPolicy as RoutingPolicy,
    };
  }
}
