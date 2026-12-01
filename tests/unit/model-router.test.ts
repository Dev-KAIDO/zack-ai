import { describe, expect, it, vi } from 'vitest';

vi.mock('electron-log', () => ({
  default: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

vi.mock('electron-store', () => ({
  default: class MockStore {},
}));

import { ProviderRegistry } from '../../src/main/providers/registry';
import { ModelRouter, type RoutingStoreBackend } from '../../src/main/providers/router';
import type { AIProvider } from '../../src/main/providers/types';
import type { AIModelInfo } from '../../src/shared/types';

function createMemBackend(): RoutingStoreBackend {
  const m = new Map<string, unknown>();
  return {
    get: (k) => m.get(k),
    set: (k, v) => {
      m.set(k, v);
    },
  };
}

function makeProvider(opts: {
  id: string;
  configured?: boolean;
  isLocal?: boolean;
  models: AIModelInfo[];
  onChat?: (model: string) => Promise<{ text: string; tokens?: number }>;
}): AIProvider {
  const exec = opts.onChat ?? (async (model) => ({ text: `reply:${opts.id}:${model}`, tokens: 1000 }));
  return {
    id: opts.id,
    name: opts.id,
    nameAr: opts.id,
    description: opts.id,
    website: 'https://example.com',
    isLocal: Boolean(opts.isLocal),
    requiresApiKey: !opts.isLocal,
    isConfigured: async () => opts.configured !== false,
    configure: async () => true,
    removeCredentials: async () => {},
    getModels: () => opts.models,
    chat: async (req) => {
      const m = req.model ?? opts.models[0].id;
      const res = await exec(m);
      return {
        text: res.text,
        model: m,
        usage: {
          inputTokens: Math.floor((res.tokens ?? 1000) / 2),
          outputTokens: Math.ceil((res.tokens ?? 1000) / 2),
          totalTokens: res.tokens ?? 1000,
        },
      };
    },
    chatStream: async (req, onChunk) => {
      const m = req.model ?? opts.models[0].id;
      const res = await exec(m);
      onChunk(res.text);
      return {
        text: res.text,
        model: m,
        usage: {
          inputTokens: Math.floor((res.tokens ?? 1000) / 2),
          outputTokens: Math.ceil((res.tokens ?? 1000) / 2),
          totalTokens: res.tokens ?? 1000,
        },
      };
    },
  };
}

describe('ModelRouter capability routing, fallback, privacy, and budgets', () => {
  it('selects capable models per task and filters vision/tools requirements', async () => {
    const registry = new ProviderRegistry();
    registry.register(
      makeProvider({
        id: 'gemini',
        models: [
          {
            id: 'gemini-fast',
            name: 'Fast',
            provider: 'gemini',
            contextWindow: 128_000,
            maxOutputTokens: 8192,
            capabilities: {
              chat: true,
              vision: true,
              functionCalling: true,
              streaming: true,
              codeExecution: false,
              reasoningTier: 'standard',
              latencyTier: 'fast',
              costTier: 'economy',
              estimatedCostPer1MTokensUsd: 0.4,
            },
          },
          {
            id: 'gemini-pro',
            name: 'Pro',
            provider: 'gemini',
            contextWindow: 1_000_000,
            maxOutputTokens: 16384,
            capabilities: {
              chat: true,
              vision: true,
              functionCalling: true,
              streaming: true,
              codeExecution: true,
              reasoningTier: 'high',
              latencyTier: 'medium',
              costTier: 'premium',
              estimatedCostPer1MTokensUsd: 6.0,
            },
          },
        ],
      })
    );
    registry.register(
      makeProvider({
        id: 'openai',
        models: [
          {
            id: 'o3-mini',
            name: 'o3-mini',
            provider: 'openai',
            contextWindow: 200_000,
            maxOutputTokens: 32_768,
            capabilities: {
              chat: true,
              vision: false,
              functionCalling: true,
              streaming: true,
              codeExecution: false,
              reasoningTier: 'high',
              latencyTier: 'medium',
              costTier: 'balanced',
              estimatedCostPer1MTokensUsd: 2.0,
            },
          },
        ],
      })
    );

    const router = new ModelRouter({ registry, backend: createMemBackend() });

    // Coding task favors high-reasoning model
    const codingDecision = await router.previewRoute({
      prompt: 'Fix TypeScript bug in async function',
    });
    expect(codingDecision.taskType).toBe('coding');
    expect(codingDecision.modelId).toBe('gemini-pro');

    // Simple chat favors fast economy model
    const chatDecision = await router.previewRoute({ prompt: 'مرحبا كيف حالك' });
    expect(chatDecision.taskType).toBe('chat');
    expect(chatDecision.modelId).toBe('gemini-fast');

    // Vision requirement skips text-only o3-mini even if openai is preferred
    router.updatePolicy({ preferredProviderOrder: ['openai', 'gemini'] });
    const visionDecision = await router.previewRoute({
      requireVision: true,
      taskType: 'vision',
    });
    expect(visionDecision.providerId).toBe('gemini');

    // Per-task user preference overrides heuristic scoring
    router.updatePolicy({
      perTaskPreferences: { coding: { providerId: 'openai', modelId: 'o3-mini' } },
    });
    const prefDecision = await router.previewRoute({ taskType: 'coding' });
    expect(prefDecision.providerId).toBe('openai');
    expect(prefDecision.modelId).toBe('o3-mini');
  });

  it('handles bounded fallback and blocks silent cross-cloud fallback on sensitive data', async () => {
    const registry = new ProviderRegistry();
    registry.register(
      makeProvider({
        id: 'gemini',
        models: [
          {
            id: 'gemini-2.5-flash',
            name: 'Flash',
            provider: 'gemini',
            contextWindow: 128_000,
            maxOutputTokens: 8192,
            capabilities: {
              chat: true,
              vision: true,
              functionCalling: true,
              streaming: true,
              codeExecution: false,
            },
          },
        ],
        onChat: async () => {
          throw new Error('429 rate limit exceeded');
        },
      })
    );
    registry.register(
      makeProvider({
        id: 'openai',
        models: [
          {
            id: 'gpt-4o-mini',
            name: '4o mini',
            provider: 'openai',
            contextWindow: 128_000,
            maxOutputTokens: 8192,
            capabilities: {
              chat: true,
              vision: true,
              functionCalling: true,
              streaming: true,
              codeExecution: false,
            },
          },
        ],
      })
    );

    const router = new ModelRouter({ registry, backend: createMemBackend() });

    // Standard task fails over automatically
    const res = await router.executeChat({
      messages: [{ id: '1', role: 'user', content: 'Hello', timestamp: 1 }],
    });
    expect(res.decision.usedFallback).toBe(true);
    expect(res.decision.fallbackFrom).toBe('gemini');
    expect(res.decision.providerId).toBe('openai');
    expect(res.response.text).toContain('openai');

    // Sensitive task MUST NOT silently fall back to another cloud provider by default (§6.5)
    await expect(
      router.executeChat(
        { messages: [{ id: '2', role: 'user', content: 'Sensitive HR doc', timestamp: 2 }] },
        { sensitivity: 'sensitive' }
      )
    ).rejects.toThrow(/429/);

    // Disabling allowFallback stops failover on standard tasks too
    router.updatePolicy({ allowFallback: false });
    await expect(
      router.executeChat({
        messages: [{ id: '3', role: 'user', content: 'Hi', timestamp: 3 }],
      })
    ).rejects.toThrow(/429/);
  });

  it('enforces offline / local-only / budget caps while keeping free Ollama working', async () => {
    const registry = new ProviderRegistry();
    registry.register(
      makeProvider({
        id: 'gemini',
        models: [
          {
            id: 'gemini-expensive',
            name: 'Expensive',
            provider: 'gemini',
            contextWindow: 128_000,
            maxOutputTokens: 8192,
            capabilities: {
              chat: true,
              vision: false,
              functionCalling: true,
              streaming: true,
              codeExecution: false,
              estimatedCostPer1MTokensUsd: 100.0,
            },
          },
        ],
        onChat: async () => ({ text: 'cloud', tokens: 200_000 }),
      })
    );
    registry.register(
      makeProvider({
        id: 'ollama',
        isLocal: true,
        models: [
          {
            id: 'qwen2.5:7b',
            name: 'Qwen Local',
            provider: 'ollama',
            contextWindow: 32_768,
            maxOutputTokens: 4096,
            capabilities: {
              chat: true,
              vision: false,
              functionCalling: true,
              streaming: true,
              codeExecution: false,
              costTier: 'free_local',
              estimatedCostPer1MTokensUsd: 0,
              isLocal: true,
            },
          },
        ],
      })
    );

    const router = new ModelRouter({ registry, backend: createMemBackend() });

    // Sensitive content with routeSensitiveToLocalOnly goes strictly to local Ollama
    router.updatePolicy({ routeSensitiveToLocalOnly: true });
    const sensDecision = await router.previewRoute({ sensitivity: 'sensitive' });
    expect(sensDecision.providerId).toBe('ollama');
    expect(sensDecision.isLocal).toBe(true);

    // Offline forces local model
    const offlineDecision = await router.previewRoute({ isOffline: true });
    expect(offlineDecision.providerId).toBe('ollama');

    // Spend $20 on cloud call -> triggers $5 daily cloud budget cap, falling back to free local AI
    router.updatePolicy({ maxEstimatedCostUsdPerDay: 5, routeSensitiveToLocalOnly: false });
    const first = await router.executeChat({
      messages: [{ id: '1', role: 'user', content: 'Hi', timestamp: 1 }],
    });
    expect(first.decision.providerId).toBe('gemini');
    expect(router.getUsage().estimatedCostUsd).toBeGreaterThanOrEqual(5);

    const afterBudget = await router.previewRoute({ taskType: 'chat' });
    expect(afterBudget.providerId).toBe('ollama');
    expect(afterBudget.isLocal).toBe(true);
  });

  it('blocks manual non-vision models when images are required and provides plain-language explanations', async () => {
    const registry = new ProviderRegistry();
    registry.register(
      makeProvider({
        id: 'openai',
        models: [
          {
            id: 'o3-mini',
            name: 'o3 Mini (Reasoning)',
            provider: 'openai',
            contextWindow: 200_000,
            maxOutputTokens: 32_768,
            capabilities: {
              chat: true,
              vision: false,
              functionCalling: true,
              streaming: true,
              codeExecution: false,
            },
          },
          {
            id: 'gpt-4o',
            name: 'GPT-4o',
            provider: 'openai',
            contextWindow: 128_000,
            maxOutputTokens: 16_384,
            capabilities: {
              chat: true,
              vision: true,
              functionCalling: true,
              streaming: true,
              codeExecution: false,
            },
          },
        ],
      })
    );

    const router = new ModelRouter({ registry, backend: createMemBackend() });
    router.updatePolicy({ mode: 'manual', manualProviderId: 'openai', manualModelId: 'o3-mini', allowFallback: false });

    const blockedVision = await router.previewRoute({ requireVision: true });
    expect(blockedVision.blockedReason).toContain('image understanding');

    router.updatePolicy({ allowFallback: true });
    const switchedVision = await router.previewRoute({ requireVision: true });
    expect(switchedVision.modelId).toBe('gpt-4o');
    expect(switchedVision.modelName).toBe('GPT-4o');
    expect(switchedVision.reason).toContain('does not support images');

    router.updatePolicy({ mode: 'auto' });
    const autoVision = await router.previewRoute({ taskType: 'vision', requireVision: true });
    expect(autoVision.reason).toContain('image understanding');
  });
});
