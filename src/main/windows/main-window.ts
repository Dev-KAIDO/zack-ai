/**
 * Main Chat Window — Frameless React chat UI.
 *
 * Creates and configures the primary BrowserWindow with:
 *  - Custom frameless chrome and maximize-state sync
 *  - Secure context isolation and navigation hardening
 *  - Minimize-to-tray on close
 *
 * @module main/windows/main-window
 */

import { app, BrowserWindow } from 'electron';
import { existsSync } from 'fs';
import { join } from 'path';
import log from 'electron-log';
import { IPC } from '../../shared/constants/ipc-channels';
import { hardenWindowNavigation } from '../ipc/validator';

/** Tracks whether the user triggered an actual quit (vs. window close). */
let isQuitting = false;

/**
 * Mark the app as quitting so the main window can close for real.
 */
export function setQuitting(value: boolean): void {
  isQuitting = value;
}

/**
 * Create and return the main chat BrowserWindow.
 */
export function createMainWindow(): BrowserWindow {
  const isDev = !app.isPackaged;
  const preloadPath = join(__dirname, '../preload/main-preload.js');
  const iconPath = join(__dirname, '../../build/icon.png');

  const win = new BrowserWindow({
    width: 1100,
    height: 750,
    minWidth: 800,
    minHeight: 600,
    frame: false,
    titleBarStyle: 'hidden',
    show: false,
    backgroundColor: '#0a0a1a',
    ...(existsSync(iconPath) ? { icon: iconPath } : {}),
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  hardenWindowNavigation(win);

  // ── Load renderer ──
  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  if (isDev && devUrl) {
    void win.loadURL(`${devUrl}/renderer/index.html`);
    win.webContents.openDevTools({ mode: 'detach' });
  } else if (isDev) {
    void win.loadURL('http://localhost:5173/renderer/index.html');
    win.webContents.openDevTools({ mode: 'detach' });
  } else {
    void win.loadFile(join(__dirname, '../../dist/renderer/index.html'));
  }

  // ── Sync maximize state with custom TitleBar ──
  win.on('maximize', () => {
    if (!win.isDestroyed()) {
      win.webContents.send(IPC.WINDOW_MAXIMIZE_CHANGED, true);
    }
  });
  win.on('unmaximize', () => {
    if (!win.isDestroyed()) {
      win.webContents.send(IPC.WINDOW_MAXIMIZE_CHANGED, false);
    }
  });

  // ── Graceful show ──
  win.once('ready-to-show', () => {
    win.show();
    win.focus();
    log.info('Main window ready');
  });

  // ── Minimize to tray instead of closing ──
  win.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      win.hide();
      log.info('Main window hidden to tray');
    }
  });

  return win;
}
