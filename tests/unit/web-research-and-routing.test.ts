import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  screen: { getAllDisplays: () => [] },
  shell: { openExternal: vi.fn() },
}));

vi.mock('electron-store', () => ({
  default: class MockStore {},
}));

vi.mock('electron-log', () => ({
  default: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

import { ProviderRegistry } from '../../src/main/providers/registry';
import { ModelRouter, type RoutingStoreBackend } from '../../src/main/providers/router';
import type { AIProvider } from '../../src/main/providers/types';
import {
  PermissionPolicyService,
  type PermissionsBackend,
} from '../../src/main/security/permission-policy';
import { createDefaultToolRegistry } from '../../src/main/tools/registry';
import { RollbackJournal, type RollbackBackend } from '../../src/main/tools/rollback-journal';
import {
  extractWebPageMetadata,
  isPrivateOrReservedIp,
  parseDuckDuckGoHtml,
  runSafeWebSearch,
  validateSafePublicHttpsUrl,
  webFetchPageTool,
  webSearchTool,
} from '../../src/main/tools/web-research-tool';
import type { AIModelInfo } from '../../src/shared/types';

function createMemBackend<T = unknown>(): { get(k: string): T | undefined; set(k: string, v: T): void } {
  const m = new Map<string, T>();
  return {
    get: (k) => m.get(k),
    set: (k, v) => {
      m.set(k, v);
    },
  };
}

function makeProvider(opts: {
  id: string;
  isLocal?: boolean;
  models: AIModelInfo[];
}): AIProvider {
  return {
    id: opts.id,
    name: opts.id,
    nameAr: opts.id,
    description: opts.id,
    website: 'https://example.com',
    isLocal: Boolean(opts.isLocal),
    requiresApiKey: !opts.isLocal,
    isConfigured: async () => true,
    configure: async () => true,
    removeCredentials: async () => {},
    getModels: () => opts.models,
    chat: async (req) => ({
      text: `ok:${req.model ?? opts.models[0].id}`,
      model: req.model ?? opts.models[0].id,
      usage: { inputTokens: 10, outputTokens: 10, totalTokens: 20 },
    }),
    chatStream: async (req, onChunk) => {
      const m = req.model ?? opts.models[0].id;
      onChunk(`ok:${opts.id}:${m}`);
      return {
        text: `ok:${opts.id}:${m}`,
        model: m,
        usage: { inputTokens: 10, outputTokens: 10, totalTokens: 20 },
      };
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Bounded Web Research SSRF & Parsing Guards', () => {
  it('blocks non-HTTPS URLs, non-443 ports, embedded credentials, localhost, and private/metadata IPs', async () => {
    expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('10.12.0.5')).toBe(true);
    expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('192.168.1.40')).toBe(true);
    expect(isPrivateOrReservedIp('::1')).toBe(true);
    expect(isPrivateOrReservedIp('fe80::1')).toBe(true);
    expect(isPrivateOrReservedIp('93.184.216.34')).toBe(false);

    await expect(validateSafePublicHttpsUrl('http://example.com')).rejects.toThrow();
    await expect(validateSafePublicHttpsUrl('https://user:pass@example.com/secret')).rejects.toThrow();
    await expect(validateSafePublicHttpsUrl('https://example.com:8443/api')).rejects.toThrow();
    await expect(validateSafePublicHttpsUrl('https://localhost/admin')).rejects.toThrow();
    await expect(validateSafePublicHttpsUrl('https://intranet.internal/')).rejects.toThrow();
    await expect(validateSafePublicHttpsUrl('https://169.254.169.254/latest/meta-data')).rejects.toThrow();

    // DNS rebinding / private DNS target rejected before fetching
    await expect(
      validateSafePublicHttpsUrl('https://rebind.example.org/data', async () => [
        { address: '192.168.0.55' },
      ])
    ).rejects.toThrow();

    const safe = await validateSafePublicHttpsUrl('https://docs.python.org/3/', async () => [
      { address: '151.101.0.223' },
    ]);
    expect(safe.hostname).toBe('docs.python.org');
  });

  it('extracts DuckDuckGo HTML citations and filters non-HTTPS or internal results', () => {
    const sampleHtml = `
      <div class="result">
        <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.typescriptlang.org%2Fdocs%2F">TypeScript &amp; Handbook</a>
        <a class="result__snippet">Official TypeScript language reference &amp; compiler docs.</a>
      </div>
      <div class="result">
        <a class="result__a" href="http://insecure.example.com/">Insecure Result</a>
        <div class="result__snippet">Should be skipped.</div>
      </div>
      <div class="result">
        <a class="result__a" href="https://duckduckgo.com/about">DuckDuckGo Internal</a>
      </div>
    `;

    const parsed = parseDuckDuckGoHtml(sampleHtml, 4);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].title).toBe('TypeScript & Handbook');
    expect(parsed[0].url).toBe('https://www.typescriptlang.org/docs/');
    expect(parsed[0].snippet).toContain('Official TypeScript language reference');

    const meta = extractWebPageMetadata(
      '<html><head><title>Release Notes</title><meta property="article:published_time" content="2026-11-01"></head><body><h1>Hello</h1><p>Body copy</p></body></html>',
      'https://example.org/notes'
    );
    expect(meta.title).toBe('Release Notes');
    expect(meta.publishedAt).toBe('2026-11-01');
    expect(meta.excerpt).toContain('Body copy');
  });

  it('registers web_search & web_fetch_page in default tool registry and handles network failures honestly', async () => {
    const registry = createDefaultToolRegistry();
    expect(registry.get('web_search')?.riskLevel).toBe('low');
    expect(registry.get('web_fetch_page')?.riskLevel).toBe('low');

    const permissions = new PermissionPolicyService(
      createMemBackend() as unknown as PermissionsBackend
    );
    const rollback = new RollbackJournal(createMemBackend() as unknown as RollbackBackend);
    const ctx = {
      taskId: 'web-tool-test',
      signal: new AbortController().signal,
      permissions,
      rollback,
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('NETWORK_DOWN');
      })
    );

    const searchFail = await webSearchTool.execute({ query: 'Electron 35' }, ctx);
    expect(searchFail.ok).toBe(false);
    expect(searchFail.verified).toBe(false);
    expect(searchFail.error).toMatch(/NETWORK_DOWN|ENOTFOUND/i);

    const fetchFail = await webFetchPageTool.execute({ url: 'https://example.com/' }, ctx);
    expect(fetchFail.ok).toBe(false);
    expect(fetchFail.verified).toBe(false);

    // Mock successful HTTPS fetch with safe resolved public IP
    const ddgPayload =
      '<div class="result"><a class="result__a" href="https://electronjs.org/docs">Electron Docs</a><div class="result__snippet">Build cross-platform desktop apps.</div></div>';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        statusText: 'OK',
        url: 'https://html.duckduckgo.com/html/?q=Electron',
        arrayBuffer: async () => new TextEncoder().encode(ddgPayload).buffer,
      }))
    );

    const okSearch = await runSafeWebSearch('Electron', 3, undefined, async () => [
      { address: '52.142.124.215' },
    ]);
    expect(okSearch.count).toBe(1);
    expect(okSearch.results[0].url).toBe('https://electronjs.org/docs');
    expect(okSearch.results[0].snippet).toContain('Build cross-platform desktop apps.');
    expect(okSearch.fetchedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
});

