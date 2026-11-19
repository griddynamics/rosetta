#!/usr/bin/env node
// Offline test of the `save`/`report`/`after-run`/`finalize` evaluators and the teardown
// fallback, against a temp RUN dir (`BENCH_RUN_DIR`, never the real `runs/.../rosetta-flow/`
// folder) and a fake `claude` binary (`BENCH_CLAUDE_BIN`). Does not run `bench.sh`,
// `collect-results.py` for real success (no local stack here), or any real `claude -p` call.
//
// Usage: node test/run-evaluators-test.mjs
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, rmSync, copyFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const TEMPLATE = join(ROOT, '..', 'templates', 'run-report-small.md');
const FAKE_CLAUDE = join(__dirname, 'fake-claude.mjs');

let failures = 0;
function check(label, cond, detail) {
  if (cond) console.log(`ok - ${label}`);
  else {
    failures++;
    console.log(`NOT OK - ${label}${detail ? ': ' + detail : ''}`);
  }
}

function runNode(script, env, input = '{}') {
  const r = spawnSync('node', [script], { cwd: ROOT, env, input, encoding: 'utf8', timeout: 30_000 });
  return r;
}

const run = mkdtempSync(join(tmpdir(), 'bench-eval-test-'));
mkdirSync(join(run, 'session'), { recursive: true });
copyFileSync(TEMPLATE, join(run, 'report.md'));
writeFileSync(
  join(run, 'session', 'controller-state.json'),
  JSON.stringify(
    {
      stage: 'done',
      replies: 2,
      idleContinues: 0,
      followupsSent: 0,
      questions: [{ question: 'q1', source: 'hidden', rows: [1] }],
      methodSteps: 1,
      helperCostUsd: 0.42,
      marks: { 1: { row: 1, mark: 'asked', matches: 'yes', evidence: 'asked' } },
      usageT1: { total_cost_usd: 0.1, modelUsage: { 'claude-sonnet-5-5': { inputTokens: 100, outputTokens: 50, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 0.1 } } },
      usageT2: { total_cost_usd: 0.2, modelUsage: { 'claude-sonnet-5-5': { inputTokens: 200, outputTokens: 100, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 0.2 } } },
      operatorVerdict: 'pass',
      operatorCheckRounds: 1,
    },
    null,
    1,
  ),
);
// report.mjs reads the T1/T2 fields from report.md via R.getField; set them as the
// controller would have (R.setFields) before report.mjs runs.
{
  const text = readFileSync(join(run, 'report.md'), 'utf8');
  writeFileSync(join(run, 'report.md'), text.replace(/^t1:.*$/m, 't1: 2026-11-19T10:00').replace(/^t2:.*$/m, 't2: 2026-11-19T11:00'));
}

const fakeBenchDir = mkdtempSync(join(tmpdir(), 'bench-eval-test-benchdir-'));
const baseEnv = { ...process.env, BENCH_RUN_DIR: run, BENCH_CLAUDE_BIN: FAKE_CLAUDE, BENCH_DIR_OVERRIDE: fakeBenchDir };

// 1. save.mjs: step 10 bash will fail gracefully (no real $BENCH_DIR), but save.mjs must
//    still exit 0 (step 10 is informational; only an unwritable report is fatal).
{
  const r = runNode(join(ROOT, 'evaluators', 'save.mjs'), baseEnv);
  check('save.mjs exits 0', r.status === 0, `status=${r.status} stderr=${(r.stderr || '').slice(0, 200)}`);
  let out = {};
  try {
    out = JSON.parse(r.stdout);
  } catch {}
  check('save.mjs prints a values array', Array.isArray(out.values), JSON.stringify(out));
  check('save.mjs left a marker file', existsSync(join(run, 'session', '.save-done')));
}

// 2. save.mjs again: idempotent (skipped)
{
  const r = runNode(join(ROOT, 'evaluators', 'save.mjs'), baseEnv);
  const out = JSON.parse(r.stdout);
  const skipped = out.values.find((v) => v.name === 'save_skipped');
  check('save.mjs second call is skipped (idempotent)', skipped && skipped.value === 100, JSON.stringify(out));
}

