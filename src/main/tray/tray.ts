/**
 * System Tray — Context menu and tray icon for Zack AI.
 *
 * Dynamically refreshes the pet visibility menu label and protects against
 * destroyed window references.
 *
 * @module main/tray/tray
 */

import { app, BrowserWindow, Menu, nativeImage, Tray } from 'electron';
import { existsSync } from 'fs';
import { join } from 'path';
import log from 'electron-log';

/**
 * Load the app PNG icon or generate a crisp 16×16 fallback tray icon.
 */
function createTrayIcon(): Electron.NativeImage {
  const iconPath = join(__dirname, '../../build/icon.png');
  if (existsSync(iconPath)) {
    const img = nativeImage.createFromPath(iconPath);
    if (!img.isEmpty()) {
      return img.resize({ width: 16, height: 16 });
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
        buf[offset] = 0x4f;     // R
        buf[offset + 1] = 0x8c; // G
        buf[offset + 2] = 0xff; // B
        buf[offset + 3] = 0xff; // A
      }
    }
  }

  return nativeImage.createFromBuffer(buf, { width: size, height: size });
}

/**
 * Build a fresh context menu reflecting current window visibility.
 */
function buildContextMenu(mainWindow: BrowserWindow, petWindow: BrowserWindow): Menu {
  const petVisible = !petWindow.isDestroyed() && petWindow.isVisible();

  return Menu.buildFromTemplate([
    {
      label: '🪐 إظهار Zack AI',
      click: () => {
        if (!mainWindow.isDestroyed()) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    {
      label: petVisible ? 'إخفاء الشخصية (Pet)' : 'إظهار الشخصية (Pet)',
      click: () => {
        if (petWindow.isDestroyed()) return;
        if (petWindow.isVisible()) {
          petWindow.hide();
        } else {
          petWindow.show();
        }
      },
    },
    { type: 'separator' },
    {
      label: 'خروج',
      click: () => {
        app.quit();
      },
    },
  ]);
}

/**
 * Create the system tray with dynamic context menu and click toggle.
 */
export function createTray(mainWindow: BrowserWindow, petWindow: BrowserWindow): Tray {
  const tray = new Tray(createTrayIcon());

  const refreshMenu = () => {
    tray.setContextMenu(buildContextMenu(mainWindow, petWindow));
  };

  refreshMenu();
  tray.setToolTip('Zack AI — Your AI Companion');

  petWindow.on('show', refreshMenu);
  petWindow.on('hide', refreshMenu);

  tray.on('click', () => {
    if (mainWindow.isDestroyed()) return;
    if (mainWindow.isVisible()) {
      mainWindow.hide();
    } else {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  log.info('System tray created');
  return tray;
}
