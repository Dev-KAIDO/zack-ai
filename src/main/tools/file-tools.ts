/**
 * Safe File Tools — Scoped to user-approved root directories with
 * canonical path guards, preview, verification, and rollback journaling.
 *
 * @module main/tools/file-tools
 */

import fs from 'fs';
import path from 'path';
import { PathSecurityError, resolveSafeApprovedPath } from '../security/path-guard';
import { MAX_BACKUP_BYTES } from './rollback-journal';
import type { AgentTool, ToolExecutionResult, ToolPreview } from './types';

const MAX_READ_BYTES = 256 * 1024;
const MAX_SEARCH_RESULTS = 50;
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'dist-electron', 'release']);

function requireStringArg(args: Record<string, unknown>, key: string): string {
  const val = args[key];
  if (typeof val !== 'string' || !val.trim()) {
    throw new Error(`المعامل المطلوب "${key}" مفقود أو غير صالح.`);
  }
  return val.trim();
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new Error('تم إلغاء العملية.');
  }
}

function readBackupIfEligible(filePath: string): Buffer | null {
  try {
    const st = fs.lstatSync(filePath);
    if (!st.isFile() || st.isSymbolicLink()) return null;
    if (st.size > MAX_BACKUP_BYTES) return null;
    return fs.readFileSync(filePath);
  } catch {
    return null;
  }
}

export const listDirectoryTool: AgentTool = {
  name: 'list_directory',
  description: 'List files and subdirectories inside an approved directory.',
  riskLevel: 'low',
  parametersDescription: '{ "path": "<absolute path inside an approved root>" }',

  async preview(args, ctx): Promise<ToolPreview> {
    const target = requireStringArg(args, 'path');
    const safe = resolveSafeApprovedPath(target, ctx.permissions.getApprovedRootPaths());
    return {
      summary: `استعراض محتويات المجلد: ${safe.canonicalPath}`,
      previewText: `Directory: ${safe.canonicalPath}`,
      riskLevel: 'low',
    };
  },

  async execute(args, ctx): Promise<ToolExecutionResult> {
    throwIfAborted(ctx.signal);
    const target = requireStringArg(args, 'path');
    const safe = resolveSafeApprovedPath(target, ctx.permissions.getApprovedRootPaths());

    if (!fs.existsSync(safe.canonicalPath) || !fs.statSync(safe.canonicalPath).isDirectory()) {
      return { ok: false, output: '', verified: false, error: 'المجلد غير موجود.' };
    }

    const entries = fs.readdirSync(safe.canonicalPath, { withFileTypes: true }).map((entry) => ({
      name: entry.name,
      type: entry.isSymbolicLink() ? 'symlink' : entry.isDirectory() ? 'dir' : 'file',
    }));

    return {
      ok: true,
      output: JSON.stringify({ path: safe.canonicalPath, count: entries.length, entries }, null, 2),
      verified: true,
    };
  },
};

export const readFileTool: AgentTool = {
  name: 'read_file',
  description: 'Read text contents of a file inside an approved directory.',
  riskLevel: 'low',
  parametersDescription: '{ "path": "<absolute file path inside an approved root>" }',

  async preview(args, ctx): Promise<ToolPreview> {
    const target = requireStringArg(args, 'path');
    const safe = resolveSafeApprovedPath(target, ctx.permissions.getApprovedRootPaths());
    return {
      summary: `قراءة الملف: ${safe.canonicalPath}`,
      previewText: `Read: ${safe.canonicalPath}`,
      riskLevel: 'low',
    };
  },

  async execute(args, ctx): Promise<ToolExecutionResult> {
    throwIfAborted(ctx.signal);
    const target = requireStringArg(args, 'path');
    const safe = resolveSafeApprovedPath(target, ctx.permissions.getApprovedRootPaths());

    if (!fs.existsSync(safe.canonicalPath)) {
      return { ok: false, output: '', verified: false, error: 'الملف غير موجود.' };
    }
    const stat = fs.lstatSync(safe.canonicalPath);
    if (stat.isSymbolicLink() || !stat.isFile()) {
      return { ok: false, output: '', verified: false, error: 'الهدف ليس ملفاً عادياً صالحاً للقراءة.' };
    }

    const buf = fs.readFileSync(safe.canonicalPath);
    const truncated = buf.byteLength > MAX_READ_BYTES;
    const text = (truncated ? buf.subarray(0, MAX_READ_BYTES) : buf).toString('utf8');

    return {
      ok: true,
      output: truncated ? `${text}\n\n[... تم اقتطاع الملف عند 256 KB ...]` : text,
      verified: true,
    };
  },
};

