/**
 * System Tray — Context menu and tray icon for Zack AI.
 *
 * Syncs pet show/hide actions with `PreferencesStore` so tray toggles
 * stay synchronized with UI settings and performance-saving pause.
 *
 * @module main/tray/tray
 */

import { app, BrowserWindow, Menu, nativeImage, Tray } from 'electron';
import { existsSync } from 'fs';
import { join } from 'path';
import log from 'electron-log';
import { applyAndBroadcastPetSettings } from '../ipc/pet-handlers';
import type { PreferencesStore } from '../storage/preferences-store';
import { setQuitting } from '../windows/main-window';

function createTrayIcon(): Electron.NativeImage {
  const candidates = [
    join(__dirname, '../../build/icon.png'),
    join(app.getAppPath(), 'build/icon.png'),
    ...(process.resourcesPath ? [join(process.resourcesPath, 'build/icon.png')] : []),
  ];
  for (const iconPath of candidates) {
    if (existsSync(iconPath)) {
      const img = nativeImage.createFromPath(iconPath);
      if (!img.isEmpty()) {
        return img.resize({ width: 16, height: 16 });
      }
    }
  }

  const size = 16;
  const buf = Buffer.alloc(size * size * 4, 0);
  const cx = 7.5;
  const cy = 7.5;
  const r = 6;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= r * r) {
        const offset = (y * size + x) * 4;
        buf[offset] = 0x4f;
        buf[offset + 1] = 0x8c;
        buf[offset + 2] = 0xff;
        buf[offset + 3] = 0xff;
      }
    }
  }

  return nativeImage.createFromBuffer(buf, { width: size, height: size });
}

function buildContextMenu(
  mainWindow: BrowserWindow,
  petWindow: BrowserWindow,
  preferences: PreferencesStore
): Menu {
  const settings = preferences.getPetSettings();
  const petVisible = settings.visible && !petWindow.isDestroyed() && petWindow.isVisible();
  const chatVisible =
    !mainWindow.isDestroyed() && mainWindow.isVisible() && !mainWindow.isMinimized();

  return Menu.buildFromTemplate([
    {
      label: chatVisible ? '🪐 تصغير Zack AI إلى الشريط' : '🪐 إظهار Zack AI',
      click: () => {
        if (mainWindow.isDestroyed()) return;
        if (chatVisible) {
          mainWindow.hide();
          return;
        }
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      },
    },
    {
      label: petVisible ? 'إخفاء الشخصية (Pet)' : 'إظهار الشخصية (Pet)',
      click: () => {
        const next = preferences.updatePetSettings({ visible: !petVisible });
        applyAndBroadcastPetSettings(next, mainWindow, petWindow);
      },
    },
    {
      label: settings.muted ? 'تفعيل فقاعات الشخصية' : 'كتم فقاعات الشخصية',
      click: () => {
        const next = preferences.updatePetSettings({ muted: !settings.muted });
        applyAndBroadcastPetSettings(next, mainWindow, petWindow);
      },
    },
    { type: 'separator' },
    {
      label: 'خروج (Exit)',
      click: () => {
        setQuitting(true);
        app.quit();
      },
    },
  ]);
}

/**
 * Create the system tray with dynamic context menu and click toggle.
 */
export function createTray(
  mainWindow: BrowserWindow,
  petWindow: BrowserWindow,
  preferences: PreferencesStore
): Tray {
  const tray = new Tray(createTrayIcon());

  const refreshMenu = () => {
    if (tray.isDestroyed()) return;
    tray.setContextMenu(buildContextMenu(mainWindow, petWindow, preferences));
  };

  refreshMenu();
  tray.setToolTip('Zack AI — Your AI Companion');

  petWindow.on('show', refreshMenu);
  petWindow.on('hide', refreshMenu);
  mainWindow.on('show', refreshMenu);
  mainWindow.on('hide', refreshMenu);
  mainWindow.on('minimize', refreshMenu);
  mainWindow.on('restore', refreshMenu);

  tray.on('click', () => {
    if (mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    } else if (mainWindow.isVisible()) {
      mainWindow.hide();
    } else {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  log.info('System tray created');
  return tray;
}
