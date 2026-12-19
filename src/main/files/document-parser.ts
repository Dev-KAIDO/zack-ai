/**
 * Main-Process Bounded Document Parser — Safe OOXML (DOCX/PPTX/XLSX),
 * UTF-8 text/code, PDF, and image buffer ingestion.
 *
 * Security safeguards:
 *  - Uses `zlib.inflateRawSync` directly on Central Directory entries with hard
 *    decompression bomb caps (max entries, max per-entry & total inflated bytes)
 *  - Rejects binary null-byte payloads masquerading as text
 *  - Strips XML tags & decodes standard XML entities cleanly without DTD/XXE evaluation
 *
 * @module main/files/document-parser
 */

import path from 'path';
import zlib from 'zlib';
import {
  classifyFileCapability,
  type FileAttachmentKind,
} from '../../shared/files/capability-registry';

const ZIP_EOCD_SIG = 0x06054b50;
const ZIP_CEN_SIG = 0x02014b50;
const ZIP_LOC_SIG = 0x04034b50;

const MAX_ZIP_ENTRIES = 250;
const MAX_ZIP_ENTRY_BYTES = 4 * 1024 * 1024;
const MAX_ZIP_TOTAL_BYTES = 12 * 1024 * 1024;
const MAX_EXTRACTED_TEXT_CHARS = 48_000;

import type { AttachmentFailureStage } from '../../shared/types';

export interface ParsedFileResult {
  id: string;
  fileName: string;
  mimeType: string;
  byteLength: number;
  kind: FileAttachmentKind;
  status: 'ready' | 'unsupported' | 'error';
  failureStage?: AttachmentFailureStage;
  extractedText?: string;
  truncated?: boolean;
  dataBase64?: string;
  itemCount?: number;
  warning?: string;
  error?: string;
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&amp;/g, '&');
}

function stripXmlToText(xml: string, blockTagsPattern: RegExp): string {
  const withBreaks = xml
    .replace(/<w:tab\b[^>]*\/>/gi, '\t')
    .replace(/<w:br\b[^>]*\/>/gi, '\n')
    .replace(/<\/w:p>\s*(?=<\/w:tc>)/gi, '')
    .replace(/<\/(?:w:tc|a:tc)>/gi, ' | ')
    .replace(blockTagsPattern, '\n');
  const plain = decodeXmlEntities(withBreaks.replace(/<[^>]+>/g, ''));
  return plain
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]{2,}/g, ' ').replace(/\|\s*$/, '').trim())
    .filter(Boolean)
    .join('\n');
}

/**
 * Safe zero-dependency ZIP entry reader enforcing strict uncompressed byte bounds.
 */
