/**
 * OpenAI & OpenAI-Compatible Provider Adapter.
 *
 * Implements `AIProvider` in the Main Process via native `fetch` against OpenAI's
 * Chat Completions API (or any configured OpenAI-compatible base URL).
 * API keys stay encrypted in `SecureStorage` and never reach renderers.
 *
 * @module main/providers/adapters/openai-adapter
 */

import log from 'electron-log';
import type { AIModelInfo, TokenUsage } from '../../../shared/types';
import {
  CURATED_OPENAI_CATALOG,
  filterCatalogByDiscoveredIds,
} from '../capability-catalog';
import type { SecureStorage } from '../secure-storage';
import type { AIProvider, ProviderChatRequest, ProviderChatResponse } from '../types';
import {
  buildLinearConversation,
  formatHttpProviderError,
  iterateResponseLines,
  validateHttpEndpointUrl,
} from './sse-utils';

const SECRET_KEY_NAME = 'provider.openai.apiKey';
const DEFAULT_BASE_URL = 'https://api.openai.com/v1';
const MODEL_CACHE_TTL_MS = 5 * 60_000;
const DEFAULT_OPENAI_IDS = ['gpt-4o-mini', 'gpt-4o', 'o3-mini'];

export const OPENAI_MODELS: AIModelInfo[] = CURATED_OPENAI_CATALOG;

export function buildOpenAIMessages(request: ProviderChatRequest): unknown[] {
  const { systemPrompt, turns } = buildLinearConversation(request.messages, request.systemPrompt);
  const payload: unknown[] = [];

  if (systemPrompt) {
    payload.push({ role: 'system', content: systemPrompt });
  }

  for (let i = 0; i < turns.length; i++) {
    const turn = turns[i];
    const isLastUser =
      turn.role === 'user' &&
      i === turns.map((t) => t.role).lastIndexOf('user') &&
      (request.images?.length ?? 0) > 0;

    if (isLastUser && request.images?.length) {
      payload.push({
        role: 'user',
        content: [
          { type: 'text', text: turn.content },
          ...request.images.map((img) => ({
            type: 'image_url',
            image_url: { url: `data:${img.mimeType};base64,${img.dataBase64}` },
          })),
        ],
      });
    } else {
      payload.push({ role: turn.role, content: turn.content });
    }
  }

  if (turns.length === 0 && request.images?.length) {
    payload.push({
      role: 'user',
      content: request.images.map((img) => ({
        type: 'image_url',
        image_url: { url: `data:${img.mimeType};base64,${img.dataBase64}` },
      })),
    });
  }

  return payload;
}

export class OpenAIAdapter implements AIProvider {
  readonly id = 'openai';
  readonly name = 'OpenAI';
  readonly nameAr = 'أوبن إيه آي';
  readonly description = 'نماذج GPT-4o وo3-mini (يدعم أيضاً واجهات OpenAI-compatible)';
  readonly website = 'https://platform.openai.com/api-keys';
  readonly isLocal = false;
  readonly requiresApiKey = true;

  private readonly storage: SecureStorage;
  private baseUrl: string;
  private cachedModels: AIModelInfo[] | null = null;
  private lastModelsFetchAt = 0;

  constructor(storage: SecureStorage, baseUrl = DEFAULT_BASE_URL) {
    this.storage = storage;
    this.baseUrl = validateHttpEndpointUrl(baseUrl);
  }

  setBaseUrl(url: string): void {
    this.baseUrl = validateHttpEndpointUrl(url);
  }

  private requireKey(): string {
    const key = this.storage.retrieveSecret(SECRET_KEY_NAME);
    if (!key) {
      throw new Error('لم يتم إعداد مفتاح OpenAI API. أضف المفتاح أولاً من الإعدادات.');
    }
    return key;
  }

  async isConfigured(): Promise<boolean> {
    return this.storage.retrieveSecret(SECRET_KEY_NAME) !== null;
  }

  private async fetchDiscoveredModels(apiKey: string): Promise<AIModelInfo[]> {
    const res = await fetch(`${this.baseUrl}/models`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(8000),
    });

