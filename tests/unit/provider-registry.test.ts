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

import { mapMessagesToGemini } from '../../src/main/providers/adapters/gemini-adapter';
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
});
