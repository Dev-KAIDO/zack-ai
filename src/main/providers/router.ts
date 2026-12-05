/**
 * Model Router — Capability-based automatic routing, manual override,
 * budget tracking, privacy-aware sensitivity rules, and bounded fallback (§6).
 *
 * @module main/providers/router
 */

import Store from 'electron-store';
import log from 'electron-log';
import type {
  AIModelInfo,
  DataSensitivity,
  ProviderUsageBucket,
  RoutingDecision,
  RoutingPolicy,
  RoutingTaskType,
  TokenUsage,
  UsageDailyLedger,
} from '../../shared/types';
import type { PermissionPolicyService } from '../security/permission-policy';
import type { ProviderRegistry } from './registry';
import type { AIProvider, ProviderChatRequest, ProviderChatResponse } from './types';

export const DEFAULT_ROUTING_POLICY: RoutingPolicy = {
  mode: 'auto',
  preferredProviderOrder: ['gemini', 'openai', 'anthropic', 'ollama'],
  allowFallback: true,
  localOnly: false,
  routeSensitiveToLocalOnly: false,
  allowCloudFallbackOnSensitive: false,
  perTaskPreferences: {},
  maxEstimatedCostUsdPerDay: 5,
  maxTokensPerDay: 500_000,
};

export interface RoutingStoreBackend {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
}

function createDefaultRoutingBackend(): RoutingStoreBackend {
  const store = new Store<{ policy: RoutingPolicy; usage: UsageDailyLedger }>({
    name: 'zack-routing',
    defaults: {
      policy: DEFAULT_ROUTING_POLICY,
      usage: createEmptyLedger(),
    },
  });
  return {
    get: (k) => store.get(k),
    set: (k, v) => store.set(k, v),
  };
}

export function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

export function createEmptyLedger(date = getTodayDateString()): UsageDailyLedger {
  return {
    date,
    totalTokens: 0,
    inputTokens: 0,
    outputTokens: 0,
    estimatedCostUsd: 0,
    requestCount: 0,
    byProvider: {},
  };
}

export function inferTaskTypeFromInput(params: {
  prompt?: string;
  requireVision?: boolean;
  requireTools?: boolean;
  requireWeb?: boolean;
}): RoutingTaskType {
  if (params.requireVision) return 'vision';
  if (params.requireTools) return 'tool_planning';
  if (params.requireWeb) return 'web_research';

  const text = (params.prompt ?? '').toLowerCase();
  if (!text) return 'chat';

  if (
    /(search\s+(?:the\s+)?web|look\s+up\s+online|latest\s+news|browse\s+web|ابحث\s+في\s+(?:الويب|الإنترنت|الانترنت)|أحدث\s+الأخبار)/i.test(
      text
    )
  ) {
    return 'web_research';
  }

  if (
    /(typescript|javascript|python|react|vite|sql|regex|bug|refactor|function|class|كود|برمجة|دالة|خطأ برمجي)/i.test(
      text
    )
  ) {
    return 'coding';
  }
  if (
    /(pdf|document|summarize|summary|page\s+\d+|extract|مستند|تلخيص|ملخص|وثيقة|مقال)/i.test(text)
  ) {
    return 'document_analysis';
  }
  if (
    /(architecture|analyze|analysis|compare|tradeoff|prove|design\s+plan|تحليل|مقارنة|معمارية|استدلال)/i.test(
      text
    )
  ) {
    return 'reasoning';
  }
  return 'chat';
}

