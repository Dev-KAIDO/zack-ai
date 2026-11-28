/**
 * Cloud Sync & Backup IPC Handlers.
 *
 * Strictly validates sender & inputs, keeps Supabase session tokens inside Main Process
 * `SecureStorage`, and handles JSON backup save/open dialogs securely without secrets.
 *
 * @module main/ipc/sync-handlers
 */

import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import fs from 'fs';
import log from 'electron-log';
import path from 'path';
import { IPC } from '../../shared/constants/ipc-channels';
import type {
  ConflictResolutionStrategy,
  Conversation,
  StudyBookmark,
  StudyNote,
  SyncEntityType,
  SyncRecordSnapshot,
} from '../../shared/types';
import type { MemoryService } from '../memory/service';
import type { ModelRouter } from '../providers/router';
import type { PermissionPolicyService } from '../security/permission-policy';
import type { PreferencesStore } from '../storage/preferences-store';
import type { CloudSyncService } from '../sync/sync-engine';
import { validateSender } from './validator';

const MAX_BACKUP_BYTES = 20 * 1024 * 1024;

export function setupSyncIPC(deps: {
  mainWindow: BrowserWindow;
  sync: CloudSyncService;
  memory: MemoryService;
  preferences: PreferencesStore;
  router: ModelRouter;
  permissions: PermissionPolicyService;
}): void {
  const { mainWindow, sync, memory, preferences, router, permissions } = deps;

  ipcMain.handle(IPC.SYNC_GET_STATUS, (event) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
    return sync.getStatus();
  });

  ipcMain.handle(
    IPC.SYNC_CONFIGURE,
    (
      event,
      input: { supabaseUrl?: string; anonKey?: string; enabled?: boolean }
    ) => {
      if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
      return sync.configure({
        supabaseUrl: input?.supabaseUrl ?? '',
        anonKey: input?.anonKey,
        enabled: Boolean(input?.enabled),
      });
    }
  );

  ipcMain.handle(IPC.SYNC_SIGN_IN, async (event, email: unknown, password: unknown) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
    if (typeof email !== 'string' || typeof password !== 'string') {
      throw new Error('البريد الإلكتروني وكلمة المرور مطلوبان.');
    }
    return sync.signIn(email, password);
  });

  ipcMain.handle(IPC.SYNC_SIGN_UP, async (event, email: unknown, password: unknown) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
    if (typeof email !== 'string' || typeof password !== 'string') {
      throw new Error('البريد الإلكتروني وكلمة المرور مطلوبان.');
    }
    return sync.signUp(email, password);
  });

  ipcMain.handle(IPC.SYNC_SIGN_OUT, async (event) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
    return sync.signOut();
  });

  ipcMain.handle(
    IPC.SYNC_ENQUEUE,
    (
      event,
      item: {
        entityType: SyncEntityType;
        entityId: string;
        operation: 'upsert' | 'delete';
        payload: Record<string, unknown>;
      }
    ) => {
      if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
      return sync.enqueueMutation(item);
    }
  );

  ipcMain.handle(IPC.SYNC_RUN_NOW, async (event, localSnapshots?: SyncRecordSnapshot[]) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
    // Also attach local cloud_eligible memories automatically to snapshot set
    const memorySnapshots: SyncRecordSnapshot[] = memory
      .list()
      .filter((m) => m.syncScope === 'cloud_eligible')
      .map((m) => ({
        id: m.id,
        entityType: 'memory' as const,
        version: 1,
        checksum: '',
        updatedAt: m.updatedAt,
        payload: m as unknown as Record<string, unknown>,
      }));

    const combined = [...(localSnapshots ?? []), ...memorySnapshots];
    const result = await sync.syncNow(combined);

    // Apply any remote cloud_eligible memory changes cleanly into local MemoryService
    for (const r of result.appliedRemote) {
      if (r.entityType !== 'memory') continue;
      try {
        if (r.deletedAt) {
          memory.remove(r.id);
        } else if (!memory.list().some((m) => m.id === r.id)) {
          memory.create({
            id: r.id,
            category: 'project',
            title: String(r.payload.title ?? 'Synced Memory'),
            content: String(r.payload.content ?? ''),
            source: 'cloud_sync',
            syncScope: 'cloud_eligible',
          });
        } else {
          memory.update(r.id, {
            title: String(r.payload.title ?? ''),
            content: String(r.payload.content ?? ''),
            syncScope: 'cloud_eligible',
          });
        }
      } catch {
        // Respect secret guard / disabled capture rules
      }
    }

    return result;
  });

  ipcMain.handle(IPC.SYNC_LIST_CONFLICTS, (event) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
    return sync.listConflicts();
  });

  ipcMain.handle(
    IPC.SYNC_RESOLVE_CONFLICT,
    (event, conflictId: unknown, strategy: unknown) => {
      if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
      if (typeof conflictId !== 'string') throw new Error('Invalid conflictId');
      const strat = strategy as ConflictResolutionStrategy;
      if (strat !== 'keep_local' && strat !== 'keep_remote' && strat !== 'preserve_both') {
        throw new Error('Invalid resolution strategy');
      }
      const res = sync.resolveConflict(conflictId, strat);
      if (res.resolvedRecord?.entityType === 'memory') {
        const rec = res.resolvedRecord;
        try {
          if (rec.deletedAt) {
            memory.remove(rec.id);
          } else if (!memory.list().some((m) => m.id === rec.id)) {
            memory.create({
              id: rec.id,
              category: 'project',
              title: String(rec.payload.title ?? 'Synced Memory'),
              content: String(rec.payload.content ?? ''),
              source: 'cloud_sync',
              syncScope: 'cloud_eligible',
            });
          } else {
            memory.update(rec.id, {
              title: String(rec.payload.title ?? ''),
              content: String(rec.payload.content ?? ''),
              syncScope: 'cloud_eligible',
            });
          }
        } catch {
          // Ignore excluded/invalid state cleanly
        }
      }
      return res;
    }
  );

  ipcMain.handle(
    IPC.SYNC_EXPORT_BACKUP,
    async (
      event,
      clientData: {
        conversations: Conversation[];
        studyBookmarks: StudyBookmark[];
        studyNotes: StudyNote[];
      }
    ) => {
      if (!validateSender(event)) throw new Error('Unauthorized IPC sender');

      const result = await dialog.showSaveDialog(mainWindow, {
        title: 'تصدير نسخة احتياطية من Zack AI (بدون مفاتيح سرية)',
        defaultPath: `zack-ai-backup-${new Date().toISOString().slice(0, 10)}.json`,
        filters: [{ name: 'JSON Backup', extensions: ['json'] }],
      });

      if (result.canceled || !result.filePath) {
        return { savedPath: null };
      }

      const bundle = sync.buildBackupBundle({
        appVersion: app.getVersion(),
        conversations: clientData?.conversations ?? [],
        studyBookmarks: clientData?.studyBookmarks ?? [],
        studyNotes: clientData?.studyNotes ?? [],
        memories: memory.list(),
        memorySettings: memory.getSettings(),
        petSettings: preferences.getPetSettings(),
        voiceSettings: preferences.getVoiceSettings(),
        routingPolicy: router.getPolicy(),
      });

      fs.writeFileSync(result.filePath, JSON.stringify(bundle, null, 2), 'utf8');
      permissions.logAudit({
        category: 'tool',
        action: 'backup_exported',
        riskLevel: 'low',
        outcome: 'success',
        detail: path.basename(result.filePath),
      });

      return { savedPath: result.filePath };
    }
  );

  ipcMain.handle(IPC.SYNC_IMPORT_BACKUP, async (event) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');

    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'استيراد نسخة احتياطية لـ Zack AI',
      filters: [{ name: 'JSON Backup', extensions: ['json'] }],
      properties: ['openFile'],
    });

    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }

    const filePath = path.resolve(result.filePaths[0]);
    const st = fs.lstatSync(filePath);
    if (st.isSymbolicLink() || !st.isFile() || st.size > MAX_BACKUP_BYTES) {
      throw new Error('ملف النسخة الاحتياطية غير صالح أو يتجاوز الحجم المسموح (20 MB).');
    }

    const raw = fs.readFileSync(filePath, 'utf8');
    const bundle = sync.parseAndValidateBackup(raw);

    // Apply main-process preferences & non-secret memories safely
    if (bundle.memorySettings) {
      memory.updateSettings(bundle.memorySettings);
    }
    if (bundle.petSettings) {
      preferences.updatePetSettings(bundle.petSettings);
    }
    if (bundle.voiceSettings) {
      preferences.updateVoiceSettings(bundle.voiceSettings);
    }
    if (bundle.routingPolicy) {
      router.updatePolicy(bundle.routingPolicy);
    }
    for (const m of bundle.memories) {
      try {
        if (!memory.list().some((existing) => existing.id === m.id)) {
          memory.create({
            id: m.id,
            category: m.category,
            title: m.title,
            content: m.content,
            source: m.source || 'backup',
            syncScope: m.syncScope,
          });
        }
      } catch {
        // Respect existing privacy exclusions / disabled capture cleanly
      }
    }

    permissions.logAudit({
      category: 'tool',
      action: 'backup_imported',
      riskLevel: 'medium',
      outcome: 'allowed',
      detail: `${bundle.conversations.length} chats, ${bundle.memories.length} memories`,
    });

    return bundle;
  });

  log.info('Cloud Sync & Backup IPC handlers registered');
}
