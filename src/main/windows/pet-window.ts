/**
 * Pet Overlay Window — Transparent, always-on-top PixiJS character.
 *
 * The pet floats above other windows, is click-through by default,
 * and starts in the bottom-right corner of the primary work area.
 *
 * @module main/windows/pet-window
 */

import { app, BrowserWindow, screen } from 'electron';
import { join } from 'path';
import log from 'electron-log';
import { hardenWindowNavigation } from '../ipc/validator';

export const PET_WINDOW_SIZE = 240;

/**
 * Create and return the pet overlay BrowserWindow.
 */
export function createPetWindow(): BrowserWindow {
  const isDev = !app.isPackaged;
  const preloadPath = join(__dirname, '../preload/pet-preload.js');
  const { workArea } = screen.getPrimaryDisplay();

  const startX = workArea.x + workArea.width - PET_WINDOW_SIZE - 24;
  const startY = workArea.y + workArea.height - PET_WINDOW_SIZE - 24;

  const win = new BrowserWindow({
    width: PET_WINDOW_SIZE,
    height: PET_WINDOW_SIZE,
    x: startX,
    y: startY,
    transparent: true,
    frame: false,
    hasShadow: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    focusable: false,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  hardenWindowNavigation(win);

  // Click-through by default (transparent areas pass clicks)
  win.setIgnoreMouseEvents(true, { forward: true });
  win.setVisibleOnAllWorkspaces(true);

  // ── Load pet renderer ──
  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  if (isDev && devUrl) {
    void win.loadURL(`${devUrl}/pet/index.html`);
  } else if (isDev) {
    void win.loadURL('http://localhost:5173/pet/index.html');
  } else {
    void win.loadFile(join(__dirname, '../../dist/pet/index.html'));
  }

  win.once('ready-to-show', () => {
    log.info('Pet window ready');
  });

  return win;
}