export const searchFilesTool: AgentTool = {
  name: 'search_files',
  description: 'Search file names or text content recursively inside an approved directory.',
  riskLevel: 'low',
  parametersDescription: '{ "path": "<approved directory>", "query": "<filename or text>", "searchContent"?: boolean }',

  async preview(args, ctx): Promise<ToolPreview> {
    const target = requireStringArg(args, 'path');
    const query = requireStringArg(args, 'query');
    const safe = resolveSafeApprovedPath(target, ctx.permissions.getApprovedRootPaths());
    return {
      summary: `البحث عن "${query}" داخل ${safe.canonicalPath}`,
      previewText: `Search "${query}" in ${safe.canonicalPath}`,
      riskLevel: 'low',
    };
  },

  async execute(args, ctx): Promise<ToolExecutionResult> {
    throwIfAborted(ctx.signal);
    const target = requireStringArg(args, 'path');
    const query = requireStringArg(args, 'query').toLowerCase();
    const searchContent = Boolean(args['searchContent']);
    const roots = ctx.permissions.getApprovedRootPaths();
    const safe = resolveSafeApprovedPath(target, roots);

    if (!fs.existsSync(safe.canonicalPath) || !fs.statSync(safe.canonicalPath).isDirectory()) {
      return { ok: false, output: '', verified: false, error: 'مسار البحث ليس مجلداً.' };
    }

    const matches: Array<{ path: string; matchType: 'name' | 'content' }> = [];

    const walk = (dir: string) => {
      throwIfAborted(ctx.signal);
      if (matches.length >= MAX_SEARCH_RESULTS) return;

      const items = fs.readdirSync(dir, { withFileTypes: true });
      for (const item of items) {
        if (matches.length >= MAX_SEARCH_RESULTS) break;
        if (item.isSymbolicLink()) continue;

        const full = path.join(dir, item.name);
        if (item.isDirectory()) {
          if (!SKIP_DIRS.has(item.name)) {
            walk(full);
          }
          continue;
        }

        if (item.name.toLowerCase().includes(query)) {
          matches.push({ path: full, matchType: 'name' });
          continue;
        }

        if (searchContent) {
          try {
            const st = fs.lstatSync(full);
            if (st.isFile() && st.size <= MAX_READ_BYTES) {
              const text = fs.readFileSync(full, 'utf8');
              if (text.toLowerCase().includes(query)) {
                matches.push({ path: full, matchType: 'content' });
              }
            }
          } catch {
            // Skip unreadable/binary files
          }
        }
      }
    };

    walk(safe.canonicalPath);

    return {
      ok: true,
      output: JSON.stringify({ root: safe.canonicalPath, query, count: matches.length, matches }, null, 2),
      verified: true,
    };
  },
};

