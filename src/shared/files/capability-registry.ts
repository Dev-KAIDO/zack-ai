/**
 * File Capability Registry — Honest, bounded classification of user-attached files.
 *
 * Explicitly identifies supported parsers vs size limits vs unsupported binary formats
 * so Zack AI never claims to inspect or understand unreadable files (§5).
 *
 * @module shared/files/capability-registry
 */

export type FileParserKind = 'pdfjs' | 'vision_image' | 'utf8_text' | 'ooxml_zip' | 'none';
export type FileAttachmentKind = 'pdf' | 'image' | 'text' | 'docx' | 'pptx' | 'xlsx' | 'unsupported';
export type FileCapabilityStatus = 'supported' | 'too_large' | 'unsupported';

export interface FileCapabilitySpec {
  ext: string;
  kind: FileAttachmentKind;
  parser: FileParserKind;
  status: FileCapabilityStatus;
  maxBytes: number;
  maxBytesLabel: string;
  reasonEn: string;
  reasonAr: string;
}

export const MB = 1024 * 1024;

export const MAX_PDF_UPLOAD_BYTES = 50 * MB;
export const MAX_IMAGE_UPLOAD_BYTES = 10 * MB;
export const MAX_OFFICE_UPLOAD_BYTES = 15 * MB;
export const MAX_TEXT_UPLOAD_BYTES = 2 * MB;

const TEXT_EXTENSIONS = new Set([
  '.txt',
  '.md',
  '.markdown',
  '.csv',
  '.tsv',
  '.json',
  '.jsonl',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.py',
  '.html',
  '.htm',
  '.css',
  '.scss',
  '.sql',
  '.yaml',
  '.yml',
  '.xml',
  '.log',
  '.ini',
  '.toml',
  '.rs',
  '.go',
  '.java',
  '.cs',
  '.c',
  '.cpp',
  '.h',
]);

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);

const LEGACY_BINARY_OFFICE_EXPLAINED: Record<string, { en: string; ar: string }> = {
  '.doc': {
    en: 'Legacy binary Word (.doc) files are not supported. Save or export as .docx or .pdf.',
    ar: 'ملفات Word الثنائية القديمة (.doc) غير مدعومة؛ احفظ الملف بصيغة .docx أو .pdf.',
  },
  '.xls': {
    en: 'Legacy binary Excel (.xls) files are not supported. Export as .xlsx or .csv.',
    ar: 'ملفات Excel القديمة (.xls) غير مدعومة؛ صدّر الملف بصيغة .xlsx أو .csv.',
  },
  '.ppt': {
    en: 'Legacy binary PowerPoint (.ppt) files are not supported. Save as .pptx or .pdf.',
    ar: 'ملفات PowerPoint القديمة (.ppt) غير مدعومة؛ احفظ الملف بصيغة .pptx أو .pdf.',
  },
};

export function extractFileExtension(fileName: string): string {
  const clean = fileName.trim();
  const lastDot = clean.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === clean.length - 1) return '';
  return clean.slice(lastDot).toLowerCase();
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${Math.max(0, Math.round(bytes))} B`;
  if (bytes < MB) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / MB).toFixed(1)} MB`;
}

