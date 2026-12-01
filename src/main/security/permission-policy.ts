/**
 * Permission Policy, Approved Roots Manager, and Audit Logger.
 *
 * Enforces Master Plan v3.0 (§7.3, §12.1, §14.5, §18.2):
 *  - Scoped file access restricted to user-approved roots
 *  - Risk-tiered approval policy (low / medium / high / critical)
 *  - Durable audit trail of permissions, approvals, tools, and rollbacks
 *
 * @module main/security/permission-policy
 */

import Store from 'electron-store';
import crypto from 'crypto';
import type { ApprovedRoot, AuditEvent, RiskLevel } from '../../shared/types';
import { validateApprovedRootCandidate } from './path-guard';

const MAX_AUDIT_EVENTS = 500;

export interface PermissionsBackend {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
}

function createDefaultPermissionsBackend(): PermissionsBackend {
  const store = new Store<{
    approvedRoots: ApprovedRoot[];
    auditEvents: AuditEvent[];
    commandExecutionEnabled: boolean;
  }>({
    name: 'zack-permissions',
    defaults: {
      approvedRoots: [],
      auditEvents: [],
      commandExecutionEnabled: false,
    },
  });
  return {
    get: (k) => store.get(k),
    set: (k, v) => store.set(k, v),
  };
}

/**
 * Determine whether an action of `riskLevel` requires interactive user approval.
 */
export function requiresUserApproval(riskLevel: RiskLevel): boolean {
  return riskLevel !== 'low';
}

/**
 * Manages approved directories and immutable security/activity audit events.
 */
export class PermissionPolicyService {
  private readonly backend: PermissionsBackend;

  constructor(backend?: PermissionsBackend) {
    this.backend = backend ?? createDefaultPermissionsBackend();
  }

  getApprovedRoots(): ApprovedRoot[] {
    const raw = this.backend.get('approvedRoots');
    return Array.isArray(raw) ? (raw as ApprovedRoot[]) : [];
  }

  getApprovedRootPaths(): string[] {
    return this.getApprovedRoots().map((r) => r.path);
  }

  addApprovedRoot(dirPath: string): ApprovedRoot {
    const canonical = validateApprovedRootCandidate(dirPath);
    const roots = this.getApprovedRoots();
    const existing = roots.find((r) => r.path.toLowerCase() === canonical.toLowerCase());
    if (existing) {
      return existing;
    }

    const entry: ApprovedRoot = {
      id: crypto.randomUUID(),
      path: canonical,
      addedAt: Date.now(),
    };
    this.backend.set('approvedRoots', [...roots, entry]);
    this.logAudit({
      category: 'permission',
      action: 'approved_root_added',
      riskLevel: 'medium',
      outcome: 'allowed',
      detail: canonical,
    });
    return entry;
  }

  removeApprovedRoot(rootId: string): ApprovedRoot[] {
    const roots = this.getApprovedRoots();
    const removed = roots.find((r) => r.id === rootId);
    const next = roots.filter((r) => r.id !== rootId);
    this.backend.set('approvedRoots', next);
    if (removed) {
      this.logAudit({
        category: 'permission',
        action: 'approved_root_removed',
        riskLevel: 'low',
        outcome: 'success',
        detail: removed.path,
      });
    }
    return next;
  }

  isCommandExecutionEnabled(): boolean {
    return this.backend.get('commandExecutionEnabled') === true;
  }

  setCommandExecutionEnabled(enabled: boolean): boolean {
    const normalized = Boolean(enabled);
    this.backend.set('commandExecutionEnabled', normalized);
    this.logAudit({
      category: 'permission',
      action: normalized ? 'command_execution_enabled' : 'command_execution_disabled',
      riskLevel: normalized ? 'high' : 'low',
      outcome: 'allowed',
      detail: normalized
        ? 'Bounded workspace command runner explicitly opted in by user'
        : 'Bounded workspace command runner disabled',
    });
    return normalized;
  }

  getAuditLog(): AuditEvent[] {
    const raw = this.backend.get('auditEvents');
    return Array.isArray(raw) ? (raw as AuditEvent[]) : [];
  }

  logAudit(entry: Omit<AuditEvent, 'id' | 'timestamp'>): AuditEvent {
    const event: AuditEvent = {
      id: crypto.randomUUID(),
      timestamp: Date.now(),
      ...entry,
    };
    const existing = this.getAuditLog();
    const updated = [event, ...existing].slice(0, MAX_AUDIT_EVENTS);
    this.backend.set('auditEvents', updated);
    return event;
  }
}
