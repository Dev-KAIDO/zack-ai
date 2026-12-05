/**
 * Agent Orchestrator — Independent planning, approval, execution, and verification loop.
 *
 * Enforces Master Plan v3.0 (§7 & §17 Phase 3):
 *  - State machine: queued → planning → awaiting_approval → running → verifying → completed
 *  - Bounded steps, wall-clock timeout, AbortSignal cancellation, bounded retries
 *  - Explicit approval gate for medium/high risk actions with preview
 *  - Post-execution verification and truthful completion reporting
 *
 * @module main/agent/orchestrator
 */

import crypto from 'crypto';
import log from 'electron-log';
import type {
  AgentApprovalRequest,
  AgentStepRecord,
  AgentTask,
  ChatMessage,
} from '../../shared/types';
import type { KnowledgeIndexService } from '../knowledge/service';
import type { MemoryService } from '../memory/service';
import type { ProviderRegistry } from '../providers/registry';
import type { ModelRouter } from '../providers/router';
import { PathSecurityError } from '../security/path-guard';
import { PermissionPolicyService, requiresUserApproval } from '../security/permission-policy';
import { wrapUntrustedSkillInstructions, type SkillsService } from '../skills/service';
import type { RollbackJournal } from '../tools/rollback-journal';
import type { ToolRegistry } from '../tools/registry';
import type { TaskStore } from './task-store';

export interface PlannedStepInput {
  title: string;
  toolName: string;
  args: Record<string, unknown>;
  expectedOutcome: string;
}

export interface AgentPlanner {
  planSteps(params: {
    goal: string;
    approvedRoots: string[];
    toolsDescription: string;
    maxSteps: number;
    providerId?: string;
    model?: string;
    skillGuidance?: string;
    relevantMemoriesText?: string;
    relevantKnowledgeText?: string;
  }): Promise<PlannedStepInput[]>;

  replanSteps?(params: {
    goal: string;
    approvedRoots: string[];
    toolsDescription: string;
    remainingStepsBudget: number;
    completedSteps: Array<{
      title: string;
      toolName?: string;
      actualOutcome?: string;
      verified?: boolean;
    }>;
    failedStep: {
      title: string;
      toolName?: string;
      args?: Record<string, unknown>;
      error?: string;
      actualOutcome?: string;
    };
    providerId?: string;
    model?: string;
    skillGuidance?: string;
  }): Promise<PlannedStepInput[]>;
}

const DEFAULT_MAX_STEPS = 8;
const DEFAULT_TIMEOUT_MS = 120_000;
const MAX_TRANSIENT_RETRIES = 1;
const MAX_REPLAN_ATTEMPTS = 2;

function extractJsonArrayOrObject(raw: string): unknown {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('تعذر تحليل خطة الوكيل بصيغة JSON صالحة.');
  }
}

/**
 * Default provider-independent planner using whichever `AIProvider` is active.
 */
export class ProviderAgentPlanner implements AgentPlanner {
  private readonly registry: ProviderRegistry;
  private readonly router?: ModelRouter;

  constructor(registry: ProviderRegistry, router?: ModelRouter) {
    this.registry = registry;
    this.router = router;
  }

