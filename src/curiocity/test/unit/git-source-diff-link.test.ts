import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';

// Hard links can be refused: EPERM on Linux (protected_hardlinks) for a file the user does not
// own, such as one a container wrote as root. The diff must then fall back to copying.
vi.mock('node:fs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:fs')>()),
  linkSync: () => {
    throw Object.assign(new Error('EPERM: operation not permitted, link'), { code: 'EPERM' });
  },
}));

import { computeDiff, snapshotSource } from '../../src/curion/workspace';

let workspace: string | undefined;
let snapshot: string | undefined;
afterEach(() => {
  if (workspace) rmSync(workspace, { recursive: true, force: true });
  if (snapshot) rmSync(snapshot, { recursive: true, force: true });
});

it('still produces the diff when every hard link is refused', async () => {
  workspace = mkdtempSync(join(tmpdir(), 'curiocity-git-link-'));
  execFileSync('git', ['init', '-q'], { cwd: workspace });
  writeFileSync(join(workspace, 'kept.txt'), 'before\n');
  execFileSync('git', ['add', '.'], { cwd: workspace });
  snapshot = snapshotSource(workspace, 'git');
  writeFileSync(join(workspace, 'kept.txt'), 'after\n');
  writeFileSync(join(workspace, 'new.txt'), 'added\n');

  const diff = await computeDiff(snapshot, workspace, 'git');

  expect(diff).toContain('-before\n+after');
  expect(diff).toContain('+added');
});
