/**
 * Ollama Local AI Provider Adapter (§2.3 & §17 Phase 8).
 *
 * Optional local inference adapter communicating with a local Ollama server
 * (`http://127.0.0.1:11434` by default). Discovers installed models honestly,
 * reports system memory caveats, works offline, and never simulates availability.
 *
 * @module main/providers/adapters/ollama-adapter
 */

import Store from 'electron-store';
import os from 'os';
import type { AIModelInfo, OllamaStatus, TokenUsage } from '../../../shared/types';
import {
  resolveOllamaCapabilities,
  type OllamaShowMetadata,
} from '../capability-catalog';
import type { AIProvider, ProviderChatRequest, ProviderChatResponse } from '../types';
import {
  buildLinearConversation,
  formatHttpProviderError,
  iterateResponseLines,
  validateHttpEndpointUrl,
} from './sse-utils';

export const DEFAULT_OLLAMA_ENDPOINT = 'http://127.0.0.1:11434';

export interface OllamaSettingsBackend {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
}

function createDefaultOllamaBackend(): OllamaSettingsBackend {
  const store = new Store<{ endpoint: string }>({
    name: 'zack-ollama',
    defaults: { endpoint: DEFAULT_OLLAMA_ENDPOINT },
  });
  return {
    get: (k) => store.get(k),
    set: (k, v) => store.set(k, v),
  };
}

export function inferOllamaModelInfo(
  modelName: string,
  showMeta?: OllamaShowMetadata
): AIModelInfo {
  return resolveOllamaCapabilities(modelName, showMeta);
}

export function computeHardwareCaveat(totalGb: number, freeGb: number): string {
  if (totalGb < 8) {
    return `الذاكرة العشوائية الكلية (${totalGb.toFixed(1)} GB) محدودة؛ يُنصح بنماذج صغيرة (1B-3B) فقط.`;
  }
  if (freeGb < 3.5) {
    return `الذاكرة المتاحة حالياً (${freeGb.toFixed(1)} GB) منخفضة؛ قد يكون تشغيل النماذج الكبيرة بطيئاً.`;
  }
  return `العتاد مناسب للنماذج المحلية (متاح ${freeGb.toFixed(1)} GB من أصل ${totalGb.toFixed(1)} GB RAM).`;
}

export class OllamaAdapter implements AIProvider {
  readonly id = 'ollama';
  readonly name = 'Ollama (Local AI)';
  readonly nameAr = 'أولاما (ذكاء محلي)';
  readonly description = 'تشغيل نماذج محلية اختيارية على جهازك عبر خادم Ollama دون الحاجة للإنترنت';
  readonly website = 'https://ollama.com/download';
  readonly isLocal = true;
  readonly requiresApiKey = false;

  private readonly backend: OllamaSettingsBackend;
  private cachedModels: AIModelInfo[] = [];
  private available = false;
  private lastCheckedAt = 0;

  constructor(deps?: { backend?: OllamaSettingsBackend }) {
    this.backend = deps?.backend ?? createDefaultOllamaBackend();
  }

  getEndpoint(): string {
    const raw = this.backend.get('endpoint');
    if (typeof raw === 'string' && raw.trim()) {
      try {
        return validateHttpEndpointUrl(raw);
      } catch {
        return DEFAULT_OLLAMA_ENDPOINT;
      }
    }
    return DEFAULT_OLLAMA_ENDPOINT;
  }

  async setEndpoint(endpoint: string): Promise<OllamaStatus> {
    const validated = validateHttpEndpointUrl(endpoint);
    this.backend.set('endpoint', validated);
    return this.refreshStatus();
  }