export const createFileTool: AgentTool = {
  name: 'create_file',
  description: 'Create a new file with UTF-8 content inside an approved directory.',
  riskLevel: 'medium',
  parametersDescription: '{ "path": "<new file path inside approved root>", "content": "<text>" }',

  async preview(args, ctx): Promise<ToolPreview> {
    const target = requireStringArg(args, 'path');
    const content = typeof args['content'] === 'string' ? args['content'] : '';
    const safe = resolveSafeApprovedPath(target, ctx.permissions.getApprovedRootPaths());
    if (safe.exists) {
      throw new PathSecurityError(`الملف موجود مسبقاً: ${safe.canonicalPath}. استخدم write_file للتعديل.`);
    }

    const snippet = content.length > 400 ? `${content.slice(0, 400)}\n... (${content.length} chars)` : content;
    return {
      summary: `إنشاء ملف جديد: ${safe.canonicalPath}`,
      previewText: `CREATE ${safe.canonicalPath}\n---\n${snippet}`,
      riskLevel: 'medium',
    };
  },

  async execute(args, ctx): Promise<ToolExecutionResult> {
    throwIfAborted(ctx.signal);
    const target = requireStringArg(args, 'path');
    const content = typeof args['content'] === 'string' ? args['content'] : '';
    const safe = resolveSafeApprovedPath(target, ctx.permissions.getApprovedRootPaths());

    if (fs.existsSync(safe.canonicalPath)) {
      return { ok: false, output: '', verified: false, error: 'الملف موجود مسبقاً.' };
    }

    fs.mkdirSync(path.dirname(safe.canonicalPath), { recursive: true });
    // Re-check canonical path right before write (TOCTOU guard)
    const rechecked = resolveSafeApprovedPath(safe.canonicalPath, ctx.permissions.getApprovedRootPaths());
    fs.writeFileSync(rechecked.canonicalPath, content, { encoding: 'utf8', flag: 'wx' });

    const verified = fs.existsSync(rechecked.canonicalPath) && fs.readFileSync(rechecked.canonicalPath, 'utf8') === content;
    const rollbackEntry = ctx.rollback.recordCreate(ctx.taskId, rechecked.canonicalPath);

    return {
      ok: verified,
      output: `تم إنشاء الملف بنجاح (${Buffer.byteLength(content, 'utf8')} بايت): ${rechecked.canonicalPath}`,
      verified,
      rollbackId: rollbackEntry.id,
      ...(verified ? {} : { error: 'فشل التحقق من محتوى الملف بعد الإنشاء.' }),
    };
  },
};

export function buildCompactLineDiff(oldText: string, newText: string, maxDiffLines = 48): string {
  const oldLines = oldText.replace(/\r\n/g, '\n').split('\n');
  const newLines = newText.replace(/\r\n/g, '\n').split('\n');
  const diff: string[] = [];
  let i = 0;
  let j = 0;
  let added = 0;
  let removed = 0;

  while ((i < oldLines.length || j < newLines.length) && diff.length < maxDiffLines) {
    if (i < oldLines.length && j < newLines.length && oldLines[i] === newLines[j]) {
      i++;
      j++;
      continue;
    }
    const lookNew =
      i < oldLines.length ? newLines.slice(j, Math.min(newLines.length, j + 5)).indexOf(oldLines[i]) : -1;
    const lookOld =
      j < newLines.length ? oldLines.slice(i, Math.min(oldLines.length, i + 5)).indexOf(newLines[j]) : -1;

    if (lookNew > 0 && (lookOld === -1 || lookNew <= lookOld)) {
      diff.push(`+ ${newLines[j]}`);
      added++;
      j++;
    } else if (lookOld > 0) {
      diff.push(`- ${oldLines[i]}`);
      removed++;
      i++;
    } else {
      if (i < oldLines.length) {
        diff.push(`- ${oldLines[i]}`);
        removed++;
        i++;
      }
      if (j < newLines.length && diff.length < maxDiffLines) {
        diff.push(`+ ${newLines[j]}`);
        added++;
        j++;
      }
    }
  }

  const remaining = Math.max(0, oldLines.length - i) + Math.max(0, newLines.length - j);
  if (diff.length === 0) {
    return '(No content changes detected)';
  }
  const suffix = remaining > 0 ? `\n... (${remaining} more lines omitted)` : '';
  return `Diff summary: -${removed} / +${added} line(s)\n${diff.join('\n')}${suffix}`;
}

