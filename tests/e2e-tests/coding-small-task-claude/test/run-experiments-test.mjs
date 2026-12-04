#!/usr/bin/env node
// Offline tests for lib/experiments.mjs (L3: method file step 10, "set S-CC-06 to done in
// EXPERIMENTS.md" -- that run's own detail-row Status cell only, nothing else in the file).
// Every fixture here is a throwaway temp file, never the real, tracked
// rosetta-benchmarks/saleor/EXPERIMENTS.md.
//
// Usage: node test/run-experiments-test.mjs
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as E from '../lib/experiments.mjs';

let failures = 0;
function check(label, cond, detail) {
  if (cond) console.log(`ok - ${label}`);
  else {
    failures++;
    console.log(`NOT OK - ${label}${detail ? ': ' + detail : ''}`);
  }
}

// A fixture modeled closely on the real EXPERIMENTS.md shape: a summary table near the top
// whose row also contains the bare run ID among several others, and the real run-detail
// table further down with one row per run ID and the Status cell last.
function fixture(statusCell) {
  return (
    '# EXPERIMENTS.md (fixture, not the tracked file)\n\n' +
    '## 1. Methods\n\n' +
    '| Method | Install | Claude setup | Copilot setup | Small CC | Small CP | Large CC | Large CP |\n' +
    '| --- | --- | --- | --- | --- | --- | --- | --- |\n' +
    '| Rosetta | plugin `rosetta` 3.1.17 only | Plugin | Plugin | `S-CC-06` | `S-CP-06` | `L-CC-06` | `L-CP-06` |\n\n' +
    '## 2. Run list\n\n' +
    '| # | Run ID | Task | Runner | Model · effort | Method | Run folder | Status |\n' +
    '| ---: | --- | --- | --- | --- | --- | --- | --- |\n' +
    '| 5 | `S-CC-05` | Small — product storage conditions | Claude Code | Sonnet 5.5 · medium | AWS AI-DLC | `runs/small-storage-conditions/claude-code/aws-ai-dlc/` | stopped by the operator |\n' +
    `| 6 | \`S-CC-06\` | Small — product storage conditions | Claude Code | Sonnet 5.5 · medium | Rosetta Flow | \`runs/small-storage-conditions/claude-code/rosetta-flow/\` | ${statusCell} |\n` +
    '| 7 | `S-CC-07` | Small — product storage conditions | Claude Code | Sonnet 5.5 · medium | Rosetta Light | `runs/small-storage-conditions/claude-code/rosetta-light/` | done |\n'
  );
}

const dir = mkdtempSync(join(tmpdir(), 'experiments-test-'));
try {
  // ================= 1. experimentsMdPath() honors BENCH_EXPERIMENTS_MD =================
  process.env.BENCH_EXPERIMENTS_MD = join(dir, 'does-not-exist.md');
  check('1.1 experimentsMdPath() honors BENCH_EXPERIMENTS_MD', E.experimentsMdPath() === join(dir, 'does-not-exist.md'));
  delete process.env.BENCH_EXPERIMENTS_MD;

  // ================= 2. not-yet-done row -> set to "done", that cell only =================
  {
    const path = join(dir, 'fixture1.md');
    writeFileSync(path, fixture('not started'));
    const before = readFileSync(path, 'utf8');
    const changed = E.setRunStatusDone(path, 'S-CC-06');
    const after = readFileSync(path, 'utf8');
    check('2.1 returns true (file changed)', changed === true);
    check('2.2 row 6 status cell now says done', /\| 6 \|[^\n]*\| done /.test(after), after.match(/\| 6 \|.*/)?.[0]);
    check('2.3 row 5 (a different run) is byte-for-byte unchanged', after.includes('| 5 | `S-CC-05` | Small — product storage conditions | Claude Code | Sonnet 5.5 · medium | AWS AI-DLC | `runs/small-storage-conditions/claude-code/aws-ai-dlc/` | stopped by the operator |'));
    check('2.4 row 7 (a different run) is byte-for-byte unchanged', after.includes('| 7 | `S-CC-07` | Small — product storage conditions | Claude Code | Sonnet 5.5 · medium | Rosetta Light | `runs/small-storage-conditions/claude-code/rosetta-light/` | done |'));
    check('2.5 the summary-table row (## 1. Methods) with the bare run ID is untouched', after.includes('| Rosetta | plugin `rosetta` 3.1.17 only | Plugin | Plugin | `S-CC-06` | `S-CP-06` | `L-CC-06` | `L-CP-06` |'));
    const beforeLines = before.split('\n');
    const afterLines = after.split('\n');
    const diffLines = beforeLines.filter((l, i) => l !== afterLines[i]);
    check(
      '2.6 exactly one line changed in the whole file, and only its Status cell',
      diffLines.length === 1 && diffLines[0].includes('not started') && afterLines.length === beforeLines.length,
      JSON.stringify(diffLines),
    );
  }

  // ================= 3. already-done row (plain "done") -> no-op =================
  {
    const path = join(dir, 'fixture2.md');
    writeFileSync(path, fixture('done'));
    const before = readFileSync(path, 'utf8');
    const changed = E.setRunStatusDone(path, 'S-CC-06');
    check('3.1 returns false (no-op)', changed === false);
    check('3.2 file byte-for-byte unchanged', readFileSync(path, 'utf8') === before);
  }

  // ================= 4. already-done row WITH rich commentary -> never clobbered =================
  {
    const path = join(dir, 'fixture3.md');
    const commentary = 'done (rerun 2026-11-03, replaces the run of 2026-10-21; 0 follow-ups, 7/7 hidden first pass, 8/8 done checks; score 5, merge-ready)';
    writeFileSync(path, fixture(commentary));
    const before = readFileSync(path, 'utf8');
    const changed = E.setRunStatusDone(path, 'S-CC-06');
    check('4.1 returns false (no-op)', changed === false);
    check('4.2 the rich commentary is preserved exactly', readFileSync(path, 'utf8') === before);
  }

  // ================= 5. unknown run id -> throws =================
  {
    const path = join(dir, 'fixture4.md');
    writeFileSync(path, fixture('not started'));
    let threw = false;
    try {
      E.setRunStatusDone(path, 'S-CC-99');
    } catch {
      threw = true;
    }
    check('5.1 throws for a run ID with no detail row', threw);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
