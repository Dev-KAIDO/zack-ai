/**
 * Privacy-Controlled Crash Reporter & Runtime Profiler (§17 Phase 10 & §18.2).
 *
 * Captures uncaught exceptions, unhandled rejections, and Chromium renderer exits,
 * scrubs API keys/tokens/passwords via regex redaction before persisting local
 * JSON reports, and never transmits crash telemetry automatically.
 *
 * @module main/diagnostics/crash-reporter
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import log from 'electron-log';
import type { CrashReportSummary, RuntimeProfileSnapshot } from '../../shared/types';
import { redactProviderSecrets } from '../providers/adapters/sse-utils';

const MAX_CRASH_REPORTS = 20;

export function scrubSensitiveCrashText(input: string): string {
  return redactProviderSecrets(input)
    .replace(/\bgh[po]_[A-Za-z0-9]{20,}\b/g, '[REDACTED_TOKEN]')
    .replace(/\bAKIA[0-9A-Z]{16}\b/g, '[REDACTED_AWS_KEY]')
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[REDACTED_PRIVATE_KEY]')
    .replace(/(password|passcode|secret_key|api_key|access_token)\s*[:=]\s*\S+/gi, '$1=[REDACTED]')
    .slice(0, 4000);
}

export class CrashAndDiagnosticsService {
  private readonly crashDir: string;
  private readonly startedAt: number;
  private readyAt?: number;
  private crashReportingEnabled = true;

  constructor(deps: { crashDir: string; startedAt?: number }) {
    this.crashDir = deps.crashDir;
    this.startedAt = deps.startedAt ?? Date.now();
  }

  markAppReady(now = Date.now()): void {
    if (!this.readyAt) {
      this.readyAt = now;
    }
  }

  setCrashReportingEnabled(enabled: boolean): void {
    this.crashReportingEnabled = enabled;
  }

  isCrashReportingEnabled(): boolean {
    return this.crashReportingEnabled;
  }

  recordError(source: CrashReportSummary['source'], err: unknown): CrashReportSummary | null {
    if (!this.crashReportingEnabled) return null;

    const rawMessage = err instanceof Error ? err.message : String(err);
    const rawStack = err instanceof Error ? err.stack ?? '' : '';

    const summary: CrashReportSummary = {
      id: crypto.randomUUID(),
      timestamp: Date.now(),
      source,
      message: scrubSensitiveCrashText(rawMessage),
      stack: scrubSensitiveCrashText(rawStack),
      memoryRssMb: Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(1)),
      uptimeSec: Math.round(process.uptime()),
    };

    try {
      fs.mkdirSync(this.crashDir, { recursive: true });
      const filePath = path.join(this.crashDir, `crash-${summary.timestamp}-${summary.id.slice(0, 8)}.json`);
      fs.writeFileSync(filePath, JSON.stringify(summary, null, 2), 'utf8');
      this.pruneOldReports();
    } catch (writeErr) {
      log.warn('[CrashReporter] Failed to write redacted report:', writeErr);
    }

    return summary;
  }

  private pruneOldReports(): void {
    try {
      const files = fs
        .readdirSync(this.crashDir)
        .filter((f) => f.startsWith('crash-') && f.endsWith('.json'))
        .sort()
        .reverse();
      for (const stale of files.slice(MAX_CRASH_REPORTS)) {
        fs.rmSync(path.join(this.crashDir, stale), { force: true });
      }
    } catch {
      // Ignore cleanup failures
    }
  }

  listReports(): CrashReportSummary[] {
    try {
      if (!fs.existsSync(this.crashDir)) return [];
      const files = fs
        .readdirSync(this.crashDir)
        .filter((f) => f.startsWith('crash-') && f.endsWith('.json'))
        .sort()
        .reverse()
        .slice(0, MAX_CRASH_REPORTS);

      const items: CrashReportSummary[] = [];
      for (const file of files) {
        try {
          const parsed = JSON.parse(
            fs.readFileSync(path.join(this.crashDir, file), 'utf8')
          ) as CrashReportSummary;
          if (parsed && parsed.id) items.push(parsed);
        } catch {
          // Skip corrupt file
        }
      }
      return items;
    } catch {
      return [];
    }
  }

  clearReports(): void {
    try {
      if (!fs.existsSync(this.crashDir)) return;
      for (const file of fs.readdirSync(this.crashDir)) {
        if (file.startsWith('crash-') && file.endsWith('.json')) {
          fs.rmSync(path.join(this.crashDir, file), { force: true });
        }
      }
    } catch {
      // Ignore cleanup errors
    }
  }

  getRuntimeProfile(params: {
    appVersion: string;
    isPackaged: boolean;
    displays: Array<{ width: number; height: number; scaleFactor: number; isPrimary: boolean }>;
  }): RuntimeProfileSnapshot {
    const mem = process.memoryUsage();
    const cpu = process.cpuUsage();
    const reports = this.listReports();

    return {
      appVersion: params.appVersion,
      isPackaged: params.isPackaged,
      electronVersion: process.versions.electron ?? 'unknown',
      nodeVersion: process.versions.node,
      platform: `${process.platform} ${process.arch}`,
      startupMs: this.readyAt ? Math.max(0, this.readyAt - this.startedAt) : 0,
      uptimeSec: Math.round(process.uptime()),
      memoryRssMb: Number((mem.rss / (1024 * 1024)).toFixed(1)),
      heapUsedMb: Number((mem.heapUsed / (1024 * 1024)).toFixed(1)),
      cpuUserMs: Math.round(cpu.user / 1000),
      cpuSystemMs: Math.round(cpu.system / 1000),
      displays: params.displays,
      crashReportingEnabled: this.crashReportingEnabled,
      crashReportCount: reports.length,
      recentCrashReports: reports.slice(0, 5),
    };
  }
}