  async planSteps(params: {
    goal: string;
    approvedRoots: string[];
    toolsDescription: string;
    maxSteps: number;
    providerId?: string;
    model?: string;
    skillGuidance?: string;
    relevantMemoriesText?: string;
    relevantKnowledgeText?: string;
  }): Promise<PlannedStepInput[]> {
    const useExplicit = Boolean(params.providerId && params.providerId !== 'auto');
    let fallbackProvider: Awaited<ReturnType<ProviderRegistry['getDefault']>> | undefined;
    if (!this.router) {
      fallbackProvider = useExplicit
        ? this.registry.get(params.providerId!)
        : await this.registry.getDefault();

      if (!fallbackProvider || !(await fallbackProvider.isConfigured())) {
        throw new Error('لم يتم إعداد مزود ذكاء اصطناعي صالح لتخطيط المهمة.');
      }
    }

    const rootsText =
      params.approvedRoots.length > 0
        ? params.approvedRoots.map((r) => `- ${r}`).join('\n')
        : '(لا توجد مجلدات معتمدة حالياً — يمكنك فقط استخدام أدوات قراءة النظام أو رفض المهام الملفية)';

    const systemPrompt = `You are Zack AI's task planner. Break the user's goal into a minimal, safe, bounded sequence of tool calls.

Approved root directories (STRICTLY stay inside these paths for any file tool):
${rootsText}

Available tools (allowlist):
${params.toolsDescription}

Rules:
- Return ONLY a valid JSON object with shape:
  { "steps": [ { "title": "short step title", "toolName": "exact_tool_name", "args": { ... }, "expectedOutcome": "verifiable expectation" } ] }
- Maximum ${params.maxSteps} steps.
- Never invent paths outside the approved root directories.
- For coding or project tasks: inspect structure read-only first (list_directory, search_files, read_file), propose minimal targeted edits (write_file/create_file), and verify with run_workspace_command (tests/typecheck/lint) when command execution is listed in available tools.
- For web research tasks: call web_search first, fetch high-signal sources via web_fetch_page when needed, and preserve URLs and fetch timestamps cleanly.
- Write step titles and expectedOutcome in the user's language (Arabic if goal is Arabic, English if English).${
      params.relevantMemoriesText ? `\n\nRelevant User/Project Memory:\n${params.relevantMemoriesText}` : ''
    }${params.relevantKnowledgeText ? `\n\nRelevant Indexed Local Knowledge:\n${params.relevantKnowledgeText}` : ''}${params.skillGuidance ? `\n\n${params.skillGuidance}` : ''}`;

    const messages: ChatMessage[] = [
      {
        id: crypto.randomUUID(),
        role: 'user',
        content: `Goal: ${params.goal}`,
        timestamp: Date.now(),
      },
    ];

    const res = this.router
      ? (
          await this.router.executeChat(
            {
              messages,
              model: useExplicit ? params.model : undefined,
              systemPrompt,
              temperature: 0.2,
              maxTokens: 2048,
            },
            {
              taskType: 'tool_planning',
              requireTools: true,
              preferredProviderId: useExplicit ? params.providerId : undefined,
              preferredModelId: useExplicit ? params.model : undefined,
              modeOverride: useExplicit ? 'manual' : undefined,
            }
          )
        ).response
      : await fallbackProvider!.chat({
          messages,
          model: params.model,
          systemPrompt,
          temperature: 0.2,
          maxTokens: 2048,
        });

    const parsed = extractJsonArrayOrObject(res.text) as { steps?: unknown };
    if (!parsed || !Array.isArray(parsed.steps) || parsed.steps.length === 0) {
      throw new Error('لم يُرجع المخطط خطوات قابلة للتنفيذ لهذا الهدف.');
    }

    return parsed.steps.slice(0, params.maxSteps).map((item, idx) => {
      const s = item as Partial<PlannedStepInput>;
      return {
        title: typeof s.title === 'string' && s.title.trim() ? s.title.trim() : `Step ${idx + 1}`,
        toolName: typeof s.toolName === 'string' ? s.toolName.trim() : '',
        args:
          typeof s.args === 'object' && s.args !== null && !Array.isArray(s.args)
            ? (s.args as Record<string, unknown>)
            : {},
        expectedOutcome:
          typeof s.expectedOutcome === 'string' && s.expectedOutcome.trim()
            ? s.expectedOutcome.trim()
            : 'إكمال الخطوة والتحقق من نتيجتها',
      };
    });
  }

