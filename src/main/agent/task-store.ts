/**
 * Task Store — Persistent storage and restart recovery for Agent Tasks.
 *
 * Enforces Master Plan v3.0 (§7.2):
 *  - Persists every task state transition
 *  - Marks in-flight tasks from previous sessions as `interrupted` on restart
 *
 * @module main/agent/task-store
 */

import Store from 'electron-store';
import type { AgentTask, AgentTaskStatus } from '../../shared/types';

const MAX_STORED_TASKS = 50;

const ACTIVE_AT_CRASH_STATUSES: ReadonlySet<AgentTaskStatus> = new Set([
  'queued',
  'planning',
  'awaiting_approval',
  'running',
  'verifying',
]);

export interface TaskStoreBackend {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
}

function createDefaultTaskBackend(): TaskStoreBackend {
  const store = new Store<{ tasks: AgentTask[] }>({
    name: 'zack-tasks',
    defaults: { tasks: [] },
  });
  return {
    get: (k) => store.get(k),
    set: (k, v) => store.set(k, v),
  };
}

export class TaskStore {
  private readonly backend: TaskStoreBackend;

  constructor(backend?: TaskStoreBackend) {
    this.backend = backend ?? createDefaultTaskBackend();
  }

  listTasks(): AgentTask[] {
    const raw = this.backend.get('tasks');
    return Array.isArray(raw) ? (raw as AgentTask[]) : [];
  }

  getTask(taskId: string): AgentTask | undefined {
    return this.listTasks().find((t) => t.id === taskId);
  }

  saveTask(task: AgentTask): void {
    const all = this.listTasks();
    const idx = all.findIndex((t) => t.id === task.id);
    const next = idx === -1 ? [task, ...all] : all.map((t, i) => (i === idx ? task : t));
    this.backend.set('tasks', next.slice(0, MAX_STORED_TASKS));
  }

  /**
   * Recover safely on startup: mark interrupted in-flight tasks clearly so
   * stale approvals or dead runs never silently resume without user awareness.
   */
  recoverInterruptedTasks(): AgentTask[] {
    const all = this.listTasks();
    let changed = false;
    const recovered = all.map((task) => {
      if (ACTIVE_AT_CRASH_STATUSES.has(task.status)) {
        changed = true;
        return {
          ...task,
          status: 'interrupted' as const,
          pendingApproval: undefined,
          updatedAt: Date.now(),
          error: task.error ?? 'توقفت المهمة بسبب إغلاق التطبيق أو إعادة تشغيله قبل الاكتمال.',
        };
      }
      return task;
    });

    if (changed) {
      this.backend.set('tasks', recovered);
    }
    return recovered;
  }
}
