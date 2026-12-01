/**
 * Agent Store — Zustand state for tasks, approvals, approved roots, rollback, and audit trail.
 *
 * @module renderer/stores/agent-store
 */

import { create } from 'zustand';
import type {
  AgentTask,
  ApprovedRoot,
  AuditEvent,
  CommandPolicyStatus,
  RollbackEntry,
} from '../../shared/types';

interface AgentState {
  tasks: AgentTask[];
  approvedRoots: ApprovedRoot[];
  rollbacks: RollbackEntry[];
  auditLog: AuditEvent[];
  commandPolicy: CommandPolicyStatus | null;
  feedback: string | null;
  initialized: boolean;

  initialize: () => Promise<void>;
  refreshAll: () => Promise<void>;
  setCommandPolicy: (enabled: boolean) => Promise<void>;
  startTask: (
    goal: string,
    options?: { model?: string; providerId?: string; skillId?: string }
  ) => Promise<void>;
  cancelTask: (taskId: string) => Promise<void>;
  respondApproval: (taskId: string, approvalId: string, approved: boolean) => Promise<void>;
  pickAndAddApprovedRoot: () => Promise<void>;
  removeApprovedRoot: (rootId: string) => Promise<void>;
  undoRollback: (rollbackId: string) => Promise<void>;
  clearFeedback: () => void;
}

let agentListenerAttached = false;

export const useAgentStore = create<AgentState>((set, get) => ({
  tasks: [],
  approvedRoots: [],
  rollbacks: [],
  auditLog: [],
  commandPolicy: null,
  feedback: null,
  initialized: false,

  initialize: async () => {
    if (!agentListenerAttached && typeof window !== 'undefined') {
      agentListenerAttached = true;
      window.electronAPI?.agent?.onTaskUpdated((updatedTask) => {
        set((state) => {
          const exists = state.tasks.some((t) => t.id === updatedTask.id);
          const nextTasks = exists
            ? state.tasks.map((t) => (t.id === updatedTask.id ? updatedTask : t))
            : [updatedTask, ...state.tasks];
          return { tasks: nextTasks };
        });

        // Refresh rollback/audit panels when task reaches completion/failure/cancellation
        if (
          updatedTask.status === 'completed' ||
          updatedTask.status === 'failed' ||
          updatedTask.status === 'cancelled'
        ) {
          void get().refreshAll();
        }
      });
    }

    await get().refreshAll();
    set({ initialized: true });
  },

  refreshAll: async () => {
    const api = window.electronAPI?.agent;
    if (!api) return;
    const [tasks, approvedRoots, rollbacks, auditLog, commandPolicy] = await Promise.all([
      api.getTasks(),
      api.getApprovedRoots(),
      api.getRollbacks(),
      api.getAuditLog(),
      api.getCommandPolicy?.() ?? Promise.resolve(null),
    ]);
    set({ tasks, approvedRoots, rollbacks, auditLog, commandPolicy });
  },

  setCommandPolicy: async (enabled) => {
    const api = window.electronAPI?.agent;
    if (!api?.setCommandPolicy) return;
    const commandPolicy = await api.setCommandPolicy(enabled);
    set({ commandPolicy });
    await get().refreshAll();
  },

  startTask: async (goal, options) => {
    const api = window.electronAPI?.agent;
    if (!api) return;
    const task = await api.startTask(goal, options);
    set((s) => ({
      tasks: [task, ...s.tasks.filter((t) => t.id !== task.id)],
      feedback: null,
    }));
  },

  cancelTask: async (taskId) => {
    await window.electronAPI?.agent?.cancelTask(taskId);
  },

  respondApproval: async (taskId, approvalId, approved) => {
    await window.electronAPI?.agent?.respondApproval(taskId, approvalId, approved);
  },

  pickAndAddApprovedRoot: async () => {
    try {
      const added = await window.electronAPI?.agent?.pickAndAddApprovedRoot();
      if (added) {
        await get().refreshAll();
      }
    } catch (err) {
      set({ feedback: err instanceof Error ? err.message : 'تعذر إضافة المجلد.' });
    }
  },

  removeApprovedRoot: async (rootId) => {
    const updated = await window.electronAPI?.agent?.removeApprovedRoot(rootId);
    if (updated) {
      set({ approvedRoots: updated });
      await get().refreshAll();
    }
  },

  undoRollback: async (rollbackId) => {
    const res = await window.electronAPI?.agent?.undoRollback(rollbackId);
    if (res) {
      set({ feedback: res.message });
      await get().refreshAll();
    }
  },

  clearFeedback: () => set({ feedback: null }),
}));
