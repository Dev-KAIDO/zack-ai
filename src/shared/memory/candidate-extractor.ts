/**
 * Opt-In Memory Candidate Extractor — Extracts user-confirmable facts
 * from normal chat turns without ever silently saving secrets or unapproved notes (AUD-015).
 *
 * @module shared/memory/candidate-extractor
 */

import type { MemoryCategory } from '../types';

export interface MemoryCandidateSuggestion {
  id: string;
  category: MemoryCategory;
  title: string;
  content: string;
  conversationId: string;
}

const SECRET_RE: RegExp[] = [
  /AIza[0-9A-Za-z_-]{20,}/,
  /\bsk-[A-Za-z0-9_-]{16,}\b/,
  /\bgh[po]_[A-Za-z0-9]{20,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /(password|passcode|secret_key|api_key|access_token)\s*[:=]\s*\S+/i,
  /\bBearer\s+[A-Za-z0-9._-]{16,}\b/i,
];

const PREFERENCE_PATTERNS: RegExp[] = [
  /\b(?:i\s+prefer|always\s+respond|please\s+use|i\s+like\s+my\s+answers|my\s+preferred\s+(?:language|style|format))\b[^.!?\n]{4,140}/i,
  /(?:أفضل\s+أن|يفضل\s+أن|أحب\s+أن\s+تكون\s+الردود|تحدث\s+معي\s+بـ|اشرح\s+لي\s+دائماً)[^.!؟\n]{4,140}/u,
];

const PROJECT_PATTERNS: RegExp[] = [
  /\b(?:my\s+project\s+uses|we\s+are\s+building|our\s+stack\s+is|i'?m\s+working\s+on|in\s+this\s+repo\s+we\s+use)\b[^.!?\n]{4,160}/i,
  /(?:مشروعي\s+(?:يعتمد|يستخدم|مبني)|نعمل\s+على\s+تطبيق|مكدس\s+التقنيات|أعمل\s+على\s+مشروع)[^.!؟\n]{4,160}/u,
];

function containsSecret(text: string): boolean {
  return SECRET_RE.some((re) => re.test(text));
}

export function extractMemoryCandidates(params: {
  userText: string;
  conversationId: string;
  existingContents?: string[];
}): MemoryCandidateSuggestion[] {
  const clean = params.userText.replace(/\s+/g, ' ').trim();
  if (clean.length < 12 || containsSecret(clean)) {
    return [];
  }

  const existingNormalized = new Set(
    (params.existingContents ?? []).map((x) => x.toLowerCase().trim())
  );

  const candidates: MemoryCandidateSuggestion[] = [];
  const tryMatch = (patterns: RegExp[], category: MemoryCategory, titlePrefix: string) => {
    for (const pat of patterns) {
      const m = clean.match(pat);
      if (!m) continue;
      const snippet = m[0].trim();
      if (snippet.length < 10 || containsSecret(snippet)) continue;
      if (existingNormalized.has(snippet.toLowerCase())) continue;

      const title =
        snippet.length > 44 ? `${titlePrefix}: ${snippet.slice(0, 44)}...` : `${titlePrefix}: ${snippet}`;

      if (!candidates.some((c) => c.content.toLowerCase() === snippet.toLowerCase())) {
        candidates.push({
          id: `mem-cand-${Date.now()}-${candidates.length}`,
          category,
          title,
          content: snippet,
          conversationId: params.conversationId,
        });
      }
    }
  };

  tryMatch(PREFERENCE_PATTERNS, 'preferences', 'Preference');
  tryMatch(PROJECT_PATTERNS, 'project', 'Project');

  return candidates.slice(0, 2);
}
