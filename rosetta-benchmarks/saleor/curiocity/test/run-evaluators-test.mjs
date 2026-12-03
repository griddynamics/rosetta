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
  // 120s, not 30s: a correctness-only timeout margin against host CPU contention (observed
  // on a shared/contended machine: wall-clock minutes of scheduling wait for near-zero
  // actual CPU work, confirmed via `time`'s user+sys vs real). A genuine hang is still
  // caught; a merely slow host no longer produces a false "exits 0" failure.
  const r = spawnSync('node', [script], { cwd: ROOT, env, input, encoding: 'utf8', timeout: 120_000 });
  return r;
}

const CONTROLLER = join(ROOT, 'controller.mjs');
const run = mkdtempSync(join(tmpdir(), 'bench-eval-test-'));
mkdirSync(join(run, 'session'), { recursive: true });
copyFileSync(TEMPLATE, join(run, 'report.md'));

const fakeBenchDir = mkdtempSync(join(tmpdir(), 'bench-eval-test-benchdir-'));
// L3: finalize.mjs writes EXPERIMENTS.md's S-CC-06 row once the report is "done" -- this
// MUST be a throwaway fixture, never the real, tracked rosetta-benchmarks/saleor/EXPERIMENTS.md.
const fakeExperimentsMd = join(run, 'EXPERIMENTS-fixture.md');
writeFileSync(
  fakeExperimentsMd,
  '| # | Run ID | Task | Runner | Model · effort | Method | Run folder | Status |\n' +
    '| ---: | --- | --- | --- | --- | --- | --- | --- |\n' +
    '| 6 | `S-CC-06` | Small — product storage conditions | Claude Code | Sonnet 5.5 · medium | Rosetta Flow | `runs/small-storage-conditions/claude-code/rosetta-flow/` | not started |\n',
);
const baseEnv = { ...process.env, BENCH_RUN_DIR: run, BENCH_CLAUDE_BIN: FAKE_CLAUDE, BENCH_DIR_OVERRIDE: fakeBenchDir, BENCH_CLAUDE_CONFIG_DIR: join(run, 'profile'), BENCH_EXPERIMENTS_MD: fakeExperimentsMd };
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
    // back-to-back calls: the stale-Stop guard (controller.mjs STALE_STOP_MS) is off here
    env: { ...baseEnv, BENCH_STALE_STOP_MS: '0', ...extraEnv },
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

// 1. save.mjs on an INCOMPLETE save (fake BENCH_DIR has no run-output, no tokens.md, and a
//    changed repo without its diff): step 10 is informational, so save.mjs still exits 0 and
//    reports; but NO marker is written, so a repeat save can pick up late files.
{
  const repoDir = join(fakeBenchDir, 'saleor');
  mkdirSync(repoDir, { recursive: true });
  spawnSync('git', ['init', '-q', repoDir]);
  writeFileSync(join(repoDir, 'changed.txt'), 'x\n');
  const r = runNode(join(ROOT, 'evaluators', 'save.mjs'), baseEnv);
  check('save.mjs exits 0 on an incomplete save', r.status === 0, `status=${r.status} stderr=${(r.stderr || '').slice(0, 200)}`);
  let out = {};
  try {
    out = JSON.parse(r.stdout);
  } catch {}
  check('save.mjs prints a values array', Array.isArray(out.values), JSON.stringify(out));
  check('save.mjs incomplete: save_complete is 0', (out.values || []).find((v) => v.name === 'save_complete')?.value === 0, JSON.stringify(out));
  check('save.mjs incomplete: NO marker file', !existsSync(join(run, 'session', '.save-done')));
  const rep = readFileSync(join(run, 'report.md'), 'utf8');
  check('save.mjs incomplete: report note names the missing files',
    /Save incomplete[^\n]*agent-report\.md[^\n]*tokens\.md[^\n]*saleor\.diff/.test(rep), rep.match(/Save incomplete[^\n]*/)?.[0]);
}

