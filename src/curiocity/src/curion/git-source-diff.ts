import {
  copyFileSync, existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync,
  readlinkSync, rmSync, symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { execa } from 'execa';

/** Check each ancestor once. A changed parent symlink can otherwise make an
 * initially tracked name point outside the workspace during collection. */
function sourceDirectories(source: string): (dir: string) => boolean {
  const directories = new Map<string, boolean>([[source, true]]);
  function isDirectory(dir: string): boolean {
    const known = directories.get(dir);
    if (known !== undefined) return known;
    const present = isDirectory(dirname(dir)) && lstatSync(dir, { throwIfNoEntry: false })?.isDirectory() === true;
    directories.set(dir, present);
    return present;
  }
  return isDirectory;
}

/** Git lists nested worktrees as a single path. Ask each one which files belong
 * to it. An empty index applies the root's .gitignore when it has no repository. */
async function listSource(root: string, emptyRepo: string): Promise<Set<string>> {
  const paths = new Set<string>();
  const isDirectory = sourceDirectories(root);
  async function visit(dir: string): Promise<void> {
    const metadata = join(dir, '.git');
    const gitDir = existsSync(metadata) ? metadata : emptyRepo;
    const { stdout } = await execa('git', [
      '-c', 'core.excludesFile=/dev/null', '-c', 'core.fsmonitor=false',
      '--git-dir', gitDir, '--work-tree', dir, 'ls-files', '-z', '--cached', '--others', '--exclude-standard',
    ], { cwd: dir });
    for (const name of new Set(stdout.split('\0').filter(Boolean))) {
      const file = resolve(dir, name);
      if (isDirectory(file)) {
        if (existsSync(join(file, '.git'))) await visit(file);
      } else if (isDirectory(dirname(file))) {
        paths.add(relative(root, file));
      }
    }
  }
  await visit(root);
  return paths;
}

/** Never follow an ancestor symlink while looking up an old path which has since
 * been removed or replaced. Git itself represents links by their target text. */
function project(source: string, destination: string, names: Set<string>): void {
  mkdirSync(destination);
  const isDirectory = sourceDirectories(source);
  for (const name of names) {
    const src = join(source, name);
    if (!isDirectory(dirname(src))) continue;
    const stat = lstatSync(src, { throwIfNoEntry: false });
    if (!stat || (!stat.isFile() && !stat.isSymbolicLink())) continue;
    const dest = join(destination, name);
    mkdirSync(dirname(dest), { recursive: true });
    if (stat.isSymbolicLink()) {
      symlinkSync(readlinkSync(src), dest);
    } else {
      // A hard link is only a shortcut. It fails across filesystems (EXDEV) and, on Linux with
      // protected_hardlinks, with EPERM for a file the user owns no part of, such as one a
      // container wrote as root into the bind-mounted repository. Copying reads the same bytes.
      try { linkSync(src, dest); } catch { copyFileSync(src, dest); }
    }
  }
}

/** Diff file contents relative to the original snapshot, even after an agent
 * changes a repository's index, commits a change, or starts ignoring source. */
export async function computeGitSourceDiff(snapshot: string, workspace: string): Promise<string> {
  snapshot = resolve(snapshot);
  workspace = resolve(workspace);
  const temp = mkdtempSync(join(tmpdir(), 'curiocity-git-diff-'));
  try {
    const empty = join(temp, 'empty.git');
    await execa('git', ['init', '-q', '--bare', empty]);
    const [before, after] = await Promise.all([listSource(snapshot, empty), listSource(workspace, empty)]);
    project(snapshot, join(temp, 'before'), before);
    project(workspace, join(temp, 'after'), new Set([...before, ...after]));
    const diff = await execa('git', ['diff', '--no-index', '--no-ext-diff', '--no-textconv', '--no-renames',
      '--', 'before', 'after'], { cwd: temp, reject: false });
    if (diff.exitCode !== 0 && (diff.exitCode !== 1 || diff.isMaxBuffer)) {
      throw new Error('Git could not produce a complete workspace diff');
    }
    return diff.stdout;
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
