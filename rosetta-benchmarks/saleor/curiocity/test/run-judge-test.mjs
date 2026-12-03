#!/usr/bin/env node
// Offline tests for S8 (diff-judge automation): judge-controller.mjs's deterministic JSON
// gate and nudge ladder, lib/judge.mjs's pure/file-local helpers, the score-diffs.py
// field-copy format (the real `parseTotalsOutput`, not a hand-ported copy), and an
// end-to-end run of evaluators/judge.mjs itself against a fake nested-curiocity command.
// Per the plan's hard limits: never creates `~/saleor-judge` for real (every judge-dir path
// here is a temp dir with throwaway git fixture repos), never runs a real/paid `claude -p`
// (BENCH_CLAUDE_BIN points at test/fake-claude.mjs), never runs `curiocity run` for either
// case (BENCH_JUDGE_CURIOCITY_CMD overrides the nested invocation with a tiny `node -e`
// script), and every path this test creates under the real `saleor/runs/` or `saleor/judge/`
// trees, or modifies in `saleor/curiocity/judge/cases/judge/prompt.md`, is removed/restored
// in a try/finally, including on a failed check.
//
// Usage: node test/run-judge-test.mjs
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, rmSync, copyFileSync, existsSync, cpSync, statSync, readdirSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as JC from '../judge/judge-controller.mjs';
import * as J from '../lib/judge.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const SB = join(ROOT, '..'); // rosetta-benchmarks/saleor
const FAKE_CLAUDE = join(__dirname, 'fake-claude.mjs');
const TEMPLATE = join(ROOT, '..', 'templates', 'run-report-small.md');
const PROMPT_MD = join(ROOT, 'judge', 'cases', 'judge', 'prompt.md');

let failures = 0;
function check(label, cond, detail) {
  if (cond) console.log(`ok - ${label}`);
  else {
    failures++;
    console.log(`NOT OK - ${label}${detail ? ': ' + detail : ''}`);
  }
}

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

const ALL_METRICS = ['0.1', '0.2', '1.1', '1.2', '1.3', '1.4', '1.5', '2.1', '2.2', '2.3', '2.4', '3.1', '3.2', '3.3', '3.4', '4.1', '4.2', '4.3', '4.4', '4.5', '5.1', '5.2', '5.3', '6.1', '6.2', '6.3', '6.4', '7.1', '7.2', '7.3', '7.4', '7.5', '8.1', '8.2', '8.3', '8.4', '9.1', '9.2', '9.3'];

/** Fast, offline stand-in for §6 step 1's real `bench.sh from-zips not-initialized`
 *  (plan hard limits: tests use temp dirs, never a real unzip into `~/saleor-judge`): three
 *  throwaway git repos, each with one commit tagged `baseline-v1`, so
 *  `lib/judge.mjs`'s `prepJudgeFolder` sees them as already-ready and skips the real
 *  (heavy, network/zip-dependent) shell step entirely. */
function makeFakeJudgeRepos(dir) {
  for (const repo of J.REPOS) {
    const rdir = join(dir, repo);
    mkdirSync(rdir, { recursive: true });
    spawnSync('git', ['init', '-q'], { cwd: rdir });
    spawnSync('git', ['config', 'user.email', 'test@example.com'], { cwd: rdir });
    spawnSync('git', ['config', 'user.name', 'offline-test'], { cwd: rdir });
    writeFileSync(join(rdir, 'README.md'), 'fixture\n');
    spawnSync('git', ['add', '-A'], { cwd: rdir });
    spawnSync('git', ['commit', '-q', '-m', 'fixture'], { cwd: rdir });
    spawnSync('git', ['tag', 'baseline-v1'], { cwd: rdir });
  }
}

function validatorLog(dir, at, completedAt = at + 1) {
  const path = join(dir, 'transcript.jsonl');
  const launch = { type: 'assistant', timestamp: new Date(at).toISOString(), message: {
    content: [{ type: 'tool_use', name: 'Agent', id: 'v1', input: { description: 'Validator fresh-eye check' } }] } };
  const done = { type: 'user', timestamp: new Date(completedAt).toISOString(), message: {
    content: '<task-notification>\n<tool-use-id>v1</tool-use-id>\n<status>completed</status>\n</task-notification>' } };
  writeFileSync(path, [launch, done].map(e => JSON.stringify(e)).join('\n'));
  return path;
}