  async replanSteps(params: {
    goal: string;
    approvedRoots: string[];
    toolsDescription: string;
    remainingStepsBudget: number;
    completedSteps: Array<{
      title: string;
      toolName?: string;
      actualOutcome?: string;
      verified?: boolean;
    }>;
    failedStep: {
      title: string;
      toolName?: string;
      args?: Record<string, unknown>;
      error?: string;
      actualOutcome?: string;
    };
    providerId?: string;
    model?: string;
    skillGuidance?: string;
  }): Promise<PlannedStepInput[]> {
    if (params.remainingStepsBudget <= 0) return [];
    const useExplicit = Boolean(params.providerId && params.providerId !== 'auto');
    let fallbackProvider: Awaited<ReturnType<ProviderRegistry['getDefault']>> | undefined;
    if (!this.router) {
      fallbackProvider = useExplicit
        ? this.registry.get(params.providerId!)
        : await this.registry.getDefault();
      if (!fallbackProvider || !(await fallbackProvider.isConfigured())) {
        return [];
      }
    }

    const rootsText =
      params.approvedRoots.length > 0
        ? params.approvedRoots.map((r) => `- ${r}`).join('\n')
        : '(No approved roots)';

    const systemPrompt = `You are Zack AI's iterative task recovery planner (AUD-003).
A previous step failed during execution. Inspect what succeeded so far and the failure output, then propose a safe recovery sequence within ${params.remainingStepsBudget} remaining steps. If the task cannot recover safely, return { "steps": [] }.

Approved root directories:
${rootsText}

Available tools:
${params.toolsDescription}

Return ONLY valid JSON: { "steps": [ { "title": "...", "toolName": "...", "args": {}, "expectedOutcome": "..." } ] }.${params.skillGuidance ? `\n\n${params.skillGuidance}` : ''}`;

    const observedSummary = JSON.stringify(
      {
        goal: params.goal,
        completedSteps: params.completedSteps,
        failedStep: {
          title: params.failedStep.title,
          toolName: params.failedStep.toolName,
          error: params.failedStep.error,
          actualOutcome: params.failedStep.actualOutcome?.slice(0, 1500),
        },
      },
      null,
      2
    );

    const messages: ChatMessage[] = [
      {
        id: crypto.randomUUID(),
        role: 'user',
        content: `Observed progress and failure:\n${observedSummary}`,
        timestamp: Date.now(),
      },
    ];

    try {
      const res = this.router
        ? (
            await this.router.executeChat(
              {
                messages,
                model: useExplicit ? params.model : undefined,
                systemPrompt,
                temperature: 0.2,
                maxTokens: 2048,
              },
              {
                taskType: 'tool_planning',
                requireTools: true,
                preferredProviderId: useExplicit ? params.providerId : undefined,
                preferredModelId: useExplicit ? params.model : undefined,
                modeOverride: useExplicit ? 'manual' : undefined,
              }
            )
          ).response
        : await fallbackProvider!.chat({
            messages,
            model: params.model,
            systemPrompt,
            temperature: 0.2,
            maxTokens: 2048,
          });

      const parsed = extractJsonArrayOrObject(res.text) as { steps?: unknown };
      if (!parsed || !Array.isArray(parsed.steps)) return [];

      return parsed.steps
        .slice(0, params.remainingStepsBudget)
        .filter((item) => item && typeof (item as Partial<PlannedStepInput>).toolName === 'string')
        .map((item, idx) => {
          const s = item as Partial<PlannedStepInput>;
          return {
            title:
              typeof s.title === 'string' && s.title.trim()
                ? s.title.trim()
                : `Recovery Step ${idx + 1}`,
            toolName: String(s.toolName).trim(),
            args:
              typeof s.args === 'object' && s.args !== null && !Array.isArray(s.args)
                ? (s.args as Record<string, unknown>)
                : {},
            expectedOutcome:
              typeof s.expectedOutcome === 'string' && s.expectedOutcome.trim()
                ? s.expectedOutcome.trim()
                : 'التحقق من تعافي الخطوة',
          };
        });
    } catch {
      return [];
    }
  }
}