export function readZipXmlEntriesSafe(buffer: Buffer): Map<string, string> {
  if (buffer.length < 22) {
    throw new Error('الملف المضغوط غير صالح أو تالف.');
  }

  // Locate End of Central Directory (last 64KB tail scan)
  const minOffset = Math.max(0, buffer.length - 65557);
  let eocdOffset = -1;
  for (let pos = buffer.length - 22; pos >= minOffset; pos--) {
    if (buffer.readUInt32LE(pos) === ZIP_EOCD_SIG) {
      eocdOffset = pos;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('تعذر قراءة بنية ZIP الداخلية للمستند.');
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const centralDirSize = buffer.readUInt32LE(eocdOffset + 12);
  const centralDirOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (totalEntries > MAX_ZIP_ENTRIES) {
    throw new Error(`يتجاوز الملف الحد الأقصى لعدد العناصر الداخلية (${MAX_ZIP_ENTRIES}).`);
  }
  if (centralDirOffset + centralDirSize > eocdOffset) {
    throw new Error('بنية الفهرس المركزي لملف المستند غير صالحة.');
  }

  const out = new Map<string, string>();
  let totalInflated = 0;
  let corruptedEntries = 0;
  let ptr = centralDirOffset;

  for (let i = 0; i < totalEntries && ptr + 46 <= buffer.length; i++) {
    if (buffer.readUInt32LE(ptr) !== ZIP_CEN_SIG) break;

    const method = buffer.readUInt16LE(ptr + 10);
    const compressedSize = buffer.readUInt32LE(ptr + 20);
    const uncompressedSize = buffer.readUInt32LE(ptr + 24);
    const nameLen = buffer.readUInt16LE(ptr + 28);
    const extraLen = buffer.readUInt16LE(ptr + 30);
    const commentLen = buffer.readUInt16LE(ptr + 32);
    const localHeaderOffset = buffer.readUInt32LE(ptr + 42);

    const rawEntryName = buffer.toString('utf8', ptr + 46, ptr + 46 + nameLen);
    const normalizedName = rawEntryName.replace(/\\/g, '/').replace(/^\/+/, '');
    ptr += 46 + nameLen + extraLen + commentLen;

    // Only inflate XML files inside safe relative paths
    if (!normalizedName.toLowerCase().endsWith('.xml') || normalizedName.includes('..')) {
      continue;
    }
    if (uncompressedSize > MAX_ZIP_ENTRY_BYTES) {
      throw new Error(`عنصر داخلي يتجاوز الحد الأقصى المسموح (${normalizedName}).`);
    }
    if (localHeaderOffset + 30 > buffer.length || buffer.readUInt32LE(localHeaderOffset) !== ZIP_LOC_SIG) {
      corruptedEntries += 1;
      continue;
    }

    const locNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const locExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + locNameLen + locExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buffer.length) {
      corruptedEntries += 1;
      continue;
    }

    const slice = buffer.subarray(dataStart, dataEnd);
    let inflated: Buffer;
    if (method === 0) {
      inflated = slice;
    } else if (method === 8) {
      inflated = zlib.inflateRawSync(slice, { maxOutputLength: MAX_ZIP_ENTRY_BYTES });
    } else {
      continue;
    }

    totalInflated += inflated.byteLength;
    if (totalInflated > MAX_ZIP_TOTAL_BYTES) {
      throw new Error('حجم المحتوى المستخرج يتجاوز حد الأمان ضد الملفات المضغوطة.');
    }

    out.set(normalizedName.toLowerCase(), inflated.toString('utf8'));
  }

  if (out.size === 0 && corruptedEntries > 0) {
    throw new Error('ملف المستند المضغوط تالف أو رؤوسه الداخلية غير قابلة للقراءة.');
  }

  return out;
}

function extractDocxText(entries: Map<string, string>): { text: string; itemCount: number } {
  const docXml = entries.get('word/document.xml');
  if (!docXml) {
    throw new Error('لم يتم العثور على word/document.xml داخل ملف DOCX.');
  }
  const extraParts = Array.from(entries.entries())
    .filter(([k]) => /^word\/(?:header|footer)\d*\.xml$/i.test(k))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, xml]) => stripXmlToText(xml, /<\/(?:w:p|w:tr)>/gi))
    .filter(Boolean);

  const mainBody = stripXmlToText(docXml, /<\/(?:w:p|w:tr)>/gi);
  const combined = [...(mainBody ? [mainBody] : []), ...extraParts].join('\n\n').trim();
  return {
    text: combined,
    itemCount: Math.max(1, combined.split('\n').filter(Boolean).length),
  };
}

function extractPptxText(entries: Map<string, string>): { text: string; itemCount: number } {
  const slideKeys = Array.from(entries.keys())
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
    .sort((a, b) => {
      const na = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] ?? '0', 10);
      const nb = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] ?? '0', 10);
      return na - nb;
    });

  if (slideKeys.length === 0) {
    throw new Error('لم يتم العثور على شرائح نصية داخل ملف PPTX.');
  }

  const sections = slideKeys.map((key, idx) => {
    const slideNum = key.match(/slide(\d+)\.xml/i)?.[1] ?? String(idx + 1);
    const slideText = stripXmlToText(entries.get(key) ?? '', /<\/(?:a:p|p:txBody)>/gi);
    return slideText ? `[Slide ${slideNum}]\n${slideText}` : `[Slide ${slideNum}] (empty)`;
  });

  return {
    text: sections.join('\n\n'),
    itemCount: slideKeys.length,
  };
}