export const writeFileTool: AgentTool = {
  name: 'write_file',
  description: 'Write or overwrite a file inside an approved directory (records rollback backup).',
  riskLevel: 'medium',
  parametersDescription: '{ "path": "<file path inside approved root>", "content": "<new text>" }',

  async preview(args, ctx): Promise<ToolPreview> {
    const target = requireStringArg(args, 'path');
    const content = typeof args['content'] === 'string' ? args['content'] : '';
    const safe = resolveSafeApprovedPath(target, ctx.permissions.getApprovedRootPaths());
    const riskLevel = safe.exists ? 'high' : 'medium';

    if (safe.exists) {
      const prevBuf = readBackupIfEligible(safe.canonicalPath);
      const prevText = prevBuf ? prevBuf.toString('utf8') : '';
      const diffPreview = prevBuf
        ? buildCompactLineDiff(prevText, content)
        : `(Existing file too large for full diff; overwriting with ${content.length} chars)`;
      return {
        summary: `تعديل ملف موجود (معاينة الفروقات): ${safe.canonicalPath}`,
        previewText: `MODIFY ${safe.canonicalPath}\n---\n${diffPreview}`,
        riskLevel,
      };
    }

    const snippet = content.length > 400 ? `${content.slice(0, 400)}\n... (${content.length} chars)` : content;
    return {
      summary: `كتابة ملف جديد: ${safe.canonicalPath}`,
      previewText: `CREATE ${safe.canonicalPath}\n---\n${snippet}`,
      riskLevel,
    };
  },

  async execute(args, ctx): Promise<ToolExecutionResult> {
    throwIfAborted(ctx.signal);
    const target = requireStringArg(args, 'path');
    const content = typeof args['content'] === 'string' ? args['content'] : '';
    const roots = ctx.permissions.getApprovedRootPaths();
    const safe = resolveSafeApprovedPath(target, roots);

    const existed = fs.existsSync(safe.canonicalPath);
    const backup = existed ? readBackupIfEligible(safe.canonicalPath) : null;

    fs.mkdirSync(path.dirname(safe.canonicalPath), { recursive: true });
    const rechecked = resolveSafeApprovedPath(safe.canonicalPath, roots);
    fs.writeFileSync(rechecked.canonicalPath, content, 'utf8');

    const verified = fs.readFileSync(rechecked.canonicalPath, 'utf8') === content;
    const rollbackEntry = existed
      ? ctx.rollback.recordModifyOrDelete(ctx.taskId, 'modify', rechecked.canonicalPath, backup)
      : ctx.rollback.recordCreate(ctx.taskId, rechecked.canonicalPath);

    return {
      ok: verified,
      output: `${existed ? 'تم تعديل الملف' : 'تم إنشاء الملف'} والتحقق منه: ${rechecked.canonicalPath}`,
      verified,
      rollbackId: rollbackEntry.id,
      ...(verified ? {} : { error: 'فشل التحقق من الملف بعد الكتابة.' }),
    };
  },
};

