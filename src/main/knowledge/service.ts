/**
 * Local Knowledge Index Service — Strictly separate from Personal Memory (§13.3).
 *
 * Indexes user-selected folders incrementally, excludes symlinks/build dirs,
 * cites exact file paths and line ranges, and purges index entries immediately
 * when a source is removed.
 *
 * @module main/knowledge/service
 */

import Store from 'electron-store';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { KnowledgeSearchHit, KnowledgeSource } from '../../shared/types';
import { tokenizeSearchText } from '../memory/service';
import { validateApprovedRootCandidate } from '../security/path-guard';
import type { PermissionPolicyService } from '../security/permission-policy';

const SUPPORTED_EXTS = new Set([
  '.txt',
  '.md',
  '.markdown',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.py',
  '.json',
  '.csv',
  '.html',
  '.css',
  '.sql',
  '.yaml',
  '.yml',
  '.xml',
]);
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'dist-electron', 'release', 'build', '.venv']);
const MAX_INDEX_FILE_BYTES = 256 * 1024;
const LINES_PER_CHUNK = 40;
const CHUNK_OVERLAP_LINES = 8;

interface KnowledgeChunk {
  id: string;
  sourceId: string;
  filePath: string;
  fileName: string;
  lineRange: string;
  text: string;
  mtimeMs: number;
}

export interface KnowledgeBackend {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
}

function createDefaultKnowledgeBackend(): KnowledgeBackend {
  const store = new Store<{ sources: KnowledgeSource[]; chunks: KnowledgeChunk[] }>({
    name: 'zack-knowledge',
    defaults: { sources: [], chunks: [] },
  });
  return {
    get: (k) => store.get(k),
    set: (k, v) => store.set(k, v),
  };
}

export class KnowledgeIndexService {
  private readonly backend: KnowledgeBackend;
  private readonly permissions?: PermissionPolicyService;

  constructor(deps?: { backend?: KnowledgeBackend; permissions?: PermissionPolicyService }) {
    this.backend = deps?.backend ?? createDefaultKnowledgeBackend();
    this.permissions = deps?.permissions;
  }

  listSources(): KnowledgeSource[] {
    const raw = this.backend.get('sources');
    return Array.isArray(raw) ? (raw as KnowledgeSource[]) : [];
  }

  private getChunks(): KnowledgeChunk[] {
    const raw = this.backend.get('chunks');
    return Array.isArray(raw) ? (raw as KnowledgeChunk[]) : [];
  }

  private save(sources: KnowledgeSource[], chunks: KnowledgeChunk[]): void {
    this.backend.set('sources', sources);
    this.backend.set('chunks', chunks);
  }

  addAndIndexSource(dirPath: string): KnowledgeSource {
    const canonical = validateApprovedRootCandidate(dirPath);
    const existing = this.listSources().find(
      (s) => s.path.toLowerCase() === canonical.toLowerCase()
    );
    if (existing) {
      return this.reindexSource(existing.id);
    }

    const source: KnowledgeSource = {
      id: crypto.randomUUID(),
      path: canonical,
      name: path.basename(canonical) || canonical,
      fileCount: 0,
      chunkCount: 0,
      lastIndexedAt: 0,
      excludedPatterns: Array.from(SKIP_DIRS),
    };

    const sources = [...this.listSources(), source];
    this.save(sources, this.getChunks());
    return this.reindexSource(source.id);
  }

  reindexSource(sourceId: string): KnowledgeSource {
    const sources = this.listSources();
    const idx = sources.findIndex((s) => s.id === sourceId);
    if (idx === -1) {
      throw new Error('مصدر المعرفة غير موجود.');
    }

    const source = sources[idx];
    const allChunks = this.getChunks();
    const existingForSource = allChunks.filter((c) => c.sourceId === sourceId);
    const otherChunks = allChunks.filter((c) => c.sourceId !== sourceId);

    const existingByFile = new Map<string, KnowledgeChunk[]>();
    for (const c of existingForSource) {
      const list = existingByFile.get(c.filePath) ?? [];
      list.push(c);
      existingByFile.set(c.filePath, list);
    }

    const collectedChunks: KnowledgeChunk[] = [];
    let fileCount = 0;

    const walk = (dir: string) => {
      if (!fs.existsSync(dir)) return;
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isSymbolicLink()) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (!SKIP_DIRS.has(entry.name)) {
            walk(full);
          }
          continue;
        }

        const ext = path.extname(entry.name).toLowerCase();
        if (!SUPPORTED_EXTS.has(ext)) continue;

