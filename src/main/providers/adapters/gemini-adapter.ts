/**
 * Google Gemini Provider Adapter.
 *
 * Implements the `AIProvider` interface using `@google/genai` (Main Process only).
 * Features:
 *  - Dynamic live model discovery via `models.list()` cached per configured key
 *  - Automatic 404 / retired-model fallback recovery so retired aliases never break chat
 *  - Streaming, abort cancellation, token usage reporting, and `safeStorage` secrets
 *
 * @module main/providers/adapters/gemini-adapter
 */

import { GoogleGenAI, type Content, type Model, type Part } from '@google/genai';
import log from 'electron-log';
import type { AIModelInfo, ChatMessage, TokenUsage } from '../../../shared/types';
import type { SecureStorage } from '../secure-storage';
import type {
  AIProvider,
  ProviderChatRequest,
  ProviderChatResponse,
  ProviderMediaAttachment,
} from '../types';

const SECRET_KEY_NAME = 'provider.gemini.apiKey';
const MODEL_CACHE_TTL_MS = 5 * 60_000;

export const DEFAULT_ZACK_SYSTEM_PROMPT = `أنت Zack، مساعد ذكاء اصطناعي ودود على سطح المكتب. أنت شخصية كوكبية من المجموعة الشمسية.

قواعدك:
- تحدث بالعربية بشكل افتراضي، وبالإنجليزية إذا كتب المستخدم بالإنجليزية
- كن مفيداً وذكياً ومرحاً بشكل طبيعي
- لا تتظاهر بأنك إنسان أو أن لديك مشاعر حقيقية
- أجب بإيجاز ووضوح إلا إذا طُلب منك التفصيل
- استخدم الإيموجي باعتدال 🪐`;

const FALLBACK_GEMINI_MODELS: AIModelInfo[] = [
  {
    id: 'gemini-3.8-flash',
    name: 'Gemini 3.8 Flash',
    provider: 'gemini',
    contextWindow: 1_048_576,
    maxOutputTokens: 65_536,
    capabilities: {
      chat: true,
      vision: true,
      functionCalling: true,
      streaming: true,
      codeExecution: true,
      reasoningTier: 'standard',
      latencyTier: 'fast',
      costTier: 'economy',
      estimatedCostPer1MTokensUsd: 0.45,
      isLocal: false,
    },
    isDefault: true,
  },
  {
    id: 'gemini-flash-latest',
    name: 'Gemini Flash Latest',
    provider: 'gemini',
    contextWindow: 1_048_576,
    maxOutputTokens: 65_536,
    capabilities: {
      chat: true,
      vision: true,
      functionCalling: true,
      streaming: true,
      codeExecution: true,
      reasoningTier: 'standard',
      latencyTier: 'fast',
      costTier: 'economy',
      estimatedCostPer1MTokensUsd: 0.45,
      isLocal: false,
    },
  },
  {
    id: 'gemini-3.5-flash-lite',
    name: 'Gemini 3.5 Flash Lite',
    provider: 'gemini',
    contextWindow: 1_048_576,
    maxOutputTokens: 65_536,
    capabilities: {
      chat: true,
      vision: true,
      functionCalling: true,
      streaming: true,
      codeExecution: true,
      reasoningTier: 'standard',
      latencyTier: 'fast',
      costTier: 'economy',
      estimatedCostPer1MTokensUsd: 0.25,
      isLocal: false,
    },
  },
  {
    id: 'gemini-3.1-pro-preview',
    name: 'Gemini 3.1 Pro Preview',
    provider: 'gemini',
    contextWindow: 1_048_576,
    maxOutputTokens: 65_536,
    capabilities: {
      chat: true,
      vision: true,
      functionCalling: true,
      streaming: true,
      codeExecution: true,
      reasoningTier: 'high',
      latencyTier: 'medium',
      costTier: 'premium',
      estimatedCostPer1MTokensUsd: 6.25,
      isLocal: false,
    },
  },
];