    if (res.status === 401 || res.status === 403) {
      throw new Error(`HTTP_AUTH_${res.status}`);
    }
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`${res.status} ${body}`);
    }

    const body = (await res.json()) as { data?: Array<{ id?: string }> };
    const ids = (body.data ?? [])
      .map((item) => (typeof item.id === 'string' ? item.id.trim() : ''))
      .filter(Boolean);
    const resolved = filterCatalogByDiscoveredIds(
      CURATED_OPENAI_CATALOG,
      ids,
      DEFAULT_OPENAI_IDS
    );
    this.cachedModels = resolved;
    this.lastModelsFetchAt = Date.now();
    return resolved;
  }

  async refreshModels(): Promise<void> {
    const key = this.storage.retrieveSecret(SECRET_KEY_NAME);
    if (!key) return;
    if (this.cachedModels && Date.now() - this.lastModelsFetchAt < MODEL_CACHE_TTL_MS) {
      return;
    }
    try {
      await this.fetchDiscoveredModels(key);
    } catch {
      // Retain existing fallback/cached model list if discovery fails
    }
  }

  async configure(apiKey: string): Promise<boolean> {
    const trimmed = apiKey.trim();
    if (!trimmed) return false;

    try {
      await this.fetchDiscoveredModels(trimmed);
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('HTTP_AUTH_')) {
        log.warn('[OpenAIAdapter] Rejected invalid API key');
        return false;
      }
      throw new Error(formatHttpProviderError('OpenAI', err));
    }

    this.storage.storeSecret(SECRET_KEY_NAME, trimmed);
    log.info('[OpenAIAdapter] API key validated, stored securely, and model catalog synced');
    return true;
  }

  async removeCredentials(): Promise<void> {
    this.storage.removeSecret(SECRET_KEY_NAME);
    this.cachedModels = null;
    this.lastModelsFetchAt = 0;
    log.info('[OpenAIAdapter] Credentials removed');
  }

  getModels(): AIModelInfo[] {
    if (this.cachedModels?.length) return this.cachedModels;
    return filterCatalogByDiscoveredIds(CURATED_OPENAI_CATALOG, [], DEFAULT_OPENAI_IDS);
  }

  private resolveModel(requested?: string): string {
    const models = this.getModels();
    if (requested && models.some((m) => m.id === requested)) {
      return requested;
    }
    return models[0].id;
  }

  async chat(request: ProviderChatRequest): Promise<ProviderChatResponse> {
    const apiKey = this.requireKey();
    const model = this.resolveModel(request.model);

    try {
      const res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: buildOpenAIMessages(request),
          temperature: model.startsWith('o3') ? undefined : (request.temperature ?? 0.7),
          max_tokens: request.maxTokens ?? 4096,
          stream: false,
        }),
      });

      if (!res.ok) {
        throw new Error(`${res.status} ${await res.text()}`);
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
      };

      const text = data.choices?.[0]?.message?.content ?? '';
      const usage: TokenUsage | undefined = data.usage
        ? {
            inputTokens: data.usage.prompt_tokens ?? 0,
            outputTokens: data.usage.completion_tokens ?? 0,
            totalTokens: data.usage.total_tokens ?? 0,
          }
        : undefined;

      return { text, model, usage };
    } catch (err) {
      throw new Error(formatHttpProviderError('OpenAI', err));
    }
  }

  async chatStream(
    request: ProviderChatRequest,
    onChunk: (chunk: string) => void,
    signal?: AbortSignal
  ): Promise<ProviderChatResponse> {
    const apiKey = this.requireKey();
    const model = this.resolveModel(request.model);
    let fullText = '';
    let usage: TokenUsage | undefined;

    try {
      const res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: buildOpenAIMessages(request),
          temperature: model.startsWith('o3') ? undefined : (request.temperature ?? 0.7),
          max_tokens: request.maxTokens ?? 4096,
          stream: true,
          stream_options: { include_usage: true },
        }),
        signal,
      });

      if (!res.ok || !res.body) {
        throw new Error(`${res.status} ${await res.text()}`);
      }

      for await (const line of iterateResponseLines(res.body, signal)) {
        if (!line.startsWith('data:')) continue;
        const raw = line.slice(5).trim();
        if (raw === '[DONE]') break;

        try {
          const parsed = JSON.parse(raw) as {
            choices?: Array<{ delta?: { content?: string } }>;
            usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
          };
          const delta = parsed.choices?.[0]?.delta?.content ?? '';
          if (delta) {
            fullText += delta;
            onChunk(delta);
          }
          if (parsed.usage) {
            usage = {
              inputTokens: parsed.usage.prompt_tokens ?? 0,
              outputTokens: parsed.usage.completion_tokens ?? 0,
              totalTokens: parsed.usage.total_tokens ?? 0,
            };
          }
        } catch {
          // Skip partial keepalive frames
        }
      }

      return { text: fullText, model, usage };
    } catch (err) {
      if (signal?.aborted) {
        return { text: fullText, model, usage };
      }
      throw new Error(formatHttpProviderError('OpenAI', err));
    }
  }
}