function extractXlsxText(entries: Map<string, string>): { text: string; itemCount: number } {
  const sharedStringsXml = entries.get('xl/sharedstrings.xml') ?? '';
  const sharedStrings: string[] = [];
  if (sharedStringsXml) {
    const siMatches = sharedStringsXml.match(/<si\b[^>]*>[\s\S]*?<\/si>/gi) ?? [];
    for (const si of siMatches) {
      const texts = Array.from(si.matchAll(/<t(?:\s+[^>]*)?>([\s\S]*?)<\/t>/gi)).map((m) =>
        decodeXmlEntities(m[1] ?? '')
      );
      sharedStrings.push(texts.join(''));
    }
  }

  const sheetKeys = Array.from(entries.keys())
    .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
    .sort((a, b) => {
      const na = parseInt(a.match(/sheet(\d+)\.xml/i)?.[1] ?? '0', 10);
      const nb = parseInt(b.match(/sheet(\d+)\.xml/i)?.[1] ?? '0', 10);
      return na - nb;
    });

  if (sheetKeys.length === 0) {
    throw new Error('لم يتم العثور على أوراق عمل صالحة داخل ملف XLSX.');
  }

  const outputSheets: string[] = [];
  for (const key of sheetKeys) {
    const sheetNum = key.match(/sheet(\d+)\.xml/i)?.[1] ?? '?';
    const xml = entries.get(key) ?? '';
    const rows = xml.match(/<row\b[^>]*>[\s\S]*?<\/row>/gi) ?? [];
    const lines: string[] = [];

    for (const row of rows.slice(0, 300)) {
      const cells = row.match(/<c\b[^>]*>[\s\S]*?<\/c>/gi) ?? [];
      const rowValues: string[] = [];
      for (const cell of cells) {
        const typeMatch = cell.match(/\bt="([^"]+)"/i);
        const cellType = typeMatch?.[1] ?? '';
        if (cellType === 'inlineStr') {
          const tMatch = cell.match(/<t(?:\s+[^>]*)?>([\s\S]*?)<\/t>/i);
          rowValues.push(decodeXmlEntities(tMatch?.[1] ?? ''));
          continue;
        }
        const vMatch = cell.match(/<v>([\s\S]*?)<\/v>/i);
        const rawVal = vMatch?.[1] ?? '';
        if (cellType === 's') {
          const idx = parseInt(rawVal, 10);
          rowValues.push(Number.isFinite(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : rawVal);
        } else {
          rowValues.push(decodeXmlEntities(rawVal));
        }
      }
      const line = rowValues.join(' | ').trim();
      if (line) lines.push(line);
    }

    outputSheets.push(
      `[Sheet ${sheetNum}]${lines.length ? '\n' + lines.join('\n') : ' (empty)'}`
    );
  }

  return {
    text: outputSheets.join('\n\n'),
    itemCount: sheetKeys.length,
  };
}

function capExtractedText(raw: string): { text: string; truncated: boolean } {
  const normalized = raw.trim();
  if (normalized.length <= MAX_EXTRACTED_TEXT_CHARS) {
    return { text: normalized, truncated: false };
  }
  return {
    text: `${normalized.slice(0, MAX_EXTRACTED_TEXT_CHARS)}\n\n[... truncated at ${MAX_EXTRACTED_TEXT_CHARS} chars ...]`,
    truncated: true,
  };
}