function buildPlainRouteReason(params: {
  taskType: RoutingTaskType;
  requireVision?: boolean;
  requireTools?: boolean;
  isLocal: boolean;
  sensitivity: DataSensitivity;
}): string {
  if (params.isLocal && params.sensitivity === 'sensitive') {
    return 'Privacy policy routed this sensitive request to a local model';
  }
  if (params.requireVision || params.taskType === 'vision') {
    return 'Selected because this task needs image understanding';
  }
  if (params.requireTools || params.taskType === 'tool_planning') {
    return 'Selected because agent planning requires structured tool use';
  }
  if (params.taskType === 'web_research') {
    return 'Selected for live web search and source synthesis';
  }
  if (params.taskType === 'coding') {
    return 'Selected for code generation and technical reasoning';
  }
  if (params.taskType === 'document_analysis') {
    return 'Selected for extended document context and analysis';
  }
  if (params.taskType === 'reasoning') {
    return 'Selected for deep analytical reasoning';
  }
  if (params.isLocal) {
    return 'Running offline on your local model';
  }
  return 'Fast, capable model selected for everyday conversation';
}

interface CandidateEntry {
  provider: AIProvider;
  model: AIModelInfo;
  isLocal: boolean;
  score: number;
  reason: string;
}

export interface RouteRequestParams {
  taskType?: RoutingTaskType;
  prompt?: string;
  sensitivity?: DataSensitivity;
  requireVision?: boolean;
  requireTools?: boolean;
  requireWeb?: boolean;
  requireStreaming?: boolean;
  preferredProviderId?: string;
  preferredModelId?: string;
  modeOverride?: 'auto' | 'manual';
  isOffline?: boolean;
}

export class ModelRouter {
  private readonly registry: ProviderRegistry;
  private readonly backend: RoutingStoreBackend;
  private readonly permissions?: PermissionPolicyService;

  constructor(deps: {
    registry: ProviderRegistry;
    backend?: RoutingStoreBackend;
    permissions?: PermissionPolicyService;
  }) {
    this.registry = deps.registry;
    this.backend = deps.backend ?? createDefaultRoutingBackend();
    this.permissions = deps.permissions;
  }

  getPolicy(): RoutingPolicy {
    const raw = this.backend.get('policy') as Partial<RoutingPolicy> | undefined;
    return {
      mode: raw?.mode === 'manual' ? 'manual' : 'auto',
      manualProviderId:
        typeof raw?.manualProviderId === 'string' ? raw.manualProviderId : undefined,
      manualModelId: typeof raw?.manualModelId === 'string' ? raw.manualModelId : undefined,
      preferredProviderOrder:
        Array.isArray(raw?.preferredProviderOrder) && raw.preferredProviderOrder.length > 0
          ? raw.preferredProviderOrder
          : [...DEFAULT_ROUTING_POLICY.preferredProviderOrder],
      allowFallback:
        typeof raw?.allowFallback === 'boolean'
          ? raw.allowFallback
          : DEFAULT_ROUTING_POLICY.allowFallback,
      localOnly:
        typeof raw?.localOnly === 'boolean' ? raw.localOnly : DEFAULT_ROUTING_POLICY.localOnly,
      routeSensitiveToLocalOnly:
        typeof raw?.routeSensitiveToLocalOnly === 'boolean'
          ? raw.routeSensitiveToLocalOnly
          : DEFAULT_ROUTING_POLICY.routeSensitiveToLocalOnly,
      allowCloudFallbackOnSensitive:
        typeof raw?.allowCloudFallbackOnSensitive === 'boolean'
          ? raw.allowCloudFallbackOnSensitive
          : DEFAULT_ROUTING_POLICY.allowCloudFallbackOnSensitive,
      perTaskPreferences:
        typeof raw?.perTaskPreferences === 'object' && raw.perTaskPreferences !== null
          ? { ...raw.perTaskPreferences }
          : {},
      maxEstimatedCostUsdPerDay:
        typeof raw?.maxEstimatedCostUsdPerDay === 'number' && raw.maxEstimatedCostUsdPerDay >= 0
          ? raw.maxEstimatedCostUsdPerDay
          : DEFAULT_ROUTING_POLICY.maxEstimatedCostUsdPerDay,
      maxTokensPerDay:
        typeof raw?.maxTokensPerDay === 'number' && raw.maxTokensPerDay >= 0
          ? raw.maxTokensPerDay
          : DEFAULT_ROUTING_POLICY.maxTokensPerDay,
    };
  }

