#!/usr/bin/env node
// Offline tests for S8 (diff-judge automation): judge-controller.mjs's deterministic JSON
// gate and nudge ladder, lib/judge.mjs's pure/file-local helpers, and the score-diffs.py
// field-copy format evaluators/judge.mjs relies on. Per the plan's hard limits: never
// creates `~/saleor-judge` for real (every judge-dir path here is a temp dir), never runs
// a real/paid `claude -p` (BENCH_CLAUDE_BIN points at test/fake-claude.mjs), never runs
// `curiocity run` for either case, and the score-diffs.py check below uses a disposable
// temp run folder under `saleor/runs/`, created and removed by this test, never one of the
// real run folders (rosetta-flow, baseline, …).
//
// Usage: node test/run-judge-test.mjs
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync, copyFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as JC from '../judge/judge-controller.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const FAKE_CLAUDE = join(__dirname, 'fake-claude.mjs');
const TEMPLATE = join(ROOT, '..', 'templates', 'run-report-small.md');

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

// ================= 1. judge-controller.mjs: deterministic JSON gate =================
{
  const tmp = mkdtempSync(join(tmpdir(), 'judge-ctrl-test-'));
  const jsonPath = join(tmp, 'judge.json');
  const method = 'rosetta-flow';
  const baseInput = { timing: { elapsedMs: 1000 }, lastMessage: 'rating in progress' };

  // No JSON yet: nudge.
  let state = JC.loadState(jsonPath);
  let out = JC.handleEvent({ ...baseInput }, state, method, jsonPath);
  check('1.1 no JSON yet -> nudge', out.action === 'send' && out.kind === 'nudge', JSON.stringify(out));
  check('1.1 stage stays await-rate', state.stage === 'await-rate');

  // A second nudge, still no JSON.
  out = JC.handleEvent({ ...baseInput }, state, method, jsonPath);
  check('1.2 second nudge', out.action === 'send' && out.kind === 'nudge', JSON.stringify(out));

  // A third stop with no JSON: nudges exceed the cap -> infra-fail.
  out = JC.handleEvent({ ...baseInput }, state, method, jsonPath);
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
  out = JC.handleEvent({ ...baseInput }, state, method, jsonPath);
  check('1.5 unchanged JSON after self-challenge -> nudge (not repeated)', out.action === 'send' && out.kind === 'nudge', JSON.stringify(out));

  // Judge fixes and re-runs totals (JSON rewritten, newer mtime) -> Approved, continue.
  sleepSync(5);
  writeFileSync(jsonPath, JSON.stringify({ task: 't', runner: 'r', runs: { [method]: { totals: { total: 60 } } } }));
  out = JC.handleEvent({ ...baseInput }, state, method, jsonPath);
  check('1.6 JSON updated after self-challenge -> Approved, continue.', out.action === 'send' && out.kind === 'approve' && out.text === JC.APPROVE, JSON.stringify(out));
  check('1.6 stage -> await-validate', state.stage === 'await-validate');

  // Validator updates JSON again (newer mtime) -> end, done.
  sleepSync(5);
  writeFileSync(jsonPath, JSON.stringify({ task: 't', runner: 'r', runs: { [method]: { totals: { total: 60 } } } }));
  out = JC.handleEvent({ ...baseInput }, state, method, jsonPath);
  check('1.7 validator JSON update -> end (done)', out.action === 'end' && out.status === 'done', JSON.stringify(out));
  check('1.7 stage -> done', state.stage === 'done');

  // A further call (idle/stop) after done -> end again, idempotent.
  out = JC.handleEvent({ ...baseInput }, state, method, jsonPath);
  check('1.8 further call after done -> end (idempotent)', out.action === 'end' && out.status === 'done');

  // A baseline-only JSON (no key for our rated method) never satisfies the gate.
  const badJson = join(tmp, 'bad.json');
  writeFileSync(badJson, JSON.stringify({ task: 't', runner: 'r', runs: { baseline: { totals: { total: 1 } } } }));
  const state2 = JC.loadState(badJson);
  JC.handleEvent({ ...baseInput }, state2, method, badJson);
  out = JC.handleEvent({ ...baseInput }, state2, method, badJson);
  check('1.9 JSON with no entry for the rated method -> not ready (nudge)', out.action === 'send' && out.kind === 'nudge', JSON.stringify(out));

  rmSync(tmp, { recursive: true, force: true });
}