// ================= 1. judge-controller.mjs: deterministic JSON gate =================
{
  const tmp = mkdtempSync(join(tmpdir(), 'judge-ctrl-test-'));
  const jsonPath = join(tmp, 'judge.json');
  const method = 'rosetta-flow';
  const baseInput = { timing: { elapsedMs: 1000 }, lastMessage: 'rating in progress' };

  // No JSON yet: nudge.
  let state = JC.loadState(jsonPath);
  const T0 = Date.now();
  const MIN = 60_000;
  // the trial has already been running 20 min when the first Stop arrives (startMs = now - elapsedMs)
  let out = JC.handleEvent({ ...baseInput, timing: { elapsedMs: 20 * MIN } }, state, method, jsonPath, T0 + 20 * MIN);
  check('1.1 no JSON yet -> nudge', out.action === 'send' && out.kind === 'nudge', JSON.stringify(out));
  check('1.1 nudge text is the existing CONTINUE wording', out.text === 'No HITL, fully autonomous. Continue.', out.text);
  check('1.1 stage stays await-rate', state.stage === 'await-rate');

  // A second nudge, still no JSON.
  out = JC.handleEvent({ ...baseInput }, state, method, jsonPath, T0 + 40 * MIN);
  check('1.2 second nudge', out.action === 'send' && out.kind === 'nudge', JSON.stringify(out));

  // A third stop with no JSON: nudges exceed the cap -> infra-fail.
  out = JC.handleEvent({ ...baseInput }, state, method, jsonPath, T0 + 60 * MIN);
  check('1.3 nudge cap exceeded -> infra-fail', out.action === 'end' && out.status === 'infra-fail', JSON.stringify(out));

  // Fresh state: JSON now has totals for the rated method -> self-challenge.
  state = JC.loadState(jsonPath);
  JC.handleEvent({ ...baseInput }, state, method, jsonPath); // establishes state.startMs
  sleepSync(5);
  writeFileSync(jsonPath, JSON.stringify({ task: 't', runner: 'r', runs: { [method]: { totals: { total: 55 } } } }));
  out = JC.handleEvent({ ...baseInput }, state, method, jsonPath);
  check('1.4 JSON with totals -> self-challenge', out.action === 'send' && out.kind === 'self-challenge' && out.text === JC.SELF_CHALLENGE, JSON.stringify(out).slice(0, 120));
  check('1.4 stage -> await-fix', state.stage === 'await-fix');

  // Same JSON mtime (judge has not re-run totals yet): nudge, not a repeat self-challenge.
  out = JC.handleEvent({ ...baseInput }, state, method, jsonPath, Date.now() + 20 * MIN);
  check('1.5 unchanged JSON after self-challenge -> nudge (not repeated)', out.action === 'send' && out.kind === 'nudge', JSON.stringify(out));

  // Judge fixes and re-runs totals (JSON rewritten, newer mtime) -> Approved, continue.
  sleepSync(5);
  writeFileSync(jsonPath, JSON.stringify({ task: 't', runner: 'r', runs: { [method]: { totals: { total: 60 } } } }));
  out = JC.handleEvent({ ...baseInput }, state, method, jsonPath);
  check('1.6 JSON updated after self-challenge -> Approved, continue.', out.action === 'send' && out.kind === 'approve' && out.text === JC.APPROVE, JSON.stringify(out));
  check('1.6 stage -> await-validate', state.stage === 'await-validate');

  const transcriptPath = validatorLog(tmp, state.approvedAtMs + 1);
  sleepSync(10);
  writeFileSync(jsonPath, JSON.stringify({ runs: { [method]: { totals: { total: 60 }, objections: [] } } }));
  out = JC.handleEvent({ ...baseInput, transcriptPath }, state, method, jsonPath);
  check('1.7 validator completion and subsequent score -> done', out.status === 'done' && state.validation?.id === 'v1', JSON.stringify(out));
  check('1.7 stage -> done', state.stage === 'done');

  // A further call (idle/stop) after done -> end again, idempotent.
  out = JC.handleEvent({ ...baseInput }, state, method, jsonPath);
  check('1.8 further call after done -> end (idempotent)', out.action === 'end' && out.status === 'done');

  // A baseline-only JSON (no key for our rated method) never satisfies the gate.
  const badJson = join(tmp, 'bad.json');
  writeFileSync(badJson, JSON.stringify({ task: 't', runner: 'r', runs: { baseline: { totals: { total: 1 } } } }));
  const state2 = JC.loadState(badJson);
  JC.handleEvent({ ...baseInput }, state2, method, badJson);
  out = JC.handleEvent({ ...baseInput }, state2, method, badJson, Date.now() + 20 * MIN);
  check('1.9 JSON with no entry for the rated method -> not ready (nudge)', out.action === 'send' && out.kind === 'nudge', JSON.stringify(out));

  // ---- S-CC-06 2026-11-24: stops while the validator runs in the background are waits, not nudges ----
  {
    const t = mkdtempSync(join(tmpdir(), 'judge-ctrl-bg-'));
    const jp = join(t, 'judge.json');
    const st = JC.loadState(jp);
    const A = 1_000_000_000_000; // arbitrary fixed clock
    JC.handleEvent({ ...baseInput }, st, method, jp, A); // establishes startMs
    sleepSync(5);
    writeFileSync(jp, JSON.stringify({ task: 't', runner: 'r', runs: { [method]: { totals: { total: 55 } } } }));
    JC.handleEvent({ ...baseInput }, st, method, jp, A + 1 * MIN); // -> self-challenge
    sleepSync(5);
    writeFileSync(jp, JSON.stringify({ task: 't', runner: 'r', runs: { [method]: { totals: { total: 60 } } } }));
    let o = JC.handleEvent({ ...baseInput }, st, method, jp, A + 2 * MIN); // -> approve
    check('1.10 setup: approve sent, stage await-validate', o.kind === 'approve' && st.stage === 'await-validate');
    // the real failure: three Stops within 5 s of the approve, validator running, JSON unchanged
    o = JC.handleEvent({ ...baseInput }, st, method, jp, A + 2 * MIN + 1000);
    const o2 = JC.handleEvent({ ...baseInput }, st, method, jp, A + 2 * MIN + 4000);
    const o3 = JC.handleEvent({ ...baseInput }, st, method, jp, A + 2 * MIN + 5000);
    check('1.11 three Stops in 5 s after approve -> wait, wait, wait (no nudge, no infra-fail)',
      [o, o2, o3].every((x) => x.action === 'wait') && st.nudges === 0 && st.stage === 'await-validate', JSON.stringify([o, o2, o3]));
    // background task reported, well past the gap, still inside the bg wait window -> still wait
    o = JC.handleEvent({ ...baseInput, backgroundTasks: [{ id: 'v1' }] }, st, method, jp, A + 40 * MIN);
    check('1.12 background task running, gap long past -> wait (not counted)', o.action === 'wait' && st.nudges === 0, JSON.stringify(o));
    // real silence (no bg task) past the gap -> first nudge, and a second Stop right after is a wait again
    o = JC.handleEvent({ ...baseInput }, st, method, jp, A + 40 * MIN);
    check('1.13 gap elapsed, no background task -> nudge', o.action === 'send' && o.kind === 'nudge' && st.nudges === 1, JSON.stringify(o));
    o = JC.handleEvent({ ...baseInput }, st, method, jp, A + 40 * MIN + 3000);
    check('1.14 Stop right after a nudge -> wait (one nudge per gap)', o.action === 'wait' && st.nudges === 1, JSON.stringify(o));
    // a background task that never ends: after MAX_BG_WAIT_MS the ladder resumes
    o = JC.handleEvent({ ...baseInput, backgroundTasks: [{ id: 'v1' }] }, st, method, jp, A + 40 * MIN + 3 * 3600_000);
    check('1.15 active validator past deadline -> infra-fail', o.status === 'infra-fail', JSON.stringify(o));
    rmSync(t, { recursive: true, force: true });
  }

  // ---- Defect #3: a ready JSON write must not end the run while the validator still runs ----
  {
    const t = mkdtempSync(join(tmpdir(), 'judge-ctrl-val-'));
    const jp = join(t, 'judge.json');
    const st = JC.loadState(jp);
    const A = 1_000_000_000_000;
    const bgIn = { ...baseInput, backgroundTasks: [{ id: 'validator' }] };
    const w = (obj) => writeFileSync(jp, JSON.stringify({ task: 't', runner: 'r', runs: { [method]: obj } }));
    JC.handleEvent({ ...baseInput }, st, method, jp, A);
    sleepSync(5);
    w({ totals: { total: 55 }, objections: [] });
    let o = JC.handleEvent({ ...baseInput }, st, method, jp, A + MIN);
    check('1.16 self-challenge sent once', o.kind === 'self-challenge');
    sleepSync(5);
    w({ totals: { total: 60 }, objections: [] });
    o = JC.handleEvent({ ...baseInput }, st, method, jp, A + 2 * MIN);
    check('1.17 approve sent once', o.kind === 'approve' && st.stage === 'await-validate');
    // intermediate validator write (totals present) while the validator subagent is running
    sleepSync(5);
    w({ totals: { total: 61 }, objections: ['x'] });
    const before = JSON.stringify(st);
    o = JC.handleEvent(bgIn, st, method, jp, A + 3 * MIN);
    check('1.18 intermediate write + active validator -> wait', o.action === 'wait' && o.reason === 'validator still running', JSON.stringify(o));
    check('1.18 state not mutated by the wait', JSON.stringify(st) === before && st.stage === 'await-validate');
    o = JC.handleEvent(bgIn, st, method, jp, A + 4 * MIN);
    check('1.19 still waiting on a repeat event', o.action === 'wait');
    // validator finished: the SAME write now counts as ready -> end/done
    o = JC.handleEvent({ ...baseInput }, st, method, jp, A + 5 * MIN);
    check('1.20 intermediate score without completion -> wait', o.action === 'wait' && st.stage === 'await-validate', JSON.stringify(o));
    rmSync(t, { recursive: true, force: true });
  }
  {
    // finished validation with empty objections stays valid (ends done)
    const t = mkdtempSync(join(tmpdir(), 'judge-ctrl-val2-'));
    const jp = join(t, 'judge.json');
    const st = JC.loadState(jp);
    const A = 1_000_000_000_000;
    const w = (obj) => writeFileSync(jp, JSON.stringify({ task: 't', runner: 'r', runs: { [method]: obj } }));
    JC.handleEvent({ ...baseInput }, st, method, jp, A);
    sleepSync(5); w({ totals: { total: 1 }, objections: [] });
    JC.handleEvent({ ...baseInput }, st, method, jp, A + MIN);
    sleepSync(5); w({ totals: { total: 1 }, objections: [] });
    JC.handleEvent({ ...baseInput }, st, method, jp, A + 2 * MIN);
    sleepSync(5); w({ totals: { total: 1 }, objections: [] });
    const early = validatorLog(t, A + MIN, A + 2 * MIN + 50);
    const result = JC.handleEvent({ ...baseInput, transcriptPath: early }, st, method, jp, A + 3 * MIN);
    check('completed pre-approval Agent triggers one prompt for a fresh validator', result.action === 'send' && result.text.includes('fresh background Agent') && st.stage === 'await-validate' && !st.validation);
    const repeat = JC.handleEvent({ ...baseInput, transcriptPath: early }, st, method, jp, A + 3 * MIN + 1);
    check('repeated stop does not send the correction again', repeat.action === 'wait' && st.nudges === 1);
    const inFlight = join(t, 'in-flight.jsonl');
    const valid = validatorLog(t, A + 2 * MIN + 10);
    writeFileSync(inFlight, readFileSync(valid, 'utf8').split('\n')[0]);
    const waiting = JC.handleEvent({ ...baseInput, transcriptPath: inFlight }, st, method, jp, A + 40 * MIN);
    check('active validator waits even if the engine omits its task list', waiting.action === 'wait' && st.nudges === 1);
    const o = JC.handleEvent({ ...baseInput, transcriptPath: validatorLog(t, A + 2 * MIN + 10) }, st, method, jp, A + 3 * MIN);
    check('1.21 empty objections after finished validation -> done', o.action === 'end' && o.status === 'done', JSON.stringify(o));
    // An active validator past its deadline fails the run.
    const st2 = JC.loadState(join(t, 'other.json'));
    Object.assign(st2, { stage: 'await-validate', startMs: A, lastSentAt: 0, lastMsgAt: A });
    const o2 = JC.handleEvent({ ...baseInput, backgroundTasks: [{ id: 'v' }] }, st2, method, jp, A + 3 * 3600_000);
    check('1.22 unfinished validator at deadline -> infra-fail', o2.action === 'end' && o2.status === 'infra-fail', JSON.stringify(o2));
    rmSync(t, { recursive: true, force: true });
  }

  rmSync(tmp, { recursive: true, force: true });
}

