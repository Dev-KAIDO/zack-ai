import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('electron-store', () => ({
  default: class MockStore {},
}));

import {
  MAX_BACKUP_BYTES,
  RollbackJournal,
  type RollbackBackend,
} from '../../src/main/tools/rollback-journal';

function createMemoryRollbackBackend(): RollbackBackend {
  const map = new Map<string, unknown>();
  return {
    get: (k) => map.get(k),
    set: (k, v) => {
      map.set(k, v);
    },
  };
}

describe('RollbackJournal', () => {
  let root: string;
  let canonicalRoot: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zack-rollback-'));
    canonicalRoot = fs.realpathSync(root);
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('undoes create, modify, move, and delete operations safely inside approved roots', () => {
    const journal = new RollbackJournal(createMemoryRollbackBackend());

    // 1. Create -> undo removes file
    const createdPath = path.join(canonicalRoot, 'created.txt');
    fs.writeFileSync(createdPath, 'new-content', 'utf8');
    const createEntry = journal.recordCreate('t1', createdPath);
    expect(journal.undo(createEntry.id, [canonicalRoot]).success).toBe(true);
    expect(fs.existsSync(createdPath)).toBe(false);

    // 2. Modify -> undo restores previous content
    const modPath = path.join(canonicalRoot, 'mod.txt');
    const original = Buffer.from('original-text', 'utf8');
    fs.writeFileSync(modPath, 'changed-text', 'utf8');
    const modEntry = journal.recordModifyOrDelete('t1', 'modify', modPath, original);
    expect(journal.undo(modEntry.id, [canonicalRoot]).success).toBe(true);
    expect(fs.readFileSync(modPath, 'utf8')).toBe('original-text');

    // 3. Move -> undo moves back
    const movedDest = path.join(canonicalRoot, 'moved.txt');
    fs.renameSync(modPath, movedDest);
    const moveEntry = journal.recordMove('t1', modPath, movedDest);
    expect(journal.undo(moveEntry.id, [canonicalRoot]).success).toBe(true);
    expect(fs.existsSync(modPath)).toBe(true);
    expect(fs.existsSync(movedDest)).toBe(false);

    // 4. Delete -> undo restores file
    const backup = fs.readFileSync(modPath);
    fs.unlinkSync(modPath);
    const delEntry = journal.recordModifyOrDelete('t1', 'delete', modPath, backup);
    expect(journal.undo(delEntry.id, [canonicalRoot]).success).toBe(true);
    expect(fs.readFileSync(modPath, 'utf8')).toBe('original-text');
  });

  it('marks oversized backups as irreversible and refuses undo', () => {
    const journal = new RollbackJournal(createMemoryRollbackBackend());
    const target = path.join(canonicalRoot, 'huge.bin');
    const oversized = Buffer.alloc(MAX_BACKUP_BYTES + 10, 1);

    const entry = journal.recordModifyOrDelete('t2', 'delete', target, oversized);
    expect(entry.reversible).toBe(false);
    const res = journal.undo(entry.id, [canonicalRoot]);
    expect(res.success).toBe(false);
  });

  it('refuses undo if target is no longer inside approved roots', () => {
    const journal = new RollbackJournal(createMemoryRollbackBackend());
    const createdPath = path.join(canonicalRoot, 'orphan.txt');
    fs.writeFileSync(createdPath, 'data', 'utf8');
    const entry = journal.recordCreate('t3', createdPath);

    const res = journal.undo(entry.id, []);
    expect(res.success).toBe(false);
    expect(fs.existsSync(createdPath)).toBe(true);
  });
});
