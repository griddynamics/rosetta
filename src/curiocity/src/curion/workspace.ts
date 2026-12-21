import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, rmSync, statfsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import extract from 'extract-zip';
import { execa } from 'execa';
import { computeGitSourceDiff } from './git-source-diff';

/**
 * Trial workspace management (§7 steps 1, 6, 8). Every trial gets a fresh mkdtemp
 * workspace (D16); `src.zip` is unzipped in (stripping `__MACOSX`), or an inline
 * `--src` dir is copied. A snapshot of the unzipped source is kept so `collect`
 * can produce the workspace diff vs the ORIGINAL source (§5.4), i.e. before setup.
 */

export function createWorkspace(): string {
  return mkdtempSync(join(tmpdir(), 'curiocity-ws-'));
}

export function createCtrlDir(): string {
  return mkdtempSync(join(tmpdir(), 'curiocity-ctrl-'));
}

/** Unzip `src.zip` into the workspace; strip the macOS `__MACOSX` sidecar (§7). */
export async function unzipSource(zipPath: string, workspace: string): Promise<void> {
  await extract(zipPath, { dir: workspace });
  const macosx = join(workspace, '__MACOSX');
  if (existsSync(macosx)) rmSync(macosx, { recursive: true, force: true });
}

/** Copy an inline `--src <dir>` into the workspace. */
export function copySource(srcDir: string, workspace: string, mode?: 'git'): void {
  cpSync(srcDir, workspace, { recursive: true, verbatimSymlinks: mode === 'git' });
}

/** Snapshot the current workspace to a sibling temp dir (baseline for the diff). */
export function snapshotSource(workspace: string, mode?: 'git'): string {
  const snapshot = mkdtempSync(join(tmpdir(), 'curiocity-src-'));
  cpSync(workspace, snapshot, { recursive: true, verbatimSymlinks: mode === 'git' });
  return snapshot;
}

/**
 * Unified diff of `workspace` vs the unzipped-source `snapshot` (§5.4). Uses the
 * ubiquitous `diff -ruN` (exit code 1 = differences, not an error). Returns '' when
 * identical or when `diff` is unavailable.
 */
export async function computeDiff(snapshot: string, workspace: string, mode?: 'git'): Promise<string> {
  if (mode === 'git') return computeGitSourceDiff(snapshot, workspace);
  try {
    const result = await execa('diff', ['-ruN', snapshot, workspace], { reject: false });
    return result.stdout ?? '';
  } catch {
    return '';
  }
}

export function removeDir(dir: string): void {
  rmSync(dir, { recursive: true, force: true });
}

/** Entries kept in the "not owned by this user" listing of a failed cleanup. */
const FOREIGN_LISTING_LIMIT = 15;

/**
 * Describe why `dir` may not be removable: free space under the temp dir and the entries
 * owned by another user (typically root, from a container that bind-mounts the workspace).
 * Best effort: every probe that fails is skipped, so this never throws.
 */
export function describeCleanupBlockers(dir: string): string {
  const parts: string[] = [];
  try {
    const fs = statfsSync(tmpdir());
    parts.push(`free space under ${tmpdir()}: ${Math.floor((fs.bavail * fs.bsize) / 1048576)} MiB`);
  } catch {
    /* statfs is not available everywhere */
  }
  try {
    const uid = process.getuid?.();
    if (uid !== undefined) {
      const out = execFileSync('find', [dir, '-not', '-uid', String(uid)], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        maxBuffer: 64 * 1024 * 1024,
        timeout: 60_000,
      });
      const lines = out.split('\n').filter(Boolean);
      parts.push(
        `${lines.length} entries not owned by uid ${uid}` +
          (lines.length > 0 ? `, first ${Math.min(lines.length, FOREIGN_LISTING_LIMIT)}:\n  ${lines.slice(0, FOREIGN_LISTING_LIMIT).join('\n  ')}` : ''),
      );
    }
  } catch {
    /* find missing, timed out or output too large */
  }
  return parts.join('\n');
}

/**
 * Remove `dir` without ever throwing. A failed cleanup (permission denied on files a
 * container created, no space, a busy mount) must not discard a finished trial's result;
 * it is logged with the reason and the leftovers instead. Returns whether `dir` is gone.
 */
export function tryRemoveDir(dir: string, log: (msg: string) => void): boolean {
  try {
    removeDir(dir);
    return true;
  } catch (err) {
    const e = err as NodeJS.ErrnoException;
    const blockers = describeCleanupBlockers(dir);
    log(
      `cleanup failed, leaving ${dir}: ${e.code ?? 'error'} ${e.message}` + (blockers ? `\n${blockers}` : ''),
    );
    return false;
  }
}
