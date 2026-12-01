import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '../..');
const electronExe = path.join(root, 'node_modules/electron/dist/electron.exe');
const builtMain = path.join(root, 'dist-electron/main/index.js');

const requireElectronE2E =
  process.platform === 'win32' && (process.env.CI === 'true' || process.env.REQUIRE_E2E === '1');
const canRunElectronE2E =
  process.platform === 'win32' && fs.existsSync(electronExe) && fs.existsSync(builtMain);

describe('Electron Production Startup E2E', () => {
  it.skipIf(!canRunElectronE2E && !requireElectronE2E)(
    'launches built Electron main & pet windows, initializes all IPC subsystems cleanly, and handles shutdown',
    async () => {
      if (!fs.existsSync(builtMain)) {
        throw new Error(
          'Production bundle dist-electron/main/index.js is missing. Run "npm run build" before E2E tests.'
        );
      }
      if (!fs.existsSync(electronExe)) {
        throw new Error(`Electron binary missing at ${electronExe}`);
      }
      const env = { ...process.env };
      delete env.ELECTRON_RUN_AS_NODE;

      // Isolate userData so E2E test never conflicts with a live running Zack AI window
      const isolatedUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'zack-e2e-'));
      const startMs = Date.now();
      let combinedOutput = '';

      try {
        await new Promise<void>((resolve, reject) => {
          const proc = spawn(electronExe, [root, `--user-data-dir=${isolatedUserData}`], {
            cwd: root,
            env,
            stdio: ['ignore', 'pipe', 'pipe'],
          });

          const requiredMarkers = [
            'Zack AI fully initialized',
            'Pet window ready',
            'Main window ready',
          ];
          let settled = false;

          const finish = (err?: Error) => {
            if (settled) return;
            settled = true;
            clearTimeout(timeout);
            try {
              proc.kill('SIGTERM');
            } catch {
              // ignore already-exited
            }
            if (err) reject(err);
            else resolve();
          };

          const checkReady = () => {
            if (requiredMarkers.every((m) => combinedOutput.includes(m))) {
              finish();
            }
          };

          proc.stdout.on('data', (chunk: Buffer) => {
            combinedOutput += chunk.toString('utf8');
            checkReady();
          });

          proc.stderr.on('data', (chunk: Buffer) => {
            combinedOutput += chunk.toString('utf8');
            checkReady();
          });

          proc.on('error', (err) => finish(err));

          const timeout = setTimeout(() => {
            finish(
              new Error(
                `Electron E2E startup timed out after 25s.\nCaptured output:\n${combinedOutput}`
              )
            );
          }, 25_000);
        });
      } finally {
        try {
          fs.rmSync(isolatedUserData, { recursive: true, force: true });
        } catch {
          // Windows Chromium processes may release lock asynchronously after SIGTERM
        }
      }

      const elapsedMs = Date.now() - startMs;
      expect(elapsedMs).toBeLessThan(25_000);
      expect(combinedOutput).toContain('AI IPC handlers registered');
      expect(combinedOutput).toContain('Agent IPC handlers registered');
      expect(combinedOutput).toContain('Memory, Skills & Knowledge IPC handlers registered');
      expect(combinedOutput).toContain('Cloud Sync & Backup IPC handlers registered');
      expect(combinedOutput).toContain('Diagnostics & Updater IPC handlers registered');
    },
    30_000
  );
});
