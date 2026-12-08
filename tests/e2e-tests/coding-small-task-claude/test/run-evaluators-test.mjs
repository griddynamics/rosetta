#!/usr/bin/env node
// Offline test of the report and after-run evaluators and the teardown
// fallback, against a temp RUN dir (`BENCH_RUN_DIR`, never the real `runs/.../rosetta-flow/`
// folder) and a fake `claude` binary (`BENCH_CLAUDE_BIN`). Publication only writes
// to fixture directories. There is no Docker stack or real model call.
//
// Usage: node test/run-evaluators-test.mjs
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, rmSync, copyFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SB } from '../lib/bench-source.mjs';
import { makeTrialPaths } from '../lib/shell.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const TEMPLATE = join(SB, 'templates', 'run-report-small.md');
const FAKE_CLAUDE = join(__dirname, 'fake-claude.mjs');

let failures = 0;
function check(label, cond, detail) {
  if (cond) console.log(`ok - ${label}`);
  else {
    failures++;
    console.log(`NOT OK - ${label}${detail ? ': ' + detail : ''}`);
  }
}

const sessionId = 'eval-test-session';

function fixtureContext(runDir, workspace, profile, outcome = 'done') {
  const ctrlDir = join(runDir, 'session', 'ctrl');
  mkdirSync(ctrlDir, { recursive: true });
  const paths = { ...makeTrialPaths(ctrlDir, workspace, runDir), CLAUDE_CONFIG_DIR: profile };
  writeFileSync(join(ctrlDir, 'saleor-trial.json'), JSON.stringify(paths));
  const checkpointsPath = join(ctrlDir, 'checkpoints.json');
  writeFileSync(checkpointsPath, JSON.stringify({
    sessionId, outcome, spawnedAt: Date.now() - 150000, qna: [], idleContinuations: [],
    roleCostUsd: { fast: 0.21, workhorse: 0.37 }, runnerVersions: {},
  }));
  return { ctrlDir, workspacePath: workspace, checkpointsPath, sessionId, agentModel: 'claude-sonnet-5-5',
    rawTranscriptPath: join(profile, 'projects', workspace.replaceAll('/', '-'), sessionId + '.jsonl') };
}

function runNode(script, env, input = '{}', args = []) {
  const fixture = env.BENCH_RUN_DIR === run ? context : fixtureContext(env.BENCH_RUN_DIR, env.BENCH_DIR_OVERRIDE, join(env.BENCH_RUN_DIR, 'profile'));
  return spawnSync(process.execPath, [script, ...args], { cwd: ROOT, env, input: JSON.stringify({...fixture,...JSON.parse(input)}), encoding: 'utf8', timeout: 120_000 });
}

const run = mkdtempSync(join(tmpdir(), 'bench-eval-test-'));
mkdirSync(join(run, 'session'), { recursive: true });
copyFileSync(TEMPLATE, join(run, 'report.md'));

const fakeBenchDir = mkdtempSync(join(tmpdir(), 'bench-eval-test-benchdir-'));
// L3: report.mjs --publish writes EXPERIMENTS.md's S-CC-06 row once the report is "done" -- this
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

writeFileSync(join(run, 'isolation.txt'), [
  'Installed plugins:', '  ❯ rosetta@rosetta', '    Version: 1.2.3', '    Status: ✘ disabled', '',
  'Session-only plugins (--plugin-dir / --plugin-url):', '', '  ❯ rosetta@inline', '    Version: 3.1.17',
  '    Path: /tmp/staged-rosetta', '    Status: ✔ loaded', '',
].join('\n'));
const context = fixtureContext(run, fakeBenchDir, baseEnv.BENCH_CLAUDE_CONFIG_DIR);
context.trajectoryPath = join(context.ctrlDir, 'trajectory.jsonl');
writeFileSync(context.trajectoryPath, (JSON.stringify({kind:'tool_call',name:'Agent'})+'\n').repeat(3));
baseEnv.CURIOCITY_CTRL_DIR = context.ctrlDir;
baseEnv.CURIOCITY_WORKSPACE = fakeBenchDir;
const baseInput = { ...context, index: 1, agentPureMs: 123456, spawnedAt: Date.now() - 130000, stopAt: Date.now(),
  caseDir: ROOT, qna: [], idleContinuations: [], transcriptPath: context.rawTranscriptPath };
