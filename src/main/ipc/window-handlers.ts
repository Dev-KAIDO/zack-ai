/**
 * Window IPC Handlers — Custom title-bar controls.
 *
 * @module main/ipc/window-handlers
 */

import { BrowserWindow, ipcMain } from 'electron';
import log from 'electron-log';
import { IPC } from '../../shared/constants/ipc-channels';
import { validateSender } from './validator';

/**
 * Register IPC handlers for window control operations.
 */
export function setupWindowIPC(mainWindow: BrowserWindow): void {
  ipcMain.on(IPC.WINDOW_MINIMIZE, (event) => {
    if (!validateSender(event) || mainWindow.isDestroyed()) return;
    mainWindow.minimize();
  });

  ipcMain.on(IPC.WINDOW_MAXIMIZE, (event) => {
    if (!validateSender(event) || mainWindow.isDestroyed()) return;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  });

  ipcMain.on(IPC.WINDOW_CLOSE, (event) => {
    if (!validateSender(event) || mainWindow.isDestroyed()) return;
    mainWindow.close();
  });

  ipcMain.handle(IPC.WINDOW_IS_MAXIMIZED, (event) => {
    if (!validateSender(event) || mainWindow.isDestroyed()) return false;
    return mainWindow.isMaximized();
  });

  log.info('Window IPC handlers registered');
}
