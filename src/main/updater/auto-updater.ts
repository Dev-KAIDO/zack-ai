/**
 * Safe Auto-Updater Wrapper (`electron-updater`).
 *
 * Enforces user-controlled update flow (§17 Phase 10):
 *  - Never silently restarts or installs mid-task
 *  - Reports honest dev/unpacked status instead of crashing when not packaged
 *  - Verifies GitHub Releases updates when packaged via electron-builder
 *
 * @module main/updater/auto-updater
 */

import { app } from 'electron';
import log from 'electron-log';
import electronUpdater from 'electron-updater';
import type { UpdaterStatus } from '../../shared/types';

const { autoUpdater } = electronUpdater;

export class AppUpdaterService {
  private status: UpdaterStatus;

  constructor() {
    this.status = {
      currentVersion: app.getVersion(),
      isPackaged: app.isPackaged,
      state: app.isPackaged ? 'idle' : 'dev_unpacked',
      message: app.isPackaged
        ? 'التحديثات التلقائية جاهزة للفحص عبر GitHub Releases.'
        : 'تعمل حالياً في وضع التطوير/غير المحزّم؛ الفحص التلقائي يتطلب نسخة المثبت المحزّمة.',
    };

    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.logger = log;

    autoUpdater.on('checking-for-update', () => {
      this.status = {
        ...this.status,
        state: 'checking',
        lastCheckedAt: Date.now(),
        message: 'جاري التحقق من توفر تحديث جديد...',
      };
    });

    autoUpdater.on('update-available', (info) => {
      this.status = {
        ...this.status,
        state: 'available',
        availableVersion: info.version,
        lastCheckedAt: Date.now(),
        message: `يتوفر إصدار جديد: v${info.version}`,
      };
    });

    autoUpdater.on('update-not-available', () => {
      this.status = {
        ...this.status,
        state: 'up_to_date',
        lastCheckedAt: Date.now(),
        message: `أنت تستخدم أحدث إصدار (v${app.getVersion()}).`,
      };
    });

    autoUpdater.on('update-downloaded', (info) => {
      this.status = {
        ...this.status,
        state: 'downloaded',
        availableVersion: info.version,
        message: `تم تنزيل التحديث v${info.version} وهو جاهز للتثبيت عند موافقتك.`,
      };
    });

    autoUpdater.on('error', (err) => {
      const msg = err instanceof Error ? err.message : String(err);
      this.status = {
        ...this.status,
        state: 'error',
        lastCheckedAt: Date.now(),
        message: `تعذر فحص التحديثات: ${msg}`,
      };
    });
  }

  getStatus(): UpdaterStatus {
    return this.status;
  }

  async checkForUpdates(): Promise<UpdaterStatus> {
    if (!app.isPackaged) {
      this.status = {
        ...this.status,
        state: 'dev_unpacked',
        lastCheckedAt: Date.now(),
        message: 'فحص التحديثات متاح في النسخة المثبّتة المحزّمة (NSIS Installer).',
      };
      return this.status;
    }

    try {
      await autoUpdater.checkForUpdates();
    } catch (err) {
      this.status = {
        ...this.status,
        state: 'error',
        lastCheckedAt: Date.now(),
        message: err instanceof Error ? err.message : 'تعذر فحص التحديثات.',
      };
    }
    return this.status;
  }

  async downloadUpdate(): Promise<UpdaterStatus> {
    if (!app.isPackaged || this.status.state !== 'available') {
      return this.status;
    }
    await autoUpdater.downloadUpdate();
    return this.status;
  }

  quitAndInstall(): void {
    if (app.isPackaged && this.status.state === 'downloaded') {
      autoUpdater.quitAndInstall();
    }
  }
}