// ================= 2. lib/judge.mjs: judgeJsonPath naming =================
{
  const p = J.judgeJsonPath('S-CC-06', 'small-storage-conditions', 'claude-code', '2026-11-19');
  check('2.1 judgeJsonPath follows the plan\'s naming rule', p.endsWith('judge/judge-small-storage-conditions-claude-code-S-CC-06-2026-11-19.json'), p);

  // judgeDir() must honor BENCH_JUDGE_DIR (never ~/saleor-judge in a test).
  process.env.BENCH_JUDGE_DIR = '/tmp/does-not-exist-judge-dir';
  check('2.2 judgeDir() honors BENCH_JUDGE_DIR', J.judgeDir() === '/tmp/does-not-exist-judge-dir');
  delete process.env.BENCH_JUDGE_DIR;
}

// ================= 3. lib/judge.mjs: buildTaskMd (reads the real BENCHMARKS.md, read-only) =================
{
  const md = J.buildTaskMd('small');
  check('3.1 buildTaskMd has the Starter Prompt block', md.includes('**Starter Prompt:**') && md.includes('```text'));
  check('3.2 buildTaskMd has "Done when"', md.includes('**Done when**'));
  check('3.3 buildTaskMd has the hidden-question table', md.includes('Hidden questions'));
  check('3.4 buildTaskMd extra-answers table has no "First asked in" column', md.includes('extra answers') && !/\|\s*First asked in\s*\|/.test(md));
}

// ================= 4. lib/judge.mjs: step03Prompt + prepVerificationFolder + summarizeVerification =================
{
  const judgeDir = mkdtempSync(join(tmpdir(), 'judge-step03-'));
  const runDir = mkdtempSync(join(tmpdir(), 'judge-run-'));
  try {
    writeFileSync(join(runDir, 'saleor.diff'), 'diff --git a/x b/x\n');
    writeFileSync(join(runDir, 'agent-report.md'), '# agent report\nDid the thing.\n');
    const target = J.prepVerificationFolder(judgeDir, 'S-CC-06', runDir);
    check('4.1 prepVerificationFolder copies the diff', existsSync(join(target, 'saleor.diff')));
    check('4.2 prepVerificationFolder copies agent-report.md', existsSync(join(target, 'agent-report.md')));

    // 4.2b: a run without agent-report.md must not inherit the previous run's file
    rmSync(join(runDir, 'agent-report.md'));
    J.prepVerificationFolder(judgeDir, 'S-CC-06', runDir);
    check('4.2b prepVerificationFolder removes a stale agent-report.md the run did not produce', !existsSync(join(target, 'agent-report.md')));

    copyFileSync(TEMPLATE, join(runDir, 'report.md'));
    const prompt = J.step03Prompt(judgeDir, 'S-CC-06', runDir, 'small');
    check('4.3 step03Prompt keeps the verification task', prompt.includes('You are verifying a coding-agent run. Do not change any code.'));
    check('4.4 step03Prompt includes the task checklist', prompt.includes('Checklist:'));

    const reply = '| item | status | evidence |\n| --- | --- | --- |\n| A | implemented | saleor.diff:1 |\n| B | not implemented | none |\n';
    check('4.5 summarizeVerification counts implemented/total', J.summarizeVerification(reply) === '1/2', J.summarizeVerification(reply));
  } finally {
    rmSync(judgeDir, { recursive: true, force: true });
    rmSync(runDir, { recursive: true, force: true });
  }
}

// ================= 5. lib/judge.mjs: buildFirstMessage (D16: baseline is DELTA-only) =================
{
  const runDir = mkdtempSync(join(tmpdir(), 'judge-msg-run-'));
  const baselineDir = mkdtempSync(join(tmpdir(), 'judge-msg-base-'));
  try {
    copyFileSync(TEMPLATE, join(runDir, 'report.md'));
    copyFileSync(TEMPLATE, join(baselineDir, 'report.md'));
    const env = { ...process.env, BENCH_CLAUDE_BIN: FAKE_CLAUDE };
    delete env.ANTHROPIC_API_KEY;
    const msg = J.buildFirstMessage({
      task: 'small-storage-conditions',
      runner: 'claude-code',
      method: 'rosetta-flow',
      runDir,
      baselineDir,
      baseReposDir: '/tmp/fake-judge-dir',
      taskMdPath: '/tmp/fake-judge-dir/task-small.md',
      jsonPath: '/tmp/fake-judge-dir/judge.json',
      totalsScriptPath: '/tmp/score-diffs.py',
      scoreDiffsPath: '/tmp/SCORE-DIFFS.md',
      env,
    });
    check('5.1 message rates the run, not the baseline', msg.includes('Run to RATE') && msg.includes(runDir));
    check('5.2 message marks the baseline as DELTA-only, excluded from the JSON', msg.includes('DELTA reference ONLY') && msg.includes('do NOT put it in the JSON'));
    check('5.3 message names exactly one JSON key (the rated method)', msg.includes('must have exactly one key, "rosetta-flow"'));
  } finally {
    rmSync(runDir, { recursive: true, force: true });
    rmSync(baselineDir, { recursive: true, force: true });
  }
}