  updatePolicy(patch: Partial<RoutingPolicy>): RoutingPolicy {
    const cur = this.getPolicy();
    const next: RoutingPolicy = {
      ...cur,
      ...patch,
      preferredProviderOrder: Array.isArray(patch.preferredProviderOrder)
        ? patch.preferredProviderOrder.filter((x) => typeof x === 'string' && x.trim())
        : cur.preferredProviderOrder,
      perTaskPreferences:
        typeof patch.perTaskPreferences === 'object' && patch.perTaskPreferences !== null
          ? patch.perTaskPreferences
          : cur.perTaskPreferences,
    };
    this.backend.set('policy', next);
    this.permissions?.logAudit({
      category: 'permission',
      action: 'routing_policy_updated',
      riskLevel: 'low',
      outcome: 'success',
      detail: `mode=${next.mode}, localOnly=${next.localOnly}, fallback=${next.allowFallback}`,
    });
    return next;
  }

  getUsage(): UsageDailyLedger {
    const today = getTodayDateString();
    const raw = this.backend.get('usage') as Partial<UsageDailyLedger> | undefined;
    if (!raw || raw.date !== today) {
      const fresh = createEmptyLedger(today);
      this.backend.set('usage', fresh);
      return fresh;
    }
    return {
      date: raw.date,
      totalTokens: raw.totalTokens ?? 0,
      inputTokens: raw.inputTokens ?? 0,
      outputTokens: raw.outputTokens ?? 0,
      estimatedCostUsd: raw.estimatedCostUsd ?? 0,
      requestCount: raw.requestCount ?? 0,
      byProvider: raw.byProvider ?? {},
    };
  }

  resetUsage(): UsageDailyLedger {
    const fresh = createEmptyLedger();
    this.backend.set('usage', fresh);
    return fresh;
  }

  estimateCostUsd(model: AIModelInfo | undefined, usage?: TokenUsage): number {
    if (!model || model.capabilities.isLocal || !usage?.totalTokens) return 0;
    const perMillion = model.capabilities.estimatedCostPer1MTokensUsd ?? 0;
    return Number(((usage.totalTokens / 1_000_000) * perMillion).toFixed(6));
  }

  private recordUsage(providerId: string, model: AIModelInfo | undefined, usage?: TokenUsage): number {
    const ledger = this.getUsage();
    const inTok = usage?.inputTokens ?? 0;
    const outTok = usage?.outputTokens ?? 0;
    const totalTok = usage?.totalTokens ?? inTok + outTok;
    const costUsd = this.estimateCostUsd(model, usage);

    const prevBucket: ProviderUsageBucket = ledger.byProvider[providerId] ?? {
      requests: 0,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      estimatedCostUsd: 0,
    };

    const nextLedger: UsageDailyLedger = {
      ...ledger,
      requestCount: ledger.requestCount + 1,
      inputTokens: ledger.inputTokens + inTok,
      outputTokens: ledger.outputTokens + outTok,
      totalTokens: ledger.totalTokens + totalTok,
      estimatedCostUsd: Number((ledger.estimatedCostUsd + costUsd).toFixed(6)),
      byProvider: {
        ...ledger.byProvider,
        [providerId]: {
          requests: prevBucket.requests + 1,
          inputTokens: prevBucket.inputTokens + inTok,
          outputTokens: prevBucket.outputTokens + outTok,
          totalTokens: prevBucket.totalTokens + totalTok,
          estimatedCostUsd: Number((prevBucket.estimatedCostUsd + costUsd).toFixed(6)),
        },
      },
    };

    this.backend.set('usage', nextLedger);
    return costUsd;
  }