        try {
          const st = fs.lstatSync(full);
          if (st.isSymbolicLink() || !st.isFile() || st.size > MAX_INDEX_FILE_BYTES) continue;
          fileCount++;

          const prevChunks = existingByFile.get(full);
          if (prevChunks && prevChunks.length > 0 && prevChunks[0].mtimeMs === st.mtimeMs) {
            // Incremental skip for unchanged files
            collectedChunks.push(...prevChunks);
            continue;
          }

          const rawBuf = fs.readFileSync(full);
          const sample = rawBuf.subarray(0, Math.min(rawBuf.length, 4096));
          if (sample.includes(0)) continue; // Skip binary files safely

          const content = rawBuf.toString('utf8');
          const lines = content.split(/\r?\n/);
          const seenHashes = new Set<string>();
          const step = lines.length > LINES_PER_CHUNK ? Math.max(1, LINES_PER_CHUNK - CHUNK_OVERLAP_LINES) : LINES_PER_CHUNK;

          for (let start = 0; start < lines.length; start += step) {
            const end = Math.min(lines.length, start + LINES_PER_CHUNK);
            const slice = lines.slice(start, end).join('\n').trim();
            if (slice) {
              const digest = crypto.createHash('sha1').update(`${full}:${slice}`).digest('hex');
              if (!seenHashes.has(digest)) {
                seenHashes.add(digest);
                collectedChunks.push({
                  id: crypto.randomUUID(),
                  sourceId,
                  filePath: full,
                  fileName: entry.name,
                  lineRange: `L${start + 1}-L${end}`,
                  text: slice,
                  mtimeMs: st.mtimeMs,
                });
              }
            }
            if (end >= lines.length) break;
          }
        } catch {
          // Skip unreadable files
        }
      }
    };

    walk(source.path);

    const updatedSource: KnowledgeSource = {
      ...source,
      fileCount,
      chunkCount: collectedChunks.length,
      lastIndexedAt: Date.now(),
    };

    const nextSources = sources.map((s, i) => (i === idx ? updatedSource : s));
    this.save(nextSources, [...otherChunks, ...collectedChunks]);

    this.permissions?.logAudit({
      category: 'tool',
      action: 'knowledge_reindexed',
      riskLevel: 'low',
      outcome: 'success',
      detail: `${updatedSource.name} (${fileCount} files, ${collectedChunks.length} chunks)`,
    });

    return updatedSource;
  }

  removeSource(sourceId: string): KnowledgeSource[] {
    const sources = this.listSources();
    const removed = sources.find((s) => s.id === sourceId);
    const nextSources = sources.filter((s) => s.id !== sourceId);
    const nextChunks = this.getChunks().filter((c) => c.sourceId !== sourceId);
    this.save(nextSources, nextChunks);

    if (removed) {
      this.permissions?.logAudit({
        category: 'permission',
        action: 'knowledge_source_removed',
        riskLevel: 'low',
        outcome: 'success',
        detail: `${removed.name} (index purged)`,
      });
    }
    return nextSources;
  }

  search(query: string, limit = 6, minScore = 0.25): KnowledgeSearchHit[] {
    const tokens = tokenizeSearchText(query);
    if (tokens.length === 0) return [];

    const normalizedQuery = query.trim().toLowerCase();
    const chunks = this.getChunks();
    if (chunks.length === 0) return [];

    // Compute document-frequency across chunks for BM25/IDF weighting
    const chunkTokenSets = chunks.map((c) => new Set(tokenizeSearchText(`${c.fileName} ${c.text}`)));
    const df = new Map<string, number>();
    for (const tok of tokens) {
      let count = 0;
      for (const s of chunkTokenSets) {
        if (s.has(tok)) count++;
      }
      df.set(tok, count);
    }

    const totalDocs = chunks.length;
    const scored = chunks
      .map((c, idx) => {
        const lowerBody = c.text.toLowerCase();
        const lowerName = c.fileName.toLowerCase();
        const tokSet = chunkTokenSets[idx];

        let rawScore = 0;
        let matchedTerms = 0;
        for (const t of tokens) {
          const docFreq = df.get(t) ?? 0;
          const idf = Math.log(1 + (totalDocs - docFreq + 0.5) / (docFreq + 0.5));
          if (tokSet.has(t)) {
            matchedTerms++;
            rawScore += 1 + idf;
          } else if (lowerBody.includes(t)) {
            matchedTerms++;
            rawScore += 0.65;
          }
          if (lowerName.includes(t)) {
            rawScore += 0.85;
          }
        }

        if (matchedTerms === 0) {
          return { chunk: c, score: 0 };
        }

        // Exact phrase bonus
        if (normalizedQuery.length >= 4 && lowerBody.includes(normalizedQuery)) {
          rawScore += 3.0;
        }

        const coverageBonus = matchedTerms / tokens.length;
        const score = Number((rawScore + coverageBonus).toFixed(3));
        return { chunk: c, score };
      })
      .filter((x) => x.score >= minScore)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);

    return scored.map(({ chunk, score }) => ({
      sourceId: chunk.sourceId,
      filePath: chunk.filePath,
      fileName: chunk.fileName,
      lineRange: chunk.lineRange,
      snippet: chunk.text.length > 260 ? `${chunk.text.slice(0, 260)}...` : chunk.text,
      score,
    }));
  }
}