// ================= 6. score-diffs.py field-copy format, via the REAL J.parseTotalsOutput =================
// (temp throwaway run folder, never a real one; removed, parent included, even on failure)
{
  const task = 'judge-test-task';
  const runner = 'judge-test-runner';
  const method = 'judge-test-method';
  const runFolder = join(SB, 'runs', task, runner, method);
  const jsonPath = join(SB, 'judge', 'judge-test-fixture.json');
  try {
    mkdirSync(runFolder, { recursive: true });
    writeFileSync(join(runFolder, 'report.md'), 'placeholder report for the score-diffs.py offline test\n');

    const values = {};
    for (const m of ALL_METRICS) values[m] = { v: '-', checked: 'nothing material; offline test fixture' };
    const json = { task, runner, runs: { [method]: { findings: [], values, bonus: [], delta: [], merge_advice: { advice: 'none', reason: 'offline test' } } } };
    mkdirSync(join(SB, 'judge'), { recursive: true });
    writeFileSync(jsonPath, JSON.stringify(json, null, 2));

    const r = spawnSync('python3', [join(SB, 'scripts', 'score-diffs.py'), jsonPath], { encoding: 'utf8', timeout: 30_000 });
    check('6.1 score-diffs.py accepts the fixture (exit 0)', r.status === 0, (r.stderr || r.stdout || '').slice(0, 400));
    const expectedPath = `saleor/runs/${task}/${runner}/${method}/report.md`;
    check('6.2 score-diffs.py prints the report.md path', r.stdout.includes(expectedPath), r.stdout.slice(0, 200));
    check('6.3 score-diffs.py prints judge_total', /judge_total: \d+(\.\d+)?/.test(r.stdout), r.stdout.slice(0, 200));

    const fields = J.parseTotalsOutput(r.stdout, expectedPath);
    check('6.4 J.parseTotalsOutput extracts judge_total/judge_merge_ready_advice', fields.judge_total !== undefined && fields.judge_merge_ready_advice === 'none', JSON.stringify(fields));
  } finally {
    rmSync(join(SB, 'runs', task), { recursive: true, force: true }); // the whole throwaway parent, not just `method`
    rmSync(jsonPath, { force: true });
  }
}