const EXCLUDED_MODEL_SUBSTRINGS = [
  'embedding',
  'imagen',
  'veo',
  '-tts',
  'native-audio',
  'live',
  'aqa',
  'robotics',
  'computer-use',
  'learnlm',
  'nano-banana',
];

const RETIRED_NEW_KEY_MODELS = /^(gemini-1\.|gemini-2\.|gemini-2\.5-)/i;

/**
 * Convert live `models.list()` entries into typed `AIModelInfo[]`, prioritizing
 * active modern Flash / latest models first.
 */
export function parseGeminiListedModels(rawModels: Model[]): AIModelInfo[] {
  const mapped: Array<{ info: AIModelInfo; priority: number }> = [];

  for (const m of rawModels) {
    const id = (m.name ?? '').replace(/^models\//, '').trim();
    if (!id || !id.toLowerCase().includes('gemini')) continue;
    if (EXCLUDED_MODEL_SUBSTRINGS.some((s) => id.toLowerCase().includes(s))) continue;

    if (
      Array.isArray(m.supportedActions) &&
      m.supportedActions.length > 0 &&
      !m.supportedActions.includes('generateContent')
    ) {
      continue;
    }

    const lower = id.toLowerCase();
    const isProOrHigh = /(pro|carbon|neon|argon|hydrogen|thinking)/i.test(lower);
    const isFlash = /flash/i.test(lower);
    const isLegacy = RETIRED_NEW_KEY_MODELS.test(lower);

    let priority = 30;
    if (lower === 'gemini-3.8-flash') priority = 100;
    else if (lower === 'gemini-flash-latest') priority = 95;
    else if (lower.includes('3.8-flash')) priority = 90;
    else if (lower.includes('3.5-flash')) priority = 85;
    else if (isFlash && !isLegacy) priority = 80;
    else if (!isLegacy && isProOrHigh) priority = 60;
    else if (isLegacy) priority = 5;

    mapped.push({
      priority,
      info: {
        id,
        name: m.displayName?.trim() || id,
        provider: 'gemini',
        contextWindow: m.inputTokenLimit ?? 1_048_576,
        maxOutputTokens: m.outputTokenLimit ?? 65_536,
        capabilities: {
          chat: true,
          vision: true,
          functionCalling: true,
          streaming: true,
          codeExecution: true,
          reasoningTier: isProOrHigh ? 'high' : 'standard',
          latencyTier: isFlash ? 'fast' : 'medium',
          costTier: isProOrHigh ? 'premium' : 'economy',
          estimatedCostPer1MTokensUsd: isProOrHigh ? 6.0 : 0.45,
          isLocal: false,
        },
      },
    });
  }

  mapped.sort((a, b) => b.priority - a.priority || a.info.id.localeCompare(b.info.id));

  // Filter out legacy models if modern models exist
  const hasModern = mapped.some((x) => !RETIRED_NEW_KEY_MODELS.test(x.info.id));
  const filtered = hasModern
    ? mapped.filter((x) => !RETIRED_NEW_KEY_MODELS.test(x.info.id))
    : mapped;

  return filtered.slice(0, 16).map((x, idx) => ({
    ...x.info,
    isDefault: idx === 0,
  }));
}

export function extractSuggestedModelFromError(err: unknown): string | null {
  const raw = err instanceof Error ? err.message : String(err);
  const match = raw.match(/use\s+models\/([a-zA-Z0-9._-]+)/i);
  return match?.[1] ?? null;
}

export function isModelNotFoundOrRetiredError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return (
    /\b404\b/.test(raw) ||
    /NOT_FOUND/i.test(raw) ||
    /no longer available/i.test(raw) ||
    /is not found for API version/i.test(raw)
  );
}