  async refreshStatus(): Promise<OllamaStatus> {
    const endpoint = this.getEndpoint();
    const totalGb = os.totalmem() / (1024 * 1024 * 1024);
    const freeGb = os.freemem() / (1024 * 1024 * 1024);
    const hardwareCaveat = computeHardwareCaveat(totalGb, freeGb);

    try {
      const res = await fetch(`${endpoint}/api/tags`, {
        method: 'GET',
        signal: AbortSignal.timeout(1500),
      });
      if (!res.ok) {
        this.available = false;
        this.cachedModels = [];
        this.lastCheckedAt = Date.now();
        return {
          endpoint,
          available: false,
          models: [],
          totalMemoryGb: Number(totalGb.toFixed(1)),
          freeMemoryGb: Number(freeGb.toFixed(1)),
          hardwareCaveat,
          error: `HTTP ${res.status}`,
        };
      }

      const data = (await res.json()) as { models?: Array<{ name?: string }> };
      const names = (data.models ?? [])
        .map((m) => (typeof m.name === 'string' ? m.name.trim() : ''))
        .filter(Boolean);

      const models = await Promise.all(
        names.map(async (name, idx) => {
          let showMeta: OllamaShowMetadata | undefined;
          try {
            const showRes = await fetch(`${endpoint}/api/show`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ name }),
              signal: AbortSignal.timeout(800),
            });
            if (showRes.ok) {
              const info = (await showRes.json()) as {
                capabilities?: unknown;
                model_info?: Record<string, unknown>;
              };
              const caps = Array.isArray(info?.capabilities)
                ? info.capabilities.filter((c): c is string => typeof c === 'string')
                : undefined;
              let contextLength: number | undefined;
              if (info?.model_info && typeof info.model_info === 'object') {
                for (const [k, v] of Object.entries(info.model_info)) {
                  if (k.endsWith('.context_length') && typeof v === 'number') {
                    contextLength = v;
                    break;
                  }
                }
              }
              if (caps || contextLength) {
                showMeta = { capabilities: caps, contextLength };
              }
            }
          } catch {
            // Older Ollama versions or tight timeout safely fall back to curated heuristics
          }

          return {
            ...inferOllamaModelInfo(name, showMeta),
            isDefault: idx === 0,
          };
        })
      );

      this.cachedModels = models;
      this.available = models.length > 0;
      this.lastCheckedAt = Date.now();

      return {
        endpoint,
        available: true,
        models,
        totalMemoryGb: Number(totalGb.toFixed(1)),
        freeMemoryGb: Number(freeGb.toFixed(1)),
        hardwareCaveat,
        error:
          models.length === 0
            ? 'خادم Ollama يعمل، لكن لم يتم تثبيت أي نموذج بعد (استخدم: ollama pull qwen2.5:7b).'
            : undefined,
      };
    } catch {
      this.available = false;
      this.cachedModels = [];
      this.lastCheckedAt = Date.now();
      return {
        endpoint,
        available: false,
        models: [],
        totalMemoryGb: Number(totalGb.toFixed(1)),
        freeMemoryGb: Number(freeGb.toFixed(1)),
        hardwareCaveat,
        error: 'خادم Ollama غير مشغّل أو تعذر الوصول إليه محلياً.',
      };
    }
  }

  async isConfigured(): Promise<boolean> {
    if (Date.now() - this.lastCheckedAt > 15_000) {
      await this.refreshStatus();
    }
    return this.available && this.cachedModels.length > 0;
  }

  async configure(endpointOrCheck: string): Promise<boolean> {
    if (endpointOrCheck.trim()) {
      const status = await this.setEndpoint(endpointOrCheck);
      return status.available && status.models.length > 0;
    }
    const status = await this.refreshStatus();
    return status.available && status.models.length > 0;
  }

  async removeCredentials(): Promise<void> {
    this.backend.set('endpoint', DEFAULT_OLLAMA_ENDPOINT);
    this.available = false;
    this.cachedModels = [];
  }

  getModels(): AIModelInfo[] {
    return this.cachedModels;
  }

  private resolveModel(requested?: string): string {
    if (requested && this.cachedModels.some((m) => m.id === requested)) {
      return requested;
    }
    if (this.cachedModels.length > 0) {
      return this.cachedModels[0].id;
    }
    throw new Error('لا توجد نماذج محلية مثبتة على Ollama. ثبّت نموذجاً محلياً أولاً.');
  }

  private buildOllamaMessages(request: ProviderChatRequest): unknown[] {
    const { systemPrompt, turns } = buildLinearConversation(request.messages, request.systemPrompt);
    const msgs: unknown[] = [];
    if (systemPrompt) {
      msgs.push({ role: 'system', content: systemPrompt });
    }

    const lastUserIdx = turns.map((t) => t.role).lastIndexOf('user');
    turns.forEach((t, idx) => {
      const entry: Record<string, unknown> = { role: t.role, content: t.content };
      if (t.role === 'user' && idx === lastUserIdx && request.images?.length) {
        entry.images = request.images.map((i) => i.dataBase64);
      }
      msgs.push(entry);
    });
    return msgs;
  }

  async chat(request: ProviderChatRequest): Promise<ProviderChatResponse> {
    const endpoint = this.getEndpoint();
    if (this.cachedModels.length === 0) {
      await this.refreshStatus();
    }
    const model = this.resolveModel(request.model);

    try {
      const res = await fetch(`${endpoint}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: this.buildOllamaMessages(request),
          stream: false,
          options: {
            temperature: request.temperature ?? 0.7,
            num_predict: request.maxTokens ?? 2048,
          },
        }),
      });

      if (!res.ok) {
        throw new Error(`${res.status} ${await res.text()}`);
      }

      const data = (await res.json()) as {
        message?: { content?: string };
        prompt_eval_count?: number;
        eval_count?: number;
      };
      const inTok = data.prompt_eval_count ?? 0;
      const outTok = data.eval_count ?? 0;

      return {
        text: data.message?.content ?? '',
        model,
        usage: {
          inputTokens: inTok,
          outputTokens: outTok,
          totalTokens: inTok + outTok,
        },
      };
    } catch (err) {
      throw new Error(formatHttpProviderError('Ollama', err));
    }
  }

  async chatStream(
    request: ProviderChatRequest,
    onChunk: (chunk: string) => void,
    signal?: AbortSignal
  ): Promise<ProviderChatResponse> {
    const endpoint = this.getEndpoint();
    if (this.cachedModels.length === 0) {
      await this.refreshStatus();
    }
    const model = this.resolveModel(request.model);
    let fullText = '';
    let usage: TokenUsage | undefined;

    try {
      const res = await fetch(`${endpoint}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: this.buildOllamaMessages(request),
          stream: true,
          options: {
            temperature: request.temperature ?? 0.7,
            num_predict: request.maxTokens ?? 2048,
          },
        }),
        signal,
      });

      if (!res.ok || !res.body) {
        throw new Error(`${res.status} ${await res.text()}`);
      }

      for await (const line of iterateResponseLines(res.body, signal)) {
        try {
          const parsed = JSON.parse(line) as {
            message?: { content?: string };
            done?: boolean;
            prompt_eval_count?: number;
            eval_count?: number;
          };
          const chunk = parsed.message?.content ?? '';
          if (chunk) {
            fullText += chunk;
            onChunk(chunk);
          }
          if (parsed.done) {
            const inTok = parsed.prompt_eval_count ?? 0;
            const outTok = parsed.eval_count ?? 0;
            usage = {
              inputTokens: inTok,
              outputTokens: outTok,
              totalTokens: inTok + outTok,
            };
          }
        } catch {
          // Ignore partial NDJSON lines
        }
      }

      return { text: fullText, model, usage };
    } catch (err) {
      if (signal?.aborted) {
        return { text: fullText, model, usage };
      }
      throw new Error(formatHttpProviderError('Ollama', err));
    }
  }
}
