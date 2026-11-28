/**
 * Memory Service — Selective, user-controlled long-term memory.
 *
 * Enforces Master Plan v3.0 (§9):
 *  - Separate categories: preferences, project, episodic (never mixed with Knowledge Base)
 *  - Blocks sensitive secrets/tokens/passwords from storage by default
 *  - Respects capture/retrieval toggles and excluded conversations/folders
 *  - Relevance-based retrieval limited to top matches needed for current task
 *
 * @module main/memory/service
 */

import Store from 'electron-store';
import crypto from 'crypto';
import type { MemoryCategory, MemoryEntry, MemorySettings, MemorySyncScope } from '../../shared/types';
import { isPathInsideRoot } from '../security/path-guard';
import type { PermissionPolicyService } from '../security/permission-policy';

const MAX_MEMORY_ENTRIES = 500;

export const DEFAULT_MEMORY_SETTINGS: MemorySettings = {
  captureEnabled: true,
  retrievalEnabled: true,
  defaultProjectScope: 'local',
  excludedConversationIds: [],
  excludedFolders: [],
};

const SENSITIVE_PATTERNS: RegExp[] = [
  /AIza[0-9A-Za-z_-]{20,}/,
  /\bsk-[A-Za-z0-9_-]{16,}\b/,
  /\bgh[po]_[A-Za-z0-9]{20,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /(password|passcode|secret_key|api_key|access_token)\s*[:=]\s*\S+/i,
  /\bBearer\s+[A-Za-z0-9._-]{16,}\b/i,
];

export function containsSensitiveSecret(text: string): boolean {
  return SENSITIVE_PATTERNS.some((re) => re.test(text));
}

export function tokenizeSearchText(text: string): string[] {
  const matches = text.toLowerCase().match(/[\p{L}\p{N}_]{2,}/gu);
  return matches ? Array.from(new Set(matches)) : [];
}

export interface MemoryBackend {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
}

function createDefaultMemoryBackend(): MemoryBackend {
  const store = new Store<{ entries: MemoryEntry[]; settings: MemorySettings }>({
    name: 'zack-memory',
    defaults: { entries: [], settings: DEFAULT_MEMORY_SETTINGS },
  });
  return {
    get: (k) => store.get(k),
    set: (k, v) => store.set(k, v),
  };
}

export class MemoryService {
  private readonly backend: MemoryBackend;
  private readonly permissions?: PermissionPolicyService;

  constructor(deps?: { backend?: MemoryBackend; permissions?: PermissionPolicyService }) {
    this.backend = deps?.backend ?? createDefaultMemoryBackend();
    this.permissions = deps?.permissions;
  }

  private getEntries(): MemoryEntry[] {
    const raw = this.backend.get('entries');
    return Array.isArray(raw) ? (raw as MemoryEntry[]) : [];
  }

  private saveEntries(entries: MemoryEntry[]): void {
    this.backend.set('entries', entries.slice(0, MAX_MEMORY_ENTRIES));
  }

  getSettings(): MemorySettings {
    const raw = this.backend.get('settings') as Partial<MemorySettings> | undefined;
    return {
      captureEnabled:
        typeof raw?.captureEnabled === 'boolean'
          ? raw.captureEnabled
          : DEFAULT_MEMORY_SETTINGS.captureEnabled,
      retrievalEnabled:
        typeof raw?.retrievalEnabled === 'boolean'
          ? raw.retrievalEnabled
          : DEFAULT_MEMORY_SETTINGS.retrievalEnabled,
      defaultProjectScope:
        raw?.defaultProjectScope === 'cloud_eligible' ? 'cloud_eligible' : 'local',
      excludedConversationIds: Array.isArray(raw?.excludedConversationIds)
        ? raw.excludedConversationIds.filter((x): x is string => typeof x === 'string')
        : [],
      excludedFolders: Array.isArray(raw?.excludedFolders)
        ? raw.excludedFolders.filter((x): x is string => typeof x === 'string')
        : [],
    };
  }

  updateSettings(patch: Partial<MemorySettings>): MemorySettings {
    const cur = this.getSettings();
    const next: MemorySettings = {
      captureEnabled:
        typeof patch.captureEnabled === 'boolean' ? patch.captureEnabled : cur.captureEnabled,
      retrievalEnabled:
        typeof patch.retrievalEnabled === 'boolean' ? patch.retrievalEnabled : cur.retrievalEnabled,
      defaultProjectScope:
        patch.defaultProjectScope === 'cloud_eligible' || patch.defaultProjectScope === 'local'
          ? patch.defaultProjectScope
          : cur.defaultProjectScope,
      excludedConversationIds: Array.isArray(patch.excludedConversationIds)
        ? Array.from(new Set(patch.excludedConversationIds.filter((x) => typeof x === 'string' && x.trim())))
        : cur.excludedConversationIds,
      excludedFolders: Array.isArray(patch.excludedFolders)
        ? Array.from(new Set(patch.excludedFolders.filter((x) => typeof x === 'string' && x.trim())))
        : cur.excludedFolders,
    };
    this.backend.set('settings', next);
    return next;
  }

  list(category?: MemoryCategory): MemoryEntry[] {
    const all = this.getEntries();
    return category ? all.filter((e) => e.category === category) : all;
  }

  create(input: {
    id?: string;
    category: MemoryCategory;
    title: string;
    content: string;
    source?: string;
    conversationId?: string;
    folderPath?: string;
    syncScope?: MemorySyncScope;
  }): MemoryEntry {
    const settings = this.getSettings();
    if (!settings.captureEnabled) {
      throw new Error('إنشاء الذكريات معطّل حالياً في مركز الذاكرة.');
    }

    if (input.conversationId && settings.excludedConversationIds.includes(input.conversationId)) {
      throw new Error('هذه المحادثة مستبعدة من الحفظ في الذاكرة.');
    }

    if (
      input.folderPath &&
      settings.excludedFolders.some((f) => isPathInsideRoot(f, input.folderPath!))
    ) {
      throw new Error('هذا المجلد مستبعد من الحفظ في الذاكرة.');
    }

    const title = input.title.trim();
    const content = input.content.trim();
    if (!title || !content) {
      throw new Error('عنوان الذكرى ومحتواها مطلوبان.');
    }

    if (containsSensitiveSecret(`${title}\n${content}`)) {
      this.permissions?.logAudit({
        category: 'permission',
        action: 'memory_secret_blocked',
        riskLevel: 'high',
        outcome: 'denied',
        detail: `Blocked storing sensitive secret pattern in memory "${title}"`,
      });
      throw new Error('تم منع حفظ معلومات حساسة (مفتاح API أو كلمة مرور أو رمز سري) في الذاكرة.');
    }

    const now = Date.now();
    const entry: MemoryEntry = {
      id: input.id?.trim() || crypto.randomUUID(),
      category: input.category,
      title,
      content,
      source: input.source?.trim() || 'manual',
      conversationId: input.conversationId,
      folderPath: input.folderPath,
      syncScope:
        input.syncScope ??
        (input.category === 'project' ? settings.defaultProjectScope : 'local'),
      createdAt: now,
      updatedAt: now,
    };

    this.saveEntries([entry, ...this.getEntries()]);
    return entry;
  }

  update(
    id: string,
    patch: { title?: string; content?: string; syncScope?: MemorySyncScope }
  ): MemoryEntry {
    const entries = this.getEntries();
    const idx = entries.findIndex((e) => e.id === id);
    if (idx === -1) {
      throw new Error('الذكرى غير موجودة.');
    }

    const cur = entries[idx];
    const nextTitle = typeof patch.title === 'string' && patch.title.trim() ? patch.title.trim() : cur.title;
    const nextContent =
      typeof patch.content === 'string' && patch.content.trim() ? patch.content.trim() : cur.content;

    if (containsSensitiveSecret(`${nextTitle}\n${nextContent}`)) {
      throw new Error('تم منع حفظ معلومات حساسة في الذاكرة.');
    }

    const updated: MemoryEntry = {
      ...cur,
      title: nextTitle,
      content: nextContent,
      syncScope: patch.syncScope ?? cur.syncScope,
      updatedAt: Date.now(),
    };

    entries[idx] = updated;
    this.saveEntries(entries);
    return updated;
  }

  remove(id: string): void {
    this.saveEntries(this.getEntries().filter((e) => e.id !== id));
  }

  clearCategory(category: MemoryCategory): void {
    this.saveEntries(this.getEntries().filter((e) => e.category !== category));
  }

  /**
   * Retrieve top relevant memories filtered by exclusion rules and retrieval toggle.
   */
  searchRelevant(query: string, limit = 5): MemoryEntry[] {
    const settings = this.getSettings();
    if (!settings.retrievalEnabled) {
      return [];
    }

    const queryTokens = tokenizeSearchText(query);
    const eligible = this.getEntries().filter((entry) => {
      if (entry.conversationId && settings.excludedConversationIds.includes(entry.conversationId)) {
        return false;
      }
      if (
        entry.folderPath &&
        settings.excludedFolders.some((f) => isPathInsideRoot(f, entry.folderPath!))
      ) {
        return false;
      }
      return true;
    });

    if (queryTokens.length === 0) {
      return eligible.slice(0, limit);
    }

    const scored = eligible
      .map((entry) => {
        const titleLower = entry.title.toLowerCase();
        const contentLower = entry.content.toLowerCase();
        let score = 0;
        for (const tok of queryTokens) {
          if (titleLower.includes(tok)) score += 3;
          if (contentLower.includes(tok)) score += 1;
        }
        return { entry, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || b.entry.updatedAt - a.entry.updatedAt);

    return scored.slice(0, limit).map((x) => x.entry);
  }
}
