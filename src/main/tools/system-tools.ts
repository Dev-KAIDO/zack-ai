/**
 * Safe System Tools — Read-only system info and strictly allowlisted app launching.
 *
 * Enforces Master Plan v3.0 (§12.3 & §17 Phase 3):
 *  - No raw shell commands or arbitrary command execution
 *  - `launch_app` only accepts a strict allowlist of safe local apps
 *
 * @module main/tools/system-tools
 */

import { execFile } from 'child_process';
import { screen, shell } from 'electron';
import os from 'os';
import type { AgentTool, ToolExecutionContext, ToolExecutionResult, ToolPreview } from './types';

interface AllowlistedApp {
  id: string;
  label: string;
  winExecutable?: string;
  externalUri?: string;
}

const SAFE_APP_ALLOWLIST: Record<string, AllowlistedApp> = {
  notepad: { id: 'notepad', label: 'Notepad (المفكرة)', winExecutable: 'notepad.exe' },
  calculator: { id: 'calculator', label: 'Calculator (الآلة الحاسبة)', winExecutable: 'calc.exe' },
  paint: { id: 'paint', label: 'Paint (الرسام)', winExecutable: 'mspaint.exe' },
  explorer: { id: 'explorer', label: 'File Explorer (مستكشف الملفات)', winExecutable: 'explorer.exe' },
  settings: { id: 'settings', label: 'Windows Settings (إعدادات ويندوز)', externalUri: 'ms-settings:' },
};

export const getSystemInfoTool: AgentTool = {
  name: 'get_system_info',
  description: 'Read basic non-sensitive system hardware, OS, memory, and display information.',
  riskLevel: 'low',
  parametersDescription: '{}',

  async preview(): Promise<ToolPreview> {
    return {
      summary: 'قراءة معلومات النظام الأساسية (OS, CPU, RAM, Displays)',
      previewText: 'Read system platform, CPU, memory, and display metrics',
      riskLevel: 'low',
    };
  },

  async execute(_args, ctx): Promise<ToolExecutionResult> {
    if (ctx.signal.aborted) {
      return { ok: false, output: '', verified: false, error: 'تم إلغاء العملية.' };
    }

    const cpus = os.cpus();
    let displaysInfo: Array<{ width: number; height: number; scaleFactor: number }> = [];
    try {
      displaysInfo = screen.getAllDisplays().map((d) => ({
        width: d.bounds.width,
        height: d.bounds.height,
        scaleFactor: d.scaleFactor,
      }));
    } catch {
      displaysInfo = [];
    }

    const info = {
      platform: os.platform(),
      release: os.release(),
      arch: os.arch(),
      cpuModel: cpus[0]?.model ?? 'unknown',
      cpuCores: cpus.length,
      totalMemoryMB: Math.round(os.totalmem() / (1024 * 1024)),
      freeMemoryMB: Math.round(os.freemem() / (1024 * 1024)),
      uptimeMinutes: Math.round(os.uptime() / 60),
      displays: displaysInfo,
    };

    return {
      ok: true,
      output: JSON.stringify(info, null, 2),
      verified: true,
    };
  },
};

export const launchAppTool: AgentTool = {
  name: 'launch_app',
  description: `Launch a strictly allowlisted safe Windows utility (${Object.keys(SAFE_APP_ALLOWLIST).join(', ')}).`,
  riskLevel: 'medium',
  parametersDescription: `{ "app": "${Object.keys(SAFE_APP_ALLOWLIST).join(' | ')}" }`,

  async preview(args): Promise<ToolPreview> {
    const rawApp = typeof args['app'] === 'string' ? args['app'].trim().toLowerCase() : '';
    const entry = SAFE_APP_ALLOWLIST[rawApp];
    if (!entry) {
      throw new Error(
        `التطبيق "${rawApp}" غير مدرج في القائمة البيضاء المسموحة (${Object.keys(SAFE_APP_ALLOWLIST).join(', ')}).`
      );
    }

    return {
      summary: `فتح التطبيق المسموح: ${entry.label}`,
      previewText: `LAUNCH ALLOWLISTED APP: ${entry.id} (${entry.label})`,
      riskLevel: 'medium',
    };
  },

  async execute(args, ctx): Promise<ToolExecutionResult> {
    if (ctx.signal.aborted) {
      return { ok: false, output: '', verified: false, error: 'تم إلغاء العملية.' };
    }

    const rawApp = typeof args['app'] === 'string' ? args['app'].trim().toLowerCase() : '';
    const entry = SAFE_APP_ALLOWLIST[rawApp];
    if (!entry) {
      return {
        ok: false,
        output: '',
        verified: false,
        error: `التطبيق "${rawApp}" غير مسموح به.`,
      };
    }

    if (process.platform !== 'win32') {
      return {
        ok: false,
        output: '',
        verified: false,
        error: 'تشغيل تطبيقات Windows مدعوم على نظام Windows فقط.',
      };
    }

    if (entry.externalUri) {
      await shell.openExternal(entry.externalUri);
      return {
        ok: true,
        output: `تم إرسال طلب فتح ${entry.label}.`,
        verified: true,
      };
    }

    if (entry.winExecutable) {
      // Spawn detached safely via execFile (no shell interpolation)
      const child = execFile(entry.winExecutable, [], { windowsHide: false });
      const started = await new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => resolve(true), 250);
        child.once('error', () => {
          clearTimeout(timer);
          resolve(false);
        });
      });
      // Do not keep parent blocked on utility app lifetime
      child.unref();

      return started
        ? { ok: true, output: `تم تشغيل ${entry.label} بنجاح.`, verified: true }
        : { ok: false, output: '', verified: false, error: `تعذر تشغيل ${entry.label}.` };
    }

    return { ok: false, output: '', verified: false, error: 'إعداد التطبيق غير مكتمل.' };
  },
};
