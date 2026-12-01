import { describe, expect, it, vi } from 'vitest';

vi.mock('electron-log', () => ({
  default: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

vi.mock('electron', () => ({
  safeStorage: { isEncryptionAvailable: () => true },
}));

vi.mock('electron-store', () => ({
  default: class MockStore {},
}));

import {
  extractSuggestedModelFromError,
  formatSafeProviderError,
  mapMessagesToGemini,
  parseGeminiListedModels,
} from '../../src/main/providers/adapters/gemini-adapter';
import { ProviderRegistry } from '../../src/main/providers/registry';
import type { AIProvider } from '../../src/main/providers/types';
import type { AIModelInfo } from '../../src/shared/types';

function makeFakeProvider(id: string, configured: boolean): AIProvider {
  const models: AIModelInfo[] = [
    {
      id: `${id}-model-1`,
      name: `${id} Model 1`,
      provider: id,
      contextWindow: 100000,
      maxOutputTokens: 4096,
      capabilities: {
        chat: true,
        vision: false,
        functionCalling: true,
        streaming: true,
        codeExecution: false,
      },
      isDefault: true,
    },
  ];
  return {
    id,
    name: id,
    nameAr: id,
    description: `${id} desc`,
    website: 'https://example.com',
    isConfigured: async () => configured,
    configure: async () => true,
    removeCredentials: async () => {},
    getModels: () => models,
    chat: async () => ({ text: 'ok', model: models[0].id }),
    chatStream: async () => ({ text: 'ok', model: models[0].id }),
  };
}

describe('ProviderRegistry & Gemini message mapper', () => {
  it('selects configured providers and exposes metadata without secrets', async () => {
    const registry = new ProviderRegistry();
    registry.register(makeFakeProvider('unconfigured', false));
    registry.register(makeFakeProvider('ready', true));

    const configured = await registry.getConfigured();
    expect(configured.map((p) => p.id)).toEqual(['ready']);

    const defaultProvider = await registry.getDefault();
    expect(defaultProvider?.id).toBe('ready');

    const infos = await registry.getProviderInfos();
    expect(infos).toHaveLength(2);
    expect(infos[0].isConfigured).toBe(false);
    expect(infos[1].isConfigured).toBe(true);

    expect(registry.getModelCatalog()).toHaveLength(2);
  });

  it('maps assistant role to Gemini model role and preserves system instruction', () => {
    const mapped = mapMessagesToGemini(
      [
        { id: '1', role: 'system', content: 'Extra system context', timestamp: 1 },
        { id: '2', role: 'user', content: 'مرحبا زاك', timestamp: 2 },
        { id: '3', role: 'assistant', content: 'أهلاً بك!', timestamp: 3 },
      ],
      'Custom persona'
    );

    expect(mapped.systemInstruction).toContain('Custom persona');
    expect(mapped.systemInstruction).toContain('Extra system context');
    expect(mapped.contents).toEqual([
      { role: 'user', parts: [{ text: 'مرحبا زاك' }] },
      { role: 'model', parts: [{ text: 'أهلاً بك!' }] },
    ]);
  });

  it('parses live Gemini models.list(), extracts 404 suggested model, and unwraps nested error JSON', () => {
    const listed = parseGeminiListedModels([
      { name: 'models/embedding-001', supportedActions: ['embedContent'] },
      { name: 'models/gemini-2.5-flash', supportedActions: ['generateContent'] },
      { name: 'models/gemini-3.8-flash', displayName: 'Gemini 3.8 Flash', supportedActions: ['generateContent'] },
      { name: 'models/gemini-3.1-pro-preview', displayName: 'Gemini 3.1 Pro', supportedActions: ['generateContent'] },
    ]);

    expect(listed.map((m) => m.id)).toEqual(['gemini-3.8-flash', 'gemini-3.1-pro-preview']);
    expect(listed[0].isDefault).toBe(true);
    expect(listed[1].capabilities.reasoningTier).toBe('high');

    const raw404 =
      '{"error":{"message":"{\\"error\\":{\\"code\\":404,\\"message\\":\\"This model models/gemini-2.5-flash is no longer available to new users. Please update your code to use models/gemini-3.8-flash for the latest features.\\",\\"status\\":\\"NOT_FOUND\\"}}"}}';
    expect(extractSuggestedModelFromError(new Error(raw404))).toBe('gemini-3.8-flash');
    expect(formatSafeProviderError(new Error(raw404))).toContain('Please update your code to use models/gemini-3.8-flash');
  });

  it('assigns accurate negative capabilities per Gemini/Gemma model instead of blanket true (AUD-001)', () => {
    const listed = parseGeminiListedModels([
      { name: 'models/gemma-2-9b-it', displayName: 'Gemma 2 9B', supportedActions: ['generateContent'] },
      { name: 'models/gemini-3.5-flash-lite', supportedActions: ['generateContent'] },
      { name: 'models/gemini-3.1-pro-preview', supportedActions: ['generateContent'] },
    ]);
    // When only legacy/experimental thinking models exist in a list, retired filter keeps them so capabilities still apply accurately.
    const thinkingOnly = parseGeminiListedModels([
      { name: 'models/gemini-2.0-flash-thinking-exp', supportedActions: ['generateContent'] },
    ]);

    const gemma = listed.find((m) => m.id === 'gemma-2-9b-it');
    const thinking = thinkingOnly.find((m) => m.id === 'gemini-2.0-flash-thinking-exp');
    const lite = listed.find((m) => m.id === 'gemini-3.5-flash-lite');
    const pro = listed.find((m) => m.id === 'gemini-3.1-pro-preview');

    expect(gemma?.capabilities.vision).toBe(false);
    expect(gemma?.capabilities.functionCalling).toBe(false);
    expect(gemma?.capabilities.codeExecution).toBe(false);
    expect(thinking?.capabilities.functionCalling).toBe(false);
    expect(thinking?.capabilities.codeExecution).toBe(false);
    expect(lite?.capabilities.codeExecution).toBe(false);
    expect(pro?.capabilities.vision).toBe(true);
    expect(pro?.capabilities.functionCalling).toBe(true);
    expect(pro?.capabilities.codeExecution).toBe(true);
  });
});