export class AgentOrchestrator {
  private readonly taskStore: TaskStore;
  private readonly tools: ToolRegistry;
  private readonly permissions: PermissionPolicyService;
  private readonly rollback: RollbackJournal;
  private readonly planner: AgentPlanner;
  private readonly skills?: SkillsService;
  private readonly memory?: MemoryService;
  private readonly knowledge?: KnowledgeIndexService;
  private readonly onTaskUpdated?: (task: AgentTask) => void;

  private readonly controllers = new Map<string, AbortController>();
  private readonly pendingApprovals = new Map<
    string,
    { approvalId: string; resolve: (approved: boolean) => void }
  >();

  constructor(deps: {
    taskStore: TaskStore;
    tools: ToolRegistry;
    permissions: PermissionPolicyService;
    rollback: RollbackJournal;
    planner: AgentPlanner;
    skills?: SkillsService;
    memory?: MemoryService;
    knowledge?: KnowledgeIndexService;
    onTaskUpdated?: (task: AgentTask) => void;
  }) {
    this.taskStore = deps.taskStore;
    this.tools = deps.tools;
    this.permissions = deps.permissions;
    this.rollback = deps.rollback;
    this.planner = deps.planner;
    this.skills = deps.skills;
    this.memory = deps.memory;
    this.knowledge = deps.knowledge;
    this.onTaskUpdated = deps.onTaskUpdated;
  }

  private commitTask(task: AgentTask): AgentTask {
    const updated: AgentTask = { ...task, updatedAt: Date.now() };
    this.taskStore.saveTask(updated);
    this.onTaskUpdated?.(updated);
    return updated;
  }

  /**
   * Queue and asynchronously run a bounded agent task.
   */
  startTask(
    goal: string,
    options?: {
      model?: string;
      providerId?: string;
      maxSteps?: number;
      timeoutMs?: number;
      skillId?: string;
    }
  ): AgentTask {
    const cleanGoal = goal.trim();
    if (!cleanGoal) {
      throw new Error('هدف المهمة لا يمكن أن يكون فارغاً.');
    }

    const maxSteps = Math.min(Math.max(options?.maxSteps ?? DEFAULT_MAX_STEPS, 1), 12);
    const timeoutMs = Math.min(Math.max(options?.timeoutMs ?? DEFAULT_TIMEOUT_MS, 5_000), 600_000);

    const task = this.commitTask({
      id: crypto.randomUUID(),
      goal: cleanGoal,
      status: 'queued',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      maxSteps,
      timeoutMs,
      steps: [],
      providerId: options?.providerId,
      model: options?.model,
      skillId: options?.skillId,
    });

    this.permissions.logAudit({
      taskId: task.id,
      category: 'task',
      action: 'task_queued',
      riskLevel: 'low',
      outcome: 'allowed',
      detail: cleanGoal,
    });

    void this.runLifecycle(task);
    return task;
  }

  /**
   * Resolve a pending user approval prompt (`true` = approve, `false` = reject).
   */
  respondApproval(taskId: string, approvalId: string, approved: boolean): void {
    const pending = this.pendingApprovals.get(taskId);
    if (!pending || pending.approvalId !== approvalId) return;
    this.pendingApprovals.delete(taskId);
    pending.resolve(approved);
  }

  /**
   * Cancel an active task immediately across planning, approval, or execution.
   */
  cancelTask(taskId: string): void {
    const controller = this.controllers.get(taskId);
    if (controller) {
      controller.abort();
    }
    const pending = this.pendingApprovals.get(taskId);
    if (pending) {
      this.pendingApprovals.delete(taskId);
      pending.resolve(false);
    }
  }

  private waitForApproval(
    taskId: string,
    approval: AgentApprovalRequest,
    signal: AbortSignal
  ): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      if (signal.aborted) {
        resolve(false);
        return;
      }