// 3. report.mjs: fills the data block + usage table + notes
{
  const r = runNode(join(ROOT, 'evaluators', 'report.mjs'), baseEnv, JSON.stringify({ agentModel: 'claude-sonnet-5-5', sessionId: 'abc' }));
  check('report.mjs exits 0', r.status === 0, `stderr=${(r.stderr || '').slice(0, 300)}`);
  const report = readFileSync(join(run, 'report.md'), 'utf8');
  check('report.mjs set status', /^status: done$/m.test(report), report.match(/^status:.*$/m)?.[0]);
  check('report.mjs set t1_cost_usd', /^t1_cost_usd: 0\.1$/m.test(report));
  check('report.mjs added a note about Curiocity + /usage rounding', report.includes('Automated run (Curiocity S-CC-06'));
  check('report.mjs wrote the usage table row', report.includes('| claude-sonnet-5-5 | main |'));
}

// 4. after-run.mjs: status is "done" (report.mjs just set it) -> it will try a real helper
//    session via the fake claude binary. fake-claude's generic branch returns a plain
//    `result`, not "after-run: done", so after_run_ok should be 0 but the call must not
//    crash the evaluator (exit 0 either way, since after-run problems are informational).
{
  const r = runNode(join(ROOT, 'evaluators', 'after-run.mjs'), baseEnv);
  check('after-run.mjs exits 0', r.status === 0, `stderr=${(r.stderr || '').slice(0, 300)} stdout=${r.stdout}`);
}

// 5. finalize.mjs: adds the helper-cost note; collect-results.py will fail (no real run
//    folder layout), but finalize.mjs must still exit 0 and report the failure as a note.
{
  const r = runNode(join(ROOT, 'evaluators', 'finalize.mjs'), baseEnv);
  check('finalize.mjs exits 0', r.status === 0, `stderr=${(r.stderr || '').slice(0, 300)}`);
  const report = readFileSync(join(run, 'report.md'), 'utf8');
  check('finalize.mjs added the helper-cost note', report.includes('Helper sessions (claude-opus-5-5'));
}

// 6. teardown-fallback.mjs: save already ran (marker present) -> no-op
{
  const r = spawnSync('node', [join(ROOT, 'evaluators', 'teardown-fallback.mjs')], { cwd: ROOT, env: baseEnv, encoding: 'utf8' });
  check('teardown-fallback.mjs is a no-op when save already ran', r.status === 0 && /already ran/.test(r.stdout), r.stdout);
}

// 7. teardown-fallback.mjs on a FRESH run dir where save never ran -> runs save + report
{
  const run2 = mkdtempSync(join(tmpdir(), 'bench-eval-test2-'));
  mkdirSync(join(run2, 'session'), { recursive: true });
  copyFileSync(TEMPLATE, join(run2, 'report.md'));
  writeFileSync(join(run2, 'session', 'controller-state.json'), JSON.stringify({ stage: 'drive', endStatus: 'timeout', helperCostUsd: 0 }, null, 1));
  const env2 = { ...process.env, BENCH_RUN_DIR: run2, BENCH_CLAUDE_BIN: FAKE_CLAUDE, BENCH_DIR_OVERRIDE: fakeBenchDir };
  const r = spawnSync('node', [join(ROOT, 'evaluators', 'teardown-fallback.mjs')], { cwd: ROOT, env: env2, encoding: 'utf8' });
  check('teardown-fallback.mjs runs save+report when save never ran', r.status === 0 && existsSync(join(run2, 'session', '.save-done')), r.stdout + r.stderr);
  const report2 = readFileSync(join(run2, 'report.md'), 'utf8');
  check('teardown-fallback.mjs set status to the stored endStatus', /^status: timeout$/m.test(report2), report2.match(/^status:.*$/m)?.[0]);
  rmSync(run2, { recursive: true, force: true });
}

rmSync(run, { recursive: true, force: true });
rmSync(fakeBenchDir, { recursive: true, force: true });
console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
