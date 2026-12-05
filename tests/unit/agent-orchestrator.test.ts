import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  screen: { getAllDisplays: () => [] },
  shell: { openExternal: vi.fn() },
}));

vi.mock('electron-store', () => ({
  default: class MockStore {},
}));

vi.mock('electron-log', () => ({
  default: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

import { AgentOrchestrator, type AgentPlanner } from '../../src/main/agent/orchestrator';
import { TaskStore, type TaskStoreBackend } from '../../src/main/agent/task-store';
import {
  PermissionPolicyService,
  type PermissionsBackend,
} from '../../src/main/security/permission-policy';
import { createDefaultToolRegistry } from '../../src/main/tools/registry';
import { RollbackJournal, type RollbackBackend } from '../../src/main/tools/rollback-journal';
import { writeFileTool } from '../../src/main/tools/file-tools';
import {
  validateWorkspaceCommandArgs,
  workspaceCommandTool,
} from '../../src/main/tools/workspace-command-tool';
import type { AgentTask } from '../../src/shared/types';

function createMemBackend<T = unknown>(): { get(k: string): T | undefined; set(k: string, v: T): void } {
  const m = new Map<string, T>();
  return {
    get: (k) => m.get(k),
    set: (k, v) => {
      m.set(k, v);
    },
  };
}

function waitForTerminalStatus(tasks: AgentTask[], id: string, timeoutMs = 3000): Promise<AgentTask> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const timer = setInterval(() => {
      const found = tasks.find((t) => t.id === id);
      if (
        found &&
        (found.status === 'completed' ||
          found.status === 'failed' ||
          found.status === 'cancelled' ||
          found.status === 'interrupted')
      ) {
        clearInterval(timer);
        resolve(found);
      } else if (Date.now() - started > timeoutMs) {
        clearInterval(timer);
        reject(new Error(`Timed out waiting for task ${id}, last status=${found?.status}`));
      }
    }, 10);
  });
}

