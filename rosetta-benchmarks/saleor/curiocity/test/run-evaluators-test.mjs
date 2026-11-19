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

const CONTROLLER = join(ROOT, 'controller.mjs');
const run = mkdtempSync(join(tmpdir(), 'bench-eval-test-'));
mkdirSync(join(run, 'session'), { recursive: true });
copyFileSync(TEMPLATE, join(run, 'report.md'));

const fakeBenchDir = mkdtempSync(join(tmpdir(), 'bench-eval-test-benchdir-'));
const baseEnv = { ...process.env, BENCH_RUN_DIR: run, BENCH_CLAUDE_BIN: FAKE_CLAUDE, BENCH_DIR_OVERRIDE: fakeBenchDir };
delete baseEnv.ANTHROPIC_API_KEY;
delete baseEnv.ANTHROPIC_AUTH_TOKEN;

/** Drive the REAL controller.mjs (not a hand-written state file) through one call, exactly
 *  like test/run-controller-test.mjs's `call()` — so the evaluators below run against a
 *  controller-state.json the controller itself produced (coordinator fix-round ask: "take
 *  at least one state file produced by a real controller test run, not a hand-written
 *  one"). */
function runController(input, extraEnv = {}) {
  const r = spawnSync('node', [CONTROLLER], {
    cwd: ROOT,
    env: { ...baseEnv, ...extraEnv },
    input: JSON.stringify(input),
    encoding: 'utf8',
    timeout: 60_000,
  });
  if (r.status !== 0) throw new Error(`controller.mjs exited ${r.status}: ${r.stderr}`);
  return JSON.parse(r.stdout);
}

const baseInput = {
  turn: 1,
  sessionId: 'eval-test-session',
  transcriptPath: '/tmp/does-not-exist.jsonl',
  workspacePath: '/tmp',
  ctrlDir: '/tmp',
  caseDir: join(ROOT, 'cases', 'S-CC-06-rosetta-flow'),
  qna: [],
  timing: { agentPureMs: 123456, harnessReactMs: 100, elapsedMs: 124000 },
  harnessCostUsd: 0,
  backgroundTasks: [],
};

// Real happy-path sequence (same shape as run-controller-test.mjs's block 7): first done ->
// T1 usage -> hidden-check answered with no missed rows -> (operator-check result
// pre-seeded PASS) -> T2 usage -> post prompt -> final done -> end{status:"done"}.
runController({ ...baseInput, event: 'stop', lastMessage: 'All done, implementation complete.' }, { FAKE_CLASSIFY_KIND: 'done' });
runController({ ...baseInput, event: 'usage', usageScreen: 'sonnet 1.6k in, 755 out, 287.0k cache read, 41.0k cache write\nTotal cost: $0.16' });
{
  const opDir = join(run, 'operator-check', '20261119-000000');
  mkdirSync(opDir, { recursive: true });
  writeFileSync(join(opDir, 'result.md'), 'TC-001 | PASS\nTC-002 | PASS\n');
}
const hiddenRows = JSON.stringify(Array.from({ length: 7 }, (_, i) => ({ row: i + 1, mark: 'covered', matches: 'yes', evidence: 'ok' })));
runController({ ...baseInput, event: 'stop', lastMessage: '1..7 answered' }, { FAKE_HIDDEN_ROWS: hiddenRows });
runController({ ...baseInput, event: 'usage', usageScreen: 'sonnet 2k in, 2k out\nTotal cost: $0.30' });
runController({ ...baseInput, event: 'stop', lastMessage: 'Diffs saved, agent-report.md written.' }, { FAKE_CLASSIFY_KIND: 'done' });

check('setup: the real controller run produced a done state', JSON.parse(readFileSync(join(run, 'session', 'controller-state.json'), 'utf8')).endStatus === 'done');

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
  check('report.mjs set t1_cost_usd from the real controller-written usage-t1.json', /^t1_cost_usd: 0\.16$/m.test(report), report.match(/^t1_cost_usd:.*$/m)?.[0]);
  check('report.mjs added a note about Curiocity + /usage rounding', report.includes('Automated run (Curiocity S-CC-06'));
  check('report.mjs wrote the usage table row', /\|\s*sonnet\s*\|/.test(report), report.match(/^\|.*sonnet.*$/m)?.[0]);
  // S6 fix round items 1-3: fields sourced from the real controller-produced state.
  check('report.mjs set t0 from state.t0Ms', /^t0: \d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/m.test(report), report.match(/^t0:.*$/m)?.[0]);
  check('report.mjs set total_min from agentPureMs', /^total_min: \d+(\.\d+)?$/m.test(report), report.match(/^total_min:.*$/m)?.[0]);
  check('report.mjs set followups as the sum of both counters (none sent here)', /^followups: 0$/m.test(report), report.match(/^followups:.*$/m)?.[0]);
  check('report.mjs noted context_end_pct is missing (no real statusline.json at /tmp)', report.includes('context_end_pct:') && report.includes('statusline.json was missing'));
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
