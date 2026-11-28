import { describe, expect, it, vi } from 'vitest';

vi.mock('electron-store', () => ({
  default: class MockStore {},
}));

import {
  containsSensitiveSecret,
  MemoryService,
  type MemoryBackend,
} from '../../src/main/memory/service';
import type { PermissionPolicyService } from '../../src/main/security/permission-policy';

function createMemBackend(): MemoryBackend {
  const store = new Map<string, unknown>();
  return {
    get: (k) => store.get(k),
    set: (k, v) => {
      store.set(k, v);
    },
  };
}

describe('MemoryService privacy, secret filtering, and retrieval', () => {
  it('blocks storing API keys, tokens, passwords, and private keys and logs security audit', () => {
    const logAudit = vi.fn();
    const memory = new MemoryService({
      backend: createMemBackend(),
      permissions: { logAudit } as unknown as PermissionPolicyService,
    });

    const dangerousInputs = [
      'AIzaSyDummyGoogleKey12345678901234',
      'sk-proj-1234567890abcdef12345678',
      'ghp_1234567890abcdefghij1234567890',
      'password=SuperSecretPassword123',
      'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.sig',
      '-----BEGIN PRIVATE KEY-----\nABC\n-----END PRIVATE KEY-----',
    ];

    for (const secret of dangerousInputs) {
      expect(containsSensitiveSecret(secret)).toBe(true);
      expect(() =>
        memory.create({
          category: 'preferences',
          title: 'Secret Test',
          content: `Keep this safe: ${secret}`,
        })
      ).toThrow();
    }

    expect(memory.list()).toHaveLength(0);
    expect(logAudit).toHaveBeenCalledTimes(dangerousInputs.length);
  });

  it('rejects sensitive secret updates as well', () => {
    const memory = new MemoryService({ backend: createMemBackend() });
    const safe = memory.create({
      category: 'preferences',
      title: 'Language Preference',
      content: 'Prefer concise Arabic responses with TypeScript examples.',
    });

    expect(() =>
      memory.update(safe.id, { content: 'api_key=my_very_secret_key_value_99' })
    ).toThrow();
    expect(memory.list()[0].content).toBe('Prefer concise Arabic responses with TypeScript examples.');
  });

  it('respects captureEnabled and retrievalEnabled toggles', () => {
    const memory = new MemoryService({ backend: createMemBackend() });
    memory.create({
      category: 'project',
      title: 'Zack Stack',
      content: 'Electron Vite React TypeScript workspace',
    });

    memory.updateSettings({ captureEnabled: false });
    expect(() =>
      memory.create({
        category: 'project',
        title: 'Blocked While Disabled',
        content: 'Should not save when capture is off',
      })
    ).toThrow();

    memory.updateSettings({ retrievalEnabled: false });
    expect(memory.searchRelevant('Electron React')).toEqual([]);

    memory.updateSettings({ retrievalEnabled: true });
    expect(memory.searchRelevant('Electron React')).toHaveLength(1);
  });

  it('enforces excludedConversationIds and excludedFolders (including subfolders)', () => {
    const memory = new MemoryService({ backend: createMemBackend() });
    memory.create({
      category: 'episodic',
      title: 'Private Chat Note',
      content: 'Discussed payroll spreadsheet cleanup',
      conversationId: 'conv-secret',
    });
    memory.create({
      category: 'project',
      title: 'Finance Folder Note',
      content: 'Taxes spreadsheet layout',
      folderPath: 'C:\\Users\\Test\\Private\\2026',
    });
    memory.create({
      category: 'project',
      title: 'Public App Note',
      content: 'Dashboard spreadsheet export feature',
      folderPath: 'C:\\Users\\Test\\Workspace\\Zack',
    });

    memory.updateSettings({
      excludedConversationIds: ['conv-secret'],
      excludedFolders: ['C:\\Users\\Test\\Private'],
    });

    expect(() =>
      memory.create({
        category: 'episodic',
        title: 'New Private Note',
        content: 'Blocked conversation',
        conversationId: 'conv-secret',
      })
    ).toThrow();

    expect(() =>
      memory.create({
        category: 'project',
        title: 'Blocked Subfolder Note',
        content: 'Inside excluded parent',
        folderPath: 'C:\\Users\\Test\\Private\\Q1',
      })
    ).toThrow();

    const hits = memory.searchRelevant('spreadsheet', 10);
    expect(hits.map((h) => h.title)).toEqual(['Public App Note']);
  });

  it('supports bilingual scoring, project syncScope defaults, and category clearing', () => {
    const memory = new MemoryService({ backend: createMemBackend() });
    memory.updateSettings({ defaultProjectScope: 'cloud_eligible' });

    const pref = memory.create({
      category: 'preferences',
      title: 'اختصار الردود',
      content: 'أفضل الردود المختصرة بالعربية',
    });
    const proj = memory.create({
      category: 'project',
      title: 'بنية المشروع',
      content: 'يستخدم هذا المستودع مكتبة Vitest للاختبارات',
    });

    expect(pref.syncScope).toBe('local');
    expect(proj.syncScope).toBe('cloud_eligible');

    const arHits = memory.searchRelevant('اختبارات Vitest', 3);
    expect(arHits[0]?.id).toBe(proj.id);

    memory.clearCategory('preferences');
    expect(memory.list('preferences')).toHaveLength(0);
    expect(memory.list('project')).toHaveLength(1);
  });
});