export const moveFileTool: AgentTool = {
  name: 'move_file',
  description: 'Move or rename a file between two locations inside approved directories.',
  riskLevel: 'medium',
  parametersDescription: '{ "sourcePath": "<existing file>", "destinationPath": "<new path>" }',

  async preview(args, ctx): Promise<ToolPreview> {
    const source = requireStringArg(args, 'sourcePath');
    const dest = requireStringArg(args, 'destinationPath');
    const roots = ctx.permissions.getApprovedRootPaths();
    const safeSrc = resolveSafeApprovedPath(source, roots);
    const safeDest = resolveSafeApprovedPath(dest, roots);
    if (!safeSrc.exists) {
      throw new PathSecurityError(`الملف المصدر غير موجود: ${safeSrc.canonicalPath}`);
    }
    if (safeDest.exists) {
      throw new PathSecurityError(`الملف الهدف موجود مسبقاً: ${safeDest.canonicalPath}`);
    }
    return {
      summary: `نقل/إعادة تسمية من ${path.basename(safeSrc.canonicalPath)} إلى ${path.basename(safeDest.canonicalPath)}`,
      previewText: `MOVE\n  FROM: ${safeSrc.canonicalPath}\n  TO:   ${safeDest.canonicalPath}`,
      riskLevel: 'medium',
    };
  },

  async execute(args, ctx): Promise<ToolExecutionResult> {
    throwIfAborted(ctx.signal);
    const source = requireStringArg(args, 'sourcePath');
    const dest = requireStringArg(args, 'destinationPath');
    const roots = ctx.permissions.getApprovedRootPaths();
    const safeSrc = resolveSafeApprovedPath(source, roots);
    const safeDest = resolveSafeApprovedPath(dest, roots);

    if (!fs.existsSync(safeSrc.canonicalPath)) {
      return { ok: false, output: '', verified: false, error: 'الملف المصدر غير موجود.' };
    }
    if (fs.existsSync(safeDest.canonicalPath)) {
      return { ok: false, output: '', verified: false, error: 'الملف الهدف موجود مسبقاً.' };
    }

    fs.mkdirSync(path.dirname(safeDest.canonicalPath), { recursive: true });
    fs.renameSync(safeSrc.canonicalPath, safeDest.canonicalPath);

    const verified = !fs.existsSync(safeSrc.canonicalPath) && fs.existsSync(safeDest.canonicalPath);
    const rollbackEntry = ctx.rollback.recordMove(ctx.taskId, safeSrc.canonicalPath, safeDest.canonicalPath);

    return {
      ok: verified,
      output: `تم النقل بنجاح إلى: ${safeDest.canonicalPath}`,
      verified,
      rollbackId: rollbackEntry.id,
      ...(verified ? {} : { error: 'فشل التحقق من النقل.' }),
    };
  },
};

export const deleteFileTool: AgentTool = {
  name: 'delete_file',
  description: 'Delete a single file inside an approved directory (high risk; creates backup if <= 512 KB).',
  riskLevel: 'high',
  parametersDescription: '{ "path": "<existing file inside approved root>" }',

  async preview(args, ctx): Promise<ToolPreview> {
    const target = requireStringArg(args, 'path');
    const safe = resolveSafeApprovedPath(target, ctx.permissions.getApprovedRootPaths());
    if (!safe.exists) {
      throw new PathSecurityError(`الملف غير موجود: ${safe.canonicalPath}`);
    }
    const stat = fs.lstatSync(safe.canonicalPath);
    if (!stat.isFile()) {
      throw new PathSecurityError('أداة delete_file تدعم حذف الملفات الفردية فقط لأسباب السلامة.');
    }
    return {
      summary: `حذف الملف: ${safe.canonicalPath}`,
      previewText: `DELETE FILE: ${safe.canonicalPath} (${stat.size} bytes)`,
      riskLevel: 'high',
    };
  },

  async execute(args, ctx): Promise<ToolExecutionResult> {
    throwIfAborted(ctx.signal);
    const target = requireStringArg(args, 'path');
    const safe = resolveSafeApprovedPath(target, ctx.permissions.getApprovedRootPaths());
    const stat = fs.lstatSync(safe.canonicalPath);
    if (stat.isSymbolicLink() || !stat.isFile()) {
      return { ok: false, output: '', verified: false, error: 'الحذف مسموح للملفات العادية فقط.' };
    }

    const backup = readBackupIfEligible(safe.canonicalPath);
    fs.unlinkSync(safe.canonicalPath);

    const verified = !fs.existsSync(safe.canonicalPath);
    const rollbackEntry = ctx.rollback.recordModifyOrDelete(ctx.taskId, 'delete', safe.canonicalPath, backup);

    return {
      ok: verified,
      output: `تم حذف الملف: ${safe.canonicalPath}${rollbackEntry.reversible ? ' (قابل للتراجع)' : ' (غير قابل للتراجع)'}`,
      verified,
      rollbackId: rollbackEntry.id,
      ...(verified ? {} : { error: 'لا يزال الملف موجوداً بعد محاولة الحذف.' }),
    };
  },
};
