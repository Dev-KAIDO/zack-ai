/**
 * Conflict Resolution & Security Validation for Optional Cloud Sync (§14.3 & §14.4).
 *
 * Pure deterministic helpers:
 *  - Computes stable SHA-256 content checksums so equality checks do not trust clocks.
 *  - Resolves versions, tombstones, and concurrent edits without silent data loss.
 *  - Explicitly rejects Supabase `service_role` JWTs in desktop config.
 *
 * @module main/sync/conflict-resolver
 */

import crypto from 'crypto';
import type {
  ConflictResolutionStrategy,
  SyncConflict,
  SyncRecordSnapshot,
} from '../../shared/types';

export function computeRecordChecksum(payload: Record<string, unknown>, deletedAt?: number | null): string {
  const canonical = JSON.stringify(
    {
      deletedAt: deletedAt ?? null,
      payload,
    },
    Object.keys({ deletedAt: null, payload }).sort()
  );
  // Normalize deep keys cleanly by serializing sorted object entries
  const stableSerialize = (val: unknown): string => {
    if (val === null || typeof val !== 'object') return JSON.stringify(val);
    if (Array.isArray(val)) return `[${val.map(stableSerialize).join(',')}]`;
    const entries = Object.entries(val as Record<string, unknown>)
      .filter(([k]) => k !== 'version' && k !== 'lastIdempotencyKey')
      .sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableSerialize(v)}`).join(',')}}`;
  };
  void canonical;
  return crypto
    .createHash('sha256')
    .update(stableSerialize({ payload, deletedAt: deletedAt ?? null }), 'utf8')
    .digest('hex');
}

/**
 * Inspect JWT claims without trusting signature to guard against accidentally
 * pasting a privileged `service_role` Supabase key into the desktop client (§14.4).
 */
export function assertNotServiceRoleJwt(key: string): void {
  const trimmed = key.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 3) return;
  try {
    const padded = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = Buffer.from(padded, 'base64').toString('utf8');
    const claims = JSON.parse(json) as { role?: unknown };
    if (claims.role === 'service_role') {
      throw new Error(
        'مفتاح service_role السري ممنوع في تطبيق سطح المكتب للأمان؛ استخدم مفتاح anon العام فقط.'
      );
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('service_role')) {
      throw err;
    }
    // Non-JWT opaque publishable keys (e.g. sb_publishable_...) are allowed cleanly
  }
}

export type ReconcileOutcome =
  | { kind: 'in_sync' }
  | { kind: 'keep_local' }
  | { kind: 'apply_remote'; record: SyncRecordSnapshot }
  | { kind: 'conflict'; conflict: SyncConflict };

/**
 * Deterministic version + tombstone reconciliation (§14.3).
 *
 * Does NOT use raw `updated_at` LWW as the sole source of truth:
 * compares monotonic `version` against the last acknowledged `baseVersion`
 * and checks content `checksum` + `deletedAt` tombstones.
 */
export function reconcileRecords(params: {
  local?: SyncRecordSnapshot;
  remote?: SyncRecordSnapshot;
  baseVersion: number;
}): ReconcileOutcome {
  const { local, remote, baseVersion } = params;

  if (!local && !remote) {
    return { kind: 'in_sync' };
  }

  if (!local && remote) {
    if (remote.deletedAt) {
      return { kind: 'in_sync' };
    }
    return { kind: 'apply_remote', record: remote };
  }

  if (local && !remote) {
    return local.deletedAt ? { kind: 'in_sync' } : { kind: 'keep_local' };
  }

  // Both local and remote exist
  const loc = local!;
  const rem = remote!;

  if (loc.checksum === rem.checksum && Boolean(loc.deletedAt) === Boolean(rem.deletedAt)) {
    return { kind: 'in_sync' };
  }

  const localModified = loc.version > baseVersion;
  const remoteModified = rem.version > baseVersion;

  if (!localModified && remoteModified) {
    return { kind: 'apply_remote', record: rem };
  }

  if (localModified && !remoteModified) {
    return { kind: 'keep_local' };
  }

  if (!localModified && !remoteModified) {
    // Same base version yet diverged checksum -> treat as conflict so nothing is silently dropped
    return {
      kind: 'conflict',
      conflict: {
        id: `${loc.entityType}:${loc.id}`,
        entityType: loc.entityType,
        entityId: loc.id,
        reason: rem.deletedAt || loc.deletedAt ? 'delete_vs_edit' : 'concurrent_edit',
        local: loc,
        remote: rem,
        detectedAt: Date.now(),
      },
    };
  }

  // Both modified since baseVersion! Never overwrite blindly (§14.3).
  const isDeleteVsEdit = Boolean(loc.deletedAt) !== Boolean(rem.deletedAt);
  return {
    kind: 'conflict',
    conflict: {
      id: `${loc.entityType}:${loc.id}`,
      entityType: loc.entityType,
      entityId: loc.id,
      reason: isDeleteVsEdit ? 'delete_vs_edit' : 'concurrent_edit',
      local: loc,
      remote: rem,
      detectedAt: Date.now(),
    },
  };
}

/**
 * Produce the resolved snapshot for a user-chosen conflict strategy.
 */
export function buildConflictResolution(
  conflict: SyncConflict,
  strategy: ConflictResolutionStrategy
): {
  winningRecord: SyncRecordSnapshot;
  duplicatedCopy?: SyncRecordSnapshot;
} {
  const nextVersion = Math.max(conflict.local.version, conflict.remote.version) + 1;

  if (strategy === 'keep_local') {
    return {
      winningRecord: {
        ...conflict.local,
        version: nextVersion,
        updatedAt: Date.now(),
      },
    };
  }

  if (strategy === 'keep_remote') {
    return {
      winningRecord: {
        ...conflict.remote,
        version: nextVersion,
        updatedAt: Date.now(),
      },
    };
  }

  // preserve_both: keep local as primary next version, emit remote as an independent copy
  const copyId = crypto.randomUUID();
  const basePayload = { ...conflict.remote.payload };
  if (typeof basePayload.title === 'string') {
    basePayload.title = `${basePayload.title} (Conflict Copy)`;
  }

  const duplicatedCopy: SyncRecordSnapshot = {
    ...conflict.remote,
    id: copyId,
    version: 1,
    deletedAt: null,
    updatedAt: Date.now(),
    payload: { ...basePayload, id: copyId },
    checksum: computeRecordChecksum({ ...basePayload, id: copyId }, null),
  };

  return {
    winningRecord: {
      ...conflict.local,
      version: nextVersion,
      updatedAt: Date.now(),
    },
    duplicatedCopy,
  };
}
