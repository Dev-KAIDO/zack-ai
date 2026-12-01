/**
 * Pet Overlay Window — Transparent, always-on-top Three.js celestial companion.
 *
 * Restores persisted screen coordinates clamped to available display bounds
 * and respects initial visibility preferences.
 *
 * @module main/windows/pet-window
 */

import { app, BrowserWindow, screen } from 'electron';
import { join } from 'path';
import log from 'electron-log';
import type { PetSettings } from '../../shared/types';
import { hardenWindowNavigation } from '../ipc/validator';
import { clampPetCoordinates } from '../ipc/pet-handlers';

export const PET_WINDOW_SIZE = 240;

/**
 * Compute default bottom-right coordinates on the primary display work area.
 */
export function getDefaultPetPosition(): [number, number] {
  const { workArea } = screen.getPrimaryDisplay();
  return [
    workArea.x + workArea.width - PET_WINDOW_SIZE - 24,
    workArea.y + workArea.height - PET_WINDOW_SIZE - 24,
  ];
}

/**
 * Clamp the pet overlay cleanly inside the nearest display's workArea
 * (used after monitor connect/disconnect, DPI scaling changes, and sleep/resume).
 */
export function reclampPetWindowToDisplay(petWindow: BrowserWindow | null): [number, number] | null {
  if (!petWindow || petWindow.isDestroyed()) return null;
  const bounds = petWindow.getBounds();
  const display = screen.getDisplayMatching(bounds);
  const [clampedX, clampedY] = clampPetCoordinates(
    bounds.x,
    bounds.y,
    PET_WINDOW_SIZE,
    PET_WINDOW_SIZE,
    display.workArea
  );
  if (clampedX !== bounds.x || clampedY !== bounds.y) {
    petWindow.setBounds({ x: clampedX, y: clampedY, width: PET_WINDOW_SIZE, height: PET_WINDOW_SIZE });
  }
  return [clampedX, clampedY];
}

/**
 * Create and return the pet overlay BrowserWindow.
 */
export function createPetWindow(initialSettings?: PetSettings): BrowserWindow {
  const isDev = !app.isPackaged;
  const preloadPath = join(__dirname, '../preload/pet-preload.js');

  let [startX, startY] = getDefaultPetPosition();
  if (initialSettings?.position) {
    const display = screen.getDisplayNearestPoint(initialSettings.position);
    [startX, startY] = clampPetCoordinates(
      initialSettings.position.x,
      initialSettings.position.y,
      PET_WINDOW_SIZE,
      PET_WINDOW_SIZE,
      display.workArea
    );
  }

  const win = new BrowserWindow({
    width: PET_WINDOW_SIZE,
    height: PET_WINDOW_SIZE,
    x: startX,
    y: startY,
    show: initialSettings ? initialSettings.visible : true,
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

  // ── Load pet renderer (dev server when ELECTRON_RENDERER_URL is set, otherwise built dist/) ──
  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  if (isDev && devUrl) {
    void win.loadURL(`${devUrl}/pet/index.html`);
  } else {
    void win.loadFile(join(__dirname, '../../dist/pet/index.html'));
  }

  win.once('ready-to-show', () => {
    log.info('Pet window ready');
  });

  return win;
}
