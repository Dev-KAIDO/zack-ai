/**
 * Memory, Skills & Knowledge Store — Zustand state bridging renderer views
 * cleanly to main-process stores via `window.electronAPI`.
 *
 * @module renderer/stores/memory-skills-store
 */

import { create } from 'zustand';
import type {
  KnowledgeSearchHit,
  KnowledgeSource,
  MemoryCategory,
  MemoryEntry,
  MemorySettings,
  MemorySyncScope,
  SkillInstallInput,
  SkillManifest,
} from '../../shared/types';

export interface StoreFeedback {
  ok: boolean;
  text: string;
}

const DEFAULT_SETTINGS: MemorySettings = {
  captureEnabled: true,
  retrievalEnabled: true,
  defaultProjectScope: 'local',
  excludedConversationIds: [],
  excludedFolders: [],
};

function extractError(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

interface MemorySkillsState {
  memories: MemoryEntry[];
  memorySettings: MemorySettings;
  skills: SkillManifest[];
  knowledgeSources: KnowledgeSource[];
  knowledgeHits: KnowledgeSearchHit[];
  loading: boolean;
  feedback: StoreFeedback | null;

  refreshMemory: () => Promise<void>;
  refreshSkills: () => Promise<void>;
  refreshKnowledge: () => Promise<void>;
  refreshAll: () => Promise<void>;

  createMemory: (input: {
    category: MemoryCategory;
    title: string;
    content: string;
    syncScope?: MemorySyncScope;
  }) => Promise<boolean>;
  updateMemory: (
    id: string,
    patch: { title?: string; content?: string; syncScope?: MemorySyncScope }
  ) => Promise<boolean>;
  removeMemory: (id: string) => Promise<void>;
  clearMemoryCategory: (category: MemoryCategory) => Promise<void>;
  updateMemorySettings: (patch: Partial<MemorySettings>) => Promise<void>;

  toggleSkill: (skillId: string, enabled: boolean) => Promise<void>;
  installSkill: (manifest: SkillInstallInput, userApproved: boolean) => Promise<boolean>;
  uninstallSkill: (skillId: string) => Promise<void>;

  pickAndAddKnowledgeSource: () => Promise<void>;
  reindexKnowledgeSource: (sourceId: string) => Promise<void>;
  removeKnowledgeSource: (sourceId: string) => Promise<void>;
  searchKnowledge: (query: string) => Promise<void>;

  clearFeedback: () => void;
}

export const useMemorySkillsStore = create<MemorySkillsState>((set, get) => ({
  memories: [],
  memorySettings: DEFAULT_SETTINGS,
  skills: [],
  knowledgeSources: [],
  knowledgeHits: [],
  loading: false,
  feedback: null,

  refreshMemory: async () => {
    const api = window.electronAPI?.memory;
    if (!api) return;
    const [memories, memorySettings] = await Promise.all([api.list(), api.getSettings()]);
    set({ memories, memorySettings });
  },

  refreshSkills: async () => {
    const api = window.electronAPI?.skills;
    if (!api) return;
    const skills = await api.list();
    set({ skills });
  },

  refreshKnowledge: async () => {
    const api = window.electronAPI?.knowledge;
    if (!api) return;
    const knowledgeSources = await api.listSources();
    set({ knowledgeSources });
  },

  refreshAll: async () => {
    set({ loading: true });
    try {
      await Promise.all([get().refreshMemory(), get().refreshSkills(), get().refreshKnowledge()]);
    } finally {
      set({ loading: false });
    }
  },

  createMemory: async (input) => {
    const api = window.electronAPI?.memory;
    if (!api) return false;
    try {
      const created = await api.create(input);
      set((s) => ({
        memories: [created, ...s.memories],
        feedback: null,
      }));
      return true;
    } catch (err) {
      set({ feedback: { ok: false, text: extractError(err, 'Failed to save memory.') } });
      return false;
    }
  },

  updateMemory: async (id, patch) => {
    const api = window.electronAPI?.memory;
    if (!api) return false;
    try {
      const updated = await api.update(id, patch);
      set((s) => ({
        memories: s.memories.map((m) => (m.id === id ? updated : m)),
        feedback: null,
      }));
      return true;
    } catch (err) {
      set({ feedback: { ok: false, text: extractError(err, 'Failed to update memory.') } });
      return false;
    }
  },

  removeMemory: async (id) => {
    const api = window.electronAPI?.memory;
    if (!api) return;
    await api.remove(id);
    set((s) => ({ memories: s.memories.filter((m) => m.id !== id) }));
  },

  clearMemoryCategory: async (category) => {
    const api = window.electronAPI?.memory;
    if (!api) return;
    await api.clearCategory(category);
    set((s) => ({ memories: s.memories.filter((m) => m.category !== category) }));
  },

  updateMemorySettings: async (patch) => {
    const api = window.electronAPI?.memory;
    if (!api) return;
    const updated = await api.updateSettings(patch);
    set({ memorySettings: updated });
  },

  toggleSkill: async (skillId, enabled) => {
    const api = window.electronAPI?.skills;
    if (!api) return;
    try {
      const skills = await api.toggle(skillId, enabled);
      set({ skills, feedback: null });
    } catch (err) {
      set({ feedback: { ok: false, text: extractError(err, 'Failed to toggle skill.') } });
    }
  },

  installSkill: async (manifest, userApproved) => {
    const api = window.electronAPI?.skills;
    if (!api) return false;
    try {
      await api.install(manifest, userApproved);
      await get().refreshSkills();
      set({ feedback: null });
      return true;
    } catch (err) {
      set({ feedback: { ok: false, text: extractError(err, 'Failed to install skill.') } });
      return false;
    }
  },

  uninstallSkill: async (skillId) => {
    const api = window.electronAPI?.skills;
    if (!api) return;
    try {
      const skills = await api.uninstall(skillId);
      set({ skills, feedback: null });
    } catch (err) {
      set({ feedback: { ok: false, text: extractError(err, 'Failed to uninstall skill.') } });
    }
  },

  pickAndAddKnowledgeSource: async () => {
    const api = window.electronAPI?.knowledge;
    if (!api) return;
    try {
      const added = await api.pickAndAddSource();
      if (added) {
        await get().refreshKnowledge();
      }
      set({ feedback: null });
    } catch (err) {
      set({ feedback: { ok: false, text: extractError(err, 'Failed to add folder.') } });
    }
  },

  reindexKnowledgeSource: async (sourceId) => {
    const api = window.electronAPI?.knowledge;
    if (!api) return;
    try {
      await api.reindexSource(sourceId);
      await get().refreshKnowledge();
      set({ feedback: null });
    } catch (err) {
      set({ feedback: { ok: false, text: extractError(err, 'Failed to reindex folder.') } });
    }
  },

  removeKnowledgeSource: async (sourceId) => {
    const api = window.electronAPI?.knowledge;
    if (!api) return;
    const nextSources = await api.removeSource(sourceId);
    set((s) => ({
      knowledgeSources: nextSources,
      knowledgeHits: s.knowledgeHits.filter((h) => h.sourceId !== sourceId),
    }));
  },

  searchKnowledge: async (query) => {
    const api = window.electronAPI?.knowledge;
    if (!api) return;
    const knowledgeHits = await api.search(query, 8);
    set({ knowledgeHits });
  },

  clearFeedback: () => set({ feedback: null }),
}));