// ================= 7. end-to-end: evaluators/judge.mjs itself, via a fake nested-curiocity =================
// R6: the judge JSON directory is ALWAYS overridden to a throwaway temp dir here
// (`BENCH_JUDGE_JSON_DIR`) -- this section never reads, writes, or deletes the real,
// shared, dated production path `saleor/judge/judge-small-storage-conditions-claude-code-
// S-CC-06-<today>.json` that `J.judgeJsonPath('S-CC-06')` would otherwise compute (that was
// the R6 bug: a bare `rmSync(realJsonPath, ...)` against that real path, several times,
// which could delete a real same-day judge run's JSON). The one real path this section
// still touches is `saleor/curiocity/judge/cases/judge/prompt.md` (overwritten by the
// evaluator; backed up/restored in `finally`).
{
  // The evaluator writes the first message into <case dir>/cases/judge/prompt.md; give it a
  // temp copy of the judge case folder so the tracked prompt.md is never touched.
  const promptBefore = readFileSync(PROMPT_MD, 'utf8');
  const judgeCaseCopy = mkdtempSync(join(tmpdir(), 'judge-e2e-case-'));
  cpSync(join(ROOT, 'judge'), judgeCaseCopy, { recursive: true });
  const judgeJsonDir = mkdtempSync(join(tmpdir(), 'judge-e2e-json-'));
  const jsonPath = join(judgeJsonDir, `judge-small-storage-conditions-claude-code-S-CC-06-${new Date().toISOString().slice(0, 10)}.json`);
  const judgeControllerStatePath = join(judgeJsonDir, '.judge-controller-state.json');
  const evaluatorPath = join(ROOT, 'evaluators', 'judge.mjs');
  const stdin = JSON.stringify({
    workspacePath: '/tmp', workspaceDiffPath: '/tmp/x.diff', trajectoryPath: '/tmp/x.jsonl',
    rawTranscriptPath: '/tmp/x.raw', qnaLogPath: '/tmp/x.qna.jsonl', caseDir: ROOT,
    agentId: 'claude-code', agentModel: 'claude-sonnet-5-5', sessionId: 'e2e-test-session',
  });

  function freshRun() {
    const run = mkdtempSync(join(tmpdir(), 'judge-e2e-run-'));
    mkdirSync(join(run, 'session'), { recursive: true });
    copyFileSync(TEMPLATE, join(run, 'report.md'));
    return run;
  }

  function freshJudgeDir() {
    const dir = mkdtempSync(join(tmpdir(), 'judge-e2e-dir-'));
    makeFakeJudgeRepos(dir);
    return dir;
  }

  function runEvaluator(extraEnv) {
    // R6: BENCH_JUDGE_JSON_DIR always set here, never left to the real `bs.SB/judge` default.
    const env = { ...process.env, FAKE_EXPECT_SCHEMA: '1', FAKE_VERIFICATION_JSON: JSON.stringify({checklist: J.verificationChecklist('small').map((r, i) => ({...r, status: i ? 'not applicable' : 'implemented', evidence: i ? 'none' : 'saleor.diff:1', explanation: ''})), decisions: [], promises: []}), BENCH_CLAUDE_BIN: FAKE_CLAUDE, BENCH_JUDGE_JSON_DIR: judgeJsonDir, BENCH_JUDGE_CASE_DIR: judgeCaseCopy, BENCH_CLAUDE_JSON: join(judgeJsonDir, 'fake-claude.json'), BENCH_COLLECT_RESULTS_OUT: join(judgeJsonDir, 'summary.md'), BENCH_COLLECT_RESULTS_CSV: join(judgeJsonDir, 'runs.csv'), ...extraEnv };
    delete env.ANTHROPIC_API_KEY;
    delete env.ANTHROPIC_AUTH_TOKEN;
    return spawnSync('node', [evaluatorPath], { cwd: ROOT, env, input: stdin, encoding: 'utf8', timeout: 60_000 });
  }

  const cleanupPaths = [judgeJsonDir];
  try {
    // --- 7a. success path (R5: controller state endStatus:"done" + an "objections" array,
    //     not just "the nested process exited 0") ---
    const run1 = freshRun();
    const dir1 = freshJudgeDir();
    cleanupPaths.push(run1, dir1);
    const fakeSuccessScript =
      "const fs=require('fs');const path=require('path');const vals={};" +
      `for (const m of ${JSON.stringify(ALL_METRICS)}) vals[m]={v:'-',checked:'e2e fixture'};` +
      // R5: the fixture also records an (empty) "objections" array -- the judge JSON's own
      // proof that the validator step (SCORE-DIFFS.md §6 step 5) actually happened.
      "fs.writeFileSync(process.env.BENCH_JUDGE_JSON_PATH, JSON.stringify({task:'small-storage-conditions',runner:'claude-code'," +
      "runs:{[process.env.BENCH_JUDGE_METHOD]:{findings:[],values:vals,bonus:[],delta:[],merge_advice:{advice:'none',reason:'e2e'},objections:[]}}}));" +
      // R5: the real judge-controller.mjs persists its own state file (co-located next to
      // the JSON, judge-controller.mjs's own `statePath` convention) with `endStatus:'done'`
      // only once the validator round genuinely finished -- the fake nested-curiocity
      // command here bypasses that real controller, so it must write the same state file
      // itself for the success path to mean what it claims.
      "fs.writeFileSync(path.join(path.dirname(process.env.BENCH_JUDGE_JSON_PATH), '.judge-controller-state.json')," +
      "JSON.stringify({stage:'done',endStatus:'done',attempt:process.env.BENCH_JUDGE_ATTEMPT,validation:{id:'v1',completedAt:2,scoreDigest:require('crypto').createHash('sha256').update(fs.readFileSync(process.env.BENCH_JUDGE_JSON_PATH)).digest('hex')}}));";
    const verificationTable = '| item | status | evidence |\n| --- | --- | --- |\n| staff can set it | implemented | saleor.diff:1 |\n';
    const r1 = runEvaluator({
      BENCH_RUN_DIR: run1,
      BENCH_JUDGE_DIR: dir1,
      BENCH_JUDGE_CURIOCITY_CMD: JSON.stringify(['node', '-e', fakeSuccessScript]),
      FAKE_SESSION_RESULT: verificationTable,
    });
    check('7a.1 evaluator exits 0 on success', r1.status === 0, `status=${r1.status} stderr=${(r1.stderr || '').slice(0, 400)}`);
    let out1 = {};
    try {
      out1 = JSON.parse(r1.stdout);
    } catch {
      /* checked below */
    }
    check('7a.2 evaluator prints valid JSON with judge_ran:100', Array.isArray(out1.values) && out1.values.some((v) => v.name === 'judge_ran' && v.value === 100), r1.stdout);
    const report1 = readFileSync(join(run1, 'report.md'), 'utf8');
    check('7a.3 report.md got judge_total filled', /^judge_total: \d+(\.\d+)?$/m.test(report1), report1.match(/^judge_total:.*$/m)?.[0]);
    check('7a.4 report.md got judge_merge_ready_advice filled', /^judge_merge_ready_advice: none$/m.test(report1), report1.match(/^judge_merge_ready_advice:.*$/m)?.[0]);
    check('7a.5 report.md got verified_in_code filled (step 0.3)', /^verified_in_code: 1\/1$/m.test(report1), report1.match(/^verified_in_code:.*$/m)?.[0]);
    check('7a.5b structured result is saved', JSON.parse(readFileSync(join(run1, 'session', 'step03-verification.json'), 'utf8')).checklist.length === J.verificationChecklist('small').length);
    check('7a.6 report.md has a §8 note naming the judge JSON path', report1.includes('Diff judge (BENCHMARKS.md section 6'));
    check(
      '7a.9 I3: the §8 note names the judge-session path as a SIBLING of the case folder (never <case>/judge-session)',
      report1.includes(join(dirname(judgeCaseCopy), 'judge-session')) && !report1.includes(join(judgeCaseCopy, 'judge-session')),
      report1.slice(report1.indexOf('## 8. Notes')),
    );
    check('7a.7 the DONE marker was written', existsSync(join(run1, 'session', '.judge-done')));

    // --- 7b. idempotent re-run: a second call with the marker present is a no-op ---
    const r1b = runEvaluator({ BENCH_RUN_DIR: run1, BENCH_JUDGE_DIR: dir1 });
    check('7b.1 second run exits 0', r1b.status === 0);
    let out1b = {};
    try {
      out1b = JSON.parse(r1b.stdout);
    } catch {
      /* checked below */
    }
    check('7b.2 second run reports judge_skipped, not a re-judge', Array.isArray(out1b.values) && out1b.values.some((v) => v.name === 'judge_skipped' && v.value === 100), r1b.stdout);

    // --- 7f. review finding 5: the tracked summary/CSV must carry the judge fields. `finalize`
    //     runs BEFORE the judge (D18) and publishes empty judge columns; the judge evaluator
    //     publishes again after writing judge_*. A throwaway folder under saleor/runs/ (removed in
    //     `finally`) lets the real collect-results.py list it; its output goes to temp files. ---
    {
      const REQUIRED = ['run_id', 'task', 'method', 'runner', 'model', 'status', 't0', 't1', 't2', 'hidden_total', 'hidden_asked', 'hidden_covered', 'hidden_missed', 'followups', 'method_steps', 'done_checks_total', 'done_checks_passed', 'tests_pass', 'operator_score', 'operator_merge_ready'];
      const tasks5 = 'r5-offline-test-task';
      const folder5 = join(ROOT, '..', 'runs', tasks5, 'claude-code', 'r5-offline-test-method');
      try {
        mkdirSync(join(folder5, 'session'), { recursive: true });
        let tpl = readFileSync(TEMPLATE, 'utf8');
        for (const k of REQUIRED) tpl = tpl.replace(new RegExp(`^${k}:.*$`, 'm'), `${k}: x`);
        writeFileSync(join(folder5, 'report.md'), tpl);
        rmSync(jsonPath, { force: true });
        rmSync(judgeControllerStatePath, { force: true });
        const dir5 = freshJudgeDir();
        cleanupPaths.push(dir5);
        const csvOut = join(judgeJsonDir, 'runs.csv');
        rmSync(csvOut, { force: true });
        const failedPublish = runEvaluator({
          BENCH_RUN_DIR: folder5, BENCH_JUDGE_DIR: dir5, BENCH_COLLECT_RESULTS_CSV: judgeJsonDir,
          BENCH_JUDGE_CURIOCITY_CMD: JSON.stringify(['node', '-e', fakeSuccessScript]),
          FAKE_SESSION_RESULT: verificationTable,
        });
        check('7f.0 failed CSV publication preserves the score for a retry', failedPublish.stdout.includes('"judge_published","value":0')
          && existsSync(join(folder5, 'session', '.judge-scored')) && !existsSync(join(folder5, 'session', '.judge-done')));
        const r5 = runEvaluator({
          BENCH_RUN_DIR: folder5, BENCH_JUDGE_DIR: dir5,
          BENCH_JUDGE_CURIOCITY_CMD: JSON.stringify(['node', '-e', 'process.exit(9)']),
        });
        check('7f.1 evaluator exits 0 and judges', r5.status === 0 && r5.stdout.includes('"judge_ran"') && r5.stdout.includes('100'), `status=${r5.status} ${r5.stdout} ${(r5.stderr || '').slice(0, 300)}`);
        const report5 = readFileSync(join(folder5, 'report.md'), 'utf8');
        check('7f.2 a §8 note records the re-publish', report5.includes('Judge publication: Published summary.md and runs.csv.'), report5.slice(report5.indexOf('## 8. Notes')));
        const csv = existsSync(csvOut) ? readFileSync(csvOut, 'utf8') : '';
        const header = csv.split('\n')[0].split(',');
        const row = csv.split('\n').find((l) => l.includes(tasks5)) || '';
        const col = header.indexOf('judge_total');
        check('7f.3 runs.csv has this run\'s row with a non-empty judge_total', col >= 0 && row !== '' && (row.split(',')[col] || '') !== '', `col=${col} row=${row.slice(0, 200)}`);
        check('7f.4 the real tracked reports/ files were not written by this test', !readFileSync(join(ROOT, '..', 'reports', 'summary.md'), 'utf8').includes(tasks5));
      } finally {
        rmSync(join(ROOT, '..', 'runs', tasks5), { recursive: true, force: true });
      }
    }

    // --- 7c. failure path 1: nested session exits non-zero ---
    rmSync(jsonPath, { force: true }); // 7a left a JSON with totals behind (temp dir only); start 7c clean
    rmSync(judgeControllerStatePath, { force: true });
    const run2 = freshRun();
    const dir2 = freshJudgeDir();
    cleanupPaths.push(run2, dir2);
    const r2 = runEvaluator({
      FAKE_SESSION_RESULT: verificationTable,
      BENCH_RUN_DIR: run2,
      BENCH_JUDGE_DIR: dir2,
      BENCH_JUDGE_CURIOCITY_CMD: JSON.stringify(['node', '-e', 'process.exit(1)']),
    });
    check('7c.1 evaluator still exits 0 (D18/D23: never fatal to the trial)', r2.status === 0, `status=${r2.status} stderr=${(r2.stderr || '').slice(0, 400)}`);
    let out2 = {};
    try {
      out2 = JSON.parse(r2.stdout);
    } catch {
      /* checked below */
    }
    check('7c.2 evaluator prints valid JSON with judge_ran:0', Array.isArray(out2.values) && out2.values.some((v) => v.name === 'judge_ran' && v.value === 0), r2.stdout);
    const report2 = readFileSync(join(run2, 'report.md'), 'utf8');
    check('7c.3 report.md stays a valid data block (has the separator)', report2.includes('\n---\n'));
    check('7c.4 report.md has a §8 note about the failed nested session', report2.includes('Judge session (nested Curiocity case) exited'));

    const retryWithNA = runEvaluator({
      BENCH_RUN_DIR: run2, BENCH_JUDGE_DIR: dir2,
      FAKE_SESSION_RESULT: '| A | not applicable | none |',
      FAKE_VERIFICATION_JSON: JSON.stringify({checklist: J.verificationChecklist('small').map((r) => ({...r, status: 'not applicable', evidence: 'none', explanation: ''})), decisions: [], promises: []}),
      BENCH_JUDGE_CURIOCITY_CMD: JSON.stringify(['node', '-e', fakeSuccessScript]),
    });
    const retriedReport = readFileSync(join(run2, 'report.md'), 'utf8');
    check('7c.5 all-NA retry clears the prior fraction and replaces its note', retryWithNA.stdout.includes('"judge_ran","value":100')
      && /^verified_in_code:[ \t]*$/m.test(retriedReport) && !retriedReport.includes('verified_in_code=1/1')
      && readFileSync(join(run2, 'session', 'step03-verification.json'), 'utf8').includes('not applicable'));
    rmSync(join(run2, 'session', '.judge-done'), { force: true });
    rmSync(join(run2, 'session', '.judge-scored'), { force: true });
    const invalidVerification = runEvaluator({
      BENCH_RUN_DIR: run2, BENCH_JUDGE_DIR: dir2,
      FAKE_VERIFICATION_JSON: JSON.stringify({checklist: [], decisions: [], promises: []}),
      BENCH_JUDGE_CURIOCITY_CMD: JSON.stringify(['node', '-e', fakeSuccessScript]),
    });
    const invalidReport = readFileSync(join(run2, 'report.md'), 'utf8');
    check('7c.6 missing checklist leaves metric blank with actionable errors while judging continues', invalidVerification.stdout.includes('"judge_ran","value":100')
      && /^verified_in_code:[ \t]*$/m.test(invalidReport) && invalidReport.includes('checklist.C1: missing item'));
    // --- 7d. failure path 2: nested session exits 0 but writes no JSON ---
    rmSync(jsonPath, { force: true }); // same temp path; 7c's fake script never wrote one, but be explicit
    rmSync(judgeControllerStatePath, { force: true });
    const run3 = freshRun();
    const dir3 = freshJudgeDir();
    cleanupPaths.push(run3, dir3);
    const r3 = runEvaluator({
      BENCH_RUN_DIR: run3,
      BENCH_JUDGE_DIR: dir3,
      BENCH_JUDGE_CURIOCITY_CMD: JSON.stringify(['node', '-e', 'process.exit(0)']),
    });
    check('7d.1 evaluator still exits 0', r3.status === 0, `status=${r3.status} stderr=${(r3.stderr || '').slice(0, 400)}`);
    let out3 = {};
    try {
      out3 = JSON.parse(r3.stdout);
    } catch {
      /* checked below */
    }
    check('7d.2 evaluator prints valid JSON with judge_ran:0', Array.isArray(out3.values) && out3.values.some((v) => v.name === 'judge_ran' && v.value === 0), r3.stdout);
    const report3 = readFileSync(join(run3, 'report.md'), 'utf8');
    check('7d.3 report.md stays a valid data block (has the separator)', report3.includes('\n---\n'));
    check('7d.4 report.md has a §8 note that the judge could not complete', report3.includes('Diff judge could not complete'));

    // --- 7e. R5: nested session exits 0 and writes a JSON with totals, but the judge
    //     controller's OWN state says "infra-fail" (e.g. the nudge cap was hit) -- judge_*
    //     fields must stay EMPTY, never copied just because the process itself exited 0. ---
    rmSync(jsonPath, { force: true });
    rmSync(judgeControllerStatePath, { force: true });
    const run4 = freshRun();
    const dir4 = freshJudgeDir();
    cleanupPaths.push(run4, dir4);
    const fakeInfraFailScript =
      "const fs=require('fs');const path=require('path');const vals={};" +
      `for (const m of ${JSON.stringify(ALL_METRICS)}) vals[m]={v:'-',checked:'e2e fixture'};` +
      // Totals ARE present (so a naive "did the file get written" check would wrongly pass)
      // and "objections" is even present -- but the controller's own state says infra-fail,
      // which alone must be enough to block the copy.
      "fs.writeFileSync(process.env.BENCH_JUDGE_JSON_PATH, JSON.stringify({task:'small-storage-conditions',runner:'claude-code'," +
      "runs:{[process.env.BENCH_JUDGE_METHOD]:{findings:[],values:vals,bonus:[],delta:[],merge_advice:{advice:'none',reason:'e2e'},objections:[]}}}));" +
      "fs.writeFileSync(path.join(path.dirname(process.env.BENCH_JUDGE_JSON_PATH), '.judge-controller-state.json')," +
      "JSON.stringify({stage:'done',startMs:1,lastSentAt:1,nudges:3,endStatus:'infra-fail'}));";
    const r4 = runEvaluator({
      BENCH_RUN_DIR: run4,
      BENCH_JUDGE_DIR: dir4,
      BENCH_JUDGE_CURIOCITY_CMD: JSON.stringify(['node', '-e', fakeInfraFailScript]),
    });
    check('7e.1 evaluator still exits 0 (gate failure is never fatal to the trial)', r4.status === 0, `status=${r4.status} stderr=${(r4.stderr || '').slice(0, 400)}`);
    let out4 = {};
    try {
      out4 = JSON.parse(r4.stdout);
    } catch {
      /* checked below */
    }
    check('7e.2 evaluator prints judge_ran:0 (gate blocked the copy)', Array.isArray(out4.values) && out4.values.some((v) => v.name === 'judge_ran' && v.value === 0), r4.stdout);
    const report4 = readFileSync(join(run4, 'report.md'), 'utf8');
    // lib/report.mjs's getField semantics: the value up to a trailing "#" comment, trimmed;
    // an unfilled template field (e.g. "judge_total:               # diff score: ...") has
    // an EMPTY value, not the literal string after the colon.
    const fieldValue = (text, key) => {
      const m = new RegExp(`^${key}:\\s*([^#\\n]*)`, 'm').exec(text);
      return m ? m[1].trim() : undefined;
    };
    check('7e.3 report.md has NO judge_total value (R5: controller endStatus infra-fail -> no fields)', fieldValue(report4, 'judge_total') === '', JSON.stringify(fieldValue(report4, 'judge_total')));
    check('7e.4 report.md has NO judge_merge_ready_advice value', fieldValue(report4, 'judge_merge_ready_advice') === '', JSON.stringify(fieldValue(report4, 'judge_merge_ready_advice')));
    check('7e.5 report.md has a §8 note naming the gate failure reason', report4.includes('judge_* fields left EMPTY') && report4.includes('infra-fail'), report4.slice(report4.indexOf('## 8. Notes')));
    check('7e.6 the DONE marker was NOT written (a later real retry remains possible)', !existsSync(join(run4, 'session', '.judge-done')));
  } finally {
    for (const p of cleanupPaths) rmSync(p, { recursive: true, force: true });
    rmSync(judgeCaseCopy, { recursive: true, force: true });
    check('7.x tracked judge/cases/judge/prompt.md untouched by the evaluator runs', readFileSync(PROMPT_MD, 'utf8') === promptBefore);
  }
}