  private isOverCloudBudget(policy: RoutingPolicy, ledger: UsageDailyLedger): boolean {
    if (policy.maxEstimatedCostUsdPerDay > 0 && ledger.estimatedCostUsd >= policy.maxEstimatedCostUsdPerDay) {
      return true;
    }
    if (policy.maxTokensPerDay > 0 && ledger.totalTokens >= policy.maxTokensPerDay) {
      return true;
    }
    return false;
  }

  private scoreModelForTask(
    provider: AIProvider,
    model: AIModelInfo,
    taskType: RoutingTaskType,
    policy: RoutingPolicy
  ): number {
    let score = 0;

    // Provider order preference
    const orderIdx = policy.preferredProviderOrder.indexOf(provider.id);
    score += orderIdx === -1 ? 10 : Math.max(20, 60 - orderIdx * 10);

    // Task-specific capability fitness
    if (taskType === 'coding' || taskType === 'reasoning' || taskType === 'document_analysis') {
      if (model.capabilities.reasoningTier === 'high') score += 25;
      if (taskType === 'document_analysis' && model.contextWindow >= 128_000) score += 15;
    } else if (taskType === 'chat') {
      if (model.capabilities.latencyTier === 'fast') score += 20;
      if (model.capabilities.costTier === 'economy' || model.capabilities.costTier === 'free_local') {
        score += 12;
      }
    } else if (taskType === 'tool_planning') {
      if (model.capabilities.functionCalling) score += 25;
      if (model.capabilities.reasoningTier === 'high') score += 10;
    } else if (taskType === 'vision') {
      if (model.capabilities.vision) score += 25;
    }

    if (model.isDefault) score += 4;
    return score;
  }

