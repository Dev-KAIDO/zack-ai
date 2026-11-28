/**
 * IPC & Navigation Security Guards.
 *
 * Validates IPC event senders against allowed renderer origins/paths and
 * restricts Electron window navigation / external link opening.
 *
 * @module main/ipc/validator
 */

import { app, BrowserWindow, shell } from 'electron';
import { isAbsolute, relative, resolve } from 'path';
import { fileURLToPath } from 'url';
import log from 'electron-log';

const DEFAULT_DEV_ORIGIN = 'http://localhost:5173';

/**
 * Resolve the allowed dev origin from `ELECTRON_RENDERER_URL` or fallback.
 */
export function getAllowedDevOrigin(): string {
  const raw = process.env['ELECTRON_RENDERER_URL'] || DEFAULT_DEV_ORIGIN;
  try {
    return new URL(raw).origin;
  } catch {
    return DEFAULT_DEV_ORIGIN;
  }
}

/**
 * Determine if a URL belongs to our trusted renderer bundle.
 */
export function isTrustedRendererUrl(
  senderUrl: string,
  options: { isDev: boolean; devOrigin?: string; prodDistDir?: string }
): boolean {
  if (!senderUrl) return false;

  let parsed: URL;
  try {
    parsed = new URL(senderUrl);
  } catch {
    return false;
  }

  if (options.isDev) {
    const devOrigin = options.devOrigin ?? getAllowedDevOrigin();
    return parsed.origin === devOrigin;
  }

  if (parsed.protocol !== 'file:') {
    return false;
  }

  const distRoot = resolve(options.prodDistDir ?? resolve(__dirname, '../../dist'));
  let filePath: string;
  try {
    filePath = resolve(fileURLToPath(parsed));
  } catch {
    return false;
  }

  const rel = relative(distRoot, filePath);
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

function isDevServerMode(): boolean {
  return !app.isPackaged && Boolean(process.env['ELECTRON_RENDERER_URL']);
}

/**
 * Validate that an IPC event originates from a trusted renderer frame.
 */
export function validateSender(event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent): boolean {
  const isDev = isDevServerMode();
  const senderUrl = event.senderFrame?.url ?? '';

  if (isTrustedRendererUrl(senderUrl, { isDev })) {
    return true;
  }

  log.warn(`[IPC Security] Rejected IPC from untrusted sender: ${senderUrl || '(empty)'}`);
  return false;
}

/**
 * Restrict in-window navigation and open safe `https:` links externally only.
 */
export function hardenWindowNavigation(win: BrowserWindow): void {
  const isDev = isDevServerMode();

  win.webContents.on('will-navigate', (event, targetUrl) => {
    if (!isTrustedRendererUrl(targetUrl, { isDev })) {
      event.preventDefault();
      log.warn(`[Navigation Security] Blocked navigation to: ${targetUrl}`);
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'https:') {
        void shell.openExternal(url);
      } else {
        log.warn(`[Navigation Security] Blocked non-HTTPS external URL: ${url}`);
      }
    } catch {
      log.warn(`[Navigation Security] Blocked invalid external URL: ${url}`);
    }
    return { action: 'deny' };
  });
}
