import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: { isPackaged: false },
  shell: { openExternal: vi.fn() },
  BrowserWindow: class {},
}));

vi.mock('electron-log', () => ({
  default: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

import { isTrustedRendererUrl } from '../../src/main/ipc/validator';

describe('IPC & Navigation Security (validator)', () => {
  const distDir = 'C:/app/dist';

  it('allows exact dev origin', () => {
    expect(
      isTrustedRendererUrl('http://localhost:5173/renderer/index.html', {
        isDev: true,
        devOrigin: 'http://localhost:5173',
      })
    ).toBe(true);
  });

  it('rejects origin prefix spoofing and wrong ports in dev', () => {
    expect(
      isTrustedRendererUrl('http://localhost:51730/renderer/index.html', {
        isDev: true,
        devOrigin: 'http://localhost:5173',
      })
    ).toBe(false);

    expect(
      isTrustedRendererUrl('https://evil.com/index.html', {
        isDev: true,
        devOrigin: 'http://localhost:5173',
      })
    ).toBe(false);
  });

  it('rejects javascript: and empty URLs', () => {
    expect(isTrustedRendererUrl('', { isDev: true, devOrigin: 'http://localhost:5173' })).toBe(false);
    expect(isTrustedRendererUrl('javascript:alert(1)', { isDev: false, prodDistDir: distDir })).toBe(false);
  });

  it('allows files inside distDir in production and rejects paths outside distDir', () => {
    expect(
      isTrustedRendererUrl('file:///C:/app/dist/renderer/index.html', {
        isDev: false,
        prodDistDir: distDir,
      })
    ).toBe(true);

    expect(
      isTrustedRendererUrl('file:///C:/app/other/secret.html', {
        isDev: false,
        prodDistDir: distDir,
      })
    ).toBe(false);

    expect(
      isTrustedRendererUrl('file:///C:/app/dist/../secret.html', {
        isDev: false,
        prodDistDir: distDir,
      })
    ).toBe(false);
  });
});
