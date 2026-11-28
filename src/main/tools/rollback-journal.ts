/**
 * Rollback Journal — Reversible file-change history and safe undo execution.
 *
 * Enforces Master Plan v3.0 (§12.2):
 *  - Records reversible operations (`create`, `modify`, `move`, `delete`)
 *  - Clearly marks irreversible operations (e.g., backups above size cap)
 *  - Re-validates canonical paths inside approved roots before executing undo
 *
 * @module main/tools/rollback-journal
 */

import Store from 'electron-store';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { RollbackEntry } from '../../shared/types';
import { resolveSafeApprovedPath } from '../security/path-guard';

const MAX_JOURNAL_ENTRIES = 100;
export const MAX_BACKUP_BYTES = 512 * 1024; // 512 KB

interface StoredRollbackRecord extends RollbackEntry {
  previousContentBase64?: string;
}

export interface RollbackBackend {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
}

function createDefaultRollbackBackend(): RollbackBackend {
  const store = new Store<{ entries: StoredRollbackRecord[] }>({
    name: 'zack-rollback',
    defaults: { entries: [] },
  });
  return {
    get: (k) => store.get(k),
    set: (k, v) => store.set(k, v),
  };
}

export class RollbackJournal {
  private readonly backend: RollbackBackend;

  constructor(backend?: RollbackBackend) {
    this.backend = backend ?? createDefaultRollbackBackend();
  }

  private getRecords(): StoredRollbackRecord[] {
    const raw = this.backend.get('entries');
    return Array.isArray(raw) ? (raw as StoredRollbackRecord[]) : [];
  }

  private saveRecords(records: StoredRollbackRecord[]): void {
    this.backend.set('entries', records.slice(0, MAX_JOURNAL_ENTRIES));
  }

  /**
   * Return renderer-safe rollback entries (excludes heavy raw content buffers).
   */
  listEntries(): RollbackEntry[] {
    return this.getRecords().map(({ previousContentBase64: _buf, ...entry }) => entry);
  }

  recordCreate(taskId: string, targetPath: string): RollbackEntry {
    const record: StoredRollbackRecord = {
      id: crypto.randomUUID(),
      taskId,
      operation: 'create',
      targetPath,
      reversible: true,
      undone: false,
      createdAt: Date.now(),
    };
    this.saveRecords([record, ...this.getRecords()]);
    const { previousContentBase64: _b, ...publicEntry } = record;
    return publicEntry;
  }

  recordModifyOrDelete(
    taskId: string,
    operation: 'modify' | 'delete',
    targetPath: string,
    backupBuffer: Buffer | null,
    reasonIfIrreversible?: string
  ): RollbackEntry {
    const reversible = backupBuffer !== null && backupBuffer.byteLength <= MAX_BACKUP_BYTES;
    const record: StoredRollbackRecord = {
      id: crypto.randomUUID(),
      taskId,
      operation,
      targetPath,
      reversible,
      reasonIfIrreversible: reversible
        ? undefined
        : reasonIfIrreversible ?? 'حجم الملف يتجاوز حد النسخ الاحتياطي للتراجع التلقائي (512 KB).',
      undone: false,
      createdAt: Date.now(),
      previousContentBase64: reversible && backupBuffer ? backupBuffer.toString('base64') : undefined,
    };
    this.saveRecords([record, ...this.getRecords()]);
    const { previousContentBase64: _b, ...publicEntry } = record;
    return publicEntry;
  }

  recordMove(taskId: string, sourcePath: string, destinationPath: string): RollbackEntry {
    const record: StoredRollbackRecord = {
      id: crypto.randomUUID(),
      taskId,
      operation: 'move',
      targetPath: destinationPath,
      secondaryPath: sourcePath,
      reversible: true,
      undone: false,
      createdAt: Date.now(),
    };
    this.saveRecords([record, ...this.getRecords()]);
    const { previousContentBase64: _b, ...publicEntry } = record;
    return publicEntry;
  }

  /**
   * Undo a previously recorded operation, strictly checking approved roots.
   */
  undo(rollbackId: string, approvedRoots: string[]): { success: boolean; message: string } {
    const records = this.getRecords();
    const idx = records.findIndex((r) => r.id === rollbackId);
    if (idx === -1) {
      return { success: false, message: 'سجل التراجع غير موجود.' };
    }

    const record = records[idx];
    if (record.undone) {
      return { success: false, message: 'تم التراجع عن هذه العملية مسبقاً.' };
    }
    if (!record.reversible) {
      return {
        success: false,
        message: record.reasonIfIrreversible ?? 'هذه العملية غير قابلة للتراجع.',
      };
    }

    try {
      const safeTarget = resolveSafeApprovedPath(record.targetPath, approvedRoots);

      switch (record.operation) {
        case 'create': {
          if (fs.existsSync(safeTarget.canonicalPath)) {
            const st = fs.lstatSync(safeTarget.canonicalPath);
            if (st.isSymbolicLink()) {
              return { success: false, message: 'تم حظر التراجع: الهدف أصبح رابطاً رمزياً.' };
            }
            if (st.isDirectory()) {
              fs.rmdirSync(safeTarget.canonicalPath);
            } else {
              fs.unlinkSync(safeTarget.canonicalPath);
            }
          }
          break;
        }

        case 'modify':
        case 'delete': {
          if (record.previousContentBase64 === undefined) {
            return { success: false, message: 'لا تتوفر نسخة احتياطية لاستعادة الملف.' };
          }
          fs.mkdirSync(path.dirname(safeTarget.canonicalPath), { recursive: true });
          const data = Buffer.from(record.previousContentBase64, 'base64');
          fs.writeFileSync(safeTarget.canonicalPath, data);
          break;
        }

        case 'move': {
          if (!record.secondaryPath) {
            return { success: false, message: 'المسار الأصلي غير مسجل.' };
          }
          const safeOriginal = resolveSafeApprovedPath(record.secondaryPath, approvedRoots);
          if (!fs.existsSync(safeTarget.canonicalPath)) {
            return { success: false, message: 'الملف المنقول غير موجود حالياً.' };
          }
          if (fs.existsSync(safeOriginal.canonicalPath)) {
            return { success: false, message: 'يوجد ملف بالفعل في المسار الأصلي؛ تعذر التراجع التلقائي.' };
          }
          fs.mkdirSync(path.dirname(safeOriginal.canonicalPath), { recursive: true });
          fs.renameSync(safeTarget.canonicalPath, safeOriginal.canonicalPath);
          break;
        }
      }

      records[idx] = {
        ...record,
        undone: true,
        undoneAt: Date.now(),
        previousContentBase64: undefined,
      };
      this.saveRecords(records);
      return { success: true, message: 'تم التراجع عن العملية بنجاح.' };
    } catch (err) {
      return {
        success: false,
        message: err instanceof Error ? err.message : 'فشل التراجع عن العملية.',
      };
    }
  }
}