export function classifyFileCapability(
  fileName: string,
  mimeType = '',
  byteSize?: number
): FileCapabilitySpec {
  const ext = extractFileExtension(fileName);
  const mime = mimeType.trim().toLowerCase();

  const checkLimit = (
    spec: Omit<FileCapabilitySpec, 'status' | 'ext'>
  ): FileCapabilitySpec => {
    if (typeof byteSize === 'number' && byteSize > spec.maxBytes) {
      return {
        ext,
        ...spec,
        status: 'too_large',
        reasonEn: `File size (${formatByteSize(byteSize)}) exceeds the ${spec.maxBytesLabel} safety limit for ${spec.kind.toUpperCase()} attachments.`,
        reasonAr: `حجم الملف (${formatByteSize(byteSize)}) يتجاوز الحد الأقصى الآمن (${spec.maxBytesLabel}) لهذا النوع.`,
      };
    }
    return {
      ext,
      ...spec,
      status: 'supported',
    };
  };

  if (ext === '.pdf' || mime === 'application/pdf') {
    return checkLimit({
      kind: 'pdf',
      parser: 'pdfjs',
      maxBytes: MAX_PDF_UPLOAD_BYTES,
      maxBytesLabel: '50 MB',
      reasonEn: 'Multi-page PDF extraction, contextual viewer, study actions, and optional Vision OCR for scanned pages.',
      reasonAr: 'استخراج نصوص متعدد الصفحات وعارض PDF تفاعلي ومزايا المذاكرة مع OCR بالرؤية للصفحات الممسوحة.',
    });
  }

  if (IMAGE_EXTENSIONS.has(ext) || /^image\/(png|jpe?g|webp)$/.test(mime)) {
    return checkLimit({
      kind: 'image',
      parser: 'vision_image',
      maxBytes: MAX_IMAGE_UPLOAD_BYTES,
      maxBytesLabel: '10 MB',
      reasonEn: 'Image attachment routed to a vision-capable model with explicit consent.',
      reasonAr: 'مرفق صورة يُمرّر عبر نموذج داعم للرؤية بموافقة صريحة.',
    });
  }

  if (
    ext === '.docx' ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return checkLimit({
      kind: 'docx',
      parser: 'ooxml_zip',
      maxBytes: MAX_OFFICE_UPLOAD_BYTES,
      maxBytesLabel: '15 MB',
      reasonEn: 'Safe XML text extraction from Word (.docx) document paragraphs.',
      reasonAr: 'استخراج آمن لنصوص فقرات مستند Word (.docx).',
    });
  }

  if (
    ext === '.pptx' ||
    mime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ) {
    return checkLimit({
      kind: 'pptx',
      parser: 'ooxml_zip',
      maxBytes: MAX_OFFICE_UPLOAD_BYTES,
      maxBytesLabel: '15 MB',
      reasonEn: 'Safe per-slide XML text extraction from PowerPoint (.pptx).',
      reasonAr: 'استخراج آمن لنصوص الشرائح من عرض PowerPoint (.pptx).',
    });
  }

  if (
    ext === '.xlsx' ||
    mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ) {
    return checkLimit({
      kind: 'xlsx',
      parser: 'ooxml_zip',
      maxBytes: MAX_OFFICE_UPLOAD_BYTES,
      maxBytesLabel: '15 MB',
      reasonEn: 'Safe worksheet XML table/cell extraction from Excel (.xlsx).',
      reasonAr: 'استخراج آمن لبيانات الجداول والخلايا من ملف Excel (.xlsx).',
    });
  }

  if (TEXT_EXTENSIONS.has(ext) || (mime.startsWith('text/') && !ext)) {
    return checkLimit({
      kind: 'text',
      parser: 'utf8_text',
      maxBytes: MAX_TEXT_UPLOAD_BYTES,
      maxBytesLabel: '2 MB',
      reasonEn: 'Direct UTF-8 text and source-code inspection.',
      reasonAr: 'قراءة مباشرة للنصوص والملفات البرمجية (UTF-8).',
    });
  }

  if (ext && LEGACY_BINARY_OFFICE_EXPLAINED[ext]) {
    const legacy = LEGACY_BINARY_OFFICE_EXPLAINED[ext];
    return {
      ext,
      kind: 'unsupported',
      parser: 'none',
      status: 'unsupported',
      maxBytes: 0,
      maxBytesLabel: '0 MB',
      reasonEn: legacy.en,
      reasonAr: legacy.ar,
    };
  }

  return {
    ext,
    kind: 'unsupported',
    parser: 'none',
    status: 'unsupported',
    maxBytes: 0,
    maxBytesLabel: '0 MB',
    reasonEn: `Unsupported file type "${ext || mime || 'unknown'}". Supported: PDF, PNG/JPG/WEBP images, DOCX/PPTX/XLSX, and UTF-8 text/code files.`,
    reasonAr: `الصيغة "${ext || mime || 'غير معروفة'}" غير مدعومة حالياً. الصيغ المدعومة: PDF، صور PNG/JPG/WEBP، مستندات DOCX/PPTX/XLSX، والملفات النصية والبرمجية.`,
  };
}