  private async resolveCandidates(
    req: RouteRequestParams
  ): Promise<{
    candidates: CandidateEntry[];
    decision: RoutingDecision;
  }> {
    const policy = this.getPolicy();
    const ledger = this.getUsage();
    const mode = req.modeOverride ?? policy.mode;
    const sensitivity: DataSensitivity = req.sensitivity ?? 'standard';
    const taskType =
      req.taskType ??
      inferTaskTypeFromInput({
        prompt: req.prompt,
        requireVision: req.requireVision,
        requireTools: req.requireTools,
        requireWeb: req.requireWeb,
      });

    if ((taskType === 'web_research' || req.requireWeb) && req.isOffline) {
      const offlineWebReason =
        'البحث على الويب يتطلب اتصالاً بالإنترنت (أنت غير متصل حالياً).';
      return {
        candidates: [],
        decision: {
          providerId: '',
          modelId: '',
          isLocal: false,
          mode,
          taskType,
          sensitivity,
          reason: offlineWebReason,
          usedFallback: false,
          estimatedCostUsd: 0,
          blockedReason: offlineWebReason,
        },
      };
    }

    const configuredProviders = await this.registry.getConfigured();
    const restrictToLocal =
      policy.localOnly ||
      Boolean(req.isOffline) ||
      (policy.routeSensitiveToLocalOnly && sensitivity === 'sensitive');
    const cloudBudgetExhausted = this.isOverCloudBudget(policy, ledger);

    const eligible: CandidateEntry[] = [];
    for (const provider of configuredProviders) {
      const isLocal = Boolean(provider.isLocal);
      if (restrictToLocal && !isLocal) continue;
      if (!isLocal && cloudBudgetExhausted) continue;

      for (const model of provider.getModels()) {
        if (!model.capabilities.chat) continue;
        if (req.requireVision && !model.capabilities.vision) continue;
        if (req.requireTools && !model.capabilities.functionCalling) continue;
        if (req.requireStreaming && !model.capabilities.streaming) continue;

        eligible.push({
          provider,
          model,
          isLocal,
          score: this.scoreModelForTask(provider, model, taskType, policy),
          reason: buildPlainRouteReason({
            taskType,
            requireVision: req.requireVision,
            requireTools: req.requireTools,
            isLocal,
            sensitivity,
          }),
        });
      }
    }

    if (eligible.length === 0) {
      let blockedReason = 'لا يوجد مزود أو نموذج مهيأ يطابق متطلبات المهمة الحالية.';
      if (req.isOffline) {
        blockedReason =
          'أنت غير متصل بالإنترنت ولا يوجد نموذج محلي (Ollama) متاح حالياً.';
      } else if (policy.localOnly || (policy.routeSensitiveToLocalOnly && sensitivity === 'sensitive')) {
        blockedReason =
          'سياسة الخصوصية تقصر الطلبات الحالية على النماذج المحلية فقط، ولم يتم العثور على نموذج محلي جاهز.';
      } else if (cloudBudgetExhausted) {
        blockedReason =
          'تم الوصول إلى الحد اليومي للميزانية أو الرموز للنماذج السحابية ولا يوجد بديل محلي مفعّل.';
      }

      return {
        candidates: [],
        decision: {
          providerId: '',
          modelId: '',
          isLocal: false,
          mode,
          taskType,
          sensitivity,
          reason: blockedReason,
          usedFallback: false,
          estimatedCostUsd: 0,
          blockedReason,
        },
      };
    }

    let ordered: CandidateEntry[];

    if (mode === 'manual') {
      const targetProviderId = req.preferredProviderId || policy.manualProviderId;
      const targetModelId = req.preferredModelId || policy.manualModelId;
      const explicitMatch = eligible.find(
        (c) =>
          (!targetProviderId || c.provider.id === targetProviderId) &&
          (!targetModelId || c.model.id === targetModelId)
      );

      if (explicitMatch) {
        explicitMatch.reason = `Manually selected (${explicitMatch.model.name})`;
        const others = eligible
          .filter((c) => c !== explicitMatch)
          .sort((a, b) => b.score - a.score);
        ordered = [explicitMatch, ...others];
      } else {
        if (!policy.allowFallback) {
          const reason = req.requireVision
            ? 'Your manually selected model does not support image understanding, and fallback is disabled.'
            : req.requireTools
              ? 'Your manually selected model does not support structured tool calling, and fallback is disabled.'
              : 'Your manually selected model is unavailable or lacks a required capability.';
          return {
            candidates: [],
            decision: {
              providerId: '',
              modelId: '',
              isLocal: false,
              mode,
              taskType,
              sensitivity,
              reason,
              usedFallback: false,
              estimatedCostUsd: 0,
              blockedReason: reason,
            },
          };
        }
        ordered = eligible.sort((a, b) => b.score - a.score);
        if (ordered[0]) {
          ordered[0] = {
            ...ordered[0],
            reason: req.requireVision
              ? 'Switched to a vision-capable model because the selected model does not support images'
              : req.requireTools
                ? 'Switched to a tool-capable model because the selected model does not support structured tool calling'
                : `Auto-selected compatible alternative (${ordered[0].model.name})`,
          };
        }
      }
    } else {
      // Auto mode: honor explicit per-task preference first if configured and eligible
      const taskPref = policy.perTaskPreferences[taskType];
      const prefMatch = taskPref
        ? eligible.find(
            (c) => c.provider.id === taskPref.providerId && c.model.id === taskPref.modelId
          )
        : undefined;

      const sorted = [...eligible].sort((a, b) => b.score - a.score);
      if (prefMatch) {
        prefMatch.reason = `Your preferred model for ${taskType.replace('_', ' ')}`;
        ordered = [prefMatch, ...sorted.filter((c) => c !== prefMatch)];
      } else {
        ordered = sorted;
      }
    }

    // Deduplicate per provider fallback list, respecting fallback and sensitivity rules (§6.5)
    const primary = ordered[0];
    const chain: CandidateEntry[] = [primary];
    if (policy.allowFallback) {
      const seenProviders = new Set([primary.provider.id]);
      for (const candidate of ordered.slice(1)) {
        if (seenProviders.has(candidate.provider.id)) continue;
        // Do not silently fall back from one cloud provider to another on sensitive content unless opted in
        if (
          sensitivity === 'sensitive' &&
          !candidate.isLocal &&
          !policy.allowCloudFallbackOnSensitive
        ) {
          continue;
        }
        seenProviders.add(candidate.provider.id);
        chain.push(candidate);
      }
    }

    return {
      candidates: chain,
      decision: {
        providerId: primary.provider.id,
        modelId: primary.model.id,
        modelName: primary.model.name,
        isLocal: primary.isLocal,
        mode,
        taskType,
        sensitivity,
        reason: primary.reason,
        usedFallback: false,
        estimatedCostUsd: 0,
      },
    };
  }

