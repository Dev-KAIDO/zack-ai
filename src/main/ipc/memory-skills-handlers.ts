/**
 * Memory, Skills, and Local Knowledge Base IPC Handlers.
 *
 * @module main/ipc/memory-skills-handlers
 */

import { BrowserWindow, dialog, ipcMain } from 'electron';
import log from 'electron-log';
import { IPC } from '../../shared/constants/ipc-channels';
import type { MemoryCategory, MemorySettings, MemorySyncScope, SkillInstallInput } from '../../shared/types';
import type { KnowledgeIndexService } from '../knowledge/service';
import type { MemoryService } from '../memory/service';
import type { SkillsService } from '../skills/service';
import type { CloudSyncService } from '../sync/sync-engine';
import { validateSender } from './validator';

export function setupMemorySkillsKnowledgeIPC(deps: {
  mainWindow: BrowserWindow;
  memory: MemoryService;
  skills: SkillsService;
  knowledge: KnowledgeIndexService;
  sync?: CloudSyncService;
}): void {
  const { mainWindow, memory, skills, knowledge, sync } = deps;

  // ── Memory ──
  ipcMain.handle(IPC.MEMORY_LIST, (event, category?: unknown) => {
    if (!validateSender(event)) return [];
    const cat =
      category === 'preferences' || category === 'project' || category === 'episodic'
        ? (category as MemoryCategory)
        : undefined;
    return memory.list(cat);
  });

  ipcMain.handle(IPC.MEMORY_CREATE, (event, input: unknown) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
    const data = (input ?? {}) as {
      category?: unknown;
      title?: unknown;
      content?: unknown;
      source?: unknown;
      conversationId?: unknown;
      folderPath?: unknown;
      syncScope?: unknown;
    };
    const category: MemoryCategory =
      data.category === 'preferences' || data.category === 'project' || data.category === 'episodic'
        ? data.category
        : 'project';

    const created = memory.create({
      category,
      title: typeof data.title === 'string' ? data.title : '',
      content: typeof data.content === 'string' ? data.content : '',
      source: typeof data.source === 'string' ? data.source : undefined,
      conversationId: typeof data.conversationId === 'string' ? data.conversationId : undefined,
      folderPath: typeof data.folderPath === 'string' ? data.folderPath : undefined,
      syncScope:
        data.syncScope === 'local' || data.syncScope === 'cloud_eligible'
          ? (data.syncScope as MemorySyncScope)
          : undefined,
    });
    if (created.syncScope === 'cloud_eligible') {
      sync?.enqueueMutation({
        entityType: 'memory',
        entityId: created.id,
        operation: 'upsert',
        payload: { ...created },
      });
    }
    return created;
  });

  ipcMain.handle(IPC.MEMORY_UPDATE, (event, id: unknown, patch: unknown) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
    if (typeof id !== 'string') throw new Error('Invalid memory ID');
    const p = (patch ?? {}) as { title?: unknown; content?: unknown; syncScope?: unknown };
    const prev = memory.list().find((m) => m.id === id);
    const updated = memory.update(id, {
      title: typeof p.title === 'string' ? p.title : undefined,
      content: typeof p.content === 'string' ? p.content : undefined,
      syncScope:
        p.syncScope === 'local' || p.syncScope === 'cloud_eligible'
          ? (p.syncScope as MemorySyncScope)
          : undefined,
    });
    if (updated.syncScope === 'cloud_eligible') {
      sync?.enqueueMutation({
        entityType: 'memory',
        entityId: updated.id,
        operation: 'upsert',
        payload: { ...updated },
      });
    } else if (prev?.syncScope === 'cloud_eligible') {
      sync?.enqueueMutation({
        entityType: 'memory',
        entityId: updated.id,
        operation: 'delete',
        payload: { id: updated.id },
      });
    }
    return updated;
  });

  ipcMain.handle(IPC.MEMORY_DELETE, (event, id: unknown) => {
    if (!validateSender(event)) return;
    if (typeof id !== 'string') return;
    const prev = memory.list().find((m) => m.id === id);
    memory.remove(id);
    if (prev?.syncScope === 'cloud_eligible') {
      sync?.enqueueMutation({
        entityType: 'memory',
        entityId: id,
        operation: 'delete',
        payload: { id },
      });
    }
  });

  ipcMain.handle(IPC.MEMORY_CLEAR_CATEGORY, (event, category: unknown) => {
    if (!validateSender(event)) return;
    if (category === 'preferences' || category === 'project' || category === 'episodic') {
      const toDelete = memory.list(category).filter((m) => m.syncScope === 'cloud_eligible');
      memory.clearCategory(category);
      for (const m of toDelete) {
        sync?.enqueueMutation({
          entityType: 'memory',
          entityId: m.id,
          operation: 'delete',
          payload: { id: m.id },
        });
      }
    }
  });

  ipcMain.handle(IPC.MEMORY_GET_SETTINGS, (event) => {
    if (!validateSender(event)) return memory.getSettings();
    return memory.getSettings();
  });

  ipcMain.handle(IPC.MEMORY_UPDATE_SETTINGS, (event, patch: unknown) => {
    if (!validateSender(event)) return memory.getSettings();
    const safePatch =
      typeof patch === 'object' && patch !== null ? (patch as Partial<MemorySettings>) : {};
    return memory.updateSettings(safePatch);
  });

  ipcMain.handle(IPC.MEMORY_SEARCH_RELEVANT, (event, query: unknown, limit?: unknown) => {
    if (!validateSender(event)) return [];
    if (typeof query !== 'string') return [];
    const safeLimit = typeof limit === 'number' && Number.isFinite(limit) ? limit : 5;
    return memory.searchRelevant(query, safeLimit);
  });

  // ── Skills ──
  ipcMain.handle(IPC.SKILLS_LIST, (event) => {
    if (!validateSender(event)) return [];
    return skills.list();
  });

  ipcMain.handle(IPC.SKILLS_TOGGLE, (event, skillId: unknown, enabled: unknown) => {
    if (!validateSender(event)) return skills.list();
    if (typeof skillId !== 'string' || typeof enabled !== 'boolean') return skills.list();
    return skills.toggle(skillId, enabled);
  });

  ipcMain.handle(IPC.SKILLS_INSTALL, (event, input: unknown, userApproved: unknown) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
    return skills.install((input ?? {}) as SkillInstallInput, Boolean(userApproved));
  });

  ipcMain.handle(IPC.SKILLS_UNINSTALL, (event, skillId: unknown) => {
    if (!validateSender(event)) return skills.list();
    if (typeof skillId !== 'string') return skills.list();
    return skills.uninstall(skillId);
  });

  // ── Knowledge Base ──
  ipcMain.handle(IPC.KNOWLEDGE_LIST_SOURCES, (event) => {
    if (!validateSender(event)) return [];
    return knowledge.listSources();
  });

  ipcMain.handle(IPC.KNOWLEDGE_PICK_AND_ADD_SOURCE, async (event) => {
    if (!validateSender(event)) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'اختر مجلداً لفهرسته في قاعدة المعرفة المحلية',
      properties: ['openDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) {
      return null;
    }
    return knowledge.addAndIndexSource(res.filePaths[0]);
  });

  ipcMain.handle(IPC.KNOWLEDGE_REINDEX_SOURCE, (event, sourceId: unknown) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
    if (typeof sourceId !== 'string') throw new Error('Invalid source ID');
    return knowledge.reindexSource(sourceId);
  });

  ipcMain.handle(IPC.KNOWLEDGE_REMOVE_SOURCE, (event, sourceId: unknown) => {
    if (!validateSender(event)) return knowledge.listSources();
    if (typeof sourceId !== 'string') return knowledge.listSources();
    return knowledge.removeSource(sourceId);
  });

  ipcMain.handle(IPC.KNOWLEDGE_SEARCH, (event, query: unknown, limit?: unknown) => {
    if (!validateSender(event)) return [];
    if (typeof query !== 'string') return [];
    const safeLimit = typeof limit === 'number' && Number.isFinite(limit) ? limit : 6;
    return knowledge.search(query, safeLimit);
  });

  log.info('Memory, Skills & Knowledge IPC handlers registered');
}
