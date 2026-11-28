/**
 * Document Picker IPC Handler — Safely opens user-selected PDFs with size limits.
 *
 * Enforces Master Plan v3.0 (§13.2):
 *  - Only opens explicitly user-selected local PDF files via native OS dialog
 *  - Rejects symlinks and enforces a 50 MB size ceiling with clear error reporting
 *
 * @module main/ipc/docs-handlers
 */

import { BrowserWindow, dialog, ipcMain } from 'electron';
import fs from 'fs';
import log from 'electron-log';
import path from 'path';
import { IPC } from '../../shared/constants/ipc-channels';
import type { PickedPdfFile } from '../../shared/types';
import type { PermissionPolicyService } from '../security/permission-policy';
import { validateSender } from './validator';

export const MAX_PDF_BYTES = 50 * 1024 * 1024; // 50 MB

export function setupDocsIPC(
  mainWindow: BrowserWindow,
  permissions: PermissionPolicyService
): void {
  ipcMain.handle(IPC.DOCS_PICK_PDF, async (event): Promise<PickedPdfFile | null> => {
    if (!validateSender(event)) {
      throw new Error('Unauthorized IPC sender');
    }

    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'اختر ملف PDF للمذاكرة والشرح',
      filters: [{ name: 'PDF Documents', extensions: ['pdf'] }],
      properties: ['openFile'],
    });

    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }

    const selectedPath = path.resolve(result.filePaths[0]);
    const st = fs.lstatSync(selectedPath);
    if (st.isSymbolicLink() || !st.isFile()) {
      throw new Error('الملف المحدد غير صالح (الروابط الرمزية غير مدعومة).');
    }
    if (st.size > MAX_PDF_BYTES) {
      throw new Error('حجم ملف PDF يتجاوز الحد الأقصى المسموح (50 MB).');
    }

    const bytes = fs.readFileSync(selectedPath);
    permissions.logAudit({
      category: 'tool',
      action: 'open_pdf_study',
      riskLevel: 'low',
      outcome: 'allowed',
      detail: path.basename(selectedPath),
    });

    return {
      fileName: path.basename(selectedPath),
      filePath: selectedPath,
      byteLength: bytes.byteLength,
      dataBase64: bytes.toString('base64'),
    };
  });

  log.info('Docs IPC handlers registered');
}
