import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  PathSecurityError,
  resolveSafeApprovedPath,
  validateApprovedRootCandidate,
} from '../../src/main/security/path-guard';

describe('Path Security Guard (traversal, Windows devices, junctions/symlinks)', () => {
  let tempBase: string;
  let approvedRoot: string;
  let outsideDir: string;

  beforeEach(() => {
    tempBase = fs.mkdtempSync(path.join(os.tmpdir(), 'zack-path-guard-'));
    approvedRoot = path.join(tempBase, 'approved');
    outsideDir = path.join(tempBase, 'outside');
    fs.mkdirSync(approvedRoot, { recursive: true });
    fs.mkdirSync(outsideDir, { recursive: true });
    fs.writeFileSync(path.join(outsideDir, 'secret.txt'), 'top-secret', 'utf8');
  });

  afterEach(() => {
    fs.rmSync(tempBase, { recursive: true, force: true });
  });

  it('allows valid existing and new nested files inside approvedRoot', () => {
    const insideFile = path.join(approvedRoot, 'notes.txt');
    fs.writeFileSync(insideFile, 'hello', 'utf8');

    const resExisting = resolveSafeApprovedPath(insideFile, [approvedRoot]);
    expect(resExisting.exists).toBe(true);
    expect(resExisting.canonicalPath).toBe(fs.realpathSync(insideFile));

    const resNew = resolveSafeApprovedPath(path.join(approvedRoot, 'sub', 'draft.md'), [approvedRoot]);
    expect(resNew.exists).toBe(false);
    expect(resNew.canonicalPath).toBe(path.join(fs.realpathSync(approvedRoot), 'sub', 'draft.md'));
  });

  it('blocks parent traversal outside approvedRoot', () => {
    const attempt = path.join(approvedRoot, '..', 'outside', 'secret.txt');
    expect(() => resolveSafeApprovedPath(attempt, [approvedRoot])).toThrow(PathSecurityError);
  });

  it('blocks UNC paths, device namespaces, null bytes, and Windows reserved names', () => {
    expect(() => resolveSafeApprovedPath('\\\\server\\share\\file.txt', [approvedRoot])).toThrow(
      PathSecurityError
    );
    expect(() => resolveSafeApprovedPath('\\\\?\\C:\\Windows\\win.ini', [approvedRoot])).toThrow(
      PathSecurityError
    );
    expect(() => resolveSafeApprovedPath(path.join(approvedRoot, 'bad\0name.txt'), [approvedRoot])).toThrow(
      PathSecurityError
    );
    expect(() => resolveSafeApprovedPath(path.join(approvedRoot, 'CON.txt'), [approvedRoot])).toThrow(
      PathSecurityError
    );
  });

  it('blocks directory junction / symlink escape to outside directory', () => {
    const linkPath = path.join(approvedRoot, 'escape-link');
    fs.symlinkSync(outsideDir, linkPath, process.platform === 'win32' ? 'junction' : 'dir');

    expect(() =>
      resolveSafeApprovedPath(path.join(linkPath, 'secret.txt'), [approvedRoot])
    ).toThrow(PathSecurityError);
  });

  it('blocks filesystem root or symlinks from being registered as approved roots', () => {
    const diskRoot = path.parse(approvedRoot).root;
    expect(() => validateApprovedRootCandidate(diskRoot)).toThrow(PathSecurityError);

    const linkRoot = path.join(tempBase, 'linked-root');
    fs.symlinkSync(outsideDir, linkRoot, process.platform === 'win32' ? 'junction' : 'dir');
    expect(() => validateApprovedRootCandidate(linkRoot)).toThrow(PathSecurityError);
  });
});
