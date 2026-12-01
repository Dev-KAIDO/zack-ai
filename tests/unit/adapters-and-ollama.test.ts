import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('electron-log', () => ({
  default: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

vi.mock('electron', () => ({
  safeStorage: { isEncryptionAvailable: () => true },
}));

vi.mock('electron-store', () => ({
  default: class MockStore {},
}));

import { AnthropicAdapter, buildAnthropicPayload } from '../../src/main/providers/adapters/anthropic-adapter';
import {
  computeHardwareCaveat,
  inferOllamaModelInfo,
  OllamaAdapter,
  type OllamaSettingsBackend,
} from '../../src/main/providers/adapters/ollama-adapter';
import { buildOpenAIMessages, OpenAIAdapter } from '../../src/main/providers/adapters/openai-adapter';
import { redactProviderSecrets } from '../../src/main/providers/adapters/sse-utils';
import { SecureStorage, type SecretKeyStore } from '../../src/main/providers/secure-storage';

function makeSecureStorage(): SecureStorage {
  const map = new Map<string, string>();
  const store: SecretKeyStore = {
    get: (k) => map.get(k),
    set: (k, v) => void map.set(k, v),
    delete: (k) => void map.delete(k),
    has: (k) => map.has(k),
  };
  return new SecureStorage({
    store,
    encryption: {
      isEncryptionAvailable: () => true,
      encryptString: (plain) => Buffer.from(plain, 'utf8'),
      decryptString: (buf) => buf.toString('utf8'),
    },
  });
}

describe('Phase 8 Providers: OpenAI, Anthropic, Ollama & redaction', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('redacts cloud API keys and bearer tokens cleanly', () => {
    const dirty =
      'Failed with AIzaSyAbcdefGhijkLmnoPqrsTuVwxyz12 and sk-proj-1234567890abcdef and Bearer secretTokenValue999';
    const clean = redactProviderSecrets(dirty);
    expect(clean).not.toContain('AIzaSy');
    expect(clean).not.toContain('sk-proj-');
    expect(clean).not.toContain('secretTokenValue999');
  });

  it('formats OpenAI and Anthropic payloads including vision attachments cleanly', () => {
    const msgs = buildOpenAIMessages({
      systemPrompt: 'Sys rule',
      messages: [{ id: '1', role: 'user', content: 'Look at this', timestamp: 1 }],
      images: [{ mimeType: 'image/png', dataBase64: 'AAA=' }],
    });
    expect(msgs).toHaveLength(2);
    expect((msgs[1] as { content: unknown[] }).content).toHaveLength(2);

    const antPayload = buildAnthropicPayload(
      {
        systemPrompt: 'Claude Sys',
        messages: [{ id: '1', role: 'user', content: 'Hi Claude', timestamp: 1 }],
      },
      'claude-3-5-haiku-latest',
      false
    );
    expect(antPayload.system).toBe('Claude Sys');
    expect(antPayload.model).toBe('claude-3-5-haiku-latest');
  });

  it('validates OpenAI and Anthropic keys via HTTP before storing in SecureStorage', async () => {
    const storage = makeSecureStorage();
    const openai = new OpenAIAdapter(storage);
    const anthropic = new AnthropicAdapter(storage);

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('Unauthorized', { status: 401 }))
    );

    expect(await openai.configure('sk-invalid')).toBe(false);
    expect(await openai.isConfigured()).toBe(false);
    expect(await anthropic.configure('sk-ant-invalid')).toBe(false);
    expect(await anthropic.isConfigured()).toBe(false);

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 }))
    );
    expect(await openai.configure('sk-valid-key-value-123456')).toBe(true);
    expect(await openai.isConfigured()).toBe(true);
  });

  it('discovers installed Ollama models honestly and computes hardware caveats', async () => {
    const backendMap = new Map<string, unknown>([['endpoint', 'http://127.0.0.1:11434']]);
    const backend: OllamaSettingsBackend = {
      get: (k) => backendMap.get(k),
      set: (k, v) => void backendMap.set(k, v),
    };
    const ollama = new OllamaAdapter({ backend });

    // When server is down, reports offline cleanly instead of faking readiness
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('ECONNREFUSED');
      })
    );
    const downStatus = await ollama.refreshStatus();
    expect(downStatus.available).toBe(false);
    expect(downStatus.models).toEqual([]);

    // Rejects unsafe URL scheme
    await expect(ollama.setEndpoint('file:///etc/passwd')).rejects.toThrow();

    // Discovers local models when Ollama is responding
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ models: [{ name: 'qwen2.5:7b' }, { name: 'llava:latest' }] }), {
          status: 200,
        })
      )
    );
    const upStatus = await ollama.refreshStatus();
    expect(upStatus.available).toBe(true);
    expect(upStatus.models).toHaveLength(2);
    expect(upStatus.models[0].capabilities.isLocal).toBe(true);
    expect(upStatus.models[1].capabilities.vision).toBe(true);

    const lowMemCaveat = computeHardwareCaveat(4, 1.5);
    expect(lowMemCaveat).toContain('محدودة');
    expect(inferOllamaModelInfo('qwen2.5:7b').capabilities.functionCalling).toBe(true);
    // DeepSeek-R1 reasoning weights must NOT blindly claim native functionCalling unless /api/show declares tools
    expect(inferOllamaModelInfo('deepseek-r1:7b').capabilities.functionCalling).toBe(false);
    // Ollama /api/show explicit capability metadata overrides defaults cleanly
    const fromShow = inferOllamaModelInfo('custom-model:latest', {
      capabilities: ['completion', 'vision', 'tools'],
      contextLength: 65_536,
    });
    expect(fromShow.capabilities.vision).toBe(true);
    expect(fromShow.capabilities.functionCalling).toBe(true);
    expect(fromShow.contextWindow).toBe(65_536);
  });

  it('filters live OpenAI /models results against curated capability catalog without exposing keys', async () => {
    const storage = makeSecureStorage();
    const openai = new OpenAIAdapter(storage);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            data: [{ id: 'gpt-4.1-mini' }, { id: 'o3-mini' }, { id: 'tts-1' }],
          }),
          { status: 200 }
        )
      )
    );

    expect(await openai.configure('sk-live-secret-123456')).toBe(true);
    const models = openai.getModels();
    expect(models.map((m) => m.id)).toEqual(['gpt-4.1-mini', 'o3-mini']);
    expect(models.find((m) => m.id === 'o3-mini')?.capabilities.vision).toBe(false);
    expect(models.find((m) => m.id === 'gpt-4.1-mini')?.capabilities.vision).toBe(true);
    expect(JSON.stringify(models)).not.toContain('sk-live-secret');
  });
});
