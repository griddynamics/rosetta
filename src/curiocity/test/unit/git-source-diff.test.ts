import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { computeDiff, snapshotSource } from '../../src/curion/workspace';

let workspace: string;
let snapshot: string;
beforeEach(() => {
  workspace = mkdtempSync(join(tmpdir(), 'curiocity-git-test-'));
});
afterEach(() => {
  rmSync(workspace, { recursive: true, force: true });
  if (snapshot) rmSync(snapshot, { recursive: true, force: true });
});

function git(dir: string, ...args: string[]) {
  execFileSync('git', ['-c', 'user.name=Tester', '-c', 'user.email=t@example.org', ...args], { cwd: dir });
}

it('keeps initially tracked files even after commits and index changes, and skips ignored outputs', async () => {
  git(workspace, 'init', '-q');
  writeFileSync(join(workspace, '.gitignore'), '*.pem\n*.ignored\n');
  writeFileSync(join(workspace, 'tracked.ignored'), 'original\n');
  writeFileSync(join(workspace, 'remove'), 'gone\n');
  git(workspace, 'add', '.');
  git(workspace, 'add', '-f', 'tracked.ignored');
  git(workspace, 'commit', '-qm', 'initial');
  snapshot = snapshotSource(workspace, 'git');
  writeFileSync(join(workspace, 'local.pem'), 'ignored-test-sentinel\n');
  expect(await computeDiff(snapshot, workspace, 'git')).toBe('');
  expect(await computeDiff(snapshot, workspace)).toContain('ignored-test-sentinel');
  git(workspace, 'rm', '--cached', 'tracked.ignored');
  writeFileSync(join(workspace, 'tracked.ignored'), 'edited\n');
  git(workspace, 'rm', 'remove');
  git(workspace, 'commit', '-qm', 'after snapshot');
  const diff = await computeDiff(snapshot, workspace, 'git');
  expect(diff).toContain('-original\n+edited');
  expect(diff).toContain('-gone');
  expect(diff).not.toContain('local.pem');
  expect(diff).not.toContain('ignored-test-sentinel');
});

it('collects independent embedded repositories and workspace files while respecting each set of ignore rules', async () => {
  writeFileSync(join(workspace, '.gitignore'), '/logs/\n');
  for (const repo of ['backend', 'web']) {
    const dir = join(workspace, repo);
    mkdirSync(dir);
    git(dir, 'init', '-q');
    writeFileSync(join(dir, '.gitignore'), '/build/\n');
    writeFileSync(join(dir, 'app'), 'before\n');
    git(dir, 'add', '.');
  }
  snapshot = snapshotSource(workspace, 'git');
  mkdirSync(join(workspace, 'logs'));
  writeFileSync(join(workspace, 'logs', 'server'), 'ignored-test-sentinel');
  writeFileSync(join(workspace, 'README.md'), 'root document\n');
  for (const repo of ['backend', 'web']) {
    const dir = join(workspace, repo);
    mkdirSync(join(dir, 'build'));
    writeFileSync(join(dir, 'build', 'compiled'), 'ignored-test-sentinel');
    writeFileSync(join(dir, 'app'), repo + '-change\n');
    writeFileSync(join(dir, 'new'), repo + '-new\n');
  }
  const diff = await computeDiff(snapshot, workspace, 'git');
  for (const text of ['+root document', '+backend-change', '+backend-new', '+web-change', '+web-new']) {
    expect(diff).toContain(text);
  }
  expect(diff).not.toContain('ignored-test-sentinel');
  expect(diff).not.toContain('/.git/');
});

it('compares literal symlinks and never follows a replacement directory link to collect an old source path', async () => {
  const outside = mkdtempSync(join(tmpdir(), 'curiocity-git-outside-'));
  try {
    mkdirSync(join(workspace, 'docs'));
    writeFileSync(join(workspace, 'docs', 'file'), 'original\n');
    writeFileSync(join(outside, 'file'), 'external-test-sentinel');
    symlinkSync('docs/file', join(workspace, 'report'));
    snapshot = snapshotSource(workspace, 'git');
    expect(await computeDiff(snapshot, workspace, 'git')).toBe('');
    rmSync(join(workspace, 'docs'), { recursive: true });
    symlinkSync(outside, join(workspace, 'docs'));
    const diff = await computeDiff(snapshot, workspace, 'git');
    expect(diff).toContain('-original');
    expect(diff).toContain('120000');
    expect(diff).not.toContain('external-test-sentinel');
  } finally { rmSync(outside, { recursive: true, force: true }); }
});
