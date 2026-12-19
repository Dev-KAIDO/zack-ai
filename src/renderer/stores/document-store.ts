/**
 * Document & Attachment Store — Manages multi-format chat attachments per conversation,
 * client-side size/capability preflight, PDF multi-page chunk indexing, OCR updates,
 * and synchronization with Dexie (`attachedDocs`) and the contextual Study Drawer.
 *
 * @module renderer/stores/document-store
 */

import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { create } from 'zustand';
import {
  chunkPdfPages,
  retrieveRelevantPdfChunks,
  type PdfChunk,
  type PdfExtractedPage,
} from '../../shared/documents/pdf-retrieval';
import { classifyFileCapability } from '../../shared/files/capability-registry';
import type {
  AttachmentFailureStage,
  MediaAttachmentInput,
  ParsedAttachmentKind,
  ParsedAttachmentResult,
} from '../../shared/types';
import {
  deleteAttachedDoc,
  getAttachedDocsForConversation,
  upsertAttachedDoc,
  type AttachedDocumentRecord,
} from '../db/database';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export const DRAFT_CONV_KEY = '__draft__';

// Module-local retry handlers avoid persisting transient binary buffers inside Zustand/Dexie state
const retryAttachmentHandlers = new Map<string, () => Promise<ParsedAttachmentResult>>();

export interface ActiveAttachment extends ParsedAttachmentResult {
  conversationId: string;
  numPages?: number;
  pages?: PdfExtractedPage[];
  chunks?: PdfChunk[];
  emptyTextPages?: number[];
  ocrPages?: number[];
  updatedAt: number;
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, Math.min(bytes.length, i + chunkSize));
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

async function indexPdfBase64(dataBase64: string): Promise<{
  numPages: number;
  pages: PdfExtractedPage[];
  chunks: PdfChunk[];
  emptyTextPages: number[];
}> {
  const bytes = base64ToUint8Array(dataBase64);
  const doc = await getDocument({ data: bytes }).promise;
  const pages: PdfExtractedPage[] = [];

  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const extracted = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    pages.push({ pageNumber: p, text: extracted });
  }

  const { chunks, emptyTextPages } = chunkPdfPages(pages);
  return {
    numPages: doc.numPages,
    pages,
    chunks,
    emptyTextPages,
  };
}

function toRecord(doc: ActiveAttachment): AttachedDocumentRecord {
  return {
    id: doc.id,
    conversationId: doc.conversationId,
    fileName: doc.fileName,
    mimeType: doc.mimeType,
    byteLength: doc.byteLength,
    kind: doc.kind,
    status: doc.status,
    failureStage: doc.failureStage,
    extractedText: doc.extractedText,
    truncated: doc.truncated,
    dataBase64: doc.dataBase64,
    itemCount: doc.itemCount,
    numPages: doc.numPages,
    pages: doc.pages,
    ocrPages: doc.ocrPages,
    warning: doc.warning,
    error: doc.error,
    updatedAt: doc.updatedAt,
  };
}

function fromRecord(rec: AttachedDocumentRecord): ActiveAttachment {
  const indexed = rec.pages ? chunkPdfPages(rec.pages) : undefined;
  return {
    id: rec.id,
    conversationId: rec.conversationId,
    fileName: rec.fileName,
    mimeType: rec.mimeType,
    byteLength: rec.byteLength,
    kind: rec.kind as ParsedAttachmentKind,
    status: rec.status,
    failureStage: rec.failureStage as AttachmentFailureStage | undefined,
    extractedText: rec.extractedText,
    truncated: rec.truncated,
    dataBase64: rec.dataBase64,
    itemCount: rec.itemCount,
    numPages: rec.numPages,
    pages: rec.pages,
    chunks: indexed?.chunks,
    emptyTextPages: indexed?.emptyTextPages,
    ocrPages: rec.ocrPages,
    warning: rec.warning,
    error: rec.error,
    updatedAt: rec.updatedAt,
  };
}

interface DocumentStoreState {
  byConv: Record<string, ActiveAttachment[]>;
  activePdfDocId: string | null;
  isParsingFiles: boolean;
  attachmentError: string | null;