// ================= 8. I9: summarizeVerification -- valid statuses, "partially" semantics =================
{
  // "partially" counts as checked (denominator) but NOT as verified (numerator); "not
  // applicable" is excluded from both; a malformed/freeform status cell is excluded from both.
  const reply =
    '| item | status | evidence |\n| --- | --- | --- |\n' +
    '| A | implemented | saleor.diff:1 |\n' +
    '| B | partially | saleor.diff:2 |\n' +
    '| C | not implemented | none |\n' +
    '| D | not applicable | none |\n' +
    '| E | some other text | none |\n';
  const result = J.summarizeVerification(reply);
  check('8.1 "partially" counted as checked, not verified; "not applicable" and malformed rows invalidate the fraction', result === '', result);

  check('8.2 empty table -> empty string', J.summarizeVerification('no table here') === '', J.summarizeVerification('no table here'));

  const allNA = '| item | status | evidence |\n| --- | --- | --- |\n| A | not applicable | none |\n';
  check('8.3 only "not applicable" rows -> empty string (nothing was actually checked)', J.summarizeVerification(allNA) === '', J.summarizeVerification(allNA));
}

// ================= 8b. review finding 6: markdown-decorated statuses, 2-column rows, unrecognized rows =================
{
  const head = '| item | status | evidence |\n| --- | --- | --- |\n';
  const bold = J.summarizeVerification(head + '| A | **implemented** | saleor.diff:1 |\n');
  check('8b.1 a bold status counts (was silently dropped, field left empty)', bold === '1/1', bold);

  const mixed = J.summarizeVerification(head + '| A | implemented | x |\n| B | **partially** | y |\n');
  check('8b.2 implemented + bold partially -> 1/2 (partially stays in the denominator)', mixed === '1/2', mixed);

  const decorated = J.summarizeVerification(
    head + '| A | `Implemented` | x |\n| B | *Not implemented.* | y |\n| C | _not applicable_ | z |\n| D | Not_Implemented | w |\n',
  );
  check('8b.3 backticks, italics, case, trailing dot and underscores are normalised; N/A excluded', decorated === '1/3', decorated);

  const twoCol = J.summarizeVerification('| item | status |\n| --- | --- |\n| A | implemented |\n| B | not implemented |\n');
  check('8b.4 a table without the evidence column is parsed', twoCol === '1/2', twoCol);

  const withOdd = head + '| A | implemented | x |\n| B | probably fine | y |\n';
  check('table without outer pipes supports all applicable rows', J.summarizeVerification('item | status\n--- | ---\nA | implemented\nB | partially') === '1/2');
  check('missing status leaves the fraction empty and identifies the row', J.summarizeVerification(head + '| A | implemented | x |\n| B |') === ''
    && J.verificationUnrecognizedRows(head + '| B |')[0] === '| B |');
  const unrec = J.verificationUnrecognizedRows(withOdd);
  check('8b.5 a row with an unknown status is listed (not silently dropped)', unrec.length === 1 && unrec[0].includes('probably fine'), JSON.stringify(unrec));
  check('8b.6 unknown status leaves the whole fraction empty', J.summarizeVerification(withOdd) === '');
  check('8b.7 header and separator rows are never "unrecognized"', J.verificationUnrecognizedRows(head).length === 0);
  check('8b.8 non-table prose is ignored', J.verificationUnrecognizedRows('Summary: all fine.\nSee above.').length === 0);
}

