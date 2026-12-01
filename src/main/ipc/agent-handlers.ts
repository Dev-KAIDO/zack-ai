/**
 * Agent IPC Handlers — Exposes safe task orchestration, approved directory
 * picker, rollback undo, and audit trail to the main renderer.
 *
 * @module main/ipc/agent-handlers
 */

import { BrowserWindow, dialog, ipcMain } from 'electron';
import log from 'electron-log';
import { IPC } from '../../shared/constants/ipc-channels';
import type { AgentOrchestrator } from '../agent/orchestrator';
import type { TaskStore } from '../agent/task-store';
import type { PermissionPolicyService } from '../security/permission-policy';
import type { RollbackJournal } from '../tools/rollback-journal';
import { validateSender } from './validator';
import { getCommandPolicyStatus } from '../tools/workspace-command-tool';

/**
 * Register IPC handlers for Agent tasks, approvals, approved roots, rollback, and audit log.
 */
export function setupAgentIPC(deps: {
  mainWindow: BrowserWindow;
  orchestrator: AgentOrchestrator;
  taskStore: TaskStore;
  permissions: PermissionPolicyService;
  rollback: RollbackJournal;
}): void {
  const { mainWindow, orchestrator, taskStore, permissions, rollback } = deps;

  ipcMain.handle(IPC.AGENT_START_TASK, (event, goal: unknown, options?: unknown) => {
    if (!validateSender(event)) {
      throw new Error('Unauthorized IPC sender');
    }
    if (typeof goal !== 'string' || !goal.trim()) {
      throw new Error('هدف المهمة غير صالح.');
    }
    const opts =
      typeof options === 'object' && options !== null
        ? (options as { model?: string; providerId?: string; maxSteps?: number; skillId?: string })
        : undefined;
    return orchestrator.startTask(goal, opts);
  });

  ipcMain.handle(IPC.AGENT_CANCEL_TASK, (event, taskId: unknown) => {
    if (!validateSender(event)) return;
    if (typeof taskId !== 'string' || !taskId) return;
    orchestrator.cancelTask(taskId);
  });

  ipcMain.handle(
    IPC.AGENT_RESPOND_APPROVAL,
    (event, taskId: unknown, approvalId: unknown, approved: unknown) => {
      if (!validateSender(event)) return;
      if (typeof taskId !== 'string' || typeof approvalId !== 'string' || typeof approved !== 'boolean') {
        return;
      }
      orchestrator.respondApproval(taskId, approvalId, approved);
    }
  );

  ipcMain.handle(IPC.AGENT_GET_TASKS, (event) => {
    if (!validateSender(event)) return [];
    return taskStore.listTasks();
  });

  ipcMain.handle(IPC.AGENT_GET_ROOTS, (event) => {
    if (!validateSender(event)) return [];
    return permissions.getApprovedRoots();
  });

  ipcMain.handle(IPC.AGENT_PICK_AND_ADD_ROOT, async (event) => {
    if (!validateSender(event)) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'اختر مجلداً معتمداً يمكن لـ Zack العمل داخله',
      properties: ['openDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }
    return permissions.addApprovedRoot(result.filePaths[0]);
  });

  ipcMain.handle(IPC.AGENT_REMOVE_ROOT, (event, rootId: unknown) => {
    if (!validateSender(event)) return [];
    if (typeof rootId !== 'string') return permissions.getApprovedRoots();
    return permissions.removeApprovedRoot(rootId);
  });

  ipcMain.handle(IPC.AGENT_GET_ROLLBACKS, (event) => {
    if (!validateSender(event)) return [];
    return rollback.listEntries();
  });

  ipcMain.handle(IPC.AGENT_UNDO_ROLLBACK, (event, rollbackId: unknown) => {
    if (!validateSender(event)) return { success: false, message: 'Unauthorized' };
    if (typeof rollbackId !== 'string') return { success: false, message: 'Invalid ID' };

    const res = rollback.undo(rollbackId, permissions.getApprovedRootPaths());
    permissions.logAudit({
      category: 'rollback',
      action: 'undo_file_operation',
      riskLevel: 'medium',
      outcome: res.success ? 'success' : 'error',
      detail: `${rollbackId}: ${res.message}`,
    });
    return res;
  });

  ipcMain.handle(IPC.AGENT_GET_AUDIT_LOG, (event) => {
    if (!validateSender(event)) return [];
    return permissions.getAuditLog();
  });

  ipcMain.handle(IPC.AGENT_GET_COMMAND_POLICY, (event) => {
    if (!validateSender(event)) return getCommandPolicyStatus(false);
    return getCommandPolicyStatus(permissions.isCommandExecutionEnabled());
  });

  ipcMain.handle(IPC.AGENT_SET_COMMAND_POLICY, (event, enabled: unknown) => {
    if (!validateSender(event)) {
      return getCommandPolicyStatus(permissions.isCommandExecutionEnabled());
    }
    const next = permissions.setCommandExecutionEnabled(Boolean(enabled));
    return getCommandPolicyStatus(next);
  });

  log.info('Agent IPC handlers registered');
}