  async previewRoute(req: RouteRequestParams): Promise<RoutingDecision> {
    const { decision } = await this.resolveCandidates(req);
    return decision;
  }

  private async executeWithRouting(
    routeParams: RouteRequestParams,
    request: ProviderChatRequest,
    invoker: (provider: AIProvider, model: string) => Promise<ProviderChatResponse>,
    signal?: AbortSignal
  ): Promise<{ response: ProviderChatResponse; decision: RoutingDecision }> {
    const { candidates, decision } = await this.resolveCandidates({
      ...routeParams,
      requireVision: routeParams.requireVision ?? Boolean(request.images?.length),
      preferredProviderId: routeParams.preferredProviderId,
      preferredModelId: request.model ?? routeParams.preferredModelId,
    });

    if (candidates.length === 0) {
      throw new Error(decision.blockedReason || decision.reason);
    }

    let lastError: unknown;
    const first = candidates[0];

    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i];
      if (signal?.aborted) {
        throw new Error('تم إلغاء الطلب.');
      }

      try {
        const response = await invoker(candidate.provider, candidate.model.id);
        const estimatedCostUsd = this.recordUsage(
          candidate.provider.id,
          candidate.model,
          response.usage
        );

        const finalDecision: RoutingDecision = {
          ...decision,
          providerId: candidate.provider.id,
          modelId: response.model || candidate.model.id,
          modelName: candidate.model.name,
          isLocal: candidate.isLocal,
          usedFallback: i > 0,
          fallbackFrom: i > 0 ? first.provider.id : undefined,
          reason:
            i > 0
              ? `Switched automatically to ${candidate.provider.name} (${candidate.model.name}) after ${first.provider.name} failed`
              : candidate.reason,
          estimatedCostUsd,
        };

        return { response, decision: finalDecision };
      } catch (err) {
        if (signal?.aborted) {
          throw err;
        }
        lastError = err;
        log.warn(
          `[ModelRouter] Candidate ${candidate.provider.id}/${candidate.model.id} failed: ${
            err instanceof Error ? err.message : String(err)
          }`
        );
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('تعذر إتمام الطلب عبر جميع المزودين المتاحين.');
  }

  async executeChat(
    request: ProviderChatRequest,
    routeParams: RouteRequestParams = {}
  ): Promise<{ response: ProviderChatResponse; decision: RoutingDecision }> {
    const derivedPrompt =
      routeParams.prompt ?? request.messages[request.messages.length - 1]?.content;
    return this.executeWithRouting(
      { ...routeParams, prompt: derivedPrompt, requireStreaming: false },
      request,
      (provider, modelId) => provider.chat({ ...request, model: modelId })
    );
  }

  async executeChatStream(
    request: ProviderChatRequest,
    onChunk: (chunk: string) => void,
    routeParams: RouteRequestParams = {},
    signal?: AbortSignal
  ): Promise<{ response: ProviderChatResponse; decision: RoutingDecision }> {
    const derivedPrompt =
      routeParams.prompt ?? request.messages[request.messages.length - 1]?.content;
    return this.executeWithRouting(
      { ...routeParams, prompt: derivedPrompt, requireStreaming: true },
      request,
      (provider, modelId) => provider.chatStream({ ...request, model: modelId }, onChunk, signal),
      signal
    );
  }
}
