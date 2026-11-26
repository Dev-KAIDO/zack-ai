/**
 * Pet IPC Handlers — Pet window positioning, bounds clamping, and mouse events.
 *
 * @module main/ipc/pet-handlers
 */

import { BrowserWindow, ipcMain, screen } from 'electron';
import log from 'electron-log';
import { IPC } from '../../shared/constants/ipc-channels';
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
 * Register IPC handlers for pet window operations.
 */
export function setupPetIPC(petWindow: BrowserWindow): void {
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

  log.info('Pet IPC handlers registered');
}
