/**
 * Shared streaming & secret-redaction helpers for HTTP-based AI adapters.
 *
 * Keeps SSE / NDJSON stream parsing and API-key redaction unified across
 * OpenAI-compatible, Anthropic, and Ollama adapters.
 *
 * @module main/providers/adapters/sse-utils
 */

import type { ChatMessage } from '../../../shared/types';

export function redactProviderSecrets(raw: string): string {
  return raw
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]')
    .replace(/\bsk-(ant-)?[A-Za-z0-9_-]{16,}\b/g, '[REDACTED_KEY]')
    .replace(/\bBearer\s+[A-Za-z0-9._-]{12,}\b/gi, 'Bearer [REDACTED_KEY]');
}

export function formatHttpProviderError(providerLabel: string, err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const redacted = redactProviderSecrets(raw);

  if (/\b(401|403)\b|invalid[_\s-]?api[_\s-]?key|unauthorized/i.test(redacted)) {
    return `مفتاح API لمزود ${providerLabel} غير صالح أو مرفوض. تحقق من المفتاح في الإعدادات.`;
  }
  if (/\b429\b|rate[_\s-]?limit|quota|overloaded/i.test(redacted)) {
    return `تم تجاوز حد الاستخدام (Rate Limit) لمزود ${providerLabel}. سيحاول النظام مساراً بديلاً إن أمكن.`;
  }
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|fetch failed|network/i.test(redacted)) {
    return `تعذر الاتصال بمزود ${providerLabel}. تأكد من الاتصال أو تشغيل الخدمة.`;
  }
  if (/AbortError|aborted|timeout/i.test(redacted)) {
    return 'تم إلغاء الطلب أو انتهت مهلة الاتصال.';
  }
  return `خطأ من ${providerLabel}: ${redacted}`;
}

/**
 * Normalize system prompt and conversation turns into plain `{ role, content }` pairs.
 */
export function buildLinearConversation(
  messages: ChatMessage[],
  overrideSystemPrompt?: string
): { systemPrompt: string; turns: Array<{ role: 'user' | 'assistant'; content: string }> } {
  const systemParts: string[] = [];
  if (overrideSystemPrompt?.trim()) {
    systemParts.push(overrideSystemPrompt.trim());
  }

  const turns: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  for (const m of messages) {
    const text = m.content.trim();
    if (!text) continue;
    if (m.role === 'system') {
      systemParts.push(text);
    } else {
      turns.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content: text });
    }
  }

  return {
    systemPrompt: systemParts.join('\n\n'),
    turns,
  };
}

/**
 * Iterate non-empty lines from an HTTP `Response.body` stream with clean cancellation.
 */
export async function* iterateResponseLines(
  body: ReadableStream<Uint8Array>,
  signal?: AbortSignal
): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    while (true) {
      if (signal?.aborted) break;
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let newlineIdx = buffer.indexOf('\n');
      while (newlineIdx !== -1) {
        const line = buffer.slice(0, newlineIdx).trim();
        buffer = buffer.slice(newlineIdx + 1);
        if (line) yield line;
        newlineIdx = buffer.indexOf('\n');
      }
    }

    const tail = buffer.trim();
    if (tail && !signal?.aborted) {
      yield tail;
    }
  } finally {
    reader.releaseLock();
  }
}

export function validateHttpEndpointUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('يُسمح فقط بعناوين http أو https لنقطة النهاية.');
  }
  return parsed.toString().replace(/\/+$/, '');
}