describe('AgentOrchestrator & TaskStore', () => {
  let root: string;
  let canonicalRoot: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zack-agent-'));
    canonicalRoot = fs.realpathSync(root);
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('executes low-risk step automatically, pauses for medium-risk approval, verifies, and completes', async () => {
    const taskStore = new TaskStore(createMemBackend() as unknown as TaskStoreBackend);
    const permissions = new PermissionPolicyService(createMemBackend() as unknown as PermissionsBackend);
    permissions.addApprovedRoot(canonicalRoot);
    const rollback = new RollbackJournal(createMemBackend() as unknown as RollbackBackend);
    const tools = createDefaultToolRegistry();

    const targetFile = path.join(canonicalRoot, 'hello.txt');
    const planner: AgentPlanner = {
      planSteps: async () => [
        {
          title: 'List approved directory',
          toolName: 'list_directory',
          args: { path: canonicalRoot },
          expectedOutcome: 'Directory listed',
        },
        {
          title: 'Create hello.txt',
          toolName: 'create_file',
          args: { path: targetFile, content: 'Hello Zack!' },
          expectedOutcome: 'hello.txt created',
        },
      ],
    };

    const snapshots: AgentTask[] = [];
    let approvedOnce = false;

    const orchestrator = new AgentOrchestrator({
      taskStore,
      tools,
      permissions,
      rollback,
      planner,
      onTaskUpdated: (t) => {
        const idx = snapshots.findIndex((x) => x.id === t.id);
        if (idx === -1) snapshots.push(t);
        else snapshots[idx] = t;

        if (t.status === 'awaiting_approval' && t.pendingApproval && !approvedOnce) {
          approvedOnce = true;
          setImmediate(() => orchestrator.respondApproval(t.id, t.pendingApproval!.id, true));
        }
      },
    });

    const task = orchestrator.startTask('Create hello.txt');
    const finished = await waitForTerminalStatus(snapshots, task.id);

    expect(finished.status).toBe('completed');
    expect(finished.steps).toHaveLength(2);
    expect(finished.steps.every((s) => s.verified === true)).toBe(true);
    expect(fs.readFileSync(targetFile, 'utf8')).toBe('Hello Zack!');
    expect(rollback.listEntries()).toHaveLength(1);
  });

  it('cancels task without modifying filesystem when user rejects approval', async () => {
    const taskStore = new TaskStore(createMemBackend() as unknown as TaskStoreBackend);
    const permissions = new PermissionPolicyService(createMemBackend() as unknown as PermissionsBackend);
    permissions.addApprovedRoot(canonicalRoot);
    const rollback = new RollbackJournal(createMemBackend() as unknown as RollbackBackend);
    const tools = createDefaultToolRegistry();

    const targetFile = path.join(canonicalRoot, 'blocked.txt');
    const planner: AgentPlanner = {
      planSteps: async () => [
        {
          title: 'Create blocked.txt',
          toolName: 'create_file',
          args: { path: targetFile, content: 'should not exist' },
          expectedOutcome: 'File created',
        },
      ],
    };

    const snapshots: AgentTask[] = [];
    const orchestrator = new AgentOrchestrator({
      taskStore,
      tools,
      permissions,
      rollback,
      planner,
      onTaskUpdated: (t) => {
        const idx = snapshots.findIndex((x) => x.id === t.id);
        if (idx === -1) snapshots.push(t);
        else snapshots[idx] = t;

        if (t.status === 'awaiting_approval' && t.pendingApproval) {
          setImmediate(() => orchestrator.respondApproval(t.id, t.pendingApproval!.id, false));
        }
      },
    });

    const task = orchestrator.startTask('Try creating blocked file');
    const finished = await waitForTerminalStatus(snapshots, task.id);

    expect(finished.status).toBe('cancelled');
    expect(finished.steps[0].status).toBe('rejected');
    expect(fs.existsSync(targetFile)).toBe(false);
  });

  it('blocks unlisted tools and outside-root path escapes with audit log entry', async () => {
    const taskStore = new TaskStore(createMemBackend() as unknown as TaskStoreBackend);
    const permissions = new PermissionPolicyService(createMemBackend() as unknown as PermissionsBackend);
    permissions.addApprovedRoot(canonicalRoot);
    const rollback = new RollbackJournal(createMemBackend() as unknown as RollbackBackend);
    const tools = createDefaultToolRegistry();

    const outsideFile = path.join(path.dirname(canonicalRoot), 'escape.txt');
    const planner: AgentPlanner = {
      planSteps: async () => [
        {
          title: 'Escape attempt',
          toolName: 'create_file',
          args: { path: outsideFile, content: 'hack' },
          expectedOutcome: 'Should fail',
        },
      ],
    };

    const snapshots: AgentTask[] = [];
    const orchestrator = new AgentOrchestrator({
      taskStore,
      tools,
      permissions,
      rollback,
      planner,
      onTaskUpdated: (t) => {
        const idx = snapshots.findIndex((x) => x.id === t.id);
        if (idx === -1) snapshots.push(t);
        else snapshots[idx] = t;
      },
    });

    const task = orchestrator.startTask('Escape test');
    const finished = await waitForTerminalStatus(snapshots, task.id);

    expect(finished.status).toBe('failed');
    expect(fs.existsSync(outsideFile)).toBe(false);
    expect(permissions.getAuditLog().some((e) => e.outcome === 'denied')).toBe(true);
  });

  it('recovers in-flight tasks from previous sessions as interrupted', () => {
    const store = new TaskStore(createMemBackend() as unknown as TaskStoreBackend);
    store.saveTask({
      id: 'crashed-task',
      goal: 'Old running task',
      status: 'running',
      createdAt: 1000,
      updatedAt: 1000,
      maxSteps: 8,
      timeoutMs: 60000,
      steps: [],
    });

    const recovered = store.recoverInterruptedTasks();
    expect(recovered[0].status).toBe('interrupted');
  });

  it('iteratively observes failed steps and replans bounded recovery without exceeding maxSteps (AUD-003)', async () => {
    const taskStore = new TaskStore(createMemBackend() as unknown as TaskStoreBackend);
    const permissions = new PermissionPolicyService(createMemBackend() as unknown as PermissionsBackend);
    permissions.addApprovedRoot(canonicalRoot);
    const rollback = new RollbackJournal(createMemBackend() as unknown as RollbackBackend);
    const tools = createDefaultToolRegistry();

    const actualFile = path.join(canonicalRoot, 'found-notes.txt');
    fs.writeFileSync(actualFile, 'Verified content inside repo', 'utf8');

    let replanObservedError = '';
    const planner: AgentPlanner = {
      planSteps: async () => [
        {
          title: 'Read expected notes file',
          toolName: 'read_file',
          args: { path: path.join(canonicalRoot, 'missing-notes.txt') },
          expectedOutcome: 'Read notes',
        },
      ],
      replanSteps: async (params) => {
        replanObservedError = params.failedStep.error ?? '';
        return [
          {
            title: 'Read discovered notes file',
            toolName: 'read_file',
            args: { path: actualFile },
            expectedOutcome: 'Read found-notes.txt cleanly',
          },
        ];
      },
    };

    const snapshots: AgentTask[] = [];
    const orchestrator = new AgentOrchestrator({
      taskStore,
      tools,
      permissions,
      rollback,
      planner,
      onTaskUpdated: (t) => {
        const idx = snapshots.findIndex((x) => x.id === t.id);
        if (idx === -1) snapshots.push(t);
        else snapshots[idx] = t;
      },
    });

    const task = orchestrator.startTask('Inspect notes safely', { maxSteps: 4 });
    const finished = await waitForTerminalStatus(snapshots, task.id);

    expect(finished.status).toBe('completed');
    expect(finished.replansUsed).toBe(1);
    expect(replanObservedError.length).toBeGreaterThan(0);
    expect(finished.steps).toHaveLength(2);
    expect(finished.steps[0].status).toBe('failed');
    expect(finished.steps[1].status).toBe('completed');
    expect(finished.steps[1].actualOutcome).toContain('Verified content inside repo');
    expect(permissions.getAuditLog().some((e) => e.action === 'agent_replan')).toBe(true);
  });

  it('keeps workspace command runner disabled by default and enforces allowlist & approved-root cwd (AUD-004)', async () => {
    const permissions = new PermissionPolicyService(createMemBackend() as unknown as PermissionsBackend);
    permissions.addApprovedRoot(canonicalRoot);
    const rollback = new RollbackJournal(createMemBackend() as unknown as RollbackBackend);
    const ctx = {
      taskId: 'cmd-test',
      signal: new AbortController().signal,
      permissions,
      rollback,
    };

    // Disabled by default: preview rejects, execute fails closed
    expect(permissions.isCommandExecutionEnabled()).toBe(false);
    await expect(
      workspaceCommandTool.preview({ executable: 'node', args: ['--version'], cwd: canonicalRoot }, ctx)
    ).rejects.toThrow();
    const blockedRes = await workspaceCommandTool.execute(
      { executable: 'node', args: ['--version'], cwd: canonicalRoot },
      ctx
    );
    expect(blockedRes.ok).toBe(false);

    // Enable explicit opt-in permission scope
    permissions.setCommandExecutionEnabled(true);
    expect(permissions.isCommandExecutionEnabled()).toBe(true);

    // Disallowed shell, metacharacters, unsafe git subcommand, node -e, and outside-root cwd must all be rejected
    expect(() =>
      validateWorkspaceCommandArgs({ executable: 'powershell', args: ['-c', 'ls'], cwd: canonicalRoot }, [canonicalRoot])
    ).toThrow();
    expect(() =>
      validateWorkspaceCommandArgs({ executable: 'git', args: ['status && whoami'], cwd: canonicalRoot }, [canonicalRoot])
    ).toThrow();
    expect(() =>
      validateWorkspaceCommandArgs({ executable: 'git', args: ['push'], cwd: canonicalRoot }, [canonicalRoot])
    ).toThrow();
    expect(() =>
      validateWorkspaceCommandArgs({ executable: 'node', args: ['-e', 'process.exit(0)'], cwd: canonicalRoot }, [canonicalRoot])
    ).toThrow();
    expect(() =>
      validateWorkspaceCommandArgs(
        { executable: 'node', args: ['--version'], cwd: path.dirname(canonicalRoot) },
        [canonicalRoot]
      )
    ).toThrow();

    const preview = await workspaceCommandTool.preview(
      { executable: 'node', args: ['--version'], cwd: canonicalRoot },
      ctx
    );
    expect(preview.riskLevel).toBe('high');

    const runRes = await workspaceCommandTool.execute(
      { executable: 'node', args: ['--version'], cwd: canonicalRoot },
      ctx
    );
    expect(runRes.ok).toBe(true);
    expect(runRes.verified).toBe(true);
    expect(runRes.output).toMatch(/^v\d+\./);
  });

  it('produces compact line-level +/- diff previews when modifying an existing file', async () => {
    const permissions = new PermissionPolicyService(createMemBackend() as unknown as PermissionsBackend);
    permissions.addApprovedRoot(canonicalRoot);
    const rollback = new RollbackJournal(createMemBackend() as unknown as RollbackBackend);
    const ctx = {
      taskId: 'diff-preview-test',
      signal: new AbortController().signal,
      permissions,
      rollback,
    };

    const codeFile = path.join(canonicalRoot, 'sample.ts');
    fs.writeFileSync(codeFile, 'const a = 1;\nconst b = 2;\nexport { a, b };\n', 'utf8');

    const preview = await writeFileTool.preview(
      { path: codeFile, content: 'const a = 1;\nconst b = 42;\nexport { a, b };\n' },
      ctx
    );

    expect(preview.riskLevel).toBe('high');
    expect(preview.previewText).toContain('MODIFY');
    expect(preview.previewText).toContain('- const b = 2;');
    expect(preview.previewText).toContain('+ const b = 42;');
  });
});