function unwrapNestedGoogleMessage(redacted: string): string {
  try {
    const start = redacted.indexOf('{');
    if (start === -1) return redacted;
    const outer = JSON.parse(redacted.slice(start)) as { error?: { message?: unknown } };
    if (typeof outer?.error?.message === 'string') {
      const innerStr = outer.error.message.trim();
      if (innerStr.startsWith('{')) {
        const inner = JSON.parse(innerStr) as { error?: { message?: string } };
        if (inner?.error?.message) return inner.error.message;
      }
      return outer.error.message;
    }
  } catch {
    // Return cleaned original string if nested JSON parsing fails
  }
  return redacted;
}

/**
 * Map internal `ChatMessage[]` and optional image/audio attachments to Gemini `Content[]`.
 */
export function mapMessagesToGemini(
  messages: ChatMessage[],
  overrideSystemPrompt?: string,
  images?: ProviderMediaAttachment[],
  audio?: ProviderMediaAttachment[]
): { contents: Content[]; systemInstruction: string } {
  const systemParts: string[] = [];
  if (overrideSystemPrompt?.trim()) {
    systemParts.push(overrideSystemPrompt.trim());
  } else {
    systemParts.push(DEFAULT_ZACK_SYSTEM_PROMPT);
  }

  const contents: Content[] = [];
  for (const msg of messages) {
    if (msg.role === 'system') {
      if (msg.content.trim()) {
        systemParts.push(msg.content.trim());
      }
      continue;
    }

    const text = msg.content.trim();
    if (!text) continue;

    contents.push({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: [{ text }],
    });
  }

  const mediaAttachments = [...(images ?? []), ...(audio ?? [])];
  if (mediaAttachments.length > 0) {
    const mediaParts: Part[] = mediaAttachments.map((media) => ({
      inlineData: {
        mimeType: media.mimeType,
        data: media.dataBase64,
      },
    }));

    let attached = false;
    for (let i = contents.length - 1; i >= 0; i--) {
      if (contents[i].role === 'user') {
        contents[i].parts = [...(contents[i].parts ?? []), ...mediaParts];
        attached = true;
        break;
      }
    }
    if (!attached) {
      contents.push({ role: 'user', parts: mediaParts });
    }
  }

  return {
    contents,
    systemInstruction: systemParts.join('\n\n'),
  };
}

/**
 * Sanitize error messages cleanly without exposing API keys or raw JSON dumps.
 */
export function formatSafeProviderError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const redacted = raw.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]');
  const cleanMsg = unwrapNestedGoogleMessage(redacted);

  if (/API_KEY_INVALID|API key not valid|\b401\b|\b403\b/i.test(cleanMsg)) {
    return 'مفتاح Gemini API غير صالح أو منتهي الصلاحية. تحقق من المفتاح في الإعدادات.';
  }
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(cleanMsg)) {
    return 'تم تجاوز حد الاستخدام (Rate Limit) لمزود Gemini. حاول مرة أخرى بعد قليل.';
  }
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|fetch failed|network/i.test(cleanMsg)) {
    return 'تعذر الاتصال بخوادم Gemini. تأكد من اتصالك بالإنترنت.';
  }
  if (/AbortError|aborted/i.test(cleanMsg)) {
    return 'تم إلغاء الطلب.';
  }
  return `خطأ من Gemini: ${cleanMsg}`;
}

/**
 * Google Gemini AI Provider implementation.
 */
export class GeminiAdapter implements AIProvider {
  readonly id = 'gemini';
  readonly name = 'Google Gemini';
  readonly nameAr = 'جوجل جيميني';
  readonly description = 'نماذج Google Gemini للمحادثة، التفكير، والوسائط المتعددة';
  readonly website = 'https://aistudio.google.com/apikey';
  readonly isLocal = false;
  readonly requiresApiKey = true;

  private readonly storage: SecureStorage;
  private client: GoogleGenAI | null = null;
  private cachedModels: AIModelInfo[] | null = null;
  private lastModelsFetchAt = 0;
  private readonly retiredModelsInSession = new Set<string>();

