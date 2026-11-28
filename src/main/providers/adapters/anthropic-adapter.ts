/**
 * Anthropic Claude Provider Adapter.
 *
 * Implements `AIProvider` via Anthropic Messages REST API (Main Process only),
 * storing credentials encrypted via `SecureStorage`.
 *
 * @module main/providers/adapters/anthropic-adapter
 */

import log from 'electron-log';
import type { AIModelInfo, TokenUsage } from '../../../shared/types';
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

export const ANTHROPIC_MODELS: AIModelInfo[] = [
  {
    id: 'claude-3-5-haiku-latest',
    name: 'Claude 3.5 Haiku',
    provider: 'anthropic',
    contextWindow: 200_000,
    maxOutputTokens: 8_192,
    capabilities: {
      chat: true,
      vision: true,
      functionCalling: true,
      streaming: true,
      codeExecution: false,
      reasoningTier: 'standard',
      latencyTier: 'fast',
      costTier: 'economy',
      estimatedCostPer1MTokensUsd: 1.6,
      isLocal: false,
    },
    isDefault: true,
  },
  {
    id: 'claude-3-7-sonnet-latest',
    name: 'Claude 3.7 Sonnet',
    provider: 'anthropic',
    contextWindow: 200_000,
    maxOutputTokens: 16_384,
    capabilities: {
      chat: true,
      vision: true,
      functionCalling: true,
      streaming: true,
      codeExecution: false,
      reasoningTier: 'high',
      latencyTier: 'medium',
      costTier: 'premium',
      estimatedCostPer1MTokensUsd: 7.5,
      isLocal: false,
    },
  },
];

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
  readonly nameAr = 'أنثروبيك كلود';
  readonly description = 'نماذج Claude 3.7 Sonnet وHaiku للاستدلال والبرمجة والتحليل';
  readonly website = 'https://console.anthropic.com/settings/keys';
  readonly isLocal = false;
  readonly requiresApiKey = true;

  private readonly storage: SecureStorage;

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

  async configure(apiKey: string): Promise<boolean> {
    const trimmed = apiKey.trim();
    if (!trimmed) return false;

    try {
      const res = await fetch(`${ANTHROPIC_API_URL}/models`, {
        method: 'GET',
        headers: {
          'x-api-key': trimmed,
          'anthropic-version': ANTHROPIC_VERSION,
        },
        signal: AbortSignal.timeout(8000),
      });

      if (res.status === 401 || res.status === 403) {
        log.warn('[AnthropicAdapter] Rejected invalid API key');
        return false;
      }
      if (!res.ok) {
        const body = await res.text();
        throw new Error(`${res.status} ${body}`);
      }
    } catch (err) {
      throw new Error(formatHttpProviderError('Anthropic', err));
    }

    this.storage.storeSecret(SECRET_KEY_NAME, trimmed);
    log.info('[AnthropicAdapter] API key validated and stored securely');
    return true;
  }

  async removeCredentials(): Promise<void> {
    this.storage.removeSecret(SECRET_KEY_NAME);
    log.info('[AnthropicAdapter] Credentials removed');
  }

  getModels(): AIModelInfo[] {
    return ANTHROPIC_MODELS;
  }

  private resolveModel(requested?: string): string {
    if (requested && ANTHROPIC_MODELS.some((m) => m.id === requested)) {
      return requested;
    }
    return ANTHROPIC_MODELS[0].id;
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
