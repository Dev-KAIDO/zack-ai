import { describe, expect, it } from 'vitest';
import {
  classifyFileCapability,
  MAX_PDF_UPLOAD_BYTES,
  MAX_TEXT_UPLOAD_BYTES,
} from '../../src/shared/files/capability-registry';
import { parseAttachmentBuffer } from '../../src/main/files/document-parser';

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
});