describe('ModelRouter Web Research & Manual Tool Capability Guards', () => {
  it('blocks web_research when offline and enforces requireTools under manual mode', async () => {
    const registry = new ProviderRegistry();
    registry.register(
      makeProvider({
        id: 'ollama',
        isLocal: true,
        models: [
          {
            id: 'llama-no-tools',
            name: 'Local Chat Only',
            provider: 'ollama',
            contextWindow: 32000,
            maxOutputTokens: 4096,
            capabilities: {
              chat: true,
              vision: false,
              functionCalling: false,
              streaming: true,
              codeExecution: false,
              reasoningTier: 'standard',
              latencyTier: 'fast',
              costTier: 'free',
              estimatedCostPer1MTokensUsd: 0,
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
            id: 'gpt-tools',
            name: 'GPT Tools',
            provider: 'openai',
            contextWindow: 128000,
            maxOutputTokens: 8192,
            capabilities: {
              chat: true,
              vision: true,
              functionCalling: true,
              streaming: true,
              codeExecution: true,
              reasoningTier: 'high',
              latencyTier: 'medium',
              costTier: 'standard',
              estimatedCostPer1MTokensUsd: 2.0,
            },
          },
        ],
      })
    );

    const router = new ModelRouter({
      registry,
      backend: createMemBackend() as unknown as RoutingStoreBackend,
    });

    // Prompt infers web_research automatically
    const webRoute = await router.previewRoute({
      prompt: 'Search the web for latest Electron release',
    });
    expect(webRoute.taskType).toBe('web_research');

    // Offline web research MUST be blocked honestly rather than pretending Ollama searched the internet
    const offlineWeb = await router.previewRoute({
      prompt: 'Search the web for latest news',
      requireWeb: true,
      isOffline: true,
    });
    expect(offlineWeb.blockedReason).toBeTruthy();
    expect(offlineWeb.providerId).toBe('');

    // Manual model lacking functionCalling + allowFallback: false rejects requireTools cleanly
    router.updatePolicy({
      mode: 'manual',
      manualProviderId: 'ollama',
      manualModelId: 'llama-no-tools',
      allowFallback: false,
    });
    const blockedTools = await router.previewRoute({
      taskType: 'tool_planning',
      requireTools: true,
    });
    expect(blockedTools.blockedReason).toContain('structured tool calling');

    // Enabling allowFallback allows switching to a tool-capable provider automatically
    router.updatePolicy({ allowFallback: true });
    const fallbackTools = await router.previewRoute({
      taskType: 'tool_planning',
      requireTools: true,
    });
    expect(fallbackTools.providerId).toBe('openai');
    expect(fallbackTools.blockedReason).toBeUndefined();
    expect(fallbackTools.reason).toContain('tool-capable');
  });
});