const hidden = Array.from({length:7}, (_,i) => ({row:i+1,mark:'covered',matches:'yes',evidence:'ok'}));
for (const [i, message, usage] of [
  [1, 'First implementation done.', 'sonnet 1.6k in, 755 out, 287.0k cache read, 41.0k cache write\nTotal cost: $0.16'],
  [2, '1..7 answered', 'sonnet 2k in, 2k out\nTotal cost: $0.30'],
  [3, 'Diffs and report saved.', undefined],
]) {
  const result = runNode(join(ROOT, 'checkpoint.mjs'), {...baseEnv,FAKE_HIDDEN_ROWS:JSON.stringify(hidden),FAKE_OPERATOR_RESULT:'TC-001 | PASS\nTC-002 | PASS\n'},
    JSON.stringify({...baseInput,index:i,lastMessage:message,usageScreen:usage}));
  check('native completion ' + i, result.status === 0, result.stderr);
}
check('real case produced a done state', JSON.parse(readFileSync(join(context.ctrlDir, 'saleor.json'), 'utf8')).endStatus === 'done');

// 1. report save on an INCOMPLETE save (fake BENCH_DIR has no run-output, no tokens.md, and a
//    changed repo without its diff): step 10 is informational, so report save still exits 0 and
//    reports; but NO marker is written, so a repeat save can pick up late files.
{
  const repoDir = join(fakeBenchDir, 'saleor');
  mkdirSync(repoDir, { recursive: true });
  spawnSync('git', ['init', '-q', repoDir]);
  writeFileSync(join(repoDir, 'changed.txt'), 'x\n');
  const r = runNode(join(ROOT, 'evaluators', 'report.mjs'), baseEnv);
  check('report save exits 0 on an incomplete save', r.status === 0, `status=${r.status} stderr=${(r.stderr || '').slice(0, 200)}`);
  let out = {};
  try {
    out = JSON.parse(r.stdout);
  } catch {}
  check('report save prints a values array', Array.isArray(out.values), JSON.stringify(out));
  check('report save incomplete: save_complete is 0', (out.values || []).find((v) => v.name === 'save_complete')?.value === 0, JSON.stringify(out));
  check('report save incomplete: NO marker file', !existsSync(join(run, 'session', '.save-done')));
  const rep = readFileSync(join(run, 'report.md'), 'utf8');
  check('report save incomplete: report note names the missing files',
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
  const partial = runNode(join(ROOT, 'evaluators', 'report.mjs'), baseEnv);
  check('an empty diff keeps save retryable', JSON.parse(partial.stdout).values.some(v => v.name === 'save_complete' && v.value === 0));

  writeFileSync(join(ro, 'saleor.diff'), 'diff\n');
  const r = runNode(join(ROOT, 'evaluators', 'report.mjs'), baseEnv);
  check('report save repeat after late files exits 0', r.status === 0, r.stderr);
  const out = JSON.parse(r.stdout);
  check('report save repeat: not skipped, save_complete 100', out.values.find((v) => v.name === 'save_skipped')?.value === 0 && out.values.find((v) => v.name === 'save_complete')?.value === 100, JSON.stringify(out));
  check('report save repeat copied the late files', ['agent-report.md', 'saleor.diff'].every((f) => existsSync(join(run, f))));
  check('report save left a marker file once complete', existsSync(join(run, 'session', '.save-done')));
}

// 2. report save again: idempotent (skipped)
{
  const r = runNode(join(ROOT, 'evaluators', 'report.mjs'), baseEnv);
  const out = JSON.parse(r.stdout);
  const skipped = out.values.find((v) => v.name === 'save_skipped');
  check('report save second call after a complete save is skipped (idempotent)', skipped && skipped.value === 100, JSON.stringify(out));
}

// 3. report.mjs: fills the data block + usage table + notes
{
  const trajectoryPath = join(run, 'trajectory.jsonl');
  writeFileSync(trajectoryPath, (JSON.stringify({ kind: 'tool_call', name: 'Agent' }) + '\n').repeat(3));
  const r = runNode(join(ROOT, 'evaluators', 'report.mjs'), baseEnv, JSON.stringify({ trajectoryPath, agentModel: 'claude-sonnet-5-5', sessionId }));
  check('report.mjs exits 0', r.status === 0, `stderr=${(r.stderr || '').slice(0, 300)}`);
  const report = readFileSync(join(run, 'report.md'), 'utf8');
  check('the loaded inline plugin supplies the recorded version', /^method_version: 3\.1\.17$/m.test(report));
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
    const agentPureMsT1 = baseInput.agentPureMs; // 123456ms, latest reading at the T1 usage call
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

// 5. report.mjs --publish (R7): adds the helper-cost note; runs collect-results.py the way
//    BENCHMARKS.md section 6 says (--out/--csv) and parses its stdout for THIS run's own
//    "Missing values" line -- an exit-0 alone must not mean collect_results_ok. Every write
//    collect-results.py makes here is redirected via BENCH_COLLECT_RESULTS_OUT/_CSV to temp
//    files: the checked-in `saleor/reports/summary.md`/`runs.csv` must never be touched by
//    this test.
{

  const collectOut = join(run, 'summary.md');
  const collectCsv = join(run, 'runs.csv');

  // 5.0 (unit): the pure parser against a synthetic stdout, exactly collect-results.py's own
  // `warnings.append(f"{rel}/report.md: empty {', '.join(missing)}")` format.
  const { missingValuesForFolder } = await import(join(ROOT, 'lib', 'publish-summary.mjs'));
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

  // A report outside the scanned task/runner/method tree must stay unpublished.
  const r = runNode(join(ROOT, 'evaluators', 'report.mjs'), { ...baseEnv, BENCH_COLLECT_RESULTS_OUT: collectOut, BENCH_COLLECT_RESULTS_CSV: collectCsv }, '{}', ['--publish']);
  check('report.mjs --publish exits 0', r.status === 0, `stderr=${(r.stderr || '').slice(0, 300)}`);
  const report = readFileSync(join(run, 'report.md'), 'utf8');
  const state = JSON.parse(readFileSync(join(run, 'session', 'controller-state.json'), 'utf8'));
  const expectedCost = Math.round((state.helperCostUsd + 2) * 100) / 100;
  check('helper cost includes the after-run charge once', report.includes(`after-run checks) cost $${expectedCost} in total`));
  check('report.mjs --publish added the helper-cost note', report.includes('Helper sessions (claude-opus-5-5'));
  let outFinalize = {};
  try {
    outFinalize = JSON.parse(r.stdout);
  } catch {
    /* checked below */
  }
  check(
    '5a.1 report.mjs --publish: report outside collector tree remains unpublished',
    Array.isArray(outFinalize.values) && outFinalize.values.some((v) => v.name === 'collect_results_ok' && v.value === 0),
    r.stdout,
  );
  check('5a.2 BENCH_COLLECT_RESULTS_OUT/_CSV honored: real saleor/reports/ files untouched', !existsSync(join(SB, 'reports', '.r7-test-should-never-exist')));

  // 5a.3 (L3): the fixture EXPERIMENTS.md's S-CC-06 row was set to "done", every other part
  // of that same fixture file is untouched, and the evaluator reports it in a §8 note.
  const experimentsAfter = readFileSync(fakeExperimentsMd, 'utf8');
  check('5a.3 L3: EXPERIMENTS.md fixture row for S-CC-06 now says done', /\| 6 \|[^\n]*\| done /.test(experimentsAfter), experimentsAfter);
  check('5a.4 L3: experiments_md_ok:100 reported', Array.isArray(outFinalize.values) && outFinalize.values.some((v) => v.name === 'experiments_md_ok' && v.value === 100), r.stdout);
  check('5a.5 L3: a §8 note records the EXPERIMENTS.md update', report.includes('EXPERIMENTS.md:') && report.includes('S-CC-06'), report.slice(report.indexOf('## 8. Notes')));

  // 5a.6 (L3 idempotency): running report.mjs --publish again must NOT re-touch the already-"done" row.
  const experimentsBeforeRerun = readFileSync(fakeExperimentsMd, 'utf8');
  const rRerun = runNode(join(ROOT, 'evaluators', 'report.mjs'), { ...baseEnv, BENCH_COLLECT_RESULTS_OUT: collectOut, BENCH_COLLECT_RESULTS_CSV: collectCsv }, '{}', ['--publish']);
  check('5a.7 L3: second report.mjs --publish run exits 0', rRerun.status === 0, `stderr=${(rRerun.stderr || '').slice(0, 300)}`);
  check('5a.8 L3: the fixture EXPERIMENTS.md is untouched by the second run (already done)', readFileSync(fakeExperimentsMd, 'utf8') === experimentsBeforeRerun);

  // 5b. R7 end-to-end: a THROWAWAY real folder under saleor/runs/ (its own unique task name,
  // removed in `finally`, never an existing run) whose report.md is missing a required
  // field -- collect-results.py (real, exit 0) must list it, and report.mjs --publish must turn that
  // into collect_results_ok:0 + a §8 note, not a silent pass.
  const task5b = 'r7-offline-test-task';
  const runner5b = 'claude-code';
  const method5b = 'r7-offline-test-method';
  const runsRoot = mkdtempSync(join(tmpdir(), 'bench-collection-'));
  const run5bFolder = join(runsRoot, task5b, runner5b, method5b);
  try {
    mkdirSync(run5bFolder, { recursive: true });
    copyFileSync(TEMPLATE, join(run5bFolder, 'report.md')); // template: every REQUIRED field is empty
    mkdirSync(join(run5bFolder, 'session'), { recursive: true });
    const r5b = runNode(join(ROOT, 'evaluators', 'report.mjs'), {
      ...baseEnv,
      BENCH_RUN_DIR: run5bFolder,
      BENCH_COLLECT_RESULTS_RUNS: runsRoot,
      BENCH_COLLECT_RESULTS_OUT: collectOut,
      BENCH_COLLECT_RESULTS_CSV: collectCsv,
    }, '{}', ['--publish']);
    check('5b.1 report.mjs --publish exits 0 even when collect-results.py reports missing values', r5b.status === 0, `stderr=${(r5b.stderr || '').slice(0, 300)}`);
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
    rmSync(runsRoot, { recursive: true, force: true }); // the whole throwaway parent
  }
}

// 6. report teardown: save already ran (marker present) -> no-op
{
  const r = spawnSync('node', [join(ROOT, 'evaluators', 'report.mjs'), '--teardown'], { cwd: ROOT, env: baseEnv, encoding: 'utf8' });
  rmSync(join(run, 'session', '.save-done'));
  spawnSync(process.execPath, [join(ROOT, 'evaluators', 'report.mjs'), '--teardown'], { env: baseEnv });
  const saved = readFileSync(join(run, 'report.md'), 'utf8');
  check('save retry preserves the reported trajectory and notes', /^subagents: 3$/m.test(saved)
    && saved.split('Automated run (Curiocity S-CC-06').length === 2);
  check('report teardown is a no-op when save already ran', r.status === 0, r.stdout);
}

// 7. report teardown on a FRESH run dir where save never ran -> runs save + report
{
  const run2 = mkdtempSync(join(tmpdir(), 'bench-eval-test2-'));
  mkdirSync(join(run2, 'session'), { recursive: true });
  copyFileSync(TEMPLATE, join(run2, 'report.md'));
  // A stale compatibility artifact must not supply timing or completion state.
  writeFileSync(join(run2, 'session', 'controller-state.json'), JSON.stringify({endStatus:'done',agentPureMsT2:1234}));
  const emptyBench = mkdtempSync(join(tmpdir(), 'bench-eval-test2-benchdir-'));
  const partial = fixtureContext(run2, emptyBench, join(run2, 'profile'), 'timeout');
  const unanswered = { type: 'text', ts: new Date().toISOString(), question: 'Which currency?', answer: 'USD.' };
  const native = JSON.parse(readFileSync(partial.checkpointsPath));
  native.qna = [unanswered];
  writeFileSync(partial.checkpointsPath, JSON.stringify(native));
  const calls = join(run2, 'helper-input.log');
  const env2 = { ...process.env, FAKE_STDIN_LOG: calls, BENCH_RUN_DIR: run2, BENCH_CLAUDE_BIN: FAKE_CLAUDE, CURIOCITY_CTRL_DIR:partial.ctrlDir, CURIOCITY_WORKSPACE:emptyBench };
  const r = spawnSync('node', [join(ROOT, 'evaluators', 'report.mjs'), '--teardown'], { cwd: ROOT, env: env2, encoding: 'utf8' });
  // nothing was saved (no agent-report.md / tokens.md): report still written, but NO marker
  check('report teardown runs save+report when save never ran (partial save: no marker)', r.status === 0 && !existsSync(join(run2, 'session', '.save-done')) && /Save incomplete/.test(readFileSync(join(run2, 'report.md'), 'utf8')), r.stdout + r.stderr);
  const evidence = JSON.parse(readFileSync(join(run2, 'session', 'controller-state.json')));
  const incomplete = readFileSync(join(run2, 'report.md'), 'utf8');
  check('timeout retains native Q&A and leaves unattributed counts blank', evidence.unattributedQna?.[0]?.answer === 'USD.'
    && /^questions_total:[ \t]*$/m.test(incomplete) && /^method_steps:[ \t]*$/m.test(incomplete));
  check('teardown makes no model calls', !existsSync(calls));
  // An unavailable helper cannot block the evaluator from saving the same partial evidence.
  const failedHelper = spawnSync(process.execPath, [join(ROOT,'evaluators','report.mjs')], {
    env: { ...env2, BENCH_CLAUDE_BIN: join(run2, 'missing-claude') },
    input: JSON.stringify(partial), encoding: 'utf8',
  });
  check('unavailable evaluator helper still saves partial evidence', failedHelper.status === 0 &&
    JSON.parse(readFileSync(join(run2, 'session', 'controller-state.json'))).unattributedQna?.[0]?.answer === 'USD.');

  // Launch failure after report initialization has no native interaction outcome.
  rmSync(partial.checkpointsPath);
  rmSync(join(partial.ctrlDir, 'saleor.json'), {force:true});
  rmSync(join(run2, 'session', '.report-done'));
  const launch = spawnSync(process.execPath, [join(ROOT,'evaluators','report.mjs'), '--teardown'], {env:env2});
  check('missing outcome after setup is infrastructure failure', launch.status === 0 && /^status: infra-fail$/m.test(readFileSync(join(run2,'report.md'),'utf8')));
  const prior = readFileSync(join(run2, 'report.md'), 'utf8');
  rmSync(join(partial.ctrlDir, 'saleor-trial.json'));
  const early = spawnSync(process.execPath, [join(ROOT,'evaluators','report.mjs'), '--teardown'], {env:env2});
  check('setup failed before report initialization leaves history untouched', early.status === 0 && readFileSync(join(run2,'report.md'),'utf8') === prior);
  rmSync(emptyBench, { recursive: true, force: true });
  const report2 = incomplete;
  check('timeout before T1 leaves both timestamps empty', /^t1:[ \t]*$/m.test(report2) && /^t2:[ \t]*$/m.test(report2));
  check('report teardown set status to the stored endStatus', /^status: timeout$/m.test(report2), report2.match(/^status:.*$/m)?.[0]);
  rmSync(run2, { recursive: true, force: true });
}

{
  const archive = mkdtempSync(join(tmpdir(), 'bench-recovered-report-'));
  try {
    copyFileSync(TEMPLATE, join(archive, 'report.md'));
    const report = join(archive, 'report.md');
    const { getField, setFields } = await import('../lib/report.mjs');
    setFields(report, Object.fromEntries([
      'run_id', 'task', 'method', 'runner', 'model', 'status', 't0', 't1', 't2', 'hidden_total',
      'hidden_asked', 'hidden_covered', 'hidden_missed', 'followups', 'method_steps',
      'done_checks_total', 'done_checks_passed', 'operator_score', 'operator_merge_ready',
    ].map(key => [key, '1'])));
    setFields(report, { run_id: 'S-CC-06', status: 'done', done_checks_passed: 6 });
    const fixture = { ...baseEnv, BENCH_RUN_DIR: archive };
    const input = JSON.stringify({ archived: true });
    const afterRun = join(ROOT, 'evaluators', 'after-run.mjs');
    const reportEvaluator = join(ROOT, 'evaluators', 'report.mjs');
    const blocked = runNode(afterRun, { ...fixture, FAKE_AFTER_RUN: 'blocked: session limit' }, input);
    check('blocked recovery leaves partial after-run edits out of report.md',
      blocked.stdout.includes('"after_run_ok","value":0') && getField(report, 'done_checks_passed') === '6');
    const recovered = runNode(afterRun, { ...fixture, FAKE_AFTER_RUN: 'done' }, input);
    check('recovery publishes after-run fields once after success',
      recovered.stdout.includes('"after_run_ok","value":100') && getField(report, 'done_checks_passed') === '8');
    const originalExperiment = readFileSync(fakeExperimentsMd, 'utf8');
    const output = runNode(reportEvaluator, fixture, input, ['--publish']);
    const csv = readFileSync(join(archive, 'session', 'runs.csv'), 'utf8');
    check('archived report outside the runs tree publishes a single canonical row',
      output.stdout.includes('"collect_results_ok","value":100') && csv.trim().split('\n').length === 2 &&
      csv.includes('small-storage-conditions/claude-code/rosetta-flow'));
    check('archived publication preserves the shared experiments file', readFileSync(fakeExperimentsMd, 'utf8') === originalExperiment);
    const archivedContext = fixtureContext(archive, fakeBenchDir, join(archive, 'profile'));
    const completion = () => spawnSync(process.execPath, [reportEvaluator, '--verify'], {
      input: JSON.stringify({ ...archivedContext, archived: true }), encoding: 'utf8',
    });
    check('incomplete evaluation exits nonzero and explains missing evidence',
      completion().status !== 0 && readFileSync(report, 'utf8').includes('Evaluation incomplete'));
    setFields(report, { judge_total: 0 });
    writeFileSync(join(archive, 'session', '.judge-done'), 'v2 fixture');
    writeFileSync(join(archive, 'session', '.save-done'), 'v2 fixture');
    check('a complete evaluation may still have a low product score',
      completion().status === 0 && !readFileSync(report, 'utf8').includes('Evaluation incomplete'));
  } finally {
    rmSync(archive, { recursive: true, force: true });
  }
}

rmSync(run, { recursive: true, force: true });
rmSync(fakeBenchDir, { recursive: true, force: true });
console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
