import { describe, expect, it } from 'vitest';
import {
  chunkPdfPages,
  retrieveRelevantPdfChunks,
  verifyPageCitations,
} from '../../src/shared/documents/pdf-retrieval';
import { extractMemoryCandidates } from '../../src/shared/memory/candidate-extractor';

describe('Document-Level PDF Chunk Retrieval, OCR Detection & Citation Verification', () => {
  it('retrieves relevant chunks across 50 pages beyond single-page 5k truncation (AUD-007)', () => {
    const pages = Array.from({ length: 50 }, (_, idx) => {
      const p = idx + 1;
      if (p === 42) {
        return {
          pageNumber: p,
          text: 'Olympus Mons on Mars is the tallest shield volcano in the Solar System, rising nearly 22 km.',
        };
      }
      return {
        pageNumber: p,
        text: `Filler boilerplate astronomy textbook paragraph for chapter section ${p}. `.repeat(12),
      };
    });

    const { chunks, emptyTextPages } = chunkPdfPages(pages);
    expect(emptyTextPages).toHaveLength(0);

    const retrieval = retrieveRelevantPdfChunks(chunks, emptyTextPages, 'Olympus Mons Mars volcano', {
      currentPage: 1,
      maxChunks: 4,
    });
    expect(retrieval.retrievedPages).toContain(42);
    expect(retrieval.chunks[0].pageNumber).toBe(42);
  });

  it('flags scanned / empty-text-layer pages cleanly (AUD-008)', () => {
    const pages = [
      { pageNumber: 1, text: 'Well formatted digital introduction text exceeding minimum threshold.' },
      { pageNumber: 2, text: '' },
      { pageNumber: 3, text: '   12  ' },
    ];
    const { emptyTextPages } = chunkPdfPages(pages);
    expect(emptyTextPages).toEqual([2, 3]);
  });

  it('verifies grounded page citations and flags out-of-range or ungrounded references (AUD-009)', () => {
    const pages = [
      { pageNumber: 1, text: 'Overview of planets.' },
      { pageNumber: 2, text: 'Jupiter is a gas giant with the Great Red Spot storm.' },
    ];
    const answer = 'As noted on [Page 2], the Great Red Spot is on Jupiter (see also [Page 999] and [Page 1]).';
    const verified = verifyPageCitations(answer, pages);

    const p2 = verified.find((v) => v.pageNumber === 2);
    const p999 = verified.find((v) => v.pageNumber === 999);
    const p1 = verified.find((v) => v.pageNumber === 1);

    expect(p2).toMatchObject({ inBounds: true, groundedInPageText: true });
    expect(p999).toMatchObject({ inBounds: false, groundedInPageText: false });
    expect(p1).toMatchObject({ inBounds: true, groundedInPageText: false });
  });
});

describe('Opt-In Post-Chat Memory Curation Candidate Extraction (AUD-015)', () => {
  it('extracts user-confirmable preference and project candidates cleanly while blocking secrets', () => {
    const hits = extractMemoryCandidates({
      userText:
        'I prefer concise Arabic explanations with examples. Also my project uses Electron 35 and Three.js.',
      conversationId: 'conv-1',
    });

    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits.some((h) => h.category === 'preferences' || h.category === 'project')).toBe(true);

    const leaked = extractMemoryCandidates({
      userText: 'I prefer using key AIzaSyD1234567890abcdefghij123456789 in production',
      conversationId: 'conv-1',
    });
    expect(leaked).toHaveLength(0);
  });
});