  clearAttachmentError: () => void;
  getDocsForConv: (convId: string | null) => ActiveAttachment[];
  loadConversationDocs: (convId: string | null) => Promise<void>;
  promoteDraftDocs: (targetConvId: string) => Promise<void>;
  pickAndAttach: (convId: string | null, locale: 'ar' | 'en') => Promise<void>;
  ingestFiles: (convId: string | null, files: File[], locale: 'ar' | 'en') => Promise<void>;
  registerPickedPdf: (
    convId: string | null,
    picked: { fileName: string; filePath: string; byteLength: number; dataBase64: string }
  ) => Promise<ActiveAttachment>;
  applyPdfOcrText: (
    convId: string | null,
    docId: string,
    pageNumber: number,
    ocrText: string
  ) => Promise<void>;
  removeAttachment: (convId: string | null, docId: string) => Promise<void>;
  retryAttachment: (convId: string | null, docId: string, locale: 'ar' | 'en') => Promise<void>;
  setActivePdfDocId: (docId: string | null) => void;
  buildPromptContext: (
    convId: string | null,
    query: string
  ) => {
    contextBlock: string;
    images: MediaAttachmentInput[];
    hasDocuments: boolean;
  };
}

async function enrichParsedAttachment(
  convKey: string,
  parsed: ParsedAttachmentResult
): Promise<ActiveAttachment> {
  const base: ActiveAttachment = {
    ...parsed,
    conversationId: convKey,
    updatedAt: Date.now(),
  };

  if (parsed.kind === 'pdf' && parsed.status === 'ready' && parsed.dataBase64) {
    try {
      const pdfIndex = await indexPdfBase64(parsed.dataBase64);
      base.numPages = pdfIndex.numPages;
      base.pages = pdfIndex.pages;
      base.chunks = pdfIndex.chunks;
      base.emptyTextPages = pdfIndex.emptyTextPages;
      base.itemCount = pdfIndex.numPages;
    } catch (err) {
      base.status = 'error';
      base.failureStage = 'pdf-index';
      base.error = err instanceof Error ? err.message : 'PDF indexing failed.';
    }
  }

  return base;
}

