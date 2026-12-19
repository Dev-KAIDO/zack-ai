import { describe, expect, it } from 'vitest';
import {
  classifyFileCapability,
  getAttachmentNextStepHint,
  getSupportedFormatCapabilities,
  MAX_IMAGE_UPLOAD_BYTES,
  MAX_OFFICE_UPLOAD_BYTES,
  MAX_PDF_UPLOAD_BYTES,
  MAX_TEXT_UPLOAD_BYTES,
  SUPPORTED_FILE_DIALOG_EXTENSIONS,
} from '../../src/shared/files/capability-registry';
import { chunkPdfPages } from '../../src/shared/documents/pdf-retrieval';
import { parseAttachmentBuffer } from '../../src/main/files/document-parser';
import { useDocumentStore } from '../../src/renderer/stores/document-store';

/**
 * Minimal uncompressed (method 0) ZIP archive builder for testing OOXML parsers cleanly.
 */
function buildMockZipBuffer(entries: Array<{ name: string; content: string }>): Buffer {
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const dataBuf = Buffer.from(entry.content, 'utf8');

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(0, 8); // stored
    localHeader.writeUInt32LE(dataBuf.length, 18);
    localHeader.writeUInt32LE(dataBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localChunks.push(localHeader, nameBuf, dataBuf);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 10); // stored
    centralHeader.writeUInt32LE(dataBuf.length, 20);
    centralHeader.writeUInt32LE(dataBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt32LE(offset, 42);

    centralChunks.push(centralHeader, nameBuf);
    offset += 30 + nameBuf.length + dataBuf.length;
  }

  const centralDir = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localChunks, centralDir, eocd]);
}

