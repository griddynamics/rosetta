#!/usr/bin/env node
// Exercises the score checkpoints, validation evidence, run-local scores and resumable publication
// with throwaway Git repos and scripted judge responses.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, rmSync, copyFileSync, cpSync, existsSync, statSync, readdirSync, realpathSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as JC from '../judge/on-completion.mjs';
import { getField, setFields, addNote } from '../lib/report.mjs';
import { SB } from '../lib/bench-source.mjs';
import { makeTrialPaths, REPOS } from '../lib/shell.mjs';
import * as J from '../lib/judge.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const FAKE_CLAUDE = join(__dirname, 'fake-claude.mjs');
const TEMPLATE = join(SB, 'templates', 'run-report-small.md');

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
  for (const repo of REPOS) {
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

// ================= 1. judge/on-completion.mjs: deterministic JSON gate =================
{
  const tmp = mkdtempSync(join(tmpdir(), 'judge-ctrl-test-'));
  const jsonPath = join(tmp, 'judge.json');
  const method = 'rosetta-flow';
  const baseInput = { timing: { elapsedMs: 1000 }, lastMessage: 'rating in progress' };

  // No JSON yet: nudge.
  let state = JC.loadState(join(tmp, 'checkpoint.json'), 'unit');
  const T0 = Date.now();
  const MIN = 60_000;
  // the trial has already been running 20 min when the first Stop arrives (startMs = now - elapsedMs)
  let out = JC.assessScore({ ...baseInput, spawnedAt: T0 }, state, method, jsonPath, T0 + 20 * MIN);
  check('1.1 no JSON yet -> nudge', out.action === 'follow-up' && out.text === JC.NUDGE, JSON.stringify(out));
  check('1.1 nudge text is the existing CONTINUE wording', out.text === 'No HITL, fully autonomous. Continue.', out.text);
  check('1.1 stage stays await-rate', state.stage === 'await-rate');

  // A second nudge, still no JSON.
  out = JC.assessScore({ ...baseInput }, state, method, jsonPath, T0 + 40 * MIN);
  check('1.2 second nudge', out.action === 'follow-up' && out.text === JC.NUDGE, JSON.stringify(out));

  // A third stop with no JSON: nudges exceed the cap -> infra-fail.
  out = JC.assessScore({ ...baseInput }, state, method, jsonPath, T0 + 60 * MIN);
  check('1.3 nudge cap exceeded -> infra-fail', out.action === 'finish' && state.endStatus === 'infra-fail', JSON.stringify(out));

  // Fresh state: JSON now has totals for the rated method -> self-challenge.
  state = JC.loadState(join(tmp, 'checkpoint.json'), 'unit');
  JC.assessScore({ ...baseInput }, state, method, jsonPath); // establishes state.startMs
  sleepSync(5);
  writeFileSync(jsonPath, JSON.stringify({ task: 't', runner: 'r', runs: { [method]: { totals: { total: 55 } } } }));
  out = JC.assessScore({ ...baseInput }, state, method, jsonPath);
  check('1.4 JSON with totals -> self-challenge', out.action === 'follow-up' && out.text === JC.SELF_CHALLENGE, JSON.stringify(out).slice(0, 120));
  check('1.4 stage -> await-fix', state.stage === 'await-fix');

  // Same JSON mtime (judge has not re-run totals yet): nudge, not a repeat self-challenge.
  out = JC.assessScore({ ...baseInput }, state, method, jsonPath, Date.now() + 20 * MIN);
  check('1.5 unchanged JSON after self-challenge -> nudge (not repeated)', out.action === 'follow-up' && out.text === JC.NUDGE, JSON.stringify(out));

  // Judge fixes and re-runs totals (JSON rewritten, newer mtime) -> Approved, continue.
  sleepSync(5);
  writeFileSync(jsonPath, JSON.stringify({ task: 't', runner: 'r', runs: { [method]: { totals: { total: 60 } } } }));
  out = JC.assessScore({ ...baseInput }, state, method, jsonPath);
  check('1.6 JSON updated after self-challenge -> Approved, continue.', out.action === 'follow-up' && out.text === JC.APPROVE, JSON.stringify(out));
  check('1.6 stage -> await-validate', state.stage === 'await-validate');

  const transcriptPath = validatorLog(tmp, state.approvedAtMs + 1);
  sleepSync(10);
  writeFileSync(jsonPath, JSON.stringify({ runs: { [method]: { totals: { total: 60 }, objections: [] } } }));
  out = JC.assessScore({ ...baseInput, transcriptPath }, state, method, jsonPath);
  check('1.7 validator completion and subsequent score -> done', state.endStatus === 'done' && state.validation?.id === 'v1', JSON.stringify(out));
  check('1.7 stage -> done', state.stage === 'done');

  // A further call (idle/stop) after done -> end again, idempotent.
  out = JC.assessScore({ ...baseInput }, state, method, jsonPath);
  check('1.8 further call after done -> end (idempotent)', out.action === 'finish' && state.endStatus === 'done');

  // A baseline-only JSON (no key for our rated method) never satisfies the gate.
  const badJson = join(tmp, 'bad.json');
  writeFileSync(badJson, JSON.stringify({ task: 't', runner: 'r', runs: { baseline: { totals: { total: 1 } } } }));
  const state2 = JC.loadState(join(tmp, 'checkpoint.json'), 'unit');
  JC.assessScore({ ...baseInput }, state2, method, badJson);
  out = JC.assessScore({ ...baseInput }, state2, method, badJson, Date.now() + 20 * MIN);
  check('1.9 JSON with no entry for the rated method -> not ready (nudge)', out.action === 'follow-up' && out.text === JC.NUDGE, JSON.stringify(out));

  // ---- S-CC-06 2026-11-24: stops while the validator runs in the background are waits, not nudges ----
  {
    const t = mkdtempSync(join(tmpdir(), 'judge-ctrl-bg-'));
    const jp = join(t, 'judge.json');
    const st = JC.loadState(join(t, 'checkpoint.json'), 'unit');
    const A = 1_000_000_000_000; // arbitrary fixed clock
    JC.assessScore({ ...baseInput }, st, method, jp, A); // establishes startMs
    sleepSync(5);
    writeFileSync(jp, JSON.stringify({ task: 't', runner: 'r', runs: { [method]: { totals: { total: 55 } } } }));
    JC.assessScore({ ...baseInput }, st, method, jp, A + 1 * MIN); // -> self-challenge
    sleepSync(5);
    writeFileSync(jp, JSON.stringify({ task: 't', runner: 'r', runs: { [method]: { totals: { total: 60 } } } }));
    let o = JC.assessScore({ ...baseInput }, st, method, jp, A + 2 * MIN); // -> approve
    check('1.10 setup: approve sent, stage await-validate', o.text === JC.APPROVE && st.stage === 'await-validate');
    // the real failure: three Stops within 5 s of the approve, validator running, JSON unchanged
    o = JC.assessScore({ ...baseInput }, st, method, jp, A + 2 * MIN + 1000);
    const o2 = JC.assessScore({ ...baseInput }, st, method, jp, A + 2 * MIN + 4000);
    const o3 = JC.assessScore({ ...baseInput }, st, method, jp, A + 2 * MIN + 5000);
    check('1.11 three Stops in 5 s after approve -> wait, wait, wait (no nudge, no infra-fail)',
      [o, o2, o3].every((x) => x.action === 'wait') && st.nudges === 0 && st.stage === 'await-validate', JSON.stringify([o, o2, o3]));
    // background task reported, well past the gap, still inside the bg wait window -> still wait
    const inFlight = validatorLog(t, A + 2 * MIN + 5);
    writeFileSync(inFlight, readFileSync(inFlight, 'utf8').split('\n')[0]);
    o = JC.assessScore({ ...baseInput, transcriptPath: inFlight }, st, method, jp, A + 40 * MIN);
    check('1.12 background task running, gap long past -> wait (not counted)', o.action === 'wait' && st.nudges === 0, JSON.stringify(o));
    check('1.12b a wait asks Curiocity to recheck in whole seconds', Number.isInteger(o.recheckAfterSec) && o.recheckAfterSec > 0 && typeof o.reason === 'string', JSON.stringify(o));
    // real silence (no bg task) past the gap -> first nudge, and a second Stop right after is a wait again
    o = JC.assessScore({ ...baseInput }, st, method, jp, A + 40 * MIN);
    check('1.13 gap elapsed, no background task -> nudge', o.action === 'follow-up' && o.text.startsWith(JC.NUDGE) && st.nudges === 1, JSON.stringify(o));
    o = JC.assessScore({ ...baseInput }, st, method, jp, A + 40 * MIN + 3000);
    check('1.14 Stop right after a nudge -> wait (one nudge per gap)', o.action === 'wait' && st.nudges === 1, JSON.stringify(o));
    // a background task that never ends: after MAX_BG_WAIT_MS the ladder resumes
    o = JC.assessScore({ ...baseInput, backgroundTasks: [{ id: 'v1' }] }, st, method, jp, A + 40 * MIN + 3 * 3600_000);
    check('1.15 active validator past deadline -> infra-fail', st.endStatus === 'infra-fail', JSON.stringify(o));
    rmSync(t, { recursive: true, force: true });
  }

  // ---- Defect #3: a ready JSON write must not end the run while the validator still runs ----
  {
    const t = mkdtempSync(join(tmpdir(), 'judge-ctrl-val-'));
    const jp = join(t, 'judge.json');
    const st = JC.loadState(join(t, 'checkpoint.json'), 'unit');
    const A = 1_000_000_000_000;
    const pendingPath = validatorLog(t, A + 2 * MIN + 5);
    writeFileSync(pendingPath, readFileSync(pendingPath, 'utf8').split('\n')[0]);
    const bgIn = { ...baseInput, transcriptPath: pendingPath };
    const w = (obj) => writeFileSync(jp, JSON.stringify({ task: 't', runner: 'r', runs: { [method]: obj } }));
    JC.assessScore({ ...baseInput }, st, method, jp, A);
    sleepSync(5);
    w({ totals: { total: 55 }, objections: [] });
    let o = JC.assessScore({ ...baseInput }, st, method, jp, A + MIN);
    check('1.16 self-challenge sent once', o.text === JC.SELF_CHALLENGE);
    sleepSync(5);
    w({ totals: { total: 60 }, objections: [] });
    o = JC.assessScore({ ...baseInput }, st, method, jp, A + 2 * MIN);
    check('1.17 approve sent once', o.text === JC.APPROVE && st.stage === 'await-validate');
    // intermediate validator write (totals present) while the validator subagent is running
    sleepSync(5);
    w({ totals: { total: 61 }, objections: ['x'] });
    const before = JSON.stringify(st);
    o = JC.assessScore(bgIn, st, method, jp, A + 3 * MIN);
    check('1.18 intermediate write + active validator -> wait', o.action === 'wait' && o.reason === 'validator still running', JSON.stringify(o));
    check('1.18 state not mutated by the wait', JSON.stringify(st) === before && st.stage === 'await-validate');
    o = JC.assessScore(bgIn, st, method, jp, A + 4 * MIN);
    check('1.19 still waiting on a repeat event', o.action === 'wait');
    // validator finished: the SAME write now counts as ready -> end/done
    o = JC.assessScore({ ...baseInput }, st, method, jp, A + 5 * MIN);
    check('1.20 intermediate score without completion -> wait', o.action === 'wait' && st.stage === 'await-validate', JSON.stringify(o));
    rmSync(t, { recursive: true, force: true });
  }
  {
    // finished validation with empty objections stays valid (ends done)
    const t = mkdtempSync(join(tmpdir(), 'judge-ctrl-val2-'));
    const jp = join(t, 'judge.json');
    const st = JC.loadState(join(t, 'checkpoint.json'), 'unit');
    const A = 1_000_000_000_000;
    const w = (obj) => writeFileSync(jp, JSON.stringify({ task: 't', runner: 'r', runs: { [method]: obj } }));
    JC.assessScore({ ...baseInput }, st, method, jp, A);
    sleepSync(5); w({ totals: { total: 1 }, objections: [] });
    JC.assessScore({ ...baseInput }, st, method, jp, A + MIN);
    sleepSync(5); w({ totals: { total: 1 }, objections: [] });
    JC.assessScore({ ...baseInput }, st, method, jp, A + 2 * MIN);
    sleepSync(5); w({ totals: { total: 1 }, objections: [] });
    const early = validatorLog(t, A + MIN, A + 2 * MIN + 50);
    const result = JC.assessScore({ ...baseInput, transcriptPath: early }, st, method, jp, A + 3 * MIN);
    check('completed pre-approval Agent triggers one prompt for a fresh validator', result.action === 'follow-up' && result.text.includes('fresh background Agent') && st.stage === 'await-validate' && !st.validation);
    const repeat = JC.assessScore({ ...baseInput, transcriptPath: early }, st, method, jp, A + 3 * MIN + 1);
    check('repeated stop does not send the correction again', repeat.action === 'wait' && st.nudges === 1);
    const inFlight = join(t, 'in-flight.jsonl');
    const valid = validatorLog(t, A + 2 * MIN + 10);
    writeFileSync(inFlight, readFileSync(valid, 'utf8').split('\n')[0]);
    const waiting = JC.assessScore({ ...baseInput, transcriptPath: inFlight }, st, method, jp, A + 40 * MIN);
    check('active validator waits even if the engine omits its task list', waiting.action === 'wait' && st.nudges === 1);
    const o = JC.assessScore({ ...baseInput, transcriptPath: validatorLog(t, A + 2 * MIN + 10) }, st, method, jp, A + 3 * MIN);
    check('1.21 empty objections after finished validation -> done', o.action === 'finish' && st.endStatus === 'done', JSON.stringify(o));
    // An active validator past its deadline fails the run.
    const st2 = JC.loadState(join(t, 'other.json'));
    Object.assign(st2, { stage: 'await-validate', startMs: A, lastSentAt: 0, lastMsgAt: A });
    const o2 = JC.assessScore({ ...baseInput, backgroundTasks: [{ id: 'v' }] }, st2, method, jp, A + 3 * 3600_000);
    check('1.22 unfinished validator at deadline -> infra-fail', o2.action === 'finish' && st2.endStatus === 'infra-fail', JSON.stringify(o2));
    rmSync(t, { recursive: true, force: true });
  }

  rmSync(tmp, { recursive: true, force: true });
}

const temp = realpathSync(mkdtempSync(join(tmpdir(), 'judge-suite-')));
try {
  // The evaluator finds the method, baseline and templates relative to its case.
  // Populate that layout from source files and generated fixtures only.
  const sb = join(temp, 'rosetta-benchmarks', 'saleor');
  const caseDir = join(temp, 'tests/e2e-tests/coding-small-task-claude');
  cpSync(ROOT, caseDir, { recursive: true, filter: path => !path.endsWith('.zip') });
  for (const dir of ['checks', 'methods', 'scripts', 'templates']) {
    cpSync(join(SB, dir), join(sb, dir), { recursive: true });
  }
  for (const name of ['SCORE-DIFFS.md', 'BENCHMARKS.md']) {
    copyFileSync(join(SB, '..', name), join(sb, '..', name));
  }
  const baseline = join(sb, 'runs/small-storage-conditions/claude-code/baseline');
  mkdirSync(baseline, { recursive: true });
  writeFileSync(join(baseline, 'report.md'), '# BASELINE-FIXTURE\n');
  const repos = join(temp, 'clean-baseline');
  makeFakeJudgeRepos(repos);
  mkdirSync(join(temp, 'test-library'));
  execFileSync('zip', ['-q', '-r', join(temp, 'test-library/saleor-not-initialized-repos.zip'), ...REPOS], { cwd: repos });

  const agentHome = join(temp, 'operator-home');
  const bin = join(agentHome, 'saleor-benchmark/envs/rosetta/cli/node_modules/.bin');
  mkdirSync(bin, { recursive: true });
  symlinkSync(FAKE_CLAUDE, join(bin, 'claude'));
  const cli = join(temp, 'runner/dist/cli.js');
  mkdirSync(dirname(cli), {recursive: true});
  copyFileSync(join(__dirname, 'fixtures/judge-runner.mjs'), cli);
  writeFileSync(join(temp, 'runner/package.json'), JSON.stringify({ type: 'module', version: '0.2.18' }));
  const score = {task: 'small-storage-conditions', runner: 'claude-code', runs: {
    'rosetta-flow': { findings: [], values: Object.fromEntries(ALL_METRICS.map(key => [key, {v: '-', checked: 'examined fixture'}])),
      bonus: [], delta: [], merge_advice: {advice: 'none', reason: 'fixture'} }
  }};
  const checklist = J.verificationChecklist('small').map((item, index) => ({...item,
    status: index === 0 ? 'implemented' : 'not applicable', evidence: index === 0 ? 'saleor.diff:1' : 'none', explanation: ''}));
  const env = {
    PATH: [bin, dirname(process.execPath), process.env.PATH].join(':'),
    HOME: agentHome, TMPDIR: temp, CURIOCITY_CLI: cli,
    FAKE_EXPECT_SCHEMA: '1', FAKE_VERIFICATION_JSON: JSON.stringify({ checklist, decisions: [], promises: [] }),
    FAKE_SESSION_RESULT: 'Already checked (do not re-check):\n- examined\n\nAgent was directed with:\n- none',
    FAKE_STDIN_LOG: join(temp, 'helper-inputs.txt'),
    JUDGE_FIXTURE_SCORE: JSON.stringify(score), JUDGE_FIXTURE_NATIVE_CLI: process.env.CURIOCITY_CLI || '',
    JUDGE_FIXTURE_PTY: join(__dirname, 'fixtures/judge-pty.mjs'),
  };

  function trial() {
    const run = mkdtempSync(join(temp, 'run-'));
    const ctrl = mkdtempSync(join(temp, 'ctrl-'));
    const report = join(run, 'report.md');
    const sessionId = randomUUID();
    mkdirSync(join(run, 'session'));
    copyFileSync(TEMPLATE, report);
    const required = ['t0', 't1', 't2', 'hidden_total', 'hidden_asked', 'hidden_covered', 'hidden_missed',
      'followups', 'method_steps', 'done_checks_total', 'done_checks_passed', 'operator_score', 'operator_merge_ready'];
    setFields(report, {...Object.fromEntries(required.map(k => [k, '1'])), run_id: 'S-CC-06', method: 'rosetta',
      runner: 'claude-code', model: 'claude-sonnet-5-5', task: 'small-storage-conditions', start_tag: 'rosetta-v1', status: 'done', tests_pass: 'yes'});
    addNote(report, 'After-run checks (helper session): after-run: done');
    const state = {sessionId, endStatus: 'done', helperCostUsd: 0};
    writeFileSync(join(run, 'session', 'controller-state.json'), JSON.stringify(state));
    writeFileSync(join(run, 'session', '.save-done'), 'saved');
    writeFileSync(join(run, 'session', sessionId + '.jsonl'), '{}\n');
    writeFileSync(join(run, 'agent-session-id'), sessionId);
    writeFileSync(join(run, 'agent-report.md'), 'Implemented the fixture change');
    writeFileSync(join(ctrl, 'saleor-trial.json'), JSON.stringify(makeTrialPaths(ctrl, temp, run)));
    writeFileSync(join(ctrl, 'saleor.json'), JSON.stringify({...state, workspacePath:temp}));
    const input = JSON.stringify({ workspacePath:temp, sessionId, checkpointsPath:join(ctrl, 'checkpoints.json') });
    return { run, sessionId, report, input, marker:join(run, 'session', '.judge-scored') };
  }
  function evaluate(trial, mode = 'ok', overrides = {}) {
    const child = spawnSync(process.execPath, [join(caseDir, 'evaluators/run-diff-judge.mjs')], {
      env: { ...env, JUDGE_FIXTURE_MODE: mode, ...overrides }, encoding: 'utf8', input:trial.input, timeout:30000,
    });
    assert.equal(child.status, 0, child.stderr || child.error?.message);
    return Object.fromEntries(JSON.parse(child.stdout).values.map(({name,value}) => [name,value]));
  }
  const t = trial();
  assert.equal(evaluate(t).judge_ran, 100, readFileSync(t.report, 'utf8').slice(-2600));
  const fields = J.readSavedScore(t.run, t.sessionId);
  assert.equal(fields.judge_total, '70.0');
  assert.equal(getField(t.report, 'judge_merge_ready_advice'), 'none');
  assert.equal(getField(t.report, 'verified_in_code'), '1/1');
  const attempts = join(t.run, 'session', 'judge-scores');
  const scoreDir = join(attempts, readdirSync(attempts)[0]);
  const json = join(scoreDir, readdirSync(scoreDir).find(f => f.startsWith('judge-')));
  assert.equal(JC.scoreDigest(json), JSON.parse(readFileSync(join(scoreDir, '.judge-controller-state.json'))).validation.scoreDigest);
  assert.ok(readFileSync(env.FAKE_STDIN_LOG, 'utf8').includes('BASELINE-FIXTURE'));
  assert.ok(!existsSync(join(sb, 'reports')));
  assert.ok(!existsSync(join(t.run, 'session/summary.md')));
  assert.ok(!existsSync(join(sb, 'runs/small-storage-conditions/claude-code/rosetta-flow')));
  check('single-run scoring uses the supplied report, validates the score and only writes trial artifacts', true);
  setFields(t.report, {judge_total: ''});
  assert.equal(evaluate(t, 'fail').judge_skipped, 100);
  assert.equal(getField(t.report, 'judge_total'), fields.judge_total);
  assert.equal(readdirSync(attempts).length, 1);
  check('retry restores the saved score without launching a second judge', true);
  writeFileSync(t.marker, JSON.stringify({sessionId:'foreign', fields}));
  assert.equal(evaluate(t, 'fail').judge_ran, 0);
  assert.equal(getField(t.report, 'judge_total'), '');
  check('a mismatched score marker cannot publish a previous score', true);

  for (const flag of ['.judge-done', '.judge-scored']) {
    const old = trial();
    setFields(old.report, {...fields, judge_total:'0'});
    writeFileSync(join(old.run, 'session', flag), '2026-01-01T00:00:00Z\n');
    assert.equal(evaluate(old, 'fail').judge_skipped, 100);
    assert.equal(J.readSavedScore(old.run, old.sessionId).judge_total, '0');
  }
  check('legacy markers with complete session evidence upgrade without losing a zero score', true);
  const old = trial();
  setFields(old.report, fields);
  writeFileSync(join(old.run, 'session', '.judge-done'), 'v2 2026-01-01T00:00:00Z');
  writeFileSync(join(old.run, 'agent-session-id'), 'another-session');
  assert.equal(evaluate(old, 'fail').judge_ran, 0);
  assert.equal(getField(old.report, 'judge_total'), '');
  check('a detached historical marker cannot vouch for a score from another session', true);

  for (const mode of ['fail','no-score','missing-objections','unvalidated','stale-attempt','changed-score']) {
    const failed = trial();
    setFields(failed.report, fields);
    assert.equal(evaluate(failed, mode).judge_ran, 0);
    assert.equal(getField(failed.report, 'judge_total'), '');
    assert.ok(!existsSync(failed.marker));
    check('judge rejects ' + mode + ' and preserves a retryable report', true);
  }
  for (const checklist of [[], J.verificationChecklist('small').map(q => ({...q, status:'not applicable', evidence:'none', explanation:''}))]) {
    const retry = trial();
    setFields(retry.report, {verified_in_code:'1/1'});
    assert.equal(evaluate(retry, 'ok', {FAKE_VERIFICATION_JSON:JSON.stringify({checklist, decisions:[], promises:[]})}).judge_ran, 100);
    assert.equal(getField(retry.report, 'verified_in_code'), '');
    assert.ok(existsSync(join(retry.run, 'session', 'step03-verification.json')));
  }
  check('missing or inapplicable verification clears a stale fraction and preserves the structured result', true);
  const lostInput = trial();
  writeFileSync(join(baseline, 'report.md'), 'BASELINE-FIXTURE\n## 8. Notes\nDashboard check-types: fails');
  addNote(lostInput.report, 'Dashboard check-types: fails');
  assert.equal(evaluate(lostInput, 'ok', {FAKE_SESSION_ERROR:'1', FAKE_SESSION_RESULT:'Session limit reached'}).judge_ran, 0);
  assert.ok(readFileSync(lostInput.report, 'utf8').includes('Session limit reached'));
  check('a helper failure cannot become a judge instruction', true);

  // The archive uses the ordinary resume command, including the final publisher.
  // A real Curiocity checkout can additionally drive a model-free terminal replay.
  const archive = trial();
  const resume = mode => spawnSync(process.execPath, [join(caseDir, 'resume.mjs'), archive.run, '--stage', 'judge'], {
    env:{...env, JUDGE_FIXTURE_MODE:mode}, encoding:'utf8', timeout:45000,
  });
  const result = resume(process.env.CURIOCITY_CLI ? 'native' : 'ok');
  assert.equal(result.status, 0, result.stderr + result.stdout);
  const bundle = join(archive.run, 'session');
  assert.ok(existsSync(join(bundle,'.judge-scored')));
  assert.ok(readFileSync(join(bundle,'runs.csv'),'utf8').includes('S-CC-06'));
  assert.equal(resume('fail').status, 0);
  if (process.env.CURIOCITY_CLI) {
    const out = join(bundle, 'judge-session');
    const files = readdirSync(out);
    const native = JSON.parse(readFileSync(join(out, files.find(f => f.startsWith('run-')), 'trials/judge/claude-code/1/trial.json')));
    assert.deepEqual(native.checkpoints.map(c => c.action), ['follow-up','follow-up','finish']);
    assert.equal(native.qna.length, 0);
    const proof = JSON.parse(readFileSync(join(out,files.find(f => f.endsWith('.json')))));
    assert.equal(proof.validation.id, 'validator-replay');
  }
  {
    // The command itself never sleeps: with no score yet it answers `wait` at once and keeps its clock on disk.
    const t = mkdtempSync(join(tmpdir(), 'judge-ctrl-wait-'));
    const statePath = join(t, 'checkpoint.json');
    const started = Date.now();
    const run = spawnSync(process.execPath, [join(ROOT, 'judge', 'on-completion.mjs'), join(t, 'judge.json'), statePath, 'wait-attempt'], {
      input: JSON.stringify({ spawnedAt: Date.now(), sessionId: 's1', transcriptPath: '' }), encoding: 'utf8', timeout: 20_000,
    });
    const reply = JSON.parse(run.stdout || '{}');
    check('the judge checkpoint answers wait at once instead of sleeping in its own process',
      run.status === 0 && reply.action === 'wait' && reply.recheckAfterSec <= 60 && Date.now() - started < 10_000, run.stdout + run.stderr);
    check('a wait keeps the attempt clock for the next call', JSON.parse(readFileSync(statePath, 'utf8')).startMs > 0);
    rmSync(t, { recursive: true, force: true });
  }
  check('archive resume publishes the score and repeated invocation reuses the same attempt', true);
} finally {
  rmSync(temp, {recursive:true, force:true});
}

console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURE(S)`);
process.exitCode = failures ? 1 : 0;
