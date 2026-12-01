/**
 * PDF Document-Level Chunking, Retrieval & Grounded Citation Verification
 *
 * Addresses AUD-007 (multi-page retrieval beyond single-page 5k truncation),
 * AUD-008 (empty/scanned text layer detection for explicit Vision OCR fallback),
 * and AUD-009 (grounding returned page citations against extracted PDF bounds).
 *
 * @module shared/documents/pdf-retrieval
 */

export interface PdfExtractedPage {
  pageNumber: number;
  text: string;
}

export interface PdfChunk {
  id: string;
  pageNumber: number;
  chunkIndex: number;
  text: string;
  tokens: string[];
}

export interface PdfRetrievalResult {
  chunks: PdfChunk[];
  retrievedPages: number[];
  totalChunks: number;
  emptyTextPages: number[];
}

export interface VerifiedPageCitation {
  pageNumber: number;
  rawLabel: string;
  inBounds: boolean;
  groundedInPageText: boolean;
}

const DEFAULT_CHUNK_CHARS = 1400;
const DEFAULT_CHUNK_OVERLAP = 200;
export const SCANNED_PAGE_MIN_CHARS = 25;

export function tokenizeBilingualText(text: string): string[] {
  const matches = text.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu);
  return matches ? Array.from(new Set(matches)) : [];
}

/**
 * Split extracted PDF pages into overlapping chunks preserving exact 1-based page numbers.
 */
export function chunkPdfPages(
  pages: PdfExtractedPage[],
  options?: { chunkChars?: number; overlapChars?: number }
): { chunks: PdfChunk[]; emptyTextPages: number[] } {
  const chunkChars = Math.max(300, options?.chunkChars ?? DEFAULT_CHUNK_CHARS);
  const overlapChars = Math.min(chunkChars - 100, Math.max(0, options?.overlapChars ?? DEFAULT_CHUNK_OVERLAP));

  const chunks: PdfChunk[] = [];
  const emptyTextPages: number[] = [];

  for (const page of pages) {
    const clean = page.text.replace(/\s+/g, ' ').trim();
    if (clean.length < SCANNED_PAGE_MIN_CHARS) {
      emptyTextPages.push(page.pageNumber);
    }
    if (!clean) continue;

    if (clean.length <= chunkChars) {
      chunks.push({
        id: `p${page.pageNumber}-c0`,
        pageNumber: page.pageNumber,
        chunkIndex: 0,
        text: clean,
        tokens: tokenizeBilingualText(clean),
      });
      continue;
    }

    let offset = 0;
    let chunkIndex = 0;
    while (offset < clean.length) {
      const end = Math.min(clean.length, offset + chunkChars);
      const slice = clean.slice(offset, end).trim();
      if (slice) {
        chunks.push({
          id: `p${page.pageNumber}-c${chunkIndex}`,
          pageNumber: page.pageNumber,
          chunkIndex,
          text: slice,
          tokens: tokenizeBilingualText(slice),
        });
        chunkIndex += 1;
      }
      if (end >= clean.length) break;
      offset = Math.max(offset + 1, end - overlapChars);
    }
  }

  return { chunks, emptyTextPages };
}

/**
 * Retrieve the most relevant chunks across the full document for a query.
 * Includes optional priority boost for the user's current viewing page.
 */
export function retrieveRelevantPdfChunks(
  allChunks: PdfChunk[],
  emptyTextPages: number[],
  query: string,
  options?: { currentPage?: number; maxChunks?: number; maxTotalChars?: number }
): PdfRetrievalResult {
  const maxChunks = options?.maxChunks ?? 8;
  const maxTotalChars = options?.maxTotalChars ?? 11_000;
  const currentPage = options?.currentPage;
  const queryTokens = tokenizeBilingualText(query);
  const normalizedQuery = query.trim().toLowerCase();

  // Compute IDF across chunks so rare terms carry higher signal
  const docFreq = new Map<string, number>();
  for (const chunk of allChunks) {
    for (const tok of chunk.tokens) {
      docFreq.set(tok, (docFreq.get(tok) ?? 0) + 1);
    }
  }
  const N = Math.max(1, allChunks.length);

  const scored = allChunks.map((chunk) => {
    let score = 0;
    const chunkTokenSet = new Set(chunk.tokens);
    const lowerText = chunk.text.toLowerCase();

    for (const qt of queryTokens) {
      if (chunkTokenSet.has(qt)) {
        const df = docFreq.get(qt) ?? 1;
        const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
        score += 1 + Math.max(0, idf);
      }
    }

    if (normalizedQuery.length >= 4 && lowerText.includes(normalizedQuery)) {
      score += 4.5;
    }

    // Small contextual nudge for the currently visible page when scores tie or query refers to "this page"
    if (currentPage && chunk.pageNumber === currentPage) {
      score += 0.35;
    }

    return { chunk, score };
  });

  scored.sort((a, b) => b.score - a.score || a.chunk.pageNumber - b.chunk.pageNumber);

  const selected: PdfChunk[] = [];
  let charBudget = 0;

  for (const entry of scored) {
    if (selected.length >= maxChunks) break;
    if (charBudget + entry.chunk.text.length > maxTotalChars && selected.length > 0) {
      continue;
    }
    selected.push(entry.chunk);
    charBudget += entry.chunk.text.length;
  }

  const retrievedPages = Array.from(new Set(selected.map((c) => c.pageNumber))).sort((a, b) => a - b);

  return {
    chunks: selected,
    retrievedPages,
    totalChunks: allChunks.length,
    emptyTextPages,
  };
}

/**
 * Extract page citations (`[Page 12]`, `[p. 12]`, `[ص 12]`, `صفحة 12`) from AI text
 * and verify each against actual page bounds and extracted page text overlap.
 */
export function verifyPageCitations(
  answerText: string,
  pages: PdfExtractedPage[]
): VerifiedPageCitation[] {
  const byPage = new Map<number, string>();
  for (const p of pages) {
    byPage.set(p.pageNumber, p.text);
  }
  const maxPage = pages.reduce((acc, p) => Math.max(acc, p.pageNumber), 0);

  const citationRe = /(?:\[\s*(?:page|p\.?|ص\.?|صفحة)\s*(\d+)\s*\]|\b(?:page|p\.?)\s*(\d+)\b|(?:ص|صفحة)\s*(\d+))/gi;
  const answerTokens = new Set(tokenizeBilingualText(answerText));
  const seen = new Map<number, VerifiedPageCitation>();

  for (const m of answerText.matchAll(citationRe)) {
    const rawNum = m[1] ?? m[2] ?? m[3];
    const pageNumber = Number(rawNum);
    if (!Number.isInteger(pageNumber) || pageNumber <= 0) continue;

    if (seen.has(pageNumber)) continue;

    const inBounds = pageNumber >= 1 && pageNumber <= maxPage;
    const extracted = inBounds ? byPage.get(pageNumber) ?? '' : '';
    const pageTokens = tokenizeBilingualText(extracted);
    const hasOverlap =
      inBounds &&
      extracted.trim().length > 0 &&
      (pageTokens.some((tok) => answerTokens.has(tok)) || answerTokens.size === 0);

    seen.set(pageNumber, {
      pageNumber,
      rawLabel: m[0],
      inBounds,
      groundedInPageText: hasOverlap,
    });
  }

  return Array.from(seen.values()).sort((a, b) => a.pageNumber - b.pageNumber);
}