  constructor(storage: SecureStorage) {
    this.storage = storage;
  }

  private getClient(): GoogleGenAI {
    const apiKey = this.storage.retrieveSecret(SECRET_KEY_NAME);
    if (!apiKey) {
      throw new Error('لم يتم إعداد مفتاح Gemini API. أضف المفتاح أولاً من الإعدادات.');
    }
    if (!this.client) {
      this.client = new GoogleGenAI({ apiKey });
    }
    return this.client;
  }

  private async fetchLiveModels(client: GoogleGenAI): Promise<AIModelInfo[]> {
    const pager = await client.models.list({ config: { pageSize: 50 } });
    const parsed = parseGeminiListedModels(pager.page ?? []);
    const active = parsed.filter((m) => !this.retiredModelsInSession.has(m.id));
    if (active.length > 0) {
      this.cachedModels = active;
      this.lastModelsFetchAt = Date.now();
    }
    return this.getModels();
  }

  async refreshModels(): Promise<void> {
    if (this.cachedModels && Date.now() - this.lastModelsFetchAt < MODEL_CACHE_TTL_MS) {
      return;
    }
    if (!(await this.isConfigured())) return;
    await this.fetchLiveModels(this.getClient());
  }

  async isConfigured(): Promise<boolean> {
    return this.storage.retrieveSecret(SECRET_KEY_NAME) !== null;
  }

  async configure(apiKey: string): Promise<boolean> {
    const trimmed = apiKey.trim();
    if (!trimmed) {
      return false;
    }

    const testClient = new GoogleGenAI({ apiKey: trimmed });
    try {
      this.retiredModelsInSession.clear();
      await this.fetchLiveModels(testClient);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/API_KEY_INVALID|API key not valid|400|401|403/i.test(msg)) {
        log.warn('[GeminiAdapter] Rejected invalid API key');
        return false;
      }
      throw new Error(formatSafeProviderError(err));
    }

