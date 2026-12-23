// FR-CLI-0002, FR-CLI-0041 — generate() catch block when a processor throws synchronously
//
// Separate file because vi.mock is hoisted at the module level and would interfere
// with the real buildSpecsForSet used by other generate.test.ts scenarios.
//
// Sequence diagram:
//   test → generate() → buildSpecsForSet [mocked: injects throwingProcessor as first step]
//                     → for (spec of specs)
//                         → for (processor of pipeline)
//                             throwingProcessor() throws Error
//                         → catch(err): push hard GenError, anyError=true, continue
//   → generate() returns 1
//
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import type { ResolvedSources, PluginSpec } from '../../src/types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.join(__dirname, '..', 'fixtures');
const SAMPLE_INSTRUCTIONS_DIR = path.join(FIXTURES_DIR, 'sample-instructions');
const SAMPLE_PLUGINS_DIR = path.join(FIXTURES_DIR, 'sample-plugins');

function copyDirSync(src: string, dest: string): void {
  if (!fs.existsSync(src)) return;
  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      fs.mkdirSync(destPath, { recursive: true });
      copyDirSync(srcPath, destPath);
    } else {
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function buildFakeRepo(): string {
  const tmpRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'gen-throw-'));

  const instrBaseCore = path.join(tmpRepo, 'instructions', 'r3', 'core');
  fs.mkdirSync(instrBaseCore, { recursive: true });
  copyDirSync(path.join(SAMPLE_INSTRUCTIONS_DIR, 'base', 'core'), instrBaseCore);

  const pluginsRoot = path.join(tmpRepo, 'src', 'rosettify-plugins', 'plugins');
  fs.mkdirSync(pluginsRoot, { recursive: true });
  for (const target of ['template-claude', 'template-cursor', 'template-copilot', 'template-codex', 'template-antigravity']) {
    const src = path.join(SAMPLE_PLUGINS_DIR, target);
    if (fs.existsSync(src)) {
      const dest = path.join(pluginsRoot, target);
      fs.mkdirSync(dest, { recursive: true });
      copyDirSync(src, dest);
    }
  }

  for (const ide of ['claude', 'cursor', 'copilot', 'codex', 'antigravity']) {
    fs.mkdirSync(path.join(tmpRepo, 'src', 'hooks', 'dist', 'bundles', ide), { recursive: true });
  }

  // DATA-CFG-0007: every run loads a plugin-set catalog at pre-flight.
  fs.copyFileSync(
    path.join(FIXTURES_DIR, 'sample-plugins.json'),
    path.join(tmpRepo, 'src', 'rosettify-plugins', 'plugins.json'),
  );

  fs.mkdirSync(path.join(tmpRepo, '.git'), { recursive: true });
  return tmpRepo;
}

function buildSources(repoRoot: string, outputDir: string): ResolvedSources {
  return {
    instructionsSource: path.join(repoRoot, 'instructions'),
    pluginsSource: path.join(repoRoot, 'src', 'rosettify-plugins', 'plugins'),
    hooksSource: path.join(repoRoot, 'src', 'hooks'),
    outputDir,
    profileSource: path.join(repoRoot, 'src', 'rosettify-plugins', 'profiles'),
    configPath: path.join(repoRoot, 'src', 'rosettify-plugins', 'plugins.json'),
  };
}

// vi.mock is hoisted — inject a mock for targets.js that wraps the real buildSpecsForSet
// and inserts a throwing processor as the first step of the first spec.
const injected = vi.hoisted(() => ({ throws: 0 }));

vi.mock('../../src/spec/targets.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../src/spec/targets.js')>();
  return {
    ...original,
    buildSpecsForSet: (...args: Parameters<typeof original.buildSpecsForSet>) => {
      const specs = original.buildSpecsForSet(...args);
      if (specs.length === 0) return specs;

      // Replace the first spec's pipeline with a throwing processor as step 1
      const firstSpec = specs[0];
      function throwsAlways() {
        injected.throws += 1;
        throw new Error('Injected processor failure for test');
      }
      const patchedSpec: PluginSpec = {
        ...firstSpec,
        // Keep remaining processors so other specs (specs[1..]) run normally
        pluginProcessors: [throwsAlways],
      };
      return [patchedSpec, ...specs.slice(1)];
    },
  };
});

describe('generate() — processor throws synchronously (lines 91-99 catch block)', () => {
  let tmpRepo: string;
  let outputDir: string;

  beforeEach(() => {
    tmpRepo = buildFakeRepo();
    outputDir = path.join(tmpRepo, 'out-proc-throw');
  });

  afterEach(() => {
    if (tmpRepo) fs.rmSync(tmpRepo, { recursive: true, force: true });
  });

  it('processor throw → hard GenError added, exit code 1 returned (FR-CLI-0041)', async () => {
    // Step 1: generate() runs the mocked buildSpecsForSet which returns a spec
    //         where the first processor always throws.
    // Step 2: The try/catch in generate.ts catches the throw for that target.
    // Step 3: A hard error is appended to allErrors, anyError = true, and the loop continues.
    // Step 4: generate() returns 1 (exit failure).
    const { generate } = await import('../../src/generate.js');
    const { PassThrough } = await import('stream');

    // Non-throwing specs still run their real pipeline (incl. the dry-run dump);
    // discard that output so this exit-code test stays quiet (FR-ARCH-0045).
    const discard = new PassThrough();
    discard.resume();

    // Capture stderr: exit 1 alone also fires on any pre-flight failure (for example a missing
    // catalog), so the test must prove the run got past pre-flight to the injected processor.
    const stderrChunks: string[] = [];
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => {
      stderrChunks.push(String(chunk));
      return true;
    });

    const code = await generate({
      sources: buildSources(tmpRepo, outputDir),
      release: 'r3',
      domain: 'core',
      dryRun: true,
      verbose: false,
      out: discard,
    });

    stderrSpy.mockRestore();
    const stderr = stderrChunks.join('');

    // Hard error from the thrown processor → exit code must be 1
    expect(code).toBe(1);
    expect(stderr).not.toContain('Failed to load plugin sets');
    // The injected processor must have run — exit 1 from an earlier pre-flight failure is not proof.
    expect(injected.throws).toBeGreaterThan(0);
  });
});
