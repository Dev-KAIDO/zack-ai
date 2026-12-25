/**
 * Anthropic Claude Provider Adapter.
 *
 * Implements `AIProvider` via Anthropic Messages REST API (Main Process only),
 * storing credentials encrypted via `SecureStorage`.
 *
 * @module main/providers/adapters/anthropic-adapter
 */

import log from 'electron-log';
import type { AIModelInfo } from '../../../shared/types';
import {
  CURATED_ANTHROPIC_CATALOG,
  filterCatalogByDiscoveredIds,
} from '../capability-catalog';
import type { SecureStorage } from '../secure-storage';
import type { AIProvider, ProviderChatRequest, ProviderChatResponse } from '../types';
import {
  buildLinearConversation,
  formatHttpProviderError,
  iterateResponseLines,
} from './sse-utils';

const SECRET_KEY_NAME = 'provider.anthropic.apiKey';
const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1';
const ANTHROPIC_VERSION = '2023-06-01';
const MODEL_CACHE_TTL_MS = 5 * 60_000;
const DEFAULT_ANTHROPIC_IDS = ['claude-3-5-haiku-latest', 'claude-3-7-sonnet-latest'];

export const ANTHROPIC_MODELS: AIModelInfo[] = CURATED_ANTHROPIC_CATALOG;

export function buildAnthropicPayload(request: ProviderChatRequest, model: string, stream: boolean) {
  const { systemPrompt, turns } = buildLinearConversation(request.messages, request.systemPrompt);
  const messages: unknown[] = turns.map((turn, idx) => {
    const isLastUser =
      turn.role === 'user' &&
      idx === turns.map((t) => t.role).lastIndexOf('user') &&
      (request.images?.length ?? 0) > 0;

    if (isLastUser && request.images?.length) {
      return {
        role: 'user',
        content: [
          ...request.images.map((img) => ({
            type: 'image',
            source: {
              type: 'base64',
              media_type: img.mimeType,
              data: img.dataBase64,
            },
          })),
          { type: 'text', text: turn.content },
        ],
      };
    }
    return { role: turn.role, content: turn.content };
  });

  if (messages.length === 0) {
    messages.push({ role: 'user', content: 'Hello' });
  }

  return {
    model,
    system: systemPrompt || undefined,
    messages,
    temperature: request.temperature ?? 0.7,
    max_tokens: request.maxTokens ?? 4096,
    stream,
  };
}

export class AnthropicAdapter implements AIProvider {
  readonly id = 'anthropic';
  readonly name = 'Anthropic Claude';
  readonly nameAr = 'Anthropic Claude';
  readonly description = 'نماذج Claude 3.7 Sonnet و Haiku للاستدلال والبرمجة والتحليل';
  readonly website = 'https://console.anthropic.com/settings/keys';
  readonly isLocal = false;
  readonly requiresApiKey = true;

  private readonly storage: SecureStorage;
  private cachedModels: AIModelInfo[] | null = null;
  private lastModelsFetchAt = 0;

  constructor(storage: SecureStorage) {
    this.storage = storage;
  }

  private requireKey(): string {
    const key = this.storage.retrieveSecret(SECRET_KEY_NAME);
    if (!key) {
      throw new Error('لم يتم إعداد مفتاح Anthropic API. أضف المفتاح أولاً من الإعدادات.');
    }
    return key;
  }

  async isConfigured(): Promise<boolean> {
    return this.storage.retrieveSecret(SECRET_KEY_NAME) !== null;
  }

  private async fetchDiscoveredModels(apiKey: string): Promise<AIModelInfo[]> {
    const res = await fetch(`${ANTHROPIC_API_URL}/models`, {
      method: 'GET',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': ANTHROPIC_VERSION,
      },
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
      CURATED_ANTHROPIC_CATALOG,
      ids,
      DEFAULT_ANTHROPIC_IDS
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
        log.warn('[AnthropicAdapter] Rejected invalid API key');
        return false;
      }
      throw new Error(formatHttpProviderError('Anthropic', err));
    }

    this.storage.storeSecret(SECRET_KEY_NAME, trimmed);
    log.info('[AnthropicAdapter] API key validated and stored securely');
    return true;
  }

  async removeCredentials(): Promise<void> {
    this.storage.removeSecret(SECRET_KEY_NAME);
    this.cachedModels = null;
    this.lastModelsFetchAt = 0;
    log.info('[AnthropicAdapter] Credentials removed');
  }

  getModels(): AIModelInfo[] {
    if (this.cachedModels?.length) return this.cachedModels;
    return filterCatalogByDiscoveredIds(CURATED_ANTHROPIC_CATALOG, [], DEFAULT_ANTHROPIC_IDS);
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
      const res = await fetch(`${ANTHROPIC_API_URL}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': ANTHROPIC_VERSION,
        },
        body: JSON.stringify(buildAnthropicPayload(request, model, false)),
      });

      if (!res.ok) {
        throw new Error(`${res.status} ${await res.text()}`);
      }

      const data = (await res.json()) as {
        content?: Array<{ type?: string; text?: string }>;
        usage?: { input_tokens?: number; output_tokens?: number };
      };

      const text = (data.content ?? [])
        .filter((b) => b.type === 'text' && b.text)
        .map((b) => b.text)
        .join('');

      const inTok = data.usage?.input_tokens ?? 0;
      const outTok = data.usage?.output_tokens ?? 0;

      return {
        text,
        model,
        usage: {
          inputTokens: inTok,
          outputTokens: outTok,
          totalTokens: inTok + outTok,
        },
      };
    } catch (err) {
      throw new Error(formatHttpProviderError('Anthropic', err));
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
    let inputTokens = 0;
    let outputTokens = 0;

    try {
      const res = await fetch(`${ANTHROPIC_API_URL}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': ANTHROPIC_VERSION,
        },
        body: JSON.stringify(buildAnthropicPayload(request, model, true)),
        signal,
      });

      if (!res.ok || !res.body) {
        throw new Error(`${res.status} ${await res.text()}`);
      }

      for await (const line of iterateResponseLines(res.body, signal)) {
        if (!line.startsWith('data:')) continue;
        const raw = line.slice(5).trim();
        try {
          const parsed = JSON.parse(raw) as {
            type?: string;
            delta?: { type?: string; text?: string };
            message?: { usage?: { input_tokens?: number } };
            usage?: { output_tokens?: number };
          };

          if (parsed.type === 'message_start' && parsed.message?.usage?.input_tokens) {
            inputTokens = parsed.message.usage.input_tokens;
          } else if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
            fullText += parsed.delta.text;
            onChunk(parsed.delta.text);
          } else if (parsed.type === 'message_delta' && parsed.usage?.output_tokens) {
            outputTokens = parsed.usage.output_tokens;
          }
        } catch {
          // Ignore malformed keepalive chunks
        }
      }

      return {
        text: fullText,
        model,
        usage:
          inputTokens > 0 || outputTokens > 0
            ? {
                inputTokens,
                outputTokens,
                totalTokens: inputTokens + outputTokens,
              }
            : undefined,
      };
    } catch (err) {
      if (signal?.aborted) {
        return { text: fullText, model };
      }
      throw new Error(formatHttpProviderError('Anthropic', err));
    }
  }
}
