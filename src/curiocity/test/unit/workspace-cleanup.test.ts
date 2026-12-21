import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { describeCleanupBlockers, tryRemoveDir } from '../../src/curion/workspace';

// A directory the user cannot delete from stands in for files a container created as root.
const runsAsRoot = process.getuid?.() === 0;

describe('tryRemoveDir', () => {
  const made: string[] = [];
  afterEach(() => {
    const dirs = made.splice(0);
    for (const dir of dirs) {
      try {
        chmodSync(dir, 0o700);
      } catch {
        /* already gone */
      }
    }
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  });

  it('removes a directory and logs nothing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'curiocity-cleanup-'));
    writeFileSync(join(dir, 'a.txt'), 'x');
    const logs: string[] = [];
    expect(tryRemoveDir(dir, (m) => logs.push(m))).toBe(true);
    expect(existsSync(dir)).toBe(false);
    expect(logs).toEqual([]);
  });

  it('treats a missing directory as removed', () => {
    expect(tryRemoveDir(join(tmpdir(), 'curiocity-cleanup-missing-xyz'), () => {})).toBe(true);
  });

  it.skipIf(runsAsRoot)('does not throw when a file cannot be deleted; logs the reason and free space', () => {
    const dir = mkdtempSync(join(tmpdir(), 'curiocity-cleanup-'));
    made.push(dir);
    const locked = join(dir, 'locked');
    mkdirSync(join(locked, 'inner'), { recursive: true });
    writeFileSync(join(locked, 'inner', 'f.txt'), 'x');
    made.push(locked); // afterEach makes it writable again so the temp dir can be removed
    chmodSync(locked, 0o500); // `inner` cannot be removed from a read-only parent → EACCES
    const logs: string[] = [];
    expect(tryRemoveDir(dir, (m) => logs.push(m))).toBe(false);
    expect(existsSync(dir)).toBe(true);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toContain(`cleanup failed, leaving ${dir}`);
    expect(logs[0]).toMatch(/EACCES|EPERM/);
    expect(logs[0]).toContain('free space under');
  });
});

describe('describeCleanupBlockers', () => {
  it('never throws on a path that does not exist', () => {
    expect(() => describeCleanupBlockers(join(tmpdir(), 'curiocity-cleanup-missing-xyz'))).not.toThrow();
  });
});
