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
import { getIsQuitting } from './main-window';
import {
  clampOverlayToWorkArea,
  resolvePetWindowMetrics,
} from '../../shared/celestial/overlay-motion';

export const PET_WINDOW_SIZE = 336;

export function getPetWindowDimensions(settings?: PetSettings): {
  width: number;
  height: number;
} {
  const metrics = resolvePetWindowMetrics(settings?.petSize);
  return { width: metrics.windowWidth, height: metrics.windowHeight };
}

/**
 * Compute default bottom-right coordinates on the primary display work area.
 */
export function getDefaultPetPosition(settings?: PetSettings): [number, number] {
  const { workArea } = screen.getPrimaryDisplay();
  const { width, height } = getPetWindowDimensions(settings);
  return [
    workArea.x + workArea.width - width - 24,
    workArea.y + workArea.height - height - 24,
  ];
}

/**
 * Clamp the pet overlay cleanly inside the nearest display's workArea
 * (used after monitor connect/disconnect, DPI scaling changes, and sleep/resume).
 */
export function reclampPetWindowToDisplay(
  petWindow: BrowserWindow | null,
  settings?: PetSettings
): [number, number] | null {
  if (!petWindow || petWindow.isDestroyed()) return null;
  const bounds = petWindow.getBounds();
  const targetDims = settings ? getPetWindowDimensions(settings) : { width: bounds.width, height: bounds.height };
  const display = screen.getDisplayMatching(bounds);
  const [clampedX, clampedY] = clampOverlayToWorkArea(
    bounds.x,
    bounds.y,
    targetDims.width,
    targetDims.height,
    display.workArea
  );
  if (
    clampedX !== bounds.x ||
    clampedY !== bounds.y ||
    targetDims.width !== bounds.width ||
    targetDims.height !== bounds.height
  ) {
    petWindow.setBounds({
      x: clampedX,
      y: clampedY,
      width: targetDims.width,
      height: targetDims.height,
    });
  }
  return [clampedX, clampedY];
}

/**
 * Resize the pet overlay while keeping the companion's visual screen center steady
 * and clamped strictly inside the nearest display workArea.
 */
export function resizePetWindowPreservingCenter(
  petWindow: BrowserWindow | null,
  settings: PetSettings
): [number, number] | null {
  if (!petWindow || petWindow.isDestroyed()) return null;
  const bounds = petWindow.getBounds();
  const nextDims = getPetWindowDimensions(settings);
  if (bounds.width === nextDims.width && bounds.height === nextDims.height) {
    return [bounds.x, bounds.y];
  }
  const centerX = bounds.x + bounds.width / 2;
  const centerY = bounds.y + bounds.height / 2;
  const rawX = centerX - nextDims.width / 2;
  const rawY = centerY - nextDims.height / 2;
  const display = screen.getDisplayNearestPoint({
    x: Math.round(centerX),
    y: Math.round(centerY),
  });
  const [clampedX, clampedY] = clampOverlayToWorkArea(
    rawX,
    rawY,
    nextDims.width,
    nextDims.height,
    display.workArea
  );
  petWindow.setBounds({
    x: clampedX,
    y: clampedY,
    width: nextDims.width,
    height: nextDims.height,
  });
  return [clampedX, clampedY];
}

/**
 * Create and return the pet overlay BrowserWindow.
 */
export function createPetWindow(initialSettings?: PetSettings): BrowserWindow {
  const isDev = !app.isPackaged;
  const preloadPath = join(__dirname, '../preload/pet-preload.js');
  const { width, height } = getPetWindowDimensions(initialSettings);

  let [startX, startY] = getDefaultPetPosition(initialSettings);
  if (initialSettings?.position) {
    const display = screen.getDisplayNearestPoint(initialSettings.position);
    [startX, startY] = clampOverlayToWorkArea(
      initialSettings.position.x,
      initialSettings.position.y,
      width,
      height,
      display.workArea
    );
  }

  const win = new BrowserWindow({
    title: '',
    width,
    height,
    x: startX,
    y: startY,
    show: initialSettings ? initialSettings.visible : true,
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    titleBarStyle: 'hidden',
    hasShadow: false,
    thickFrame: false,
    roundedCorners: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    autoHideMenuBar: true,
    focusable: true,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.setBackgroundColor('#00000000');
  win.setTitle('');
  win.setMenuBarVisibility(false);
  win.removeMenu();
  win.on('page-title-updated', (event) => {
    event.preventDefault();
    if (!win.isDestroyed()) win.setTitle('');
  });
  hardenWindowNavigation(win);

  // Prevent unintended non-quit closes from silently killing the companion window
  win.on('close', (event) => {
    if (!getIsQuitting()) {
      event.preventDefault();
      win.hide();
    }
  });

  // Click-through by default (transparent areas pass clicks)
  win.setIgnoreMouseEvents(true, { forward: true });
  win.setVisibleOnAllWorkspaces(true);

  const normalizeInitialBounds = () => {
    if (win.isDestroyed()) return;
    const cur = win.getBounds();
    if (cur.width !== width || cur.height !== height || cur.x !== startX || cur.y !== startY) {
      win.setBounds({ x: startX, y: startY, width, height });
    }
  };

  let petReadyLogged = false;
  const markPetReady = () => {
    normalizeInitialBounds();
    if (!petReadyLogged) {
      petReadyLogged = true;
      log.info('Pet window ready');
    }
  };

  win.once('ready-to-show', markPetReady);
  win.webContents.once('did-finish-load', markPetReady);

  // ── Load pet renderer (dev server when ELECTRON_RENDERER_URL is set, otherwise built dist/) ──
  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  if (isDev && devUrl) {
    void win.loadURL(`${devUrl}/pet/index.html`);
  } else {
    void win.loadFile(join(__dirname, '../../dist/pet/index.html'));
  }

  return win;
}