    this.storage.storeSecret(SECRET_KEY_NAME, trimmed);
    this.client = testClient;
    log.info('[GeminiAdapter] API key validated, stored securely, and live model catalog synced');
    return true;
  }

  async removeCredentials(): Promise<void> {
    this.storage.removeSecret(SECRET_KEY_NAME);
    this.client = null;
    this.cachedModels = null;
    this.lastModelsFetchAt = 0;
    log.info('[GeminiAdapter] Credentials removed');
  }

  getModels(): AIModelInfo[] {
    const source = this.cachedModels?.length ? this.cachedModels : FALLBACK_GEMINI_MODELS;
    const filtered = source.filter((m) => !this.retiredModelsInSession.has(m.id));
    return filtered.length > 0 ? filtered : FALLBACK_GEMINI_MODELS;
  }

  private resolveModel(requested?: string): string {
    const models = this.getModels();
    if (
      requested &&
      !this.retiredModelsInSession.has(requested) &&
      models.some((m) => m.id === requested)
    ) {
      return requested;
    }
    return models.find((m) => m.isDefault)?.id ?? models[0]?.id ?? 'gemini-3.8-flash';
  }

  private async pickFallbackAfter404(
    ai: GoogleGenAI,
    failedModel: string,
    err: unknown
  ): Promise<string | null> {
    this.retiredModelsInSession.add(failedModel);

    const suggested = extractSuggestedModelFromError(err);
    if (suggested && suggested !== failedModel && !this.retiredModelsInSession.has(suggested)) {
      log.warn(`[GeminiAdapter] Switching from retired "${failedModel}" to suggested "${suggested}"`);
      return suggested;
    }

    try {
      const live = await this.fetchLiveModels(ai);
      const next = live.find((m) => m.id !== failedModel && !this.retiredModelsInSession.has(m.id));
      if (next) {
        log.warn(`[GeminiAdapter] Switching from retired "${failedModel}" to live "${next.id}"`);
        return next.id;
      }
    } catch {
      // Ignore refresh failure and fall back to static alternatives
    }

    const fallback = FALLBACK_GEMINI_MODELS.find(
      (m) => m.id !== failedModel && !this.retiredModelsInSession.has(m.id)
    );
    return fallback?.id ?? null;
  }

  async chat(request: ProviderChatRequest): Promise<ProviderChatResponse> {
    const ai = this.getClient();
    const model = this.resolveModel(request.model);
    const { contents, systemInstruction } = mapMessagesToGemini(
      request.messages,
      request.systemPrompt,
      request.images,
      request.audio
    );

    const executeOnce = async (targetModel: string): Promise<ProviderChatResponse> => {
      const response = await ai.models.generateContent({
        model: targetModel,
        contents,
        config: {
          systemInstruction,
          temperature: request.temperature ?? 0.7,
          maxOutputTokens: request.maxTokens ?? 4096,
        },
      });

      const text = response.text ?? '';
      const usage: TokenUsage | undefined = response.usageMetadata
        ? {
            inputTokens: response.usageMetadata.promptTokenCount ?? 0,
            outputTokens: response.usageMetadata.candidatesTokenCount ?? 0,
            totalTokens: response.usageMetadata.totalTokenCount ?? 0,
          }
        : undefined;

      return { text, model: targetModel, usage };
    };

    try {
      return await executeOnce(model);
    } catch (err) {
      if (isModelNotFoundOrRetiredError(err)) {
        const retryModel = await this.pickFallbackAfter404(ai, model, err);
        if (retryModel) {
          try {
            return await executeOnce(retryModel);
          } catch (retryErr) {
            throw new Error(formatSafeProviderError(retryErr));
          }
        }
      }
      throw new Error(formatSafeProviderError(err));
    }
  }

  async chatStream(
    request: ProviderChatRequest,
    onChunk: (chunk: string) => void,
    signal?: AbortSignal
  ): Promise<ProviderChatResponse> {
    const ai = this.getClient();
    const model = this.resolveModel(request.model);
    const { contents, systemInstruction } = mapMessagesToGemini(
      request.messages,
      request.systemPrompt,
      request.images,
      request.audio
    );

    const runStreamOnce = async (targetModel: string): Promise<ProviderChatResponse> => {
      let fullText = '';
      let usage: TokenUsage | undefined;

      const stream = await ai.models.generateContentStream({
        model: targetModel,
        contents,
        config: {
          systemInstruction,
          temperature: request.temperature ?? 0.7,
          maxOutputTokens: request.maxTokens ?? 4096,
          abortSignal: signal,
        },
      });

      for await (const chunk of stream) {
        if (signal?.aborted) {
          break;
        }
        const chunkText = chunk.text ?? '';
        if (chunkText) {
          fullText += chunkText;
          onChunk(chunkText);
        }
        if (chunk.usageMetadata) {
          usage = {
            inputTokens: chunk.usageMetadata.promptTokenCount ?? 0,
            outputTokens: chunk.usageMetadata.candidatesTokenCount ?? 0,
            totalTokens: chunk.usageMetadata.totalTokenCount ?? 0,
          };
        }
      }

      return { text: fullText, model: targetModel, usage };
    };

    try {
      return await runStreamOnce(model);
    } catch (err) {
      if (signal?.aborted) {
        return { text: '', model };
      }
      if (isModelNotFoundOrRetiredError(err)) {
        const retryModel = await this.pickFallbackAfter404(ai, model, err);
        if (retryModel) {
          try {
            return await runStreamOnce(retryModel);
          } catch (retryErr) {
            if (signal?.aborted) return { text: '', model: retryModel };
            throw new Error(formatSafeProviderError(retryErr));
          }
        }
      }
      throw new Error(formatSafeProviderError(err));
    }
  }
}