      const onAbort = () => {
        this.pendingApprovals.delete(taskId);
        resolve(false);
      };
      signal.addEventListener('abort', onAbort, { once: true });

      this.pendingApprovals.set(taskId, {
        approvalId: approval.id,
        resolve: (approved) => {
          signal.removeEventListener('abort', onAbort);
          resolve(approved);
        },
      });
    });
  }

  private async runLifecycle(initialTask: AgentTask): Promise<void> {
    const controller = new AbortController();
    this.controllers.set(initialTask.id, controller);

    let timedOut = false;
    const timeoutHandle = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, initialTask.timeoutMs);

    let task = initialTask;

    try {
      // ── 1. Planning ──
      task = this.commitTask({ ...task, status: 'planning' });

      const activeSkill =
        task.skillId && this.skills ? this.skills.getEnabledSkill(task.skillId) : undefined;
      if (task.skillId && this.skills && !activeSkill) {
        throw new Error(`المهارة "${task.skillId}" معطلة أو غير مصرح بها.`);
      }

      const relevantMemories = this.memory ? this.memory.searchRelevant(task.goal, 4) : [];
      const relevantMemoriesText = relevantMemories.length
        ? relevantMemories.map((m) => `- [${m.category}] ${m.title}: ${m.content}`).join('\n')
        : undefined;

      const relevantKnowledge = this.knowledge ? this.knowledge.search(task.goal, 4) : [];
      const relevantKnowledgeText = relevantKnowledge.length
        ? relevantKnowledge
            .map((k) => `- [${k.fileName} ${k.lineRange}] (${k.filePath}): ${k.snippet}`)
            .join('\n')
        : undefined;

      const commandEnabled = this.permissions.isCommandExecutionEnabled();
      const baseTools = this.tools
        .getAll()
        .filter((t) => commandEnabled || t.name !== 'run_workspace_command');
      const allowedTools = activeSkill
        ? baseTools.filter((t) => activeSkill.requiredTools.includes(t.name))
        : baseTools;

      const toolsDescription = allowedTools
        .map(
          (t) =>
            `- ${t.name} (risk: ${t.riskLevel}): ${t.description}\n  args: ${t.parametersDescription}`
        )
        .join('\n');

      const planned = await this.planner.planSteps({
        goal: task.goal,
        approvedRoots: this.permissions.getApprovedRootPaths(),
        toolsDescription,
        maxSteps: task.maxSteps,
        providerId: task.providerId,
        model: task.model,
        skillGuidance: activeSkill ? wrapUntrustedSkillInstructions(activeSkill) : undefined,
        relevantMemoriesText,
        relevantKnowledgeText,
      });

      if (controller.signal.aborted) {
        throw new Error(timedOut ? 'انتهت المهلة الزمنية للمهمة.' : 'تم إلغاء المهمة.');
      }

      const steps: AgentStepRecord[] = planned.map((p, idx) => {
        const tool = this.tools.get(p.toolName);
        return {
          id: crypto.randomUUID(),
          index: idx,
          title: p.title,
          toolName: p.toolName,
          args: p.args,
          riskLevel: tool?.riskLevel ?? 'high',
          status: 'pending',
          expectedOutcome: p.expectedOutcome,
        };
      });

      task = this.commitTask({ ...task, steps, replansUsed: 0 });
      let replansUsed = 0;

      // ── 2. Iterative Step Execution -> Observation -> Verification -> Bounded Replan ──
      for (let i = 0; i < task.steps.length; i++) {
        if (controller.signal.aborted) {
          throw new Error(timedOut ? 'انتهت المهلة الزمنية للمهمة.' : 'تم إلغاء المهمة.');
        }

        let step = task.steps[i];
        const tool = step.toolName ? this.tools.get(step.toolName) : undefined;
        const skillBlocksTool =
          Boolean(activeSkill) &&
          Boolean(step.toolName) &&
          !activeSkill!.requiredTools.includes(step.toolName!);

        if (!tool || skillBlocksTool) {
          const reason = skillBlocksTool
            ? `الأداة "${step.toolName}" غير مصرح بها ضمن نطاق المهارة "${activeSkill!.id}".`
            : `الأداة "${step.toolName ?? ''}" غير مدرجة في قائمة الأدوات المسموحة.`;
          if (skillBlocksTool) {
            this.permissions.logAudit({
              taskId: task.id,
              category: 'permission',
              action: `skill_scope_blocked_${step.toolName}`,
              riskLevel: 'high',
              outcome: 'denied',
              detail: reason,
            });
          }
          step = {
            ...step,
            status: 'failed',
            verified: false,
            error: reason,
            finishedAt: Date.now(),
          };
          task = this.commitTask({
            ...task,
            status: 'failed',
            steps: task.steps.map((s, idx) => (idx === i ? step : s)),
            error: step.error,
            summaryReport: this.buildTruthfulReport(task.steps.map((s, idx) => (idx === i ? step : s))),
          });
          return;
        }

        const ctx = {
          taskId: task.id,
          signal: controller.signal,
          permissions: this.permissions,
          rollback: this.rollback,
        };

        // Preview & security validation before any execution
        let preview;
        try {
          preview = await tool.preview(step.args ?? {}, ctx);
        } catch (err) {
          const reason = err instanceof Error ? err.message : 'فشل التحقق المسبق من المعاملات.';
          if (err instanceof PathSecurityError) {
            this.permissions.logAudit({
              taskId: task.id,
              category: 'permission',
              action: `blocked_${tool.name}`,
              riskLevel: 'high',
              outcome: 'denied',
              detail: reason,
            });
          }
          step = { ...step, status: 'failed', verified: false, error: reason, finishedAt: Date.now() };
          const nextSteps = task.steps.map((s, idx) => (idx === i ? step : s));
          task = this.commitTask({
            ...task,
            status: 'failed',
            steps: nextSteps,
            error: reason,
            summaryReport: this.buildTruthfulReport(nextSteps),
          });
          return;
        }

        step = { ...step, riskLevel: preview.riskLevel };

        // Approval gate for medium / high / critical risk actions
        if (requiresUserApproval(preview.riskLevel)) {
          const approval: AgentApprovalRequest = {
            id: crypto.randomUUID(),
            taskId: task.id,
            stepId: step.id,
            toolName: tool.name,
            riskLevel: preview.riskLevel,
            summary: preview.summary,
            preview: preview.previewText,
            args: step.args ?? {},
            createdAt: Date.now(),
          };

          step = { ...step, status: 'awaiting_approval' };
          task = this.commitTask({
            ...task,
            status: 'awaiting_approval',
            pendingApproval: approval,
            steps: task.steps.map((s, idx) => (idx === i ? step : s)),
          });

          const approved = await this.waitForApproval(task.id, approval, controller.signal);

          this.permissions.logAudit({
            taskId: task.id,
            category: 'approval',
            action: `${tool.name}_approval`,
            riskLevel: preview.riskLevel,
            outcome: approved ? 'allowed' : controller.signal.aborted ? 'cancelled' : 'denied',
            detail: preview.summary,
          });

          if (!approved) {
            step = {
              ...step,
              status: 'rejected',
              verified: false,
              error: controller.signal.aborted ? 'تم إلغاء المهمة.' : 'رفض المستخدم تنفيذ هذه الخطوة.',
              finishedAt: Date.now(),
            };
            const nextSteps = task.steps.map((s, idx) => (idx === i ? step : s));
            task = this.commitTask({
              ...task,
              status: 'cancelled',
              pendingApproval: undefined,
              steps: nextSteps,
              error: step.error,
              summaryReport: this.buildTruthfulReport(nextSteps),
            });
            return;
          }
        }

        // Execute step (with bounded retry for eligible non-security failures)
        step = { ...step, status: 'running', startedAt: Date.now() };
        task = this.commitTask({
          ...task,
          status: 'running',
          pendingApproval: undefined,
          steps: task.steps.map((s, idx) => (idx === i ? step : s)),
        });

        const result = await this.executeWithBoundedRetry(
          tool.execute.bind(tool),
          step.args ?? {},
          ctx
        );

        // Verify outcome
        step = { ...step, status: 'verifying' };
        task = this.commitTask({
          ...task,
          status: 'verifying',
          steps: task.steps.map((s, idx) => (idx === i ? step : s)),
        });

        this.permissions.logAudit({
          taskId: task.id,
          category: 'tool',
          action: tool.name,
          riskLevel: preview.riskLevel,
          outcome: result.ok ? 'success' : 'error',
          detail: result.ok ? preview.summary : result.error ?? 'Tool failed',
        });

        if (!result.ok || !result.verified) {
          const errMsg = result.error ?? 'لم يتم التحقق من نجاح الخطوة.';
          step = {
            ...step,
            status: 'failed',
            actualOutcome: result.output,
            verified: result.verified,
            error: errMsg,
            rollbackId: result.rollbackId,
            finishedAt: Date.now(),
          };
          const stepsWithFailure = task.steps.map((s, idx) => (idx === i ? step : s));

          const remainingBudget = task.maxSteps - stepsWithFailure.length;
          if (
            this.planner.replanSteps &&
            !controller.signal.aborted &&
            replansUsed < MAX_REPLAN_ATTEMPTS &&
            remainingBudget > 0
          ) {
            task = this.commitTask({
              ...task,
              status: 'planning',
              steps: stepsWithFailure,
            });

            const recoveryPlanned = await this.planner.replanSteps({
              goal: task.goal,
              approvedRoots: this.permissions.getApprovedRootPaths(),
              toolsDescription,
              remainingStepsBudget: remainingBudget,
              completedSteps: stepsWithFailure
                .filter((s) => s.status === 'completed')
                .map((s) => ({
                  title: s.title,
                  toolName: s.toolName,
                  actualOutcome: s.actualOutcome,
                  verified: s.verified,
                })),
              failedStep: {
                title: step.title,
                toolName: step.toolName,
                args: step.args,
                error: errMsg,
                actualOutcome: result.output,
              },
              providerId: task.providerId,
              model: task.model,
              skillGuidance: activeSkill ? wrapUntrustedSkillInstructions(activeSkill) : undefined,
            });

            if (recoveryPlanned.length > 0 && !controller.signal.aborted) {
              replansUsed += 1;
              const appended: AgentStepRecord[] = recoveryPlanned
                .slice(0, remainingBudget)
                .map((p, rIdx) => {
                  const recoveryTool = this.tools.get(p.toolName);
                  return {
                    id: crypto.randomUUID(),
                    index: stepsWithFailure.length + rIdx,
                    title: p.title,
                    toolName: p.toolName,
                    args: p.args,
                    riskLevel: recoveryTool?.riskLevel ?? 'high',
                    status: 'pending',
                    expectedOutcome: p.expectedOutcome,
                  };
                });

              this.permissions.logAudit({
                taskId: task.id,
                category: 'task',
                action: 'agent_replan',
                riskLevel: 'low',
                outcome: 'allowed',
                detail: `Replanned ${appended.length} recovery step(s) after "${step.title}" failed`,
              });

              task = this.commitTask({
                ...task,
                status: 'running',
                replansUsed,
                steps: [...stepsWithFailure, ...appended],
              });
              continue;
            }
          }

          task = this.commitTask({
            ...task,
            status: 'failed',
            steps: stepsWithFailure,
            error: errMsg,
            summaryReport: this.buildTruthfulReport(stepsWithFailure),
          });
          return;
        }

        step = {
          ...step,
          status: 'completed',
          actualOutcome: result.output,
          verified: true,
          rollbackId: result.rollbackId,
          finishedAt: Date.now(),
        };
        task = this.commitTask({
          ...task,
          steps: task.steps.map((s, idx) => (idx === i ? step : s)),
        });
      }

      // ── 3. Final Completion Report & Episodic Summary ──
      const summaryReport = this.buildTruthfulReport(task.steps);
      task = this.commitTask({
        ...task,
        status: 'completed',
        summaryReport,
      });

      if (this.memory?.getSettings().captureEnabled) {
        try {
          this.memory.create({
            category: 'episodic',
            title: task.goal.slice(0, 64),
            content: summaryReport.slice(0, 500),
            source: `task:${task.id}`,
          });
        } catch {
          // Never fail a completed task if episodic memory blocks a sensitive pattern
        }
      }
    } catch (err) {
      const cancelled = controller.signal.aborted && !timedOut;
      const msg = err instanceof Error ? err.message : 'فشلت المهمة بشكل غير متوقع.';
      log.error(`[Agent] Task ${task.id} terminated: ${msg}`);

      this.commitTask({
        ...task,
        status: cancelled ? 'cancelled' : 'failed',
        pendingApproval: undefined,
        error: msg,
        summaryReport: this.buildTruthfulReport(task.steps),
      });
    } finally {
      clearTimeout(timeoutHandle);
      this.controllers.delete(initialTask.id);
      this.pendingApprovals.delete(initialTask.id);
    }
  }

  private async executeWithBoundedRetry(
    execFn: (args: Record<string, unknown>, ctx: {
      taskId: string;
      signal: AbortSignal;
      permissions: PermissionPolicyService;
      rollback: RollbackJournal;
    }) => Promise<{ ok: boolean; output: string; verified: boolean; rollbackId?: string; error?: string }>,
    args: Record<string, unknown>,
    ctx: {
      taskId: string;
      signal: AbortSignal;
      permissions: PermissionPolicyService;
      rollback: RollbackJournal;
    }
  ) {
    let lastError: string | undefined;
    for (let attempt = 0; attempt <= MAX_TRANSIENT_RETRIES; attempt++) {
      if (ctx.signal.aborted) {
        return { ok: false, output: '', verified: false, error: 'تم إلغاء العملية.' };
      }
      try {
        return await execFn(args, ctx);
      } catch (err) {
        if (err instanceof PathSecurityError || ctx.signal.aborted) {
          return {
            ok: false,
            output: '',
            verified: false,
            error: err instanceof Error ? err.message : 'خطأ أمني أو إلغاء.',
          };
        }
        lastError = err instanceof Error ? err.message : String(err);
      }
    }
    return {
      ok: false,
      output: '',
      verified: false,
      error: lastError ?? 'فشل تنفيذ الأداة بعد المحاولة المحددة.',
    };
  }

  private buildTruthfulReport(steps: AgentStepRecord[]): string {
    if (steps.length === 0) {
      return 'لم تُنفذ أي خطوات.';
    }
    const completed = steps.filter((s) => s.status === 'completed').length;
    const failed = steps.filter((s) => s.status === 'failed' || s.status === 'rejected').length;

    const lines = [
      `الخطوات المكتملة والمتحقق منها: ${completed}/${steps.length}${failed > 0 ? ` (تعثر/رُفض: ${failed})` : ''}`,
      ...steps.map((s) => {
        const mark = s.status === 'completed' ? '✅' : s.status === 'rejected' ? '🚫' : s.status === 'failed' ? '❌' : '⏸️';
        return `${mark} ${s.index + 1}. ${s.title}${s.verified ? ' [تم التحقق]' : ''}${s.error ? ` — ${s.error}` : ''}`;
      }),
    ];
    return lines.join('\n');
  }
}
