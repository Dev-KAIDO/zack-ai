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
import {
  classifyFileCapability,
  MAX_PDF_UPLOAD_BYTES,
  SUPPORTED_FILE_DIALOG_EXTENSIONS,
} from '../../shared/files/capability-registry';
import type { ParsedAttachmentResult, PickedPdfFile } from '../../shared/types';
import { parseAttachmentBuffer } from '../files/document-parser';
import type { PermissionPolicyService } from '../security/permission-policy';
import { validateSender } from './validator';

export const MAX_PDF_BYTES = MAX_PDF_UPLOAD_BYTES; // 50 MB
const MAX_IPC_BASE64_LEN = Math.ceil((MAX_PDF_UPLOAD_BYTES + 4096) * 1.38);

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

  ipcMain.handle(
    IPC.DOCS_PICK_FILES,
    async (event, localeArg?: unknown): Promise<ParsedAttachmentResult[]> => {
      if (!validateSender(event)) {
        throw new Error('Unauthorized IPC sender');
      }

      const locale = localeArg === 'en' ? 'en' : 'ar';
      const result = await dialog.showOpenDialog(mainWindow, {
        title: locale === 'en' ? 'Attach files to conversation' : 'إرفاق ملفات للمحادثة',
        filters: [
          {
            name: 'Documents, Images & Code',
            extensions: [...SUPPORTED_FILE_DIALOG_EXTENSIONS],
          },
          { name: 'All Files', extensions: ['*'] },
        ],
        properties: ['openFile', 'multiSelections'],
      });

      if (result.canceled || result.filePaths.length === 0) {
        return [];
      }

      const parsed: ParsedAttachmentResult[] = [];
      for (const rawPath of result.filePaths.slice(0, 8)) {
        const selectedPath = path.resolve(rawPath);
        const fileName = path.basename(selectedPath);
        try {
          const st = fs.lstatSync(selectedPath);
          if (st.isSymbolicLink() || !st.isFile()) {
            parsed.push({
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              fileName,
              mimeType: 'application/octet-stream',
              byteLength: 0,
              kind: 'unsupported',
              status: 'error',
              failureStage: 'validation',
              error:
                locale === 'en'
                  ? 'Symbolic links and folders cannot be attached directly.'
                  : 'لا يمكن إرفاق الروابط الرمزية أو المجلدات مباشرة.',
            });
            continue;
          }

          // Preflight exact type & per-type size limits BEFORE reading file bytes into RAM
          const preflight = classifyFileCapability(fileName, '', st.size);
          if (preflight.status !== 'supported') {
            parsed.push({
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              fileName,
              mimeType: 'application/octet-stream',
              byteLength: st.size,
              kind: preflight.kind,
              status: preflight.status === 'too_large' ? 'error' : 'unsupported',
              failureStage: 'validation',
              error: locale === 'en' ? preflight.reasonEn : preflight.reasonAr,
            });
            permissions.logAudit({
              category: 'tool',
              action: 'chat_attach_file',
              riskLevel: 'low',
              outcome: 'denied',
              detail: `${fileName} (${preflight.kind}: ${preflight.status})`,
            });
            continue;
          }

          const buf = fs.readFileSync(selectedPath);
          const item = parseAttachmentBuffer({
            fileName,
            buffer: buf,
            locale,
          });
          parsed.push(item);

          permissions.logAudit({
            category: 'tool',
            action: 'chat_attach_file',
            riskLevel: 'low',
            outcome: item.status === 'ready' ? 'allowed' : 'denied',
            detail: `${item.fileName} (${item.kind}: ${item.status})`,
          });
        } catch (err) {
          const reason = err instanceof Error ? err.message : 'Unable to read file.';
          log.warn(`[Docs IPC] Failed reading picked file ${fileName}: ${reason}`);
          parsed.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            fileName,
            mimeType: 'application/octet-stream',
            byteLength: 0,
            kind: 'unsupported',
            status: 'error',
            failureStage: 'ipc',
            error:
              locale === 'en'
                ? `Could not read file: ${reason}`
                : `تعذر قراءة الملف: ${reason}`,
          });
        }
      }

      if (result.filePaths.length > 8) {
        parsed.push({
          id: `${Date.now()}-limit`,
          fileName: `+${result.filePaths.length - 8} more`,
          mimeType: 'text/plain',
          byteLength: 0,
          kind: 'unsupported',
          status: 'unsupported',
          failureStage: 'validation',
          error:
            locale === 'en'
              ? 'Only up to 8 files can be attached per batch.'
              : 'الحد الأقصى هو 8 ملفات في الدفعة الواحدة.',
        });
      }

      return parsed;
    }
  );

  ipcMain.handle(
    IPC.DOCS_PARSE_FILE,
    (event, payload: unknown): ParsedAttachmentResult => {
      if (!validateSender(event)) {
        throw new Error('Unauthorized IPC sender');
      }

      const data = payload as {
        fileName?: unknown;
        mimeType?: unknown;
        dataBase64?: unknown;
        locale?: unknown;
      } | null;

      const fileName = typeof data?.fileName === 'string' ? data.fileName : 'attachment';
      const mimeType = typeof data?.mimeType === 'string' ? data.mimeType : '';
      const locale = data?.locale === 'en' ? 'en' : 'ar';

      if (typeof data?.dataBase64 !== 'string' || data.dataBase64.length > MAX_IPC_BASE64_LEN) {
        return {
          id: `${Date.now()}`,
          fileName: path.basename(fileName),
          mimeType,
          byteLength: MAX_IPC_BASE64_LEN,
          kind: 'unsupported',
          status: 'error',
          failureStage: 'ipc',
          error:
            locale === 'en'
              ? 'Attachment exceeds maximum transfer ceiling (50 MB).'
              : 'يتجاوز المرفق الحد الأقصى للنقل الآمن (50 MB).',
        };
      }

      const buffer = Buffer.from(data.dataBase64, 'base64');
      const parsed = parseAttachmentBuffer({ fileName, mimeType, buffer, locale });
      permissions.logAudit({
        category: 'tool',
        action: 'chat_parse_attachment',
        riskLevel: 'low',
        outcome: parsed.status === 'ready' ? 'allowed' : 'denied',
        detail: `${parsed.fileName} (${parsed.kind}: ${parsed.status})`,
      });
      return parsed;
    }
  );

  log.info('Docs IPC handlers registered');
}