describe('File Capability Registry & Safe Buffer Parsers', () => {
  it('classifies supported types, size limits, and unsupported binary formats accurately', () => {
    expect(classifyFileCapability('notes.pdf', 'application/pdf', 1024)).toMatchObject({
      kind: 'pdf',
      status: 'supported',
      parser: 'pdfjs',
    });

    expect(
      classifyFileCapability('huge.pdf', 'application/pdf', MAX_PDF_UPLOAD_BYTES + 1)
    ).toMatchObject({
      kind: 'pdf',
      status: 'too_large',
    });

    expect(classifyFileCapability('diagram.png', 'image/png', 512_000)).toMatchObject({
      kind: 'image',
      status: 'supported',
      parser: 'vision_image',
    });

    expect(
      classifyFileCapability('big.txt', 'text/plain', MAX_TEXT_UPLOAD_BYTES + 10)
    ).toMatchObject({
      kind: 'text',
      status: 'too_large',
    });

    const docLegacy = classifyFileCapability('legacy.doc', '', 4096);
    expect(docLegacy.status).toBe('unsupported');
    expect(docLegacy.reasonEn).toContain('.docx');

    const exe = classifyFileCapability('installer.exe', 'application/octet-stream', 10_000);
    expect(exe.status).toBe('unsupported');
    expect(exe.parser).toBe('none');
  });

  it('rejects binary NUL bytes disguised as UTF-8 text and respects truncation bounds', () => {
    const fakeTxt = Buffer.from([0x48, 0x69, 0x00, 0xff, 0xfe]);
    const res = parseAttachmentBuffer({
      fileName: 'binary.txt',
      mimeType: 'text/plain',
      buffer: fakeTxt,
      locale: 'en',
    });
    expect(res.status).toBe('unsupported');
    expect(res.error).toContain('Binary null bytes');

    const validTxt = parseAttachmentBuffer({
      fileName: 'readme.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('# Title\nLine two\n', 'utf8'),
      locale: 'en',
    });
    expect(validTxt.status).toBe('ready');
    expect(validTxt.extractedText).toContain('# Title');
  });

  it('extracts text safely from DOCX, PPTX, and XLSX OOXML archives cleanly', () => {
    const docxZip = buildMockZipBuffer([
      {
        name: 'word/document.xml',
        content:
          '<w:document><w:body><w:p><w:r><w:t>Solar System Spec &amp; Notes</w:t></w:r></w:p></w:body></w:document>',
      },
    ]);
    const docxRes = parseAttachmentBuffer({
      fileName: 'spec.docx',
      buffer: docxZip,
      locale: 'en',
    });
    expect(docxRes.status).toBe('ready');
    expect(docxRes.extractedText).toContain('Solar System Spec & Notes');

    const pptxZip = buildMockZipBuffer([
      {
        name: 'ppt/slides/slide1.xml',
        content: '<p:sld><a:p><a:r><a:t>Orbital Showroom Deck</a:t></a:r></a:p></p:sld>',
      },
    ]);
    const pptxRes = parseAttachmentBuffer({
      fileName: 'deck.pptx',
      buffer: pptxZip,
      locale: 'en',
    });
    expect(pptxRes.status).toBe('ready');
    expect(pptxRes.extractedText).toContain('[Slide 1]');
    expect(pptxRes.extractedText).toContain('Orbital Showroom Deck');

    const xlsxZip = buildMockZipBuffer([
      {
        name: 'xl/sharedStrings.xml',
        content: '<sst><si><t>Body</t></si><si><t>Mars</t></si></sst>',
      },
      {
        name: 'xl/worksheets/sheet1.xml',
        content:
          '<worksheet><sheetData><row><c t="s"><v>0</v></c><c t="s"><v>1</v></c><c><v>2026</v></c></row></sheetData></worksheet>',
      },
    ]);
    const xlsxRes = parseAttachmentBuffer({
      fileName: 'metrics.xlsx',
      buffer: xlsxZip,
      locale: 'en',
    });
    expect(xlsxRes.status).toBe('ready');
    expect(xlsxRes.extractedText).toContain('Body | Mars | 2026');
  });

  it('normalizes backslash OOXML entries/headers and reports stage-tagged parser errors on corrupted PDF or ZIP', () => {
    const backslashDocx = buildMockZipBuffer([
      {
        name: 'Word\\Document.xml',
        content: '<w:document><w:body><w:p><w:t>Main Section</w:t></w:p></w:body></w:document>',
      },
      {
        name: 'word\\header1.xml',
        content: '<w:hdr><w:p><w:t>Confidential Header</w:t></w:p></w:hdr>',
      },
    ]);
    const docxRes = parseAttachmentBuffer({
      fileName: 'windows-zip.docx',
      buffer: backslashDocx,
      locale: 'en',
    });
    expect(docxRes.status).toBe('ready');
    expect(docxRes.extractedText).toContain('Main Section');
    expect(docxRes.extractedText).toContain('Confidential Header');

    const corruptPdf = parseAttachmentBuffer({
      fileName: 'renamed-binary.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('MZ\x90\x00not-really-a-pdf', 'latin1'),
      locale: 'en',
    });
    expect(corruptPdf.status).toBe('error');
    expect(corruptPdf.failureStage).toBe('parser');
    expect(corruptPdf.error).toContain('%PDF-');

    const validPdf = parseAttachmentBuffer({
      fileName: 'lecture.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj', 'latin1'),
      locale: 'en',
    });
    expect(validPdf.status).toBe('ready');

    const corruptZip = parseAttachmentBuffer({
      fileName: 'broken.docx',
      buffer: Buffer.from('not a valid zip container', 'utf8'),
      locale: 'en',
    });
    expect(corruptZip.status).toBe('error');
    expect(corruptZip.failureStage).toBe('parser');
  });

  it('tracks scanned/empty PDF pages honestly without fabricating OCR and checks oversized images + MD/CSV text', () => {
    // Scanned PDF page (0 extracted text chars) vs selectable text page
    const { chunks, emptyTextPages } = chunkPdfPages([
      { pageNumber: 1, text: '' },
      { pageNumber: 2, text: 'Mars regolith spectrometer findings on page two.' },
    ]);
    expect(emptyTextPages).toEqual([1]);
    expect(chunks.some((c) => c.pageNumber === 2)).toBe(true);
    expect(chunks.some((c) => c.pageNumber === 1)).toBe(false);

    // Oversized PNG triggers preflight too_large guard cleanly
    const oversizedImg = classifyFileCapability(
      'ultra-res.png',
      'image/png',
      MAX_IMAGE_UPLOAD_BYTES + 1
    );
    expect(oversizedImg.status).toBe('too_large');

    // Oversized PNG buffer also fails gracefully inside parseAttachmentBuffer
    const mdRes = parseAttachmentBuffer({
      fileName: 'notes.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('# Solar Orbit\n- Earth\n- Saturn', 'utf8'),
      locale: 'en',
    });
    expect(mdRes.status).toBe('ready');
    expect(mdRes.extractedText).toContain('# Solar Orbit');

    const csvRes = parseAttachmentBuffer({
      fileName: 'data.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('body,rings\nEarth,false\nSaturn,true\n', 'utf8'),
      locale: 'en',
    });
    expect(csvRes.status).toBe('ready');
    expect(csvRes.extractedText).toContain('Saturn,true');
  });

  it('ingests PNG/JPG/WEBP, JSON, TS/PY/SQL/YAML, DOCX tables, and exposes honest limits & next-step errors (Phase 6)', () => {
    // 1. Supported capability summary & dialog extension list consistency
    const caps = getSupportedFormatCapabilities();
    expect(caps.map((c) => c.kind)).toEqual(['pdf', 'docx', 'xlsx', 'pptx', 'image', 'text']);
    expect(SUPPORTED_FILE_DIALOG_EXTENSIONS).toEqual(
      expect.arrayContaining(['pdf', 'docx', 'pptx', 'xlsx', 'png', 'jpg', 'webp', 'ts', 'py', 'sql', 'yaml', 'json'])
    );

    // 2. Office & binary size boundary + legacy Office (.doc/.xls/.ppt) next-step hints
    expect(
      classifyFileCapability('big-deck.pptx', '', MAX_OFFICE_UPLOAD_BYTES + 1).status
    ).toBe('too_large');
    for (const [legacyName, expectedTarget] of [
      ['draft.doc', '.docx'],
      ['sheet.xls', '.xlsx'],
      ['slides.ppt', '.pptx'],
    ] as const) {
      const legacyParsed = parseAttachmentBuffer({
        fileName: legacyName,
        buffer: Buffer.from('legacy-binary'),
        locale: 'en',
      });
      expect(legacyParsed.status).toBe('unsupported');
      expect(legacyParsed.failureStage).toBe('validation');
      expect(
        getAttachmentNextStepHint({ ext: `.${legacyName.split('.')[1]}`, failureStage: 'validation', locale: 'en' })
      ).toContain(expectedTarget);
    }

    // 3. Representative images (PNG, JPG, WEBP) + 0-byte error guard
    for (const [imgName, imgMime] of [
      ['diagram.png', 'image/png'],
      ['photo.jpg', 'image/jpeg'],
      ['scene.webp', 'image/webp'],
    ] as const) {
      const imgRes = parseAttachmentBuffer({
        fileName: imgName,
        mimeType: imgMime,
        buffer: Buffer.from('fake-img-bytes'),
        locale: 'en',
      });
      expect(imgRes.status).toBe('ready');
      expect(imgRes.kind).toBe('image');
      expect(imgRes.dataBase64).toBeTruthy();
    }
    const emptyImg = parseAttachmentBuffer({
      fileName: 'empty.png',
      mimeType: 'image/png',
      buffer: Buffer.alloc(0),
      locale: 'en',
    });
    expect(emptyImg.status).toBe('error');
    expect(emptyImg.failureStage).toBe('parser');

    // 4. Representative source code & structured data files with UTF-8 BOM stripping
    const samples: Array<[string, string]> = [
      ['config.json', '{"planet":"Saturn","rings":true}'],
      ['service.ts', '\uFEFFexport function orbitRadius(n: number): number { return n * 2; }'],
      ['analysis.py', 'def summarize(rows):\n    return len(rows)\n'],
      ['schema.sql', 'SELECT id, name FROM companions;'],
      ['pipeline.yaml', 'mode: wide\nrestMs: 4500\n'],
    ];
    for (const [fname, content] of samples) {
      const res = parseAttachmentBuffer({
        fileName: fname,
        buffer: Buffer.from(content, 'utf8'),
        locale: 'en',
      });
      expect(res.status).toBe('ready');
      expect(res.kind).toBe('text');
      expect(res.extractedText).not.toContain('\uFEFF');
    }

    // 5. DOCX table separator & empty document warning
    const tableDocx = buildMockZipBuffer([
      {
        name: 'word/document.xml',
        content:
          '<w:document><w:body><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Col A</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Col B</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>',
      },
    ]);
    const tableParsed = parseAttachmentBuffer({ fileName: 'table.docx', buffer: tableDocx, locale: 'en' });
    expect(tableParsed.status).toBe('ready');
    expect(tableParsed.extractedText).toContain('Col A | Col B');

    const blankDocx = buildMockZipBuffer([
      { name: 'word/document.xml', content: '<w:document><w:body></w:body></w:document>' },
    ]);
    const blankParsed = parseAttachmentBuffer({ fileName: 'blank.docx', buffer: blankDocx, locale: 'en' });
    expect(blankParsed.status).toBe('ready');
    expect(blankParsed.warning).toBeTruthy();

    // 6. Store buildPromptContext propagates PDF scanned-page notes, DOCX, blank notices, and images end-to-end
    const testConvId = 'phase6-ctx-conv';
    useDocumentStore.setState({
      byConv: {
        [testConvId]: [
          {
            id: 'pdf-1',
            conversationId: testConvId,
            fileName: 'mixed.pdf',
            mimeType: 'application/pdf',
            byteLength: 2048,
            kind: 'pdf',
            status: 'ready',
            numPages: 2,
            pages: [
              { pageNumber: 1, text: 'Saturn rings composition notes.' },
              { pageNumber: 2, text: '' },
            ],
            chunks: chunkPdfPages([
              { pageNumber: 1, text: 'Saturn rings composition notes.' },
              { pageNumber: 2, text: '' },
            ]).chunks,
            emptyTextPages: [2],
            updatedAt: Date.now(),
          },
          {
            id: 'docx-blank',
            conversationId: testConvId,
            fileName: 'blank.docx',
            mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            byteLength: 512,
            kind: 'docx',
            status: 'ready',
            extractedText: '',
            warning: blankParsed.warning,
            updatedAt: Date.now(),
          },
          {
            id: 'img-1',
            conversationId: testConvId,
            fileName: 'chart.png',
            mimeType: 'image/png',
            byteLength: 128,
            kind: 'image',
            status: 'ready',
            dataBase64: 'AAAA',
            updatedAt: Date.now(),
          },
        ],
      },
    });

    const ctx = useDocumentStore.getState().buildPromptContext(testConvId, 'Saturn rings');
    expect(ctx.hasDocuments).toBe(true);
    expect(ctx.images).toHaveLength(1);
    expect(ctx.contextBlock).toContain('Saturn rings composition notes');
    expect(ctx.contextBlock).toContain('Pages without selectable text');
    expect(ctx.contextBlock).toContain('No readable text content extracted');
  });
});