// ================= 2. lib/judge.mjs: judgeJsonPath naming =================
{
  const mod = await import('../lib/judge.mjs');
  const p = mod.judgeJsonPath('S-CC-06', 'small-storage-conditions', 'claude-code', '2026-11-19');
  check('2.1 judgeJsonPath follows the plan\'s naming rule', p.endsWith('judge/judge-small-storage-conditions-claude-code-S-CC-06-2026-11-19.json'), p);

  // judgeDir() must honor BENCH_JUDGE_DIR (never ~/saleor-judge in a test).
  process.env.BENCH_JUDGE_DIR = '/tmp/does-not-exist-judge-dir';
  check('2.2 judgeDir() honors BENCH_JUDGE_DIR', mod.judgeDir() === '/tmp/does-not-exist-judge-dir');
  delete process.env.BENCH_JUDGE_DIR;
}

// ================= 3. lib/judge.mjs: buildTaskMd (reads the real BENCHMARKS.md, read-only) =================
{
  const mod = await import('../lib/judge.mjs');
  const md = mod.buildTaskMd('small');
  check('3.1 buildTaskMd has the Starter Prompt block', md.includes('**Starter Prompt:**') && md.includes('```text'));
  check('3.2 buildTaskMd has "Done when"', md.includes('**Done when**'));
  check('3.3 buildTaskMd has the hidden-question table', md.includes('Hidden questions'));
  check('3.4 buildTaskMd extra-answers table has no "First asked in" column', md.includes('extra answers') && !/\|\s*First asked in\s*\|/.test(md));
}

// ================= 4. lib/judge.mjs: step03Prompt + prepVerificationFolder + summarizeVerification =================
{
  const mod = await import('../lib/judge.mjs');
  const judgeDir = mkdtempSync(join(tmpdir(), 'judge-step03-'));
  const runDir = mkdtempSync(join(tmpdir(), 'judge-run-'));
  writeFileSync(join(runDir, 'saleor.diff'), 'diff --git a/x b/x\n');
  writeFileSync(join(runDir, 'agent-report.md'), '# agent report\nDid the thing.\n');
  const target = mod.prepVerificationFolder(judgeDir, 'S-CC-06', runDir);
  check('4.1 prepVerificationFolder copies the diff', existsSync(join(target, 'saleor.diff')));
  check('4.2 prepVerificationFolder copies agent-report.md', existsSync(join(target, 'agent-report.md')));

  copyFileSync(TEMPLATE, join(runDir, 'report.md'));
  const prompt = mod.step03Prompt(judgeDir, 'S-CC-06', runDir, 'small');
  check('4.3 step03Prompt text is unchanged from BENCHMARKS.md', prompt.includes('You are verifying a coding-agent run. Do not change any code.'));
  check('4.4 step03Prompt includes the task checklist', prompt.includes('Checklist:'));

  const reply = '| item | status | evidence |\n| --- | --- | --- |\n| A | implemented | saleor.diff:1 |\n| B | not implemented | none |\n';
  check('4.5 summarizeVerification counts implemented/total', mod.summarizeVerification(reply) === '1/2', mod.summarizeVerification(reply));

  rmSync(judgeDir, { recursive: true, force: true });
  rmSync(runDir, { recursive: true, force: true });
}

