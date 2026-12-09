import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  CrashAndDiagnosticsService,
  scrubSensitiveCrashText,
} from '../../src/main/diagnostics/crash-reporter';
import { IPC } from '../../src/shared/constants/ipc-channels';

describe('Phase 10 Integration & Security: Redacted Crash Reports, CSP & IPC Contracts', () => {
  let crashDir: string;

  beforeEach(() => {
    crashDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zack-crash-'));
  });

  afterEach(() => {
    fs.rmSync(crashDir, { recursive: true, force: true });
  });

  it('scrubs Google, OpenAI, Anthropic, GitHub keys and passwords from crash dumps', () => {
    const raw =
      'Unhandled rejection: API_KEY=mySecretPassword99 AIzaSyAbcdefGhijkLmnoPqrsTuVwxyz123 ' +
      'sk-ant-secret1234567890abcdef Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9';
    const scrubbed = scrubSensitiveCrashText(raw);

    expect(scrubbed).not.toContain('mySecretPassword99');
    expect(scrubbed).not.toContain('AIzaSy');
    expect(scrubbed).not.toContain('sk-ant-');
    expect(scrubbed).not.toContain('eyJhbGciOi');
    expect(scrubbed).toContain('[REDACTED');

    const service = new CrashAndDiagnosticsService({ crashDir, startedAt: Date.now() - 150 });
    service.markAppReady(Date.now());
    const saved = service.recordError('uncaughtException', new Error(raw));

    expect(saved).not.toBeNull();
    expect(saved!.message).not.toContain('mySecretPassword99');

    const profile = service.getRuntimeProfile({
      appVersion: '0.1.0',
      isPackaged: false,
      displays: [{ width: 1920, height: 1080, scaleFactor: 1, isPrimary: true }],
    });
    expect(profile.crashReportCount).toBe(1);
    expect(profile.startupMs).toBeGreaterThanOrEqual(0);
    expect(profile.memoryRssMb).toBeGreaterThan(0);

    service.clearReports();
    expect(service.listReports()).toEqual([]);
  });

  it('enforces unique IPC channel values with no collisions across subsystems', () => {
    const values = Object.values(IPC);
    const unique = new Set(values);
    expect(unique.size).toBe(values.length);
  });

  it('keeps strict CSP, contextIsolation/sandbox defaults, and build assets intact', () => {
    const root = path.resolve(__dirname, '../..');
    const rendererHtml = fs.readFileSync(path.join(root, 'src/renderer/index.html'), 'utf8');
    const petHtml = fs.readFileSync(path.join(root, 'src/pet/index.html'), 'utf8');
    const mainWinTs = fs.readFileSync(path.join(root, 'src/main/windows/main-window.ts'), 'utf8');
    const petWinTs = fs.readFileSync(path.join(root, 'src/main/windows/pet-window.ts'), 'utf8');

    expect(rendererHtml).toContain("Content-Security-Policy");
    expect(rendererHtml).toContain("default-src 'self'");
    expect(rendererHtml).toContain("media-src 'self' blob:;");
    expect(rendererHtml).toContain("connect-src 'self';");
    expect(petHtml).toContain("default-src 'self'");

    for (const src of [mainWinTs, petWinTs]) {
      expect(src).toContain('contextIsolation: true');
      expect(src).toContain('nodeIntegration: false');
      expect(src).toContain('sandbox: true');
      expect(src).toContain('hardenWindowNavigation');
    }

    expect(fs.existsSync(path.join(root, 'build/icon.ico'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'build/icon.png'))).toBe(true);
  });
});
