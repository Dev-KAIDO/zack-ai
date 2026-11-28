/**
 * Diagnostics, Privacy-Redacted Crash Reporting & Auto-Updater IPC Handlers.
 *
 * @module main/ipc/diagnostics-handlers
 */

import { app, ipcMain, screen } from 'electron';
import log from 'electron-log';
import { IPC } from '../../shared/constants/ipc-channels';
import type { CrashAndDiagnosticsService } from '../diagnostics/crash-reporter';
import type { AppUpdaterService } from '../updater/auto-updater';
import { validateSender } from './validator';

export function setupDiagnosticsIPC(deps: {
  diagnostics: CrashAndDiagnosticsService;
  updater: AppUpdaterService;
}): void {
  const { diagnostics, updater } = deps;

  ipcMain.handle(IPC.DIAGNOSTICS_GET_PROFILE, (event) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
    const primaryId = screen.getPrimaryDisplay().id;
    const displays = screen.getAllDisplays().map((d) => ({
      width: d.workAreaSize.width,
      height: d.workAreaSize.height,
      scaleFactor: d.scaleFactor,
      isPrimary: d.id === primaryId,
    }));

    return diagnostics.getRuntimeProfile({
      appVersion: app.getVersion(),
      isPackaged: app.isPackaged,
      displays,
    });
  });

  ipcMain.handle(IPC.DIAGNOSTICS_SET_CRASH_ENABLED, (event, enabled: unknown) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
    const val = Boolean(enabled);
    diagnostics.setCrashReportingEnabled(val);
    return diagnostics.isCrashReportingEnabled();
  });

  ipcMain.handle(IPC.DIAGNOSTICS_CLEAR_CRASHES, (event) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
    diagnostics.clearReports();
  });

  ipcMain.handle(IPC.UPDATER_GET_STATUS, (event) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
    return updater.getStatus();
  });

  ipcMain.handle(IPC.UPDATER_CHECK, async (event) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
    return updater.checkForUpdates();
  });

  ipcMain.handle(IPC.UPDATER_DOWNLOAD, async (event) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
    return updater.downloadUpdate();
  });

  ipcMain.handle(IPC.UPDATER_INSTALL, (event) => {
    if (!validateSender(event)) throw new Error('Unauthorized IPC sender');
    updater.quitAndInstall();
  });

  log.info('Diagnostics & Updater IPC handlers registered');
}
