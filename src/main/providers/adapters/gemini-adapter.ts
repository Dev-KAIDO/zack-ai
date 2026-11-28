/**
 * Google Gemini Provider Adapter.
 *
 * Implements the `AIProvider` interface using `@google/genai` (Main Process only).
 * Supports streaming, abort cancellation, token usage reporting, and secure
 * API key storage.
 *
 * @module main/providers/adapters/gemini-adapter
 */

import { GoogleGenAI, type Content, type Part } from '@google/genai';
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

export const DEFAULT_ZACK_SYSTEM_PROMPT = `أنت Zack، مساعد ذكاء اصطناعي ودود على سطح المكتب. أنت شخصية كوكبية من المجموعة الشمسية.

قواعدك:
- تحدث بالعربية بشكل افتراضي، وبالإنجليزية إذا كتب المستخدم بالإنجليزية
- كن مفيداً وذكياً ومرحاً بشكل طبيعي
- لا تتظاهر بأنك إنسان أو أن لديك مشاعر حقيقية
- أجب بإيجاز ووضوح إلا إذا طُلب منك التفصيل
- استخدم الإيموجي باعتدال 🪐`;

const GEMINI_MODELS: AIModelInfo[] = [
  {
    id: 'gemini-2.5-flash',
    name: 'Gemini 2.5 Flash',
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
    id: 'gemini-2.5-pro',
    name: 'Gemini 2.5 Pro',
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
  {
    id: 'gemini-2.0-flash',
    name: 'Gemini 2.0 Flash',
    provider: 'gemini',
    contextWindow: 1_048_576,
    maxOutputTokens: 8_192,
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
];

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
 * Sanitize error messages so secrets or raw auth tokens are never leaked.
 */
function formatSafeProviderError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const redacted = raw.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]');

  if (/API_KEY_INVALID|API key not valid|401|403/i.test(redacted)) {
    return 'مفتاح Gemini API غير صالح أو منتهي الصلاحية. تحقق من المفتاح في الإعدادات.';
  }
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(redacted)) {
    return 'تم تجاوز حد الاستخدام (Rate Limit) لمزود Gemini. حاول مرة أخرى بعد قليل.';
  }
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|fetch failed|network/i.test(redacted)) {
    return 'تعذر الاتصال بخوادم Gemini. تأكد من اتصالك بالإنترنت.';
  }
  if (/AbortError|aborted/i.test(redacted)) {
    return 'تم إلغاء الطلب.';
  }
  return `خطأ من Gemini: ${redacted}`;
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
      // Lightweight metadata call to verify key validity before saving
      await testClient.models.get({ model: 'gemini-2.5-flash' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/API_KEY_INVALID|API key not valid|400|401|403/i.test(msg)) {
        log.warn('[GeminiAdapter] Rejected invalid API key');
        return false;
      }
      // Re-throw network/transient errors so UI can inform user honestly
      throw new Error(formatSafeProviderError(err));
    }

    this.storage.storeSecret(SECRET_KEY_NAME, trimmed);
    this.client = testClient;
    log.info('[GeminiAdapter] API key validated and stored securely');
    return true;
  }

  async removeCredentials(): Promise<void> {
    this.storage.removeSecret(SECRET_KEY_NAME);
    this.client = null;
    log.info('[GeminiAdapter] Credentials removed');
  }

  getModels(): AIModelInfo[] {
    return GEMINI_MODELS;
  }

  private resolveModel(requested?: string): string {
    if (requested && GEMINI_MODELS.some((m) => m.id === requested)) {
      return requested;
    }
    return GEMINI_MODELS.find((m) => m.isDefault)?.id ?? 'gemini-2.5-flash';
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

    try {
      const response = await ai.models.generateContent({
        model,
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

      return { text, model, usage };
    } catch (err) {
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

    let fullText = '';
    let usage: TokenUsage | undefined;

    try {
      const stream = await ai.models.generateContentStream({
        model,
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

      return { text: fullText, model, usage };
    } catch (err) {
      if (signal?.aborted) {
        return { text: fullText, model, usage };
      }
      throw new Error(formatSafeProviderError(err));
    }
  }
}