export const useDocumentStore = create<DocumentStoreState>((set, get) => ({
  byConv: {},
  activePdfDocId: null,
  isParsingFiles: false,
  attachmentError: null,

  clearAttachmentError: () => set({ attachmentError: null }),

  getDocsForConv: (convId) => {
    const key = convId || DRAFT_CONV_KEY;
    return get().byConv[key] ?? [];
  },

  loadConversationDocs: async (convId) => {
    if (!convId) {
      const drafts = get().byConv[DRAFT_CONV_KEY] ?? [];
      const firstPdf = drafts.find((d) => d.kind === 'pdf' && d.status === 'ready')?.id ?? null;
      set({ activePdfDocId: firstPdf });
      return;
    }

    const existing = get().byConv[convId];
    if (existing) {
      const firstPdf = existing.find((d) => d.kind === 'pdf' && d.status === 'ready')?.id ?? null;
      set({ activePdfDocId: firstPdf });
      return;
    }

    const recs = await getAttachedDocsForConversation(convId);
    const loaded = recs.map(fromRecord);
    const firstPdf = loaded.find((d) => d.kind === 'pdf' && d.status === 'ready')?.id ?? null;
    set((s) => ({
      byConv: { ...s.byConv, [convId]: loaded },
      activePdfDocId: firstPdf,
    }));
  },

  promoteDraftDocs: async (targetConvId) => {
    const drafts = get().byConv[DRAFT_CONV_KEY] ?? [];
    if (drafts.length === 0) return;

    const promoted = drafts.map((d) => ({ ...d, conversationId: targetConvId }));
    for (const item of promoted) {
      if (item.status === 'ready') {
        await upsertAttachedDoc(toRecord(item));
      }
    }

    set((s) => ({
      byConv: {
        ...s.byConv,
        [DRAFT_CONV_KEY]: [],
        [targetConvId]: [...(s.byConv[targetConvId] ?? []), ...promoted],
      },
    }));
  },

  pickAndAttach: async (convId, locale) => {
    const api = window.electronAPI?.docs;
    if (!api?.pickFiles) {
      set({
        attachmentError:
          locale === 'en'
            ? 'Document attachment service is unavailable.'
            : 'خدمة إرفاق الملفات غير متوفرة حالياً.',
      });
      return;
    }
    set({ isParsingFiles: true, attachmentError: null });
    try {
      const picked = await api.pickFiles(locale);
      if (!picked || picked.length === 0) return;

      const convKey = convId || DRAFT_CONV_KEY;
      const enriched: ActiveAttachment[] = [];
      for (const raw of picked) {
        try {
          const item = await enrichParsedAttachment(convKey, raw);
          enriched.push(item);
          if (convId && item.status === 'ready') {
            await upsertAttachedDoc(toRecord(item));
          }
        } catch (fileErr) {
          const msg = fileErr instanceof Error ? fileErr.message : 'Failed to process attachment.';
          enriched.push({
            ...raw,
            conversationId: convKey,
            status: 'error',
            failureStage: raw.failureStage ?? 'persistence',
            error: msg,
            updatedAt: Date.now(),
          });
        }
      }

      const failed = enriched.filter((d) => d.status !== 'ready');
      const newPdf = enriched.find((d) => d.kind === 'pdf' && d.status === 'ready')?.id;
      set((s) => ({
        byConv: {
          ...s.byConv,
          [convKey]: [...(s.byConv[convKey] ?? []), ...enriched],
        },
        activePdfDocId: newPdf ?? s.activePdfDocId,
        attachmentError:
          failed.length > 0
            ? failed
                .map(
                  (f) =>
                    `${f.fileName}${f.failureStage ? ` [${f.failureStage}]` : ''}: ${f.error ?? 'Failed'}`
                )
                .join(' · ')
            : null,
      }));
    } catch (err) {
      set({
        attachmentError:
          err instanceof Error
            ? err.message
            : locale === 'en'
              ? 'Failed to open or attach selected files.'
              : 'تعذر فتح أو إرفاق الملفات المحددة.',
      });
    } finally {
      set({ isParsingFiles: false });
    }
  },

  ingestFiles: async (convId, files, locale) => {
    if (!files || files.length === 0) return;
    const convKey = convId || DRAFT_CONV_KEY;
    const api = window.electronAPI?.docs;
    set({ isParsingFiles: true, attachmentError: null });

    try {
      const results: ActiveAttachment[] = [];
      for (const file of files.slice(0, 8)) {
        try {
          const spec = classifyFileCapability(file.name, file.type, file.size);
          if (spec.status !== 'supported') {
            results.push({
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              conversationId: convKey,
              fileName: file.name,
              mimeType: file.type || 'application/octet-stream',
              byteLength: file.size,
              kind: spec.kind,
              status: spec.status === 'too_large' ? 'error' : 'unsupported',
              failureStage: 'validation',
              error: locale === 'en' ? spec.reasonEn : spec.reasonAr,
              updatedAt: Date.now(),
            });
            continue;
          }

          const buf = await file.arrayBuffer();
          const dataBase64 = arrayBufferToBase64(buf);
          const parsed = api?.parseBuffer
            ? await api.parseBuffer({
                fileName: file.name,
                mimeType: file.type,
                dataBase64,
                locale,
              })
            : {
                id: `${Date.now()}`,
                fileName: file.name,
                mimeType: file.type || 'application/octet-stream',
                byteLength: file.size,
                kind: spec.kind,
                status: 'error' as const,
                failureStage: 'ipc' as const,
                error:
                  locale === 'en'
                    ? 'Docs parser IPC unavailable.'
                    : 'خدمة تحليل المستندات غير متوفرة.',
              };

          const item = await enrichParsedAttachment(convKey, parsed);
          if (item.status === 'error' && api?.parseBuffer) {
            retryAttachmentHandlers.set(item.id, () =>
              api.parseBuffer({
                fileName: file.name,
                mimeType: file.type,
                dataBase64,
                locale,
              })
            );
          }
          results.push(item);
          if (convId && item.status === 'ready') {
            await upsertAttachedDoc(toRecord(item));
          }
        } catch (fileErr) {
          const msg =
            fileErr instanceof Error
              ? fileErr.message
              : locale === 'en'
                ? 'Could not process dropped/pasted file.'
                : 'تعذرت معالجة الملف المضاف.';
          results.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            conversationId: convKey,
            fileName: file.name,
            mimeType: file.type || 'application/octet-stream',
            byteLength: file.size,
            kind: 'unsupported',
            status: 'error',
            failureStage: 'parser',
            error: msg,
            updatedAt: Date.now(),
          });
        }
      }

      if (files.length > 8) {
        results.push({
          id: `${Date.now()}-limit`,
          conversationId: convKey,
          fileName: `+${files.length - 8}`,
          mimeType: 'text/plain',
          byteLength: 0,
          kind: 'unsupported',
          status: 'unsupported',
          failureStage: 'validation',
          error:
            locale === 'en'
              ? 'Only up to 8 files can be attached per batch.'
              : 'الحد الأقصى هو 8 ملفات في الدفعة الواحدة.',
          updatedAt: Date.now(),
        });
      }

      const failed = results.filter((d) => d.status !== 'ready');
      const newPdf = results.find((d) => d.kind === 'pdf' && d.status === 'ready')?.id;
      set((s) => ({
        byConv: {
          ...s.byConv,
          [convKey]: [...(s.byConv[convKey] ?? []), ...results],
        },
        activePdfDocId: newPdf ?? s.activePdfDocId,
        attachmentError:
          failed.length > 0
            ? failed
                .map(
                  (f) =>
                    `${f.fileName}${f.failureStage ? ` [${f.failureStage}]` : ''}: ${f.error ?? 'Failed'}`
                )
                .join(' · ')
            : null,
      }));
    } catch (err) {
      set({
        attachmentError:
          err instanceof Error
            ? err.message
            : locale === 'en'
              ? 'Attachment ingestion failed unexpectedly.'
              : 'حدث خطأ غير متوقع أثناء إرفاق الملفات.',
      });
    } finally {
      set({ isParsingFiles: false });
    }
  },

  registerPickedPdf: async (convId, picked) => {
    const convKey = convId || DRAFT_CONV_KEY;
    const parsed: ParsedAttachmentResult = {
      id: `${picked.filePath}::${picked.byteLength}`,
      fileName: picked.fileName,
      mimeType: 'application/pdf',
      byteLength: picked.byteLength,
      kind: 'pdf',
      status: 'ready',
      dataBase64: picked.dataBase64,
    };

    const enriched = await enrichParsedAttachment(convKey, parsed);
    if (convId && enriched.status === 'ready') {
      await upsertAttachedDoc(toRecord(enriched));
    }

    set((s) => {
      const prev = (s.byConv[convKey] ?? []).filter((d) => d.id !== enriched.id);
      return {
        byConv: {
          ...s.byConv,
          [convKey]: [...prev, enriched],
        },
        activePdfDocId: enriched.id,
      };
    });

    return enriched;
  },

  applyPdfOcrText: async (convId, docId, pageNumber, ocrText) => {
    const convKey = convId || DRAFT_CONV_KEY;
    const list = get().byConv[convKey] ?? [];
    const target = list.find((d) => d.id === docId);
    if (!target || !target.pages) return;

    const updatedPages = target.pages.map((p) =>
      p.pageNumber === pageNumber ? { ...p, text: ocrText.trim() } : p
    );
    const { chunks, emptyTextPages } = chunkPdfPages(updatedPages);
    const ocrPages = Array.from(new Set([...(target.ocrPages ?? []), pageNumber])).sort((a, b) => a - b);

    const updated: ActiveAttachment = {
      ...target,
      pages: updatedPages,
      chunks,
      emptyTextPages,
      ocrPages,
      updatedAt: Date.now(),
    };

    if (convId) {
      await upsertAttachedDoc(toRecord(updated));
    }

    set((s) => ({
      byConv: {
        ...s.byConv,
        [convKey]: (s.byConv[convKey] ?? []).map((d) => (d.id === docId ? updated : d)),
      },
    }));
  },

  removeAttachment: async (convId, docId) => {
    const convKey = convId || DRAFT_CONV_KEY;
    retryAttachmentHandlers.delete(docId);
    if (convId) {
      await deleteAttachedDoc(docId);
    }

    set((s) => {
      const next = (s.byConv[convKey] ?? []).filter((d) => d.id !== docId);
      const nextPdf =
        s.activePdfDocId === docId
          ? next.find((d) => d.kind === 'pdf' && d.status === 'ready')?.id ?? null
          : s.activePdfDocId;
      return {
        byConv: { ...s.byConv, [convKey]: next },
        activePdfDocId: nextPdf,
      };
    });
  },

  retryAttachment: async (convId, docId, locale) => {
    const convKey = convId || DRAFT_CONV_KEY;
    const handler = retryAttachmentHandlers.get(docId);
    if (!handler) {
      await get().removeAttachment(convId, docId);
      await get().pickAndAttach(convId, locale);
      return;
    }

    set({ isParsingFiles: true, attachmentError: null });
    try {
      const parsed = await handler();
      const item = await enrichParsedAttachment(convKey, { ...parsed, id: docId });
      if (item.status === 'ready') {
        retryAttachmentHandlers.delete(docId);
        if (convId) {
          await upsertAttachedDoc(toRecord(item));
        }
      }
      set((s) => {
        const nextList = (s.byConv[convKey] ?? []).map((d) => (d.id === docId ? item : d));
        const failed = nextList.filter((d) => d.status !== 'ready');
        return {
          byConv: { ...s.byConv, [convKey]: nextList },
          activePdfDocId:
            item.kind === 'pdf' && item.status === 'ready' ? item.id : s.activePdfDocId,
          attachmentError:
            failed.length > 0
              ? failed
                  .map(
                    (f) =>
                      `${f.fileName}${f.failureStage ? ` [${f.failureStage}]` : ''}: ${f.error ?? 'Failed'}`
                  )
                  .join(' · ')
              : null,
        };
      });
    } catch (err) {
      set({
        attachmentError:
          err instanceof Error
            ? err.message
            : locale === 'en'
              ? 'Retry failed unexpectedly.'
              : 'تعذرت إعادة معالجة المرفق.',
      });
    } finally {
      set({ isParsingFiles: false });
    }
  },

  setActivePdfDocId: (docId) => set({ activePdfDocId: docId }),

  buildPromptContext: (convId, query) => {
    const convKey = convId || DRAFT_CONV_KEY;
    const docs = (get().byConv[convKey] ?? []).filter((d) => d.status === 'ready');
    if (docs.length === 0) {
      return { contextBlock: '', images: [], hasDocuments: false };
    }

    const sections: string[] = [];
    const images: MediaAttachmentInput[] = [];

    for (const doc of docs) {
      if (doc.kind === 'image' && doc.dataBase64) {
        images.push({
          mimeType: doc.mimeType,
          dataBase64: doc.dataBase64,
          name: doc.fileName,
        });
        sections.push(`[Attached Image: ${doc.fileName} (${doc.mimeType})]`);
        continue;
      }

      if (doc.kind === 'pdf') {
        const chunks = doc.chunks ?? [];
        const retrieved = retrieveRelevantPdfChunks(
          chunks,
          doc.emptyTextPages ?? [],
          query,
          { maxChunks: 6, maxTotalChars: 9000 }
        );
        const scannedNote =
          (doc.emptyTextPages?.length ?? 0) > 0
            ? `\n[Note: Pages without selectable text (possibly scanned images): ${doc.emptyTextPages!.join(', ')}. Offer Vision OCR inside the PDF Study viewer if the user asks about those pages.]`
            : '';

        if (retrieved.chunks.length > 0) {
          const formatted = retrieved.chunks
            .map((c) => `[Page ${c.pageNumber}] ${c.text}`)
            .join('\n\n');
          sections.push(
            `[Attached PDF: ${doc.fileName} (${doc.numPages ?? '?'} pages; retrieved pages ${retrieved.retrievedPages.join(', ')})]\n${formatted}${scannedNote}`
          );
        } else {
          sections.push(
            `[Attached PDF: ${doc.fileName} (${doc.numPages ?? '?'} pages) — NO extractable text layer detected (likely scanned image PDF); ask the user to run Vision OCR on specific pages if needed.]`
          );
        }
        continue;
      }

      if (doc.extractedText) {
        const excerpt =
          doc.extractedText.length > 10_000
            ? `${doc.extractedText.slice(0, 10_000)}\n[...excerpted...]`
            : doc.extractedText;
        sections.push(`[Attached ${doc.kind.toUpperCase()}: ${doc.fileName}]\n${excerpt}`);
      } else {
        sections.push(
          `[Attached ${doc.kind.toUpperCase()}: ${doc.fileName} — No readable text content extracted${doc.warning ? ` (${doc.warning})` : ''}]`
        );
      }
    }

    return {
      contextBlock: sections.join('\n\n---\n\n'),
      images,
      hasDocuments: sections.length > 0 && (docs.some((d) => d.kind !== 'image')),
    };
  },
}));