// ================= 9. I1: checkTypesFailed + withKnownDeficiencyNote =================
{
  const passReport = '# report\n\n## 8. Notes\n\n- Dashboard type check (pnpm run check-types): passes\n';
  const failReport = '# report\n\n## 8. Notes\n\n- Dashboard type check (pnpm run check-types): fails (tsc-strict errors in src/x.ts)\n';
  check('9.1 checkTypesFailed is false when the note says "passes"', J.checkTypesFailed(passReport) === false);
  check('9.2 checkTypesFailed is true when the note says "fails"', J.checkTypesFailed(failReport) === true);

  const directivesNoNote = 'Already checked (do not re-check):\n- backend tests: 412 passed\n\nAgent was directed with:\n1. none\n';
  const withNote = J.withKnownDeficiencyNote(directivesNoNote);
  check('9.3 withKnownDeficiencyNote inserts the exact section-5 sentence', withNote.includes(J.CHECK_TYPES_KNOWN_DEFICIENCY_NOTE), withNote);
  check('9.4 inserted right after the "Already checked" heading', withNote.indexOf(J.CHECK_TYPES_KNOWN_DEFICIENCY_NOTE) < withNote.indexOf('backend tests'), withNote);
  const twice = J.withKnownDeficiencyNote(withNote);
  const esc = J.CHECK_TYPES_KNOWN_DEFICIENCY_NOTE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  check('9.5 calling it twice does not duplicate the sentence', (twice.match(new RegExp(esc, 'g')) || []).length === 1, twice);
}

// ================= 10. I1 + I6: runDirectives end to end (via the real H.session, fake claude) =================
{
  const runDir = mkdtempSync(join(tmpdir(), 'judge-i1i6-run-'));
  try {
    copyFileSync(TEMPLATE, join(runDir, 'report.md'));
    const reportPath = join(runDir, 'report.md');
    // Append a failing check-types note the way after-run.mjs's helper session would.
    let report = readFileSync(reportPath, 'utf8');
    report = report.replace('## 8. Notes', '## 8. Notes\n\n- Dashboard type check (pnpm run check-types): fails');
    writeFileSync(reportPath, report);

    const env = {
      ...process.env,
      BENCH_CLAUDE_BIN: FAKE_CLAUDE,
      FAKE_SESSION_RESULT: 'Already checked (do not re-check):\n- backend tests: 412 passed\n\nAgent was directed with:\n1. none\n',
    };
    delete env.ANTHROPIC_API_KEY;
    const directives = J.runDirectives(reportPath, env);
    check('10.1 runDirectives appends the known-deficiency sentence when check-types fails', directives.includes(J.CHECK_TYPES_KNOWN_DEFICIENCY_NOTE), directives);

    // I6: a missing report.md must THROW, never return a placeholder string.
    let threw = false;
    try {
      J.runDirectives(join(runDir, 'does-not-exist.md'), env);
    } catch {
      threw = true;
    }
    check('10.2 runDirectives throws (not a placeholder) when report.md is missing', threw);

    // I6: a helper failure (fake claude binary that cannot be spawned) must also throw.
    let threw2 = false;
    try {
      J.runDirectives(reportPath, { ...env, BENCH_CLAUDE_BIN: join(tmpdir(), 'does-not-exist-claude-binary') });
    } catch {
      threw2 = true;
    }
    check('10.3 runDirectives throws (not a placeholder) when the helper call itself fails', threw2);
    let quotaError = '';
    try {
      J.runDirectives(reportPath, { ...env, FAKE_SESSION_ERROR: '1', FAKE_SESSION_RESULT: 'Session limit reached' });
    } catch (err) {
      quotaError = err.message;
    }
    check('a CLI error reply cannot become judge instructions', quotaError.includes('Session limit reached'));
  } finally {
    rmSync(runDir, { recursive: true, force: true });
  }
}

