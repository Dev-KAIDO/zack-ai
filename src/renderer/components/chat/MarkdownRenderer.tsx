/**
 * XSS-Safe Markdown & Code Block Renderer for Chat Messages
 *
 * Parses headings, fenced code blocks (with working copy action and horizontal
 * overflow), GitHub-style tables, lists, blockquotes, links (strictly
 * allowlisted http/https/mailto protocols), inline code, bold, italic, and
 * strikethrough strictly via React virtual DOM nodes (never dangerouslySetInnerHTML).
 *
 * @module renderer/components/chat/MarkdownRenderer
 */

import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useTranslation } from 'react-i18next';

type MarkdownBlock =
  | { kind: 'code'; language: string; code: string }
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'quote'; lines: string[] }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'table'; headers: string[]; rows: string[][] }
  | { kind: 'hr' }
  | { kind: 'paragraph'; text: string };

const SAFE_URL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

function isSafeLinkHref(rawHref: string): boolean {
  try {
    const parsed = new URL(rawHref);
    return SAFE_URL_PROTOCOLS.has(parsed.protocol);
  } catch {
    return false;
  }
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('-')) return false;
  return /^\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?$/.test(trimmed);
}

export function parseMarkdownBlocks(raw: string): MarkdownBlock[] {
  const normalized = raw.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block (handles unclosed fences during live streaming cleanly)
    const fenceMatch = /^```([^\s`]*)/.exec(trimmed);
    if (fenceMatch) {
      const language = fenceMatch[1] || '';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && lines[i].trim().startsWith('```')) {
        i += 1;
      }
      blocks.push({ kind: 'code', language, code: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ kind: 'hr' });
      i += 1;
      continue;
    }

    // ATX heading (# through ######)
    const headingMatch = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (headingMatch) {
      blocks.push({
        kind: 'heading',
        level: headingMatch[1].length,
        text: headingMatch[2],
      });
      i += 1;
      continue;
    }

    // Markdown table (header + separator row)
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparatorLine(lines[i + 1])
    ) {
      const headers = splitTableRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      blocks.push({ kind: 'table', headers, rows });
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({ kind: 'quote', lines: quoteLines });
      continue;
    }

    // Ordered or unordered list
    const bulletMatch = /^([-*+])\s+(.*)$/.exec(trimmed);
    const orderedMatch = /^(\d+)[.)]\s+(.*)$/.exec(trimmed);
    if (bulletMatch || orderedMatch) {
      const ordered = Boolean(orderedMatch);
      const items: string[] = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        const match = ordered
          ? /^\d+[.)]\s+(.*)$/.exec(cur)
          : /^[-*+]\s+(.*)$/.exec(cur);
        if (!match) break;
        items.push(match[1]);
        i += 1;
      }
      blocks.push({ kind: 'list', ordered, items });
      continue;
    }

    // Paragraph accumulating until next block boundary
    const paraLines: string[] = [line];
    i += 1;
    while (i < lines.length) {
      const next = lines[i];
      const nt = next.trim();
      if (
        !nt ||
        nt.startsWith('```') ||
        /^#{1,6}\s+/.test(nt) ||
        nt.startsWith('>') ||
        /^([-*+]|\d+[.)])\s+/.test(nt) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(nt) ||
        (nt.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(next);
      i += 1;
    }
    blocks.push({ kind: 'paragraph', text: paraLines.join('\n') });
  }

  return blocks;
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const tokenRe =
    /(`[^`\n]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|~~[^~\n]+~~|\*[^*\n]+\*|\[[^\]\n]+\]\([^)\s]+\))/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let keyCounter = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `inl-${keyCounter++}`;
    if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code key={key} className="md-inline-code" dir="ltr">
          {token.slice(1, -1)}
        </code>
      );
    } else if (
      (token.startsWith('**') && token.endsWith('**')) ||
      (token.startsWith('__') && token.endsWith('__'))
    ) {
      parts.push(<strong key={key}>{renderInlineMarkdown(token.slice(2, -2))}</strong>);
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      parts.push(<del key={key}>{renderInlineMarkdown(token.slice(2, -2))}</del>);
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(<em key={key}>{renderInlineMarkdown(token.slice(1, -1))}</em>);
    } else if (token.startsWith('[')) {
      const linkMatch = /^\[([^\]\n]+)\]\(([^)\s]+)\)$/.exec(token);
      if (linkMatch && isSafeLinkHref(linkMatch[2])) {
        parts.push(
          <a
            key={key}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="md-link"
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        parts.push(token);
      }
    } else {
      parts.push(token);
    }

    lastIndex = tokenRe.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored if denied
    }
  };

  return (
    <div className="md-code-block" dir="ltr">
      <div className="md-code-header">
        <span className="md-code-lang">{language || 'text'}</span>
        <button
          type="button"
          className="md-code-copy-btn"
          onClick={() => void handleCopy()}
          aria-label={copied ? t('chat.copiedDone') : t('chat.copyCode')}
        >
          {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
          <span>{copied ? t('chat.copiedDone') : t('chat.copyCode')}</span>
        </button>
      </div>
      <pre className="md-code-pre">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export default function MarkdownRenderer({
  content,
  streaming = false,
}: {
  content: string;
  streaming?: boolean;
}) {
  const blocks = parseMarkdownBlocks(content);

  return (
    <div className="md-root">
      {blocks.map((block, idx) => {
        const isLast = idx === blocks.length - 1;
        switch (block.kind) {
          case 'code':
            return <CodeBlock key={idx} language={block.language} code={block.code} />;
          case 'hr':
            return <hr key={idx} className="md-hr" />;
          case 'heading': {
            const Tag = `h${Math.min(6, Math.max(1, block.level))}` as
              | 'h1'
              | 'h2'
              | 'h3'
              | 'h4'
              | 'h5'
              | 'h6';
            return (
              <Tag key={idx} className={`md-heading md-h${block.level}`} dir="auto">
                {renderInlineMarkdown(block.text)}
              </Tag>
            );
          }
          case 'quote':
            return (
              <blockquote key={idx} className="md-blockquote" dir="auto">
                {block.lines.map((line, lIdx) => (
                  <p key={lIdx}>{renderInlineMarkdown(line)}</p>
                ))}
              </blockquote>
            );
          case 'list': {
            const ListTag = block.ordered ? 'ol' : 'ul';
            return (
              <ListTag key={idx} className="md-list" dir="auto">
                {block.items.map((item, itIdx) => (
                  <li key={itIdx}>{renderInlineMarkdown(item)}</li>
                ))}
              </ListTag>
            );
          }
          case 'table':
            return (
              <div key={idx} className="md-table-scroll" dir="auto">
                <table className="md-table">
                  <thead>
                    <tr>
                      {block.headers.map((h, hIdx) => (
                        <th key={hIdx}>{renderInlineMarkdown(h)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, rIdx) => (
                      <tr key={rIdx}>
                        {block.headers.map((_, cIdx) => (
                          <td key={cIdx}>{renderInlineMarkdown(row[cIdx] ?? '')}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case 'paragraph':
          default:
            return (
              <p key={idx} className="md-paragraph" dir="auto">
                {block.text.split('\n').map((line, lIdx, arr) => (
                  <React.Fragment key={lIdx}>
                    {renderInlineMarkdown(line)}
                    {lIdx < arr.length - 1 && <br />}
                  </React.Fragment>
                ))}
                {streaming && isLast && (
                  <span className="streaming-cursor" aria-hidden="true" />
                )}
              </p>
            );
        }
      })}
      {streaming && blocks.length === 0 && (
        <span className="streaming-cursor" aria-hidden="true" />
      )}
    </div>
  );
}