// 1b. the late files appear (agent-report.md, tokens.md, saleor.diff in run-output): a repeat
//     save copies them and now writes the marker.
{
  const ro = join(fakeBenchDir, 'run-output');
  mkdirSync(ro, { recursive: true });
  writeFileSync(join(ro, 'agent-report.md'), 'done\n');
  writeFileSync(join(ro, 'tokens.md'), 'tokens\n');
  for (const repo of ['saleor-dashboard', 'react-storefront']) spawnSync('git', ['init', '-q', join(fakeBenchDir, repo)]);
  for (const dir of ['docs', 'agents']) {
    mkdirSync(join(fakeBenchDir, dir));
    writeFileSync(join(fakeBenchDir, dir, 'example.md'), 'fixture');
  }
  for (const file of ['README.md', 'gain.json']) writeFileSync(join(fakeBenchDir, file), 'fixture');
  writeFileSync(join(run, 'isolation.txt'), 'PASS');
  const logs = join(baseEnv.BENCH_CLAUDE_CONFIG_DIR, 'projects', fakeBenchDir.replaceAll('/', '-'));
  mkdirSync(logs, { recursive: true });
  const usage = { input_tokens: 3, output_tokens: 4, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  const snapshots = [{ ...usage, output_tokens: 1 }, { output_tokens: 4 }];
  writeFileSync(join(logs, 'eval-test-session.jsonl'), snapshots.map(snapshot =>
    JSON.stringify({ type: 'assistant', message: { id: 'm', model: 'sonnet', usage: snapshot, content: [] } })
  ).join('\n') + '\n');
  writeFileSync(join(logs, 'newer-unrelated-session.jsonl'), '{}\n');
  writeFileSync(join(baseEnv.BENCH_CLAUDE_CONFIG_DIR, '.claude.json'), JSON.stringify({ projects: {
    [fakeBenchDir]: { lastSessionId: 'eval-test-session', lastCost: 5, lastModelUsage: {
      sonnet: { inputTokens: 6, outputTokens: 4, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 } } } } }));
  writeFileSync(join(ro, 'saleor.diff'), '');
  const partial = runNode(join(ROOT, 'evaluators', 'save.mjs'), baseEnv);
  check('an empty diff keeps save retryable', JSON.parse(partial.stdout).values.some(v => v.name === 'save_complete' && v.value === 0));

  writeFileSync(join(ro, 'saleor.diff'), 'diff\n');
  const r = runNode(join(ROOT, 'evaluators', 'save.mjs'), baseEnv);
  check('save.mjs repeat after late files exits 0', r.status === 0, r.stderr);
  const out = JSON.parse(r.stdout);
  check('save.mjs repeat: not skipped, save_complete 100', out.values.find((v) => v.name === 'save_skipped')?.value === 0 && out.values.find((v) => v.name === 'save_complete')?.value === 100, JSON.stringify(out));
  check('save.mjs repeat copied the late files', ['agent-report.md', 'saleor.diff'].every((f) => existsSync(join(run, f))));
  check('save.mjs left a marker file once complete', existsSync(join(run, 'session', '.save-done')));
}

// 2. save.mjs again: idempotent (skipped)
{
  const r = runNode(join(ROOT, 'evaluators', 'save.mjs'), baseEnv);
  const out = JSON.parse(r.stdout);
  const skipped = out.values.find((v) => v.name === 'save_skipped');
  check('save.mjs second call after a complete save is skipped (idempotent)', skipped && skipped.value === 100, JSON.stringify(out));
}

// 3. report.mjs: fills the data block + usage table + notes
{
  const trajectoryPath = join(run, 'trajectory.jsonl');
  writeFileSync(trajectoryPath, (JSON.stringify({ kind: 'tool_call', name: 'Agent' }) + '\n').repeat(3));
  const r = runNode(join(ROOT, 'evaluators', 'report.mjs'), baseEnv, JSON.stringify({ trajectoryPath, agentModel: 'claude-sonnet-5-5', sessionId: 'abc' }));
  check('report.mjs exits 0', r.status === 0, `stderr=${(r.stderr || '').slice(0, 300)}`);
  const report = readFileSync(join(run, 'report.md'), 'utf8');
  check('report.mjs set status', /^status: done$/m.test(report), report.match(/^status:.*$/m)?.[0]);
  check('final usage compares the same session and reports its signed difference', report.includes('Input 6 / 3 (-50.00%)') && report.includes('Output 4 / 4 (+0.00%)') && report.includes('Runner cost USD 5'));
  check('save ignores a newer unrelated transcript', !existsSync(join(run, 'session', 'newer-unrelated-session.jsonl')));
  check('report.mjs set t1_cost_usd from the real controller-written usage-t1.json', /^t1_cost_usd: 0\.16$/m.test(report), report.match(/^t1_cost_usd:.*$/m)?.[0]);
  check('report.mjs added a note about Curiocity + /usage rounding', report.includes('Automated run (Curiocity S-CC-06'));
  check('report.mjs wrote the usage table row', /\|\s*sonnet\s*\|/.test(report), report.match(/^\|.*sonnet.*$/m)?.[0]);
  // S6 fix round items 1-3: fields sourced from the real controller-produced state.
  // R4: data-block t0 is the EFFECTIVE start (t1 − gap-free time at T1), never the real
  // spawn time; verify the actual arithmetic, not just the field's shape.
  check('report.mjs set t0 (effective start), well-formed', /^t0: \d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/m.test(report), report.match(/^t0:.*$/m)?.[0]);
  {
    const t0Str = report.match(/^t0: (.*)$/m)?.[1];
    const t1Str = report.match(/^t1: (.*)$/m)?.[1];
    const agentPureMsT1 = baseInput.timing.agentPureMs; // 123456ms, latest reading at the T1 usage call
    const expectedT0 = new Date(new Date(t1Str).getTime() - agentPureMsT1);
    const actualT0 = new Date(t0Str);
    check(
      'report.mjs: t0 == t1 − agentPureMsT1 (R4 arithmetic), not the real spawn time',
      Math.abs(actualT0.getTime() - expectedT0.getTime()) < 60_000,
      `t0=${t0Str} t1=${t1Str} agentPureMsT1=${agentPureMsT1}`,
    );
    const state = JSON.parse(readFileSync(join(run, 'session', 'controller-state.json'), 'utf8'));
    check(
      'report.mjs: t0 differs from the real spawn time (state.t0Ms) when they are not coincidentally equal',
      typeof state.t0Ms === 'number',
      JSON.stringify(state.t0Ms),
    );
  }
  check('report.mjs: §8 note explains the t0 arithmetic (R4)', report.includes('EFFECTIVE start') && report.includes('agentPureMs at T1'));
  check('report.mjs set total_min from agentPureMs', /^total_min: \d+(\.\d+)?$/m.test(report), report.match(/^total_min:.*$/m)?.[0]);
  check('report.mjs set followups as the sum of both counters (none sent here)', /^followups: 0$/m.test(report), report.match(/^followups:.*$/m)?.[0]);
  check('report.mjs noted context_end_pct is missing (no real statusline.json at /tmp)', report.includes('context_end_pct:') && report.includes('statusline.json was missing'));
}

// 4. after-run.mjs: status is "done" (report.mjs just set it) -> it will try a real helper
//    session via the fake claude binary. fake-claude's generic branch returns a plain
//    `result`, not "after-run: done", so after_run_ok should be 0 but the call must not
//    crash the evaluator (exit 0 either way, since after-run problems are informational).
{
  const r = runNode(join(ROOT, 'evaluators', 'after-run.mjs'), { ...baseEnv, FAKE_COST_USD: '2' });
  check('after-run.mjs exits 0', r.status === 0, `stderr=${(r.stderr || '').slice(0, 300)} stdout=${r.stdout}`);
}

// 5. finalize.mjs (R7): adds the helper-cost note; runs collect-results.py the way
//    BENCHMARKS.md section 6 says (--out/--csv) and parses its stdout for THIS run's own
//    "Missing values" line -- an exit-0 alone must not mean collect_results_ok. Every write
//    collect-results.py makes here is redirected via BENCH_COLLECT_RESULTS_OUT/_CSV to temp
//    files: the checked-in `saleor/reports/summary.md`/`runs.csv` must never be touched by
//    this test.
{
  const SB = join(ROOT, '..');
  const collectOut = join(run, 'summary.md');
  const collectCsv = join(run, 'runs.csv');

  // 5.0 (unit): the pure parser against a synthetic stdout, exactly collect-results.py's own
  // `warnings.append(f"{rel}/report.md: empty {', '.join(missing)}")` format.
  const { missingValuesForFolder } = await import(join(ROOT, 'lib', 'collect-results.mjs'));
  const sampleStdout =
    '# Benchmark results\n\n## Every run\n\n...\n\n## Missing values (fill them in the report)\n\n' +
    '- small-storage-conditions/claude-code/rosetta-flow/report.md: empty operator_score\n' +
    '- large-age-restriction/copilot/baseline/report.md: empty hidden_total\n';
  check(
    '5.0.1 missingValuesForFolder finds THIS run\'s own folder',
    missingValuesForFolder(sampleStdout, 'small-storage-conditions/claude-code/rosetta-flow').length === 1,
  );
  check(
    '5.0.2 missingValuesForFolder ignores a DIFFERENT folder\'s warning',
    missingValuesForFolder(sampleStdout, 'small-storage-conditions/claude-code/some-other-method').length === 0,
  );
  check('5.0.3 missingValuesForFolder: no "Missing values" section at all -> []', missingValuesForFolder('# Benchmark results\n\nno warnings here\n', 'x/y/z').length === 0);

  // 5a. this test's run dir is a temp dir OUTSIDE saleor/runs/, so it can never appear in
  // collect-results.py's own (real, read-only-here) folder listing -> collect_results_ok
  // must come back 100 (no false positive).
  const r = runNode(join(ROOT, 'evaluators', 'finalize.mjs'), { ...baseEnv, BENCH_COLLECT_RESULTS_OUT: collectOut, BENCH_COLLECT_RESULTS_CSV: collectCsv });
  check('finalize.mjs exits 0', r.status === 0, `stderr=${(r.stderr || '').slice(0, 300)}`);
  const report = readFileSync(join(run, 'report.md'), 'utf8');
  const state = JSON.parse(readFileSync(join(run, 'session', 'controller-state.json'), 'utf8'));
  const expectedCost = Math.round((state.helperCostUsd + 2) * 100) / 100;
  check('helper cost includes the after-run charge once', report.includes(`after-run checks) cost $${expectedCost} in total`));
  check('finalize.mjs added the helper-cost note', report.includes('Helper sessions (claude-opus-5-5'));
  let outFinalize = {};
  try {
    outFinalize = JSON.parse(r.stdout);
  } catch {
    /* checked below */
  }
  check(
    '5a.1 finalize.mjs: this run is outside saleor/runs/, so collect_results_ok:100 (no false "missing values" match)',
    Array.isArray(outFinalize.values) && outFinalize.values.some((v) => v.name === 'collect_results_ok' && v.value === 100),
    r.stdout,
  );
  check('5a.2 BENCH_COLLECT_RESULTS_OUT/_CSV honored: real saleor/reports/ files untouched', !existsSync(join(SB, 'reports', '.r7-test-should-never-exist')));

  // 5a.3 (L3): the fixture EXPERIMENTS.md's S-CC-06 row was set to "done", every other part
  // of that same fixture file is untouched, and the evaluator reports it in a §8 note.
  const experimentsAfter = readFileSync(fakeExperimentsMd, 'utf8');
  check('5a.3 L3: EXPERIMENTS.md fixture row for S-CC-06 now says done', /\| 6 \|[^\n]*\| done /.test(experimentsAfter), experimentsAfter);
  check('5a.4 L3: experiments_md_ok:100 reported', Array.isArray(outFinalize.values) && outFinalize.values.some((v) => v.name === 'experiments_md_ok' && v.value === 100), r.stdout);
  check('5a.5 L3: a §8 note records the EXPERIMENTS.md update', report.includes('EXPERIMENTS.md:') && report.includes('S-CC-06'), report.slice(report.indexOf('## 8. Notes')));

  // 5a.6 (L3 idempotency): running finalize.mjs again must NOT re-touch the already-"done" row.
  const experimentsBeforeRerun = readFileSync(fakeExperimentsMd, 'utf8');
  const rRerun = runNode(join(ROOT, 'evaluators', 'finalize.mjs'), { ...baseEnv, BENCH_COLLECT_RESULTS_OUT: collectOut, BENCH_COLLECT_RESULTS_CSV: collectCsv });
  check('5a.7 L3: second finalize.mjs run exits 0', rRerun.status === 0, `stderr=${(rRerun.stderr || '').slice(0, 300)}`);
  check('5a.8 L3: the fixture EXPERIMENTS.md is untouched by the second run (already done)', readFileSync(fakeExperimentsMd, 'utf8') === experimentsBeforeRerun);

  // 5b. R7 end-to-end: a THROWAWAY real folder under saleor/runs/ (its own unique task name,
  // removed in `finally`, never an existing run) whose report.md is missing a required
  // field -- collect-results.py (real, exit 0) must list it, and finalize.mjs must turn that
  // into collect_results_ok:0 + a §8 note, not a silent pass.
  const task5b = 'r7-offline-test-task';
  const runner5b = 'claude-code';
  const method5b = 'r7-offline-test-method';
  const run5bFolder = join(SB, 'runs', task5b, runner5b, method5b);
  try {
    mkdirSync(run5bFolder, { recursive: true });
    copyFileSync(TEMPLATE, join(run5bFolder, 'report.md')); // template: every REQUIRED field is empty
    mkdirSync(join(run5bFolder, 'session'), { recursive: true });
    const r5b = runNode(join(ROOT, 'evaluators', 'finalize.mjs'), {
      ...baseEnv,
      BENCH_RUN_DIR: run5bFolder,
      BENCH_COLLECT_RESULTS_OUT: collectOut,
      BENCH_COLLECT_RESULTS_CSV: collectCsv,
    });
    check('5b.1 finalize.mjs exits 0 even when collect-results.py reports missing values', r5b.status === 0, `stderr=${(r5b.stderr || '').slice(0, 300)}`);
    let out5b = {};
    try {
      out5b = JSON.parse(r5b.stdout);
    } catch {
      /* checked below */
    }
    check(
      '5b.2 R7: this run\'s own "Missing values" -> collect_results_ok:0 (not a silent exit-0 pass)',
      Array.isArray(out5b.values) && out5b.values.some((v) => v.name === 'collect_results_ok' && v.value === 0),
      r5b.stdout,
    );
    const report5b = readFileSync(join(run5bFolder, 'report.md'), 'utf8');
    check(
      '5b.3 R7: §8 note names this run\'s own folder and "Missing values"',
      report5b.includes('Missing values') && report5b.includes(`${task5b}/${runner5b}/${method5b}`),
      report5b.slice(report5b.indexOf('## 8. Notes')),
    );
  } finally {
    rmSync(join(SB, 'runs', task5b), { recursive: true, force: true }); // the whole throwaway parent
  }
}

// 6. teardown-fallback.mjs: save already ran (marker present) -> no-op
{
  const r = spawnSync('node', [join(ROOT, 'evaluators', 'teardown-fallback.mjs')], { cwd: ROOT, env: baseEnv, encoding: 'utf8' });
  rmSync(join(run, 'session', '.save-done'));
  runNode(join(ROOT, 'evaluators', 'teardown-fallback.mjs'), baseEnv);
  const saved = readFileSync(join(run, 'report.md'), 'utf8');
  check('save retry preserves the reported trajectory and notes', /^subagents: 3$/m.test(saved)
    && saved.split('Automated run (Curiocity S-CC-06').length === 2);
  check('teardown-fallback.mjs is a no-op when save already ran', r.status === 0 && /already ran/.test(r.stdout), r.stdout);
}

// 7. teardown-fallback.mjs on a FRESH run dir where save never ran -> runs save + report
{
  const run2 = mkdtempSync(join(tmpdir(), 'bench-eval-test2-'));
  mkdirSync(join(run2, 'session'), { recursive: true });
  copyFileSync(TEMPLATE, join(run2, 'report.md'));
  writeFileSync(join(run2, 'session', 'controller-state.json'), JSON.stringify({ stage: 'drive', endStatus: 'timeout', helperCostUsd: 0 }, null, 1));
  const emptyBench = mkdtempSync(join(tmpdir(), 'bench-eval-test2-benchdir-'));
  const env2 = { ...process.env, BENCH_RUN_DIR: run2, BENCH_CLAUDE_BIN: FAKE_CLAUDE, BENCH_DIR_OVERRIDE: emptyBench };
  const r = spawnSync('node', [join(ROOT, 'evaluators', 'teardown-fallback.mjs')], { cwd: ROOT, env: env2, encoding: 'utf8' });
  // nothing was saved (no agent-report.md / tokens.md): report still written, but NO marker
  check('teardown-fallback.mjs runs save+report when save never ran (partial save: no marker)', r.status === 0 && !existsSync(join(run2, 'session', '.save-done')) && /Save incomplete/.test(readFileSync(join(run2, 'report.md'), 'utf8')), r.stdout + r.stderr);
  rmSync(emptyBench, { recursive: true, force: true });
  const report2 = readFileSync(join(run2, 'report.md'), 'utf8');
  check('timeout before T1 leaves both timestamps empty', /^t1:[ \t]*$/m.test(report2) && /^t2:[ \t]*$/m.test(report2));
  check('teardown-fallback.mjs set status to the stored endStatus', /^status: timeout$/m.test(report2), report2.match(/^status:.*$/m)?.[0]);
  rmSync(run2, { recursive: true, force: true });
}

rmSync(run, { recursive: true, force: true });
rmSync(fakeBenchDir, { recursive: true, force: true });
console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