// ================= 5. lib/judge.mjs: buildFirstMessage (D16: baseline is DELTA-only) =================
{
  const mod = await import('../lib/judge.mjs');
  const runDir = mkdtempSync(join(tmpdir(), 'judge-msg-run-'));
  const baselineDir = mkdtempSync(join(tmpdir(), 'judge-msg-base-'));
  copyFileSync(TEMPLATE, join(runDir, 'report.md'));
  copyFileSync(TEMPLATE, join(baselineDir, 'report.md'));
  const env = { ...process.env, BENCH_CLAUDE_BIN: FAKE_CLAUDE };
  delete env.ANTHROPIC_API_KEY;
  const msg = mod.buildFirstMessage({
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
  rmSync(runDir, { recursive: true, force: true });
  rmSync(baselineDir, { recursive: true, force: true });
}

// ================= 6. score-diffs.py field-copy format (temp throwaway run folder, never a real one) =================
{
  const SB = join(ROOT, '..'); // rosetta-benchmarks/saleor
  const task = 'judge-test-task';
  const runner = 'judge-test-runner';
  const method = 'judge-test-method';
  const runFolder = join(SB, 'runs', task, runner, method);
  mkdirSync(runFolder, { recursive: true });
  writeFileSync(join(runFolder, 'report.md'), 'placeholder report for the score-diffs.py offline test\n');

  const metrics = ['0.1', '0.2', '1.1', '1.2', '1.3', '1.4', '1.5', '2.1', '2.2', '2.3', '2.4', '3.1', '3.2', '3.3', '3.4', '4.1', '4.2', '4.3', '4.4', '4.5', '5.1', '5.2', '5.3', '6.1', '6.2', '6.3', '6.4', '7.1', '7.2', '7.3', '7.4', '7.5', '8.1', '8.2', '8.3', '8.4', '9.1', '9.2', '9.3'];
  const values = {};
  for (const m of metrics) values[m] = { v: '-', checked: 'nothing material; offline test fixture' };
  const json = { task, runner, runs: { [method]: { findings: [], values, bonus: [], delta: [], merge_advice: { advice: 'none', reason: 'offline test' } } } };
  const jsonPath = join(SB, 'judge', 'judge-test-fixture.json');
  mkdirSync(join(SB, 'judge'), { recursive: true });
  writeFileSync(jsonPath, JSON.stringify(json, null, 2));

  const r = spawnSync('python3', [join(SB, 'scripts', 'score-diffs.py'), jsonPath], { encoding: 'utf8', timeout: 30_000 });
  check('6.1 score-diffs.py accepts the fixture (exit 0)', r.status === 0, (r.stderr || r.stdout || '').slice(0, 400));
  const expectedPath = `saleor/runs/${task}/${runner}/${method}/report.md`;
  check('6.2 score-diffs.py prints the report.md path', r.stdout.includes(expectedPath), r.stdout.slice(0, 200));
  check('6.3 score-diffs.py prints judge_total', /judge_total: \d+(\.\d+)?/.test(r.stdout), r.stdout.slice(0, 200));

  // The field-copy regex evaluators/judge.mjs uses (ported here verbatim, since the real
  // function is not exported from the evaluator script -- see module header note below).
  const marker = `${expectedPath}\n`;
  const idx = r.stdout.indexOf(marker);
  const block = r.stdout.slice(idx + marker.length, r.stdout.indexOf('\n\n', idx) === -1 ? undefined : r.stdout.indexOf('\n\n', idx));
  const fields = {};
  for (const line of block.split('\n')) {
    const m = /^(judge_\w+):\s*(.*)$/.exec(line.trim());
    if (m) fields[m[1]] = m[2];
  }
  check('6.4 field-copy regex extracts judge_total/judge_merge_ready_advice', fields.judge_total !== undefined && fields.judge_merge_ready_advice === 'none', JSON.stringify(fields));

  rmSync(runFolder, { recursive: true, force: true });
  rmSync(jsonPath, { force: true });
}

console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
