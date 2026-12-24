// NFR-0013 — generate(): one source read per origin per mode; no cache shared between calls
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { generate } from '../../src/generate.js';
import type { ResolvedSources } from '../../src/types.js';
import { copyDirSync } from '../helpers/cust-repo.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.join(__dirname, '..', 'fixtures');
const TARGETS = ['template-claude', 'template-cursor', 'template-copilot', 'template-codex', 'template-antigravity'];

function buildRepo(): string {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'gen-readcache-'));
  const core = path.join(repo, 'instructions', 'r3', 'core');
  fs.mkdirSync(core, { recursive: true });
  copyDirSync(path.join(FIXTURES_DIR, 'sample-instructions', 'base', 'core'), core);
  const plugins = path.join(repo, 'src', 'rosettify-plugins', 'plugins');
  for (const t of TARGETS) {
    const src = path.join(FIXTURES_DIR, 'sample-plugins', t);
    if (fs.existsSync(src)) copyDirSync(src, path.join(plugins, t));
  }
  for (const ide of ['claude', 'cursor', 'copilot', 'codex', 'antigravity']) {
    fs.mkdirSync(path.join(repo, 'src', 'hooks', 'dist', 'bundles', ide), { recursive: true });
  }
  fs.copyFileSync(
    path.join(FIXTURES_DIR, 'sample-plugins.json'),
    path.join(repo, 'src', 'rosettify-plugins', 'plugins.json'),
  );
  fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
  return repo;
}

function sources(repo: string, outputDir: string): ResolvedSources {
  return {
    instructionsSource: path.join(repo, 'instructions'),
    pluginsSource: path.join(repo, 'src', 'rosettify-plugins', 'plugins'),
    hooksSource: path.join(repo, 'src', 'hooks'),
    outputDir,
    profileSource: path.join(repo, 'src', 'rosettify-plugins', 'profiles'),
    configPath: path.join(repo, 'src', 'rosettify-plugins', 'plugins.json'),
  };
}

function run(repo: string, out: string): Promise<number> {
  return generate({
    sources: sources(repo, out),
    release: 'r3',
    domain: 'core',
    dryRun: false,
    verbose: false,
    deterministicHooks: false,
  });
}

function rulesFile(repo: string): string {
  return path.join(repo, 'instructions', 'r3', 'core', 'rules', 'plugin-files-mode.md');
}

describe('generate() source-read cache (NFR-0013)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('a source edited between two generate() calls shows up in the second output', async () => {
    const repo = buildRepo();
    try {
      const file = rulesFile(repo);
      expect(await run(repo, path.join(repo, 'out1'))).toBe(0);
      fs.appendFileSync(file, '\nEDITED-BETWEEN-RUNS-MARKER\n');
      expect(await run(repo, path.join(repo, 'out2'))).toBe(0);
      const grep = (out: string): boolean =>
        fs.readdirSync(out, { recursive: true, encoding: 'utf-8' }).some((rel) => {
          const p = path.join(out, rel);
          return fs.statSync(p).isFile() && fs.readFileSync(p, 'utf-8').includes('EDITED-BETWEEN-RUNS-MARKER');
        });
      expect(grep(path.join(repo, 'out1'))).toBe(false);
      expect(grep(path.join(repo, 'out2'))).toBe(true);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  it('reads each instruction source origin at most once per mode during one call', async () => {
    const repo = buildRepo();
    try {
      const root = path.join(repo, 'instructions') + path.sep;
      const spy = vi.spyOn(fs, 'readFileSync');
      expect(await run(repo, path.join(repo, 'out'))).toBe(0);
      const counts = new Map<string, number>();
      for (const call of spy.mock.calls) {
        const origin = call[0];
        if (typeof origin !== 'string' || !origin.startsWith(root)) continue;
        const key = `${call[1] ? 'text' : 'bin'}:${origin}`;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      expect(counts.size).toBeGreaterThan(0);
      for (const [key, n] of counts) expect(n, key).toBe(1);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });
});
