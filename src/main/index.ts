/**
 * Zack AI — Main Process Entry Point
 *
 * Coordinates windows, system tray, IPC handlers, AI provider registry,
 * companion preferences, global hotkeys, and Electron application lifecycle.
 *
 * @module main/index
 */

import { app, BrowserWindow, globalShortcut, ipcMain } from 'electron';
import log from 'electron-log';
import { IPC } from '../shared/constants/ipc-channels';
import { setupAIHandlers } from './ipc/ai-handlers';
import { setupChatBridgeIPC } from './ipc/chat-handlers';
import { setupPetIPC } from './ipc/pet-handlers';
import { validateSender } from './ipc/validator';
import { setupWindowIPC } from './ipc/window-handlers';
import { GeminiAdapter } from './providers/adapters/gemini-adapter';
import { ProviderRegistry } from './providers/registry';
import { SecureStorage } from './providers/secure-storage';
import { PreferencesStore } from './storage/preferences-store';
import { createTray } from './tray/tray';
import { createMainWindow, setQuitting } from './windows/main-window';
import { createPetWindow } from './windows/pet-window';

log.transports.file.level = 'info';
log.transports.console.level = 'debug';

let mainWindow: BrowserWindow | null = null;
let petWindow: BrowserWindow | null = null;

// Ensure single instance on Windows
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    log.info(`Zack AI v${app.getVersion()} starting...`);

    const preferences = new PreferencesStore();
    const initialPetSettings = preferences.getPetSettings();

    mainWindow = createMainWindow();
    petWindow = createPetWindow(initialPetSettings);
    createTray(mainWindow, petWindow, preferences);

    setupWindowIPC(mainWindow);
    setupPetIPC(petWindow, mainWindow, preferences);
    setupChatBridgeIPC(petWindow, preferences);

    // Initialize AI providers (keys remain strictly in Main Process)
    const secretStorage = new SecureStorage();
    const providerRegistry = new ProviderRegistry();
    providerRegistry.register(new GeminiAdapter(secretStorage));
    setupAIHandlers(providerRegistry);

    ipcMain.handle(IPC.APP_GET_VERSION, (event) => {
      if (!validateSender(event)) return '';
      return app.getVersion();
    });
    ipcMain.handle(IPC.APP_GET_NAME, (event) => {
      if (!validateSender(event)) return '';
      return app.getName();
    });

    mainWindow.on('closed', () => {
      mainWindow = null;
    });
    petWindow.on('closed', () => {
      petWindow = null;
    });

    // Global hotkey: Ctrl+Space to summon/hide Zack
    globalShortcut.register('CommandOrControl+Space', () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (mainWindow.isVisible()) {
        mainWindow.hide();
      } else {
        mainWindow.show();
        mainWindow.focus();
      }
    });

    log.info('Zack AI fully initialized');
  });

  app.on('window-all-closed', () => {
    // Keep app running in system tray
  });

  app.on('before-quit', () => {
    setQuitting(true);
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow();
    }
  });
}