// ================= 11. I7: repoAtBaseline detects a dirty working tree, not only HEAD =================
{
  const dir = mkdtempSync(join(tmpdir(), 'judge-i7-'));
  const repo = 'saleor';
  try {
    const rdir = join(dir, repo);
    mkdirSync(rdir, { recursive: true });
    spawnSync('git', ['init', '-q'], { cwd: rdir });
    spawnSync('git', ['config', 'user.email', 'test@example.com'], { cwd: rdir });
    spawnSync('git', ['config', 'user.name', 'offline-test'], { cwd: rdir });
    writeFileSync(join(rdir, 'README.md'), 'fixture\n');
    spawnSync('git', ['add', '-A'], { cwd: rdir });
    spawnSync('git', ['commit', '-q', '-m', 'fixture'], { cwd: rdir });
    spawnSync('git', ['tag', 'baseline-v1'], { cwd: rdir });

    check('11.1 clean tree at baseline-v1 -> true', J.repoAtBaseline(dir, repo) === true);

    // An untracked file: HEAD is unchanged (still baseline-v1), but the tree is dirty.
    writeFileSync(join(rdir, 'leftover-from-judge-session.txt'), 'oops\n');
    check('11.2 untracked file present, HEAD unchanged -> false (dirty tree, not only HEAD)', J.repoAtBaseline(dir, repo) === false);

    // Clean it up and confirm it is true again (sanity on the test fixture itself).
    rmSync(join(rdir, 'leftover-from-judge-session.txt'));
    check('11.3 clean again -> true', J.repoAtBaseline(dir, repo) === true);

    // A modified tracked file is also dirty.
    writeFileSync(join(rdir, 'README.md'), 'fixture, modified\n');
    check('11.4 modified tracked file -> false', J.repoAtBaseline(dir, repo) === false);

    // Unrelated to I7: HEAD moved off baseline-v1 entirely still returns false (pre-existing
    // behavior, kept working).
    spawnSync('git', ['checkout', 'README.md'], { cwd: rdir });
    writeFileSync(join(rdir, 'other.md'), 'x\n');
    spawnSync('git', ['add', '-A'], { cwd: rdir });
    spawnSync('git', ['commit', '-q', '-m', 'moved off baseline'], { cwd: rdir });
    check('11.5 HEAD moved off baseline-v1 -> false', J.repoAtBaseline(dir, repo) === false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// ================= 12. nestedCuriocityCommand: CURIOCITY_CLI first, npx fallback =================
{
  const withCli = J.nestedCuriocityCommand({ CURIOCITY_CLI: '/opt/curiocity/dist/cli.js' });
  check('12.1 CURIOCITY_CLI set -> node <path> run --config judge.json --source cases',
    JSON.stringify(withCli.cmd) === JSON.stringify(['node', '/opt/curiocity/dist/cli.js', 'run', '--config', 'judge.json', '--source', 'cases']) && withCli.fromEnv === true,
    JSON.stringify(withCli));
  const noCli = J.nestedCuriocityCommand({});
  check('12.2 CURIOCITY_CLI unset -> npx -y curiocity@<version>, never `node npx`',
    JSON.stringify(noCli.cmd) === JSON.stringify(['npx', '-y', `curiocity@${J.CURIOCITY_VERSION}`, 'run', '--config', 'judge.json', '--source', 'cases']) && noCli.fromEnv === false,
    JSON.stringify(noCli));
  check('12.3 blank CURIOCITY_CLI counts as unset', J.nestedCuriocityCommand({ CURIOCITY_CLI: '  ' }).fromEnv === false);
}

// ================= 13. ensureFolderTrusted: pre-seed the judge folder's trust (autonomous start) =================
{
  const base = mkdtempSync(join(tmpdir(), 'judge-trust-'));
  try {
    const dir = join(base, 'saleor-judge');
    mkdirSync(dir, { recursive: true });
    const cfg = join(base, 'claude.json');
    const other = { hasTrustDialogAccepted: true, allowedTools: ['x'] };
    writeFileSync(cfg, JSON.stringify({ userID: 'u', projects: { '/some/other': other } }), { mode: 0o600 });
    const before = readFileSync(cfg, 'utf8');
    const real = J.claudeJsonPath;
    check('13.1 claudeJsonPath honors BENCH_CLAUDE_JSON', (() => { process.env.BENCH_CLAUDE_JSON = cfg; const r = real() === cfg; delete process.env.BENCH_CLAUDE_JSON; return r; })());
    const fake = join(base, 'fake-trust');
    writeFileSync(fake, `#!/usr/bin/env python3
import json, os, sys, time, tty
from pathlib import Path
path = Path(${JSON.stringify(cfg)})
tty.setraw(0)
print("No, exit    Yes, I trust this folder", flush=True)
if os.read(0, 3) != b"\\x1b[B" or os.read(0, 1) != b"\\r": sys.exit(1)
cfg = json.loads(path.read_text())
cfg.setdefault("projects", {})["/concurrent-project"] = {"added": True}
path.write_text(json.dumps(cfg))
cfg = json.loads(path.read_text())
cfg["projects"][os.getcwd()] = {"hasTrustDialogAccepted": True}
path.write_text(json.dumps(cfg))
time.sleep(2)
`, { mode: 0o700 });
    const r1 = J.ensureFolderTrusted(dir, cfg, fake);
    const after = JSON.parse(readFileSync(cfg, 'utf8'));
    const key = realpathSync(dir);
    check('13.2 untrusted folder -> set', r1.status === 'set', JSON.stringify(r1));
    check('13.3 trust key written for the real path', after.projects[key]?.hasTrustDialogAccepted === true);
    check('13.4 other keys and projects untouched', after.projects['/concurrent-project']?.added && after.userID === 'u' && JSON.stringify(after.projects['/some/other']) === JSON.stringify(other));
    check('13.5 file mode preserved (0600)', (statSync(cfg).mode & 0o777) === 0o600, (statSync(cfg).mode & 0o777).toString(8));
    check('13.6 no temp file left behind', !readdirSync(base).some((f) => f.includes('bench-trust')));
    const r2 = J.ensureFolderTrusted(dir, cfg, fake);
    check('13.7 already trusted -> no rewrite', r2.status === 'already' && JSON.stringify(JSON.parse(readFileSync(cfg, 'utf8'))) === JSON.stringify(after));
    writeFileSync(cfg, '{not json');
    const r3 = J.ensureFolderTrusted(dir, cfg, fake);
    check('13.8 corrupt file -> skipped, file left as is', r3.status === 'skipped' && readFileSync(cfg, 'utf8') === '{not json', JSON.stringify(r3));
    const r4 = J.ensureFolderTrusted(dir, join(base, 'missing.json'));
    check('13.9 missing file -> skipped, nothing created', r4.status === 'skipped' && !existsSync(join(base, 'missing.json')), JSON.stringify(r4));
    writeFileSync(cfg, JSON.stringify({ userID: 'u' }));
    const r5 = J.ensureFolderTrusted(dir, cfg, fake);
    check('13.10 file with no "projects" key -> created', r5.status === 'set' && JSON.parse(readFileSync(cfg, 'utf8')).projects[key].hasTrustDialogAccepted === true, JSON.stringify(r5));
    void before;
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