export function parseAttachmentBuffer(input: {
  id?: string;
  fileName: string;
  mimeType?: string;
  buffer: Buffer;
  locale?: 'ar' | 'en';
}): ParsedFileResult {
  const id = input.id?.trim() || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const cleanName = path.basename(input.fileName.trim() || 'attachment');
  const mime = input.mimeType?.trim() || 'application/octet-stream';
  const byteLength = input.buffer.byteLength;
  const spec = classifyFileCapability(cleanName, mime, byteLength);
  const isEn = input.locale === 'en';

  if (spec.status === 'too_large') {
    return {
      id,
      fileName: cleanName,
      mimeType: mime,
      byteLength,
      kind: spec.kind,
      status: 'error',
      failureStage: 'validation',
      error: isEn ? spec.reasonEn : spec.reasonAr,
    };
  }

  if (spec.status === 'unsupported') {
    return {
      id,
      fileName: cleanName,
      mimeType: mime,
      byteLength,
      kind: 'unsupported',
      status: 'unsupported',
      failureStage: 'validation',
      error: isEn ? spec.reasonEn : spec.reasonAr,
    };
  }

  try {
    if (spec.kind === 'pdf') {
      const magic = input.buffer.subarray(0, 16).toString('latin1');
      if (!magic.includes('%PDF-')) {
        return {
          id,
          fileName: cleanName,
          mimeType: 'application/pdf',
          byteLength,
          kind: 'pdf',
          status: 'error',
          failureStage: 'parser',
          error: isEn
            ? 'Invalid or corrupted PDF file header (missing %PDF- signature).'
            : 'ملف PDF تالف أو غير صالح (توقيع %PDF- مفقود).',
        };
      }
      return {
        id,
        fileName: cleanName,
        mimeType: 'application/pdf',
        byteLength,
        kind: 'pdf',
        status: 'ready',
        dataBase64: input.buffer.toString('base64'),
      };
    }

    if (spec.kind === 'image') {
      if (byteLength === 0) {
        return {
          id,
          fileName: cleanName,
          mimeType: mime,
          byteLength,
          kind: 'image',
          status: 'error',
          failureStage: 'parser',
          error: isEn ? 'Image file is empty (0 bytes).' : 'ملف الصورة فارغ (0 بايت).',
        };
      }
      const normalizedMime = /^image\/(png|jpe?g|webp)$/i.test(mime)
        ? mime.toLowerCase().replace('image/jpg', 'image/jpeg')
        : spec.ext === '.png'
          ? 'image/png'
          : spec.ext === '.webp'
            ? 'image/webp'
            : 'image/jpeg';

      return {
        id,
        fileName: cleanName,
        mimeType: normalizedMime,
        byteLength,
        kind: 'image',
        status: 'ready',
        dataBase64: input.buffer.toString('base64'),
      };
    }

    if (spec.kind === 'text') {
      const sample = input.buffer.subarray(0, Math.min(input.buffer.length, 4096));
      if (sample.includes(0)) {
        return {
          id,
          fileName: cleanName,
          mimeType: mime,
          byteLength,
          kind: 'unsupported',
          status: 'unsupported',
          failureStage: 'validation',
          error: isEn
            ? 'Binary null bytes detected; file cannot be parsed safely as UTF-8 text.'
            : 'يحتوي الملف على بيانات ثنائية غير نصية ولا يمكن قراءته كنص UTF-8.',
        };
      }
      const utf8Raw = input.buffer.toString('utf8').replace(/^\uFEFF/, '');
      const { text, truncated } = capExtractedText(utf8Raw);
      const lineCount = text ? text.split(/\r?\n/).length : 0;
      return {
        id,
        fileName: cleanName,
        mimeType: mime,
        byteLength,
        kind: 'text',
        status: 'ready',
        extractedText: text,
        truncated,
        itemCount: lineCount,
        warning: !text
          ? isEn
            ? 'The attached text file is empty.'
            : 'الملف النصي المرفق فارغ.'
          : truncated
            ? isEn
              ? 'Large text file excerpted to safe prompt limit.'
              : 'تم اختصار الملف النصي إلى الحد الآمن للمحادثة.'
            : undefined,
      };
    }

    // Office OOXML formats (.docx / .pptx / .xlsx)
    const xmlEntries = readZipXmlEntriesSafe(input.buffer);
    const extracted =
      spec.kind === 'docx'
        ? extractDocxText(xmlEntries)
        : spec.kind === 'pptx'
          ? extractPptxText(xmlEntries)
          : extractXlsxText(xmlEntries);

    const { text, truncated } = capExtractedText(extracted.text);
    return {
      id,
      fileName: cleanName,
      mimeType: mime,
      byteLength,
      kind: spec.kind,
      status: 'ready',
      extractedText: text,
      truncated,
      itemCount: extracted.itemCount,
      warning: !text
        ? isEn
          ? 'No readable text extracted from this document (it may contain only images or drawings).'
          : 'لم يُعثر على نص مقروء داخل هذا المستند (قد يحتوي على صور فقط).'
        : truncated
          ? isEn
            ? 'Large document excerpted to safe prompt limit.'
            : 'تم اختصار النص المستخرج إلى الحد الآمن للمحادثة.'
          : undefined,
    };
  } catch (err) {
    return {
      id,
      fileName: cleanName,
      mimeType: mime,
      byteLength,
      kind: spec.kind,
      status: 'error',
      failureStage: 'parser',
      error: err instanceof Error ? err.message : isEn ? 'Failed to parse document.' : 'تعذر تحليل الملف.',
    };
  }
}
