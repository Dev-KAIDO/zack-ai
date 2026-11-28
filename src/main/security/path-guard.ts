/**
 * Path Security Guard — Canonical path resolution and traversal/symlink defense.
 *
 * Enforces Master Plan v3.0 (§12.1 & §18.2):
 *  - Only explicitly approved directories may be accessed.
 *  - Rejects UNC paths, device prefixes, null bytes, and Windows reserved names.
 *  - Resolves canonical realpaths and checks every segment against symlinks / junctions
 *    to defend against escapes and TOCTOU races.
 *
 * @module main/security/path-guard
 */

import fs from 'fs';
import path from 'path';

const WINDOWS_RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

export class PathSecurityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PathSecurityError';
  }
}

function normalizeForComparison(target: string): string {
  const normalized = path.resolve(target);
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

/**
 * Check whether `candidate` is equal to or strictly inside `canonicalRoot`.
 */
export function isPathInsideRoot(canonicalRoot: string, candidate: string): boolean {
  const normRoot = normalizeForComparison(canonicalRoot);
  const normCandidate = normalizeForComparison(candidate);

  if (normRoot === normCandidate) return true;
  const rel = path.relative(normRoot, normCandidate);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/**
 * Reject obviously dangerous raw path shapes before any filesystem access.
 */
export function assertCleanRawPath(rawPath: string): void {
  if (typeof rawPath !== 'string' || !rawPath.trim()) {
    throw new PathSecurityError('المسار فارغ أو غير صالح.');
  }
  if (rawPath.includes('\0')) {
    throw new PathSecurityError('المسار يحتوي على محارف غير مسموح بها.');
  }
  // Block Windows UNC paths, device namespaces (\\?\ or \\.\)
  if (/^(\\\\|\/\/)/.test(rawPath)) {
    throw new PathSecurityError('مسارات الشبكة أو الأجهزة غير مسموح بها.');
  }

  const parts = rawPath.split(/[\\/]+/).filter(Boolean);
  for (const part of parts) {
    if (WINDOWS_RESERVED_NAMES.test(part)) {
      throw new PathSecurityError(`اسم جهاز Windows محجوز غير مسموح به: ${part}`);
    }
  }
}

/**
 * Resolve an approved root directory cleanly and verify it is a real directory
 * (not a symlink/junction or filesystem/OS root).
 */
export function validateApprovedRootCandidate(dirPath: string): string {
  assertCleanRawPath(dirPath);
  const resolved = path.resolve(dirPath);

  if (!fs.existsSync(resolved)) {
    throw new PathSecurityError(`المجلد غير موجود: ${resolved}`);
  }
  const lstat = fs.lstatSync(resolved);
  if (lstat.isSymbolicLink()) {
    throw new PathSecurityError('لا يمكن اعتماد رابط رمزي (Symlink/Junction) كمجلد جذري.');
  }
  if (!lstat.isDirectory()) {
    throw new PathSecurityError('المسار المحدد ليس مجلداً.');
  }

  const canonical = fs.realpathSync(resolved);
  const parsedRoot = path.parse(canonical).root;
  if (normalizeForComparison(canonical) === normalizeForComparison(parsedRoot)) {
    throw new PathSecurityError('لا يمكن اعتماد جذر القرص بالكامل لأسباب أمنية.');
  }

  if (process.platform === 'win32') {
    const blockedSystemDirs = [
      process.env['SystemRoot'] || 'C:\\Windows',
      process.env['ProgramFiles'] || 'C:\\Program Files',
      process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
    ];
    for (const sysDir of blockedSystemDirs) {
      if (isPathInsideRoot(sysDir, canonical) || isPathInsideRoot(canonical, sysDir)) {
        throw new PathSecurityError('لا يمكن اعتماد مجلدات نظام Windows المحمية.');
      }
    }
  }

  return canonical;
}

/**
 * Assert that `requestedPath` resolves cleanly within one of `approvedRoots`,
 * without crossing any symlinks, junctions, or `..` escapes.
 *
 * Supports both existing paths and non-existent targets (e.g., for `create_file`).
 */
export function resolveSafeApprovedPath(
  requestedPath: string,
  approvedRoots: string[]
): { canonicalPath: string; canonicalRoot: string; exists: boolean } {
  assertCleanRawPath(requestedPath);

  if (!Array.isArray(approvedRoots) || approvedRoots.length === 0) {
    throw new PathSecurityError('لا توجد مجلدات معتمدة بعد. أضف مجلداً معتمداً أولاً.');
  }

  const resolvedTarget = path.resolve(requestedPath);

  // Match against each canonical approved root
  for (const rawRoot of approvedRoots) {
    let canonicalRoot: string;
    try {
      canonicalRoot = fs.realpathSync(rawRoot);
    } catch {
      continue;
    }

    // Also allow resolving relative path from the single approved root if caller passed relative?
    // Better: reject relative paths unless resolved unambiguously; require explicit path or resolve against first root if relative?
    // Actually `path.isAbsolute` check prevents ambiguity across multiple approved roots!
    if (!path.isAbsolute(requestedPath)) {
      if (approvedRoots.length === 1) {
        return resolveSafeApprovedPath(path.join(canonicalRoot, requestedPath), [canonicalRoot]);
      }
      throw new PathSecurityError('استخدم مساراً كاملاً عند وجود أكثر من مجلد معتمد.');
    }

    if (!isPathInsideRoot(canonicalRoot, resolvedTarget)) {
      continue;
    }

    // Walk segments from canonicalRoot downward and ensure NO existing segment is a symlink/junction
    const rel = path.relative(canonicalRoot, resolvedTarget);
    const segments = rel ? rel.split(path.sep).filter(Boolean) : [];

    let cursor = canonicalRoot;
    let missingStartIdx = -1;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (seg === '.' || seg === '..') {
        throw new PathSecurityError('محاولة تجاوز مسار غير مسموح بها.');
      }
      cursor = path.join(cursor, seg);
      if (fs.existsSync(cursor)) {
        const st = fs.lstatSync(cursor);
        if (st.isSymbolicLink()) {
          throw new PathSecurityError(`تم حظر رابط رمزي / نقطة إعادة تحليل عند: ${cursor}`);
        }
      } else {
        missingStartIdx = i;
        break;
      }
    }

    if (missingStartIdx === -1) {
      // Full target exists: verify realpath containment directly
      const realTarget = fs.realpathSync(resolvedTarget);
      if (!isPathInsideRoot(canonicalRoot, realTarget)) {
        throw new PathSecurityError('المسار الحقيقي يخرج عن نطاق المجلد المعتمد.');
      }
      return { canonicalPath: realTarget, canonicalRoot, exists: true };
    }

    // Target doesn't exist yet: verify nearest existing ancestor's realpath and reconstruct tail
    const existingAncestor =
      missingStartIdx === 0
        ? canonicalRoot
        : path.join(canonicalRoot, ...segments.slice(0, missingStartIdx));
    const realAncestor = fs.realpathSync(existingAncestor);
    if (!isPathInsideRoot(canonicalRoot, realAncestor)) {
      throw new PathSecurityError('المسار الأب يخرج عن نطاق المجلد المعتمد.');
    }

    const tail = segments.slice(missingStartIdx);
    const reconstructed = path.join(realAncestor, ...tail);
    if (!isPathInsideRoot(canonicalRoot, reconstructed)) {
      throw new PathSecurityError('المسار الهدف يخرج عن نطاق المجلد المعتمد.');
    }

    return { canonicalPath: reconstructed, canonicalRoot, exists: false };
  }

  throw new PathSecurityError(`المسار خارج المجلدات المعتمدة: ${resolvedTarget}`);
}
