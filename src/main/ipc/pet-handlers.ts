/**
 * Pet IPC Handlers — Positioning, bounds clamping, companion controls, and focus.
 *
 * @module main/ipc/pet-handlers
 */

import { BrowserWindow, ipcMain, screen } from 'electron';
import log from 'electron-log';
import { IPC } from '../../shared/constants/ipc-channels';
import type { PetSettings } from '../../shared/types';
import type { PreferencesStore } from '../storage/preferences-store';
import { getDefaultPetPosition } from '../windows/pet-window';
import { validateSender } from './validator';

/**
 * Clamp requested pet window coordinates to the nearest display work area
 * so the character cannot be dragged off-screen.
 */
export function clampPetCoordinates(
  x: number,
  y: number,
  winWidth: number,
  winHeight: number,
  workArea: { x: number; y: number; width: number; height: number }
): [number, number] {
  const minX = workArea.x;
  const minY = workArea.y;
  const maxX = Math.max(minX, workArea.x + workArea.width - winWidth);
  const maxY = Math.max(minY, workArea.y + workArea.height - winHeight);

  const clampedX = Math.min(Math.max(Math.round(x), minX), maxX);
  const clampedY = Math.min(Math.max(Math.round(y), minY), maxY);
  return [clampedX, clampedY];
}

/**
 * Broadcast updated pet settings to both main and pet renderers and sync visibility.
 */
export function applyAndBroadcastPetSettings(
  settings: PetSettings,
  mainWindow: BrowserWindow,
  petWindow: BrowserWindow
): void {
  if (!petWindow.isDestroyed()) {
    if (settings.visible) {
      if (!petWindow.isVisible()) petWindow.showInactive();
    } else if (petWindow.isVisible()) {
      petWindow.hide();
    }
    petWindow.webContents.send(IPC.PET_SETTINGS_CHANGED, settings);
  }
  if (!mainWindow.isDestroyed()) {
    mainWindow.webContents.send(IPC.PET_SETTINGS_CHANGED, settings);
  }
}

/**
 * Register IPC handlers for pet window and companion control operations.
 */
export function setupPetIPC(
  petWindow: BrowserWindow,
  mainWindow: BrowserWindow,
  preferences: PreferencesStore
): void {
  ipcMain.on(
    IPC.PET_SET_IGNORE_MOUSE,
    (event, ignore: unknown, options?: unknown) => {
      if (!validateSender(event) || petWindow.isDestroyed()) return;
      if (typeof ignore !== 'boolean') return;

      const forward =
        typeof options === 'object' &&
        options !== null &&
        'forward' in options &&
        typeof (options as { forward?: unknown }).forward === 'boolean'
          ? { forward: (options as { forward: boolean }).forward }
          : undefined;

      petWindow.setIgnoreMouseEvents(ignore, forward);
    }
  );

  ipcMain.on(IPC.PET_SET_POSITION, (event, x: unknown, y: unknown) => {
    if (!validateSender(event) || petWindow.isDestroyed()) return;
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) {
      return;
    }

    const [winWidth, winHeight] = petWindow.getSize();
    const display = screen.getDisplayNearestPoint({ x: Math.round(x), y: Math.round(y) });
    const [clampedX, clampedY] = clampPetCoordinates(x, y, winWidth, winHeight, display.workArea);
    petWindow.setPosition(clampedX, clampedY);
    preferences.updatePetSettings({ position: { x: clampedX, y: clampedY } });
  });

  ipcMain.handle(IPC.PET_GET_POSITION, (event) => {
    if (!validateSender(event) || petWindow.isDestroyed()) return [0, 0];
    return petWindow.getPosition();
  });

  ipcMain.handle(IPC.PET_GET_SCREEN_SIZE, (event) => {
    if (!validateSender(event)) return { width: 0, height: 0 };
    const display = screen.getPrimaryDisplay();
    return display.workAreaSize;
  });

  ipcMain.handle(IPC.PET_RESET_POSITION, (event) => {
    if (!validateSender(event)) return [0, 0];
    const [defaultX, defaultY] = getDefaultPetPosition();
    if (!petWindow.isDestroyed()) {
      petWindow.setPosition(defaultX, defaultY);
    }
    const updated = preferences.updatePetSettings({ position: { x: defaultX, y: defaultY } });
    applyAndBroadcastPetSettings(updated, mainWindow, petWindow);
    return [defaultX, defaultY];
  });

  ipcMain.handle(IPC.PET_GET_SETTINGS, (event) => {
    if (!validateSender(event)) return preferences.getPetSettings();
    return preferences.getPetSettings();
  });

  ipcMain.handle(IPC.PET_UPDATE_SETTINGS, (event, patch: unknown) => {
    if (!validateSender(event)) return preferences.getPetSettings();
    const safePatch =
      typeof patch === 'object' && patch !== null ? (patch as Partial<PetSettings>) : {};
    const updated = preferences.updatePetSettings(safePatch);
    applyAndBroadcastPetSettings(updated, mainWindow, petWindow);
    return updated;
  });

  ipcMain.on(IPC.PET_FOCUS_MAIN, (event) => {
    if (!validateSender(event) || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  log.info('Pet IPC handlers registered');
}
