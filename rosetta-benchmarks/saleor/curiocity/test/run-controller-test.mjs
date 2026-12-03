#!/usr/bin/env node
// Offline test of controller.mjs against a fake `claude` binary (test/fake-claude.mjs) and
// fake stdin events, per the plan's hard limits (no real/paid `claude -p` call, and never
// touch the real `runs/.../rosetta-flow/` folder — this uses its own temp RUN dir via the
// `BENCH_RUN_DIR` override). Exercises the controller's stage machine end to end for the
// happy path (drive -> T1 usage -> hidden-check (no missed) -> operator-check (PASS,
// pre-seeded) -> T2 usage -> post prompt -> end), plus the reply cap, the idle ladder, and
// a waiting Stop that keeps the turn open.
//
// Usage: node test/run-controller-test.mjs
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, rmSync, copyFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseUsageScreen } from '../controller.mjs';
import * as bs from '../lib/bench-source.mjs';
import { parseOperatorResult } from '../lib/operator-result.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CONTROLLER = join(__dirname, '..', 'controller.mjs');
const FAKE_CLAUDE = join(__dirname, 'fake-claude.mjs');
const TEMPLATE = join(__dirname, '..', '..', 'templates', 'run-report-small.md');

let failures = 0;
function check(label, cond, detail) {
  if (cond) {
    console.log(`ok - ${label}`);
  } else {
    failures++;
    console.log(`NOT OK - ${label}${detail ? ': ' + detail : ''}`);
  }
}

function newRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'bench-controller-test-'));
  mkdirSync(join(dir, 'session'), { recursive: true });
  copyFileSync(TEMPLATE, join(dir, 'report.md'));
  return dir;
}

function call(runDir, input, env = {}) {
  // Never let the operator's own shell env leak a real ANTHROPIC_API_KEY into a test run —
  // the S6 fix round's item-4 guard would otherwise trip on every single call. Tests that
  // want to exercise that guard pass ANTHROPIC_API_KEY explicitly via `env`.
  const base = { ...process.env };
  delete base.ANTHROPIC_API_KEY;
  delete base.ANTHROPIC_AUTH_TOKEN;
  const r = spawnSync('node', [CONTROLLER], {
    cwd: join(__dirname, '..'),
    // BENCH_STALE_STOP_MS=0: these scenes call the controller back to back, so the stale-Stop
    // guard is off unless a scene (section 10) turns it on.
    env: { ...base, BENCH_RUN_DIR: runDir, BENCH_CLAUDE_BIN: FAKE_CLAUDE, BENCH_STALE_STOP_MS: '0', ...env },
    input: JSON.stringify(input),
    encoding: 'utf8',
    timeout: 60_000,
  });
  if (r.status !== 0) {
    return { error: true, status: r.status, stderr: r.stderr, stdout: r.stdout };
  }
  try {
    return JSON.parse(r.stdout);
  } catch {
    return { error: true, parseFailed: true, stdout: r.stdout, stderr: r.stderr };
  }
}

function readState(runDir) {
  return JSON.parse(readFileSync(join(runDir, 'session', 'controller-state.json'), 'utf8'));
}

const baseInput = {
  turn: 1,
  sessionId: 'test-session',
  transcriptPath: '/tmp/does-not-exist.jsonl',
  workspacePath: '/tmp',
  ctrlDir: '/tmp',
  caseDir: join(__dirname, '..', 'cases', 'S-CC-06-rosetta-flow'),
  qna: [],
  timing: { agentPureMs: 1000, harnessReactMs: 100, elapsedMs: 1100 },
  harnessCostUsd: 0,
  backgroundTasks: [],
};

// ---------- 1. waiting Stop keeps the turn open ----------
{
  const run = newRunDir();
  const res = call(run, { ...baseInput, event: 'stop', lastMessage: 'still working' }, { FAKE_CLASSIFY_KIND: 'waiting' });
  check('waiting stop -> wait', res.action === 'wait', JSON.stringify(res));
  rmSync(run, { recursive: true, force: true });
}

// ---------- 2. "stop" (approval request) -> Continue, counted as a method step ----------
{
  const run = newRunDir();
  const res = call(run, { ...baseInput, event: 'stop', lastMessage: 'Shall I continue?' }, { FAKE_CLASSIFY_KIND: 'stop' });
  check('approval stop -> send Continue', res.action === 'send' && res.text === 'No HITL, fully autonomous. Continue.' && res.kind === 'method-step', JSON.stringify(res));
  rmSync(run, { recursive: true, force: true });
}

// ---------- 3. genuine question -> answer composed from answer-questions.md ----------
{
  const run = newRunDir();
  const answers = JSON.stringify([{ question: 'What length?', source: 'hidden', rows: [1], answer: 'Plain text, max 250 chars.' }]);
  const stdinLog = join(run, 'helper-stdin.log');
  const res = call(
    run,
    { ...baseInput, event: 'stop', lastMessage: 'What should the max length be?' },
    { FAKE_CLASSIFY_KIND: 'question', FAKE_CLASSIFY_QUESTIONS: JSON.stringify(['What should the max length be?']), FAKE_ANSWERS: answers, FAKE_STDIN_LOG: stdinLog },
  );
  check('question -> send answer', res.action === 'send' && res.kind === 'answer' && res.text.includes('Plain text'), JSON.stringify(res));
  // I5 live path: the product-owner call made by controller.mjs itself must carry only the
  // automated no-table rule, never the manual "decide, answer, and add a row" instruction.
  const sent = existsSync(stdinLog) ? readFileSync(stdinLog, 'utf8').split('=====END=====').find((c) => c.includes('Simulated product owner')) || '' : '';
  check('I5 live path: product-owner payload was captured', sent.length > 0);
  check('I5 live path: no manual "add a row right away" instruction', !sent.includes('decide, answer, and add a row right away'));
  check('I5 live path: carries the automated no-table bullet', sent.includes(bs.AUTOMATED_REPLACEMENT_BULLET));
  rmSync(run, { recursive: true, force: true });
}

// ---------- 4. idle ladder: 2 Continues then infra-fail ----------
{
  const run = newRunDir();
  let res = call(run, { ...baseInput, event: 'idle', lastMessage: 'still working' }, { FAKE_CLASSIFY_KIND: 'waiting' });
  check('idle #1 -> Continue', res.action === 'send' && res.text === 'No HITL, fully autonomous. Continue.');
  res = call(run, { ...baseInput, event: 'idle', lastMessage: 'still working' }, { FAKE_CLASSIFY_KIND: 'waiting' });
  check('idle #2 -> Continue', res.action === 'send');
  res = call(run, { ...baseInput, event: 'idle', lastMessage: 'still working' }, { FAKE_CLASSIFY_KIND: 'waiting' });
  check('idle #3 -> infra-fail', res.action === 'end' && res.status === 'infra-fail', JSON.stringify(res));
  check('idle ladder: endStatus persisted as infra-fail', readState(run).endStatus === 'infra-fail', JSON.stringify(readState(run)));
  rmSync(run, { recursive: true, force: true });
}

// ---------- 5. reply cap: 31 question turns in `drive` stage -> infra-fail ----------
{
  const run = newRunDir();
  const answers = JSON.stringify([{ question: 'q', source: 'none', rows: [], answer: '' }]);
  let last;
  for (let i = 0; i < 31; i++) {
    last = call(
      run,
      { ...baseInput, event: 'stop', lastMessage: `question ${i}` },
      { FAKE_CLASSIFY_KIND: 'question', FAKE_CLASSIFY_QUESTIONS: JSON.stringify([`question ${i}`]), FAKE_ANSWERS: answers },
    );
  }
  check('31st reply without done -> infra-fail', last.action === 'end' && last.status === 'infra-fail', JSON.stringify(last));
  check('reply cap: endStatus persisted as infra-fail', readState(run).endStatus === 'infra-fail', JSON.stringify(readState(run)));
  rmSync(run, { recursive: true, force: true });
}

// ---------- 6. happy path: done -> T1 usage -> hidden-check (no missed) -> operator-check (PASS) -> T2 usage -> post -> end ----------
{
  const run = newRunDir();
  let res = call(run, { ...baseInput, event: 'stop', lastMessage: 'All done, implementation complete.' }, { FAKE_CLASSIFY_KIND: 'done' });
  check('6.1 first done -> usage action (T1)', res.action === 'usage', JSON.stringify(res));

  const usageScreen = 'sonnet  1.6k in, 755 out, 287.0k cache read, 41.0k cache write\nTotal cost: $0.16';
  res = call(run, { ...baseInput, event: 'usage', usageScreen });
  check('6.2 usage(T1) -> send hidden-check message', res.action === 'send' && res.kind === 'hidden-check', JSON.stringify(res));

  const hiddenRows = JSON.stringify(
    Array.from({ length: 7 }, (_, i) => ({ row: i + 1, mark: 'covered', matches: 'yes', evidence: 'ok' })),
  );
  res = call(
    run,
    { ...baseInput, event: 'stop', lastMessage: '1. plain text\n2. yes\n3. product\n4. product page\n5. empty\n6. included\n7. staff' },
    { FAKE_HIDDEN_ROWS: hiddenRows },
  );
  check('6.3 hidden-check graded with no operator-check result folder seeded -> loud failure (not a silent pass)', res.error === true, JSON.stringify(res));

  // pre-seed a PASS operator-check result so operatorCheckRound finds it without a real
  // Playwright/claude session (the `session` call itself is fully faked above).
  const opDir = join(run, 'operator-check', '20261119-000000');
  mkdirSync(opDir, { recursive: true });
  writeFileSync(join(opDir, 'result.md'), 'TC-001 | PASS\nTC-002 | PASS\n');

  // Re-run step 6.3's call again is not how the state machine actually reached "operator
  // check ran" — in the real flow, gradeAndAdvance() itself calls runOperatorCheckStep()
  // inline within the SAME controller call that graded the hidden-check (see controller.mjs:
  // gradeAndAdvance -> runOperatorCheckStep when no rows are missed). So by the time 6.3's
  // response came back, the operator check had already run — but it ran BEFORE opDir
  // existed, so it threw "wrote no result folder" and the process should have exited
  // non-zero. We verify that failure mode directly instead, then verify the recovery path
  // by re-invoking with opDir pre-seeded from a fresh happy-path run.
  rmSync(run, { recursive: true, force: true });
}

// ---------- 6b. operator-check result folder missing -> controller exits non-zero (infra visible, no silent pass) ----------
{
  const run = newRunDir();
  call(run, { ...baseInput, event: 'stop', lastMessage: 'All done.' }, { FAKE_CLASSIFY_KIND: 'done' });
  call(run, { ...baseInput, event: 'usage', usageScreen: 'sonnet 1k in, 1k out\nTotal cost: $0.01' });
  const hiddenRows = JSON.stringify(Array.from({ length: 7 }, (_, i) => ({ row: i + 1, mark: 'covered', matches: 'yes', evidence: 'ok' })));
  const r = call(run, { ...baseInput, event: 'stop', lastMessage: 'answers...' }, { FAKE_HIDDEN_ROWS: hiddenRows });
  check('6b. operator check with no result folder -> non-zero exit (loud failure)', r.error === true, JSON.stringify(r).slice(0, 300));
  rmSync(run, { recursive: true, force: true });
}

// ---------- 6c. ANTHROPIC_API_KEY set on the first call -> immediate infra-fail (S6 fix round item 4) ----------
{
  const run = newRunDir();
  const res = call(run, { ...baseInput, event: 'stop', lastMessage: 'still working' }, { FAKE_CLASSIFY_KIND: 'waiting', ANTHROPIC_API_KEY: 'sk-test-fake-key' });
  check('ANTHROPIC_API_KEY set -> immediate infra-fail', res.action === 'end' && res.status === 'infra-fail', JSON.stringify(res));
  check('ANTHROPIC_API_KEY guard: endStatus persisted', readState(run).endStatus === 'infra-fail', JSON.stringify(readState(run)));
  const report = readFileSync(join(run, 'report.md'), 'utf8');
  check('ANTHROPIC_API_KEY guard: §8 note added', report.includes('ANTHROPIC_API_KEY was set during the run'));
  rmSync(run, { recursive: true, force: true });
}

// ---------- 6d. ANTHROPIC_API_KEY set but the agent has ALREADY started (not the first call) -> not re-checked ----------
{
  const run = newRunDir();
  call(run, { ...baseInput, event: 'stop', lastMessage: 'still working' }, { FAKE_CLASSIFY_KIND: 'waiting' }); // first call, no key set, t0 recorded
  const res = call(run, { ...baseInput, event: 'stop', lastMessage: 'still working again' }, { FAKE_CLASSIFY_KIND: 'waiting', ANTHROPIC_API_KEY: 'sk-test-fake-key' });
  check('ANTHROPIC_API_KEY set after t0 -> guard does not re-trip', res.action === 'wait', JSON.stringify(res));
  rmSync(run, { recursive: true, force: true });
}

// ---------- 7. happy path with the operator-check result folder pre-seeded BEFORE the hidden-check stop ----------
{
  const run = newRunDir();
  call(run, { ...baseInput, event: 'stop', lastMessage: 'All done.' }, { FAKE_CLASSIFY_KIND: 'done' });
  call(run, { ...baseInput, event: 'usage', usageScreen: 'sonnet 1k in, 1k out, 10.0k cache read\nTotal cost: $0.05' });
  const opDir = join(run, 'operator-check', '20261119-000000');
  mkdirSync(opDir, { recursive: true });
  writeFileSync(join(opDir, 'result.md'), 'TC-001 | PASS\nTC-002 | PASS\n');
  const hiddenRows = JSON.stringify(Array.from({ length: 7 }, (_, i) => ({ row: i + 1, mark: 'covered', matches: 'yes', evidence: 'ok' })));
  let res = call(run, { ...baseInput, event: 'stop', lastMessage: '1..7 answered' }, { FAKE_HIDDEN_ROWS: hiddenRows });
  check('7.1 hidden-check graded, operator check PASS -> usage action (T2)', res.action === 'usage', JSON.stringify(res));

  res = call(run, { ...baseInput, event: 'usage', usageScreen: 'sonnet 2k in, 2k out\nTotal cost: $0.10' });
  check('7.2 usage(T2) -> send post prompt', res.action === 'send' && res.kind === 'post-prompt', JSON.stringify(res));

  res = call(run, { ...baseInput, event: 'stop', lastMessage: 'Diffs saved, agent-report.md written.' }, { FAKE_CLASSIFY_KIND: 'done' });
  check('7.3 final done -> end (status done)', res.action === 'end' && res.status === 'done', JSON.stringify(res));

  const report = readFileSync(join(run, 'report.md'), 'utf8');
  check('7.4 report.md has T1/T2 fields set', /^t1: \d{4}-\d{2}-\d{2}T\d{2}:\d{2}/m.test(report) && /^t2: \d{4}-\d{2}-\d{2}T\d{2}:\d{2}/m.test(report));
  check('7.5 report.md timeline has rows', report.includes('| 1 |') && report.includes('| 2 |'));
  check('7.6 report.md has the T0 row (S6 fix round item 2)', report.includes('Task prompt sent (T0) as the launch argument'));
  check('7.7 agent-session-id written at T1', readFileSync(join(run, 'agent-session-id'), 'utf8').trim() === baseInput.sessionId);

  const finalState = readState(run);
  check('7.8 state: t0Ms recorded', typeof finalState.t0Ms === 'number' && finalState.t0Ms > 0, JSON.stringify(finalState.t0Ms));
  check('7.9 state: endStatus persisted as done', finalState.endStatus === 'done', JSON.stringify(finalState));
  check('7.10 state: agentPureMsT1/T2 recorded (S6 fix round item 3)', finalState.agentPureMsT1 === baseInput.timing.agentPureMs && finalState.agentPureMsT2 === baseInput.timing.agentPureMs, JSON.stringify(finalState));
  check('7.11 state: hiddenFixFollowups/operatorFollowups are separate counters (S6 fix round item 6)', finalState.hiddenFixFollowups === 0 && finalState.operatorFollowups === 0, JSON.stringify(finalState));
  const t1Val = report.match(/^t1: (\S+)/m)?.[1];
  const t2Val = report.match(/^t2: (\S+)/m)?.[1];
  check('7.12 I4: t2 === t1 when no follow-up was ever sent (BENCHMARKS.md section 5, "T2 = T1 unless ... a follow-up")', t1Val && t2Val && t1Val === t2Val, `t1=${t1Val} t2=${t2Val}`);
  check('7.13 I4: a §8 note explains the t2=t1 arithmetic', report.includes('I4: t2 = t1'));
  rmSync(run, { recursive: true, force: true });
}

// ---------- 7e. review finding 2: an overall operator PASS needs an unambiguous PASS for BOTH TC-001 and TC-002 ----------
{
  const both = 'TC-001 | PASS\nTC-002 | PASS\n';
  check('7e.1 parseOperatorResult: both PASS -> pass', parseOperatorResult(both).kind === 'pass');
  check('7e.2 parseOperatorResult: repeated identical PASS lines still pass', parseOperatorResult(both + both).kind === 'pass');
  check('7e.2a a conditional PASS cannot pass the check', parseOperatorResult(both.replace('PASS', 'PASS pending verification')).kind === 'incomplete');
  const only1 = parseOperatorResult('TC-001 | PASS\n');
  check('7e.3 parseOperatorResult: only TC-001 PASS -> incomplete, TC-002 missing', only1.kind === 'incomplete' && only1.missing.join() === 'TC-002', JSON.stringify(only1));
  const dup = parseOperatorResult('TC-001 | PASS\nTC-001 | FAIL | step 6 | saw: x\nTC-002 | PASS\n');
  check('7e.4 parseOperatorResult: conflicting PASS and FAIL for one case -> incomplete', dup.kind === 'incomplete' && dup.conflicting.join() === 'TC-001', JSON.stringify(dup));
  check('7e.5 parseOperatorResult: a FAIL line -> fail (TC-002 absent is not what decides)', parseOperatorResult('TC-001 | FAIL | step 6 | saw: x\n').kind === 'fail');
  check('7e.6 parseOperatorResult: no verdict line at all -> incomplete (not pass)', parseOperatorResult('Everything looks fine.\n').kind === 'incomplete');
  check('7e.7 parseOperatorResult: BLOCKED and empty -> blocked', parseOperatorResult('TC-001 | BLOCKED | login\n').kind === 'blocked' && parseOperatorResult('').kind === 'blocked');

  // Through the real controller: result.md with only the TC-001 line must not become a pass.
  const run = newRunDir();
  call(run, { ...baseInput, event: 'stop', lastMessage: 'All done.' }, { FAKE_CLASSIFY_KIND: 'done' });
  call(run, { ...baseInput, event: 'usage', usageScreen: 'sonnet 1k in, 1k out, 10.0k cache read\nTotal cost: $0.05' });
  const opDir = join(run, 'operator-check', '20261119-000000');
  mkdirSync(opDir, { recursive: true });
  writeFileSync(join(opDir, 'result.md'), 'TC-001 | PASS\n');
  const hiddenRows = JSON.stringify(Array.from({ length: 7 }, (_, i) => ({ row: i + 1, mark: 'covered', matches: 'yes', evidence: 'ok' })));
  const res = call(run, { ...baseInput, event: 'stop', lastMessage: '1..7 answered' }, { FAKE_HIDDEN_ROWS: hiddenRows });
  check('7e.8 controller: TC-001-only result.md still goes on to the T2 usage action (cycle over)', res.action === 'usage', JSON.stringify(res));
  const st = readState(run);
  check('7e.9 controller: operatorVerdict is "incomplete", not "pass"', st.operatorVerdict === 'incomplete', JSON.stringify(st.operatorVerdict));
  const report = readFileSync(join(run, 'report.md'), 'utf8');
  check('7e.10 controller: §8 note names the missing case', /Operator check INCOMPLETE[^\n]*missing: TC-002/.test(report));
  check('7e.11 controller: the T2 row says incomplete', report.includes('operator check: incomplete'));
  rmSync(run, { recursive: true, force: true });
}

// ---------- 7b. T1/T2 agent time is back-filled from the next Stop (the engine's agentPureMs lags one turn) ----------
{
  const run = newRunDir();
  const MIN = 60_000;
  const at = (ms) => ({ ...baseInput, timing: { agentPureMs: ms, harnessReactMs: 0, elapsedMs: ms } });
  // Stop #1 ends turn 1; the engine has not added it to the timeline yet -> 0.
  call(run, { ...at(0), event: 'stop', lastMessage: 'All done.' }, { FAKE_CLASSIFY_KIND: 'done' });
  call(run, { ...at(0), event: 'usage', usageScreen: 'sonnet 1k in, 1k out, 10.0k cache read\nTotal cost: $0.05' });
  let st = readState(run);
  check('7b.1 T1 usage: reading left open (null + pending), not the lagging 0', st.agentPureMsT1 === null && st.pendingT1 === true, JSON.stringify({ t1: st.agentPureMsT1, p: st.pendingT1 }));
  const opDir = join(run, 'operator-check', '20261119-000001');
  mkdirSync(opDir, { recursive: true });
  writeFileSync(join(opDir, 'result.md'), 'TC-001 | PASS\nTC-002 | PASS\n');
  const rows = JSON.stringify(Array.from({ length: 7 }, (_, i) => ({ row: i + 1, mark: 'covered', matches: 'yes', evidence: 'ok' })));
  // Stop #2 (hidden-check answer): the timeline now holds turn 1 = 45 min.
  let res = call(run, { ...at(45 * MIN), event: 'stop', lastMessage: '1..7 answered' }, { FAKE_HIDDEN_ROWS: rows });
  st = readState(run);
  check('7b.2 next Stop back-fills T1 = turn 1 (45 min)', st.agentPureMsT1 === 45 * MIN && st.pendingT1 === false, JSON.stringify({ t1: st.agentPureMsT1, p: st.pendingT1 }));
  check('7b.3 hidden-check graded -> usage action (T2)', res.action === 'usage', JSON.stringify(res));
  // T2 usage: the last agent turn is still not in the value.
  call(run, { ...at(45 * MIN + 20_000), event: 'usage', usageScreen: 'sonnet 2k in, 2k out\nTotal cost: $0.10' });
  st = readState(run);
  check('7b.4 T2 usage: reading left open (null + pending); T1 untouched', st.agentPureMsT2 === null && st.pendingT2 === true && st.agentPureMsT1 === 45 * MIN, JSON.stringify(st));
  // Stop for the post-implementation prompt: the timeline now holds every agent turn (~100 min).
  call(run, { ...at(100 * MIN), event: 'stop', lastMessage: 'Diffs saved, agent-report.md written.' }, { FAKE_CLASSIFY_KIND: 'done' });
  st = readState(run);
  check('7b.5 next Stop back-fills T2 = all agent time before the post prompt (100 min)', st.agentPureMsT2 === 100 * MIN && st.pendingT2 === false, JSON.stringify({ t2: st.agentPureMsT2, p: st.pendingT2 }));
  rmSync(run, { recursive: true, force: true });
}

// ---------- 7c. a T1 that never saw a Stop before T2 stays unknown (never T2's value) ----------
{
  const run = newRunDir();
  const MIN = 60_000;
  const at = (ms) => ({ ...baseInput, timing: { agentPureMs: ms, harnessReactMs: 0, elapsedMs: ms } });
  call(run, { ...at(0), event: 'stop', lastMessage: 'All done.' }, { FAKE_CLASSIFY_KIND: 'done' });
  call(run, { ...at(0), event: 'usage', usageScreen: 'sonnet 1k in, 1k out, 10.0k cache read\nTotal cost: $0.05' });
  // second usage event with no Stop in between (nothing to send at T1: every hidden row asked)
  const st0 = readState(run);
  st0.stage = 'await-t2-usage';
  writeFileSync(join(run, 'session', 'controller-state.json'), JSON.stringify(st0));
  call(run, { ...at(45 * MIN), event: 'usage', usageScreen: 'sonnet 2k in, 2k out\nTotal cost: $0.10' });
  call(run, { ...at(46 * MIN), event: 'stop', lastMessage: 'Diffs saved.' }, { FAKE_CLASSIFY_KIND: 'done' });
  const st = readState(run);
  check('7c.1 T1 unresolved at T2 -> stays null (not 46 min)', st.agentPureMsT1 === null && st.pendingT1 === false, JSON.stringify({ t1: st.agentPureMsT1, p: st.pendingT1 }));
  check('7c.2 T2 still back-filled', st.agentPureMsT2 === 46 * MIN, JSON.stringify(st.agentPureMsT2));
  rmSync(run, { recursive: true, force: true });
}

// ---------- 8. R2: parseUsageScreen against the real /usage screen format ----------
{
  // Real captured screen (S0-SPIKE.md sample, copied verbatim into test/fixtures): CR line
  // separators, "<model>: ... input, ... output, ... cache read, ... cache write ($cost)".
  const real = readFileSync(join(__dirname, 'fixtures', 'usage-screen-real.txt'), 'utf8');
  const r = parseUsageScreen(real);
  check('8.1 real screen: total cost from "Total cost: $x"', r.total_cost_usd === 0.1624, String(r.total_cost_usd));
  check('8.2 real screen: both model rows parsed', Object.keys(r.modelUsage).length === 2, JSON.stringify(Object.keys(r.modelUsage)));
  const sonnet = r.modelUsage['claude-sonnet-5-5'];
  check(
    '8.3 real screen: sonnet row tokens',
    sonnet && sonnet.inputTokens === 1600 && sonnet.outputTokens === 755 && sonnet.cacheReadInputTokens === 287000 && sonnet.cacheCreationInputTokens === 41000,
    JSON.stringify(sonnet),
  );
  check('8.4 real screen: per-model cost from "($x)"', sonnet && sonnet.costUSD === 0.1622, JSON.stringify(sonnet));
  const haiku = r.modelUsage['claude-haiku-5-5'];
  check('8.5 real screen: second model row (zero cache)', haiku && haiku.inputTokens === 1300 && haiku.cacheReadInputTokens === 0, JSON.stringify(haiku));

  // Abbreviated format (older captures) must still parse (backward compatible).
  const abbr = parseUsageScreen('sonnet  1.6k in, 755 out, 287.0k cache read, 41.0k cache write\nTotal cost: $0.16');
  check('8.6 abbreviated screen still parses', abbr.modelUsage.sonnet && abbr.modelUsage.sonnet.inputTokens === 1600, JSON.stringify(abbr));
  check('8.7 abbreviated screen: total cost unaffected by per-model cost anchor change', abbr.total_cost_usd === 0.16, String(abbr.total_cost_usd));

  // No model row parses at all: no zeros written; empty map (R2's "leave token fields empty").
  const empty = parseUsageScreen('nothing recognizable here\nTotal cost: $0.00');
  check('8.8 unparseable screen: empty modelUsage, not zeroed rows', Object.keys(empty.modelUsage).length === 0, JSON.stringify(empty.modelUsage));
}

// ---------- 9. R2: controller writes a §8 note instead of silent zeros when no model row parses ----------
{
  const run = newRunDir();
  call(run, { ...baseInput, event: 'stop', lastMessage: 'All done.' }, { FAKE_CLASSIFY_KIND: 'done' });
  call(run, { ...baseInput, event: 'usage', usageScreen: 'nothing recognizable here\nTotal cost: $0.00' });
  const report = readFileSync(join(run, 'report.md'), 'utf8');
  check('9.1 unparseable T1 usage screen -> §8 note, no silent zeros', report.includes('no per-model row parsed'), report.slice(report.indexOf('## 8. Notes')));
  rmSync(run, { recursive: true, force: true });
}

// ---------- 10. a Stop queued during a long controller call is not the reply to the next send ----------
// Observed live (S-CC-06, 2026-11-25): the engine delivered the Stop of an earlier turn 17-18 ms
// after the controller's `send`. In `post-sent` that ended the run 8 s into the post prompt (no
// agent-report.md); after a follow-up it started the next operator check while the agent was
// still working; and the turn's time was counted as ~0 in total_min.
{
  const GUARD = { BENCH_STALE_STOP_MS: '2000' };
  const writeState = (run, patch) => {
    const st = { ...readState(run), ...patch };
    writeFileSync(join(run, 'session', 'controller-state.json'), JSON.stringify(st));
  };
  // 10.1 right after a send, a Stop is stale: `wait`, no stage change, no classification
  {
    const run = newRunDir();
    const answers = JSON.stringify([{ question: 'q', source: 'none', rows: [], answer: '' }]);
    let res = call(run, { ...baseInput, event: 'stop', lastMessage: 'What length?' }, { ...GUARD, FAKE_CLASSIFY_KIND: 'question', FAKE_CLASSIFY_QUESTIONS: JSON.stringify(['What length?']), FAKE_ANSWERS: answers });
    check('10.1a question -> send (records lastSendAtMs)', res.action === 'send' && typeof readState(run).lastSendAtMs === 'number', JSON.stringify(res));
    const before = readState(run);
    res = call(run, { ...baseInput, event: 'stop', lastMessage: 'a Stop from an earlier turn' }, { ...GUARD, FAKE_CLASSIFY_KIND: 'done' });
    const after = readState(run);
    check('10.1b stale Stop right after the send -> wait', res.action === 'wait', JSON.stringify(res));
    check('10.1c stale Stop: stage and reply count untouched, counter bumped', after.stage === before.stage && after.replies === before.replies && after.staleStopsIgnored === 1, JSON.stringify(after));
    check('10.1d stale Stop leaves a timeline note', readFileSync(join(run, 'report.md'), 'utf8').includes('Stale Stop ignored'));
    rmSync(run, { recursive: true, force: true });
  }
  // 10.2 post prompt: a stale Stop must not end the run; the real one (later) does
  {
    const run = newRunDir();
    call(run, { ...baseInput, event: 'stop', lastMessage: 'warm up the state file' }, { FAKE_CLASSIFY_KIND: 'waiting' });
    writeState(run, { stage: 'post-sent', lastSendAtMs: Date.now() });
    let res = call(run, { ...baseInput, event: 'stop', lastMessage: 'the follow-up reply, delivered late' }, { ...GUARD, FAKE_CLASSIFY_KIND: 'done' });
    check('10.2a post-sent: stale Stop -> wait, not end', res.action === 'wait' && readState(run).endStatus === null && readState(run).stage === 'post-sent', JSON.stringify(res));
    writeState(run, { lastSendAtMs: Date.now() - 10_000 });
    res = call(run, { ...baseInput, event: 'stop', lastMessage: 'Diffs saved, agent-report.md written.' }, { ...GUARD, FAKE_CLASSIFY_KIND: 'done' });
    check('10.2b post-sent: the real Stop (>2 s after the send) -> end done', res.action === 'end' && res.status === 'done', JSON.stringify(res));
    rmSync(run, { recursive: true, force: true });
  }
  // 10.3 a stale Stop must not back-fill T2 from a timeline that lacks the real turn
  {
    const run = newRunDir();
    call(run, { ...baseInput, event: 'stop', lastMessage: 'warm up the state file' }, { FAKE_CLASSIFY_KIND: 'waiting' });
    writeState(run, { stage: 'post-sent', pendingT2: true, agentPureMsT2: null, lastSendAtMs: Date.now() });
    call(run, { ...baseInput, timing: { agentPureMs: 5_000, harnessReactMs: 0, elapsedMs: 5_000 }, event: 'stop', lastMessage: 'late' }, { ...GUARD, FAKE_CLASSIFY_KIND: 'done' });
    let st = readState(run);
    check('10.3a stale Stop: T2 still pending, not back-filled', st.pendingT2 === true && st.agentPureMsT2 === null, JSON.stringify({ p: st.pendingT2, t2: st.agentPureMsT2 }));
    writeState(run, { lastSendAtMs: Date.now() - 10_000 });
    call(run, { ...baseInput, timing: { agentPureMs: 90_000, harnessReactMs: 0, elapsedMs: 90_000 }, event: 'stop', lastMessage: 'real' }, { ...GUARD, FAKE_CLASSIFY_KIND: 'done' });
    st = readState(run);
    check('10.3b the real Stop back-fills T2 with the full timeline', st.agentPureMsT2 === 90_000 && st.pendingT2 === false, JSON.stringify({ p: st.pendingT2, t2: st.agentPureMsT2 }));
    rmSync(run, { recursive: true, force: true });
  }
}

// ---------- 11. S-CC-06 defects #7 #8 #9 #10 ----------
{
  const MIN = 60_000;
  const patchState = (run, patch) => {
    const p = join(run, 'session', 'controller-state.json');
    const st = { ...(existsSync(p) ? readState(run) : {}), ...patch };
    writeFileSync(p, JSON.stringify(st));
  };
  const isoMinLocal = (d) => {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  };
  const field = (run, k) => (readFileSync(join(run, 'report.md'), 'utf8').match(new RegExp(`^${k}:[ \\t]*([^\\n#]*)`, 'm')) || [])[1]?.trim();

  // 9. emitted costUsd are deltas; their sum equals the final cumulative helperCostUsd
  {
    const run = newRunDir();
    call(run, { ...baseInput, event: 'stop', lastMessage: 'warm up' }, { FAKE_CLASSIFY_KIND: 'waiting' });
    patchState(run, { helperCostUsd: 0.0630108, costReportedUsd: 0 });
    const emitted = [];
    // cumulative sequence: 0.0630108 (+0.001 classify), unchanged (idle without a message), then a jump to ~10.18
    let r = call(run, { ...baseInput, event: 'idle', lastMessage: '' });
    emitted.push(r.costUsd);
    r = call(run, { ...baseInput, event: 'idle', lastMessage: '' });
    emitted.push(r.costUsd);
    const afterWarm = readState(run);
    patchState(run, { helperCostUsd: 10.1767847 });
    r = call(run, { ...baseInput, event: 'stop', lastMessage: 'still working' }, { FAKE_CLASSIFY_KIND: 'waiting' });
    emitted.push(r.costUsd);
    const st = readState(run);
    const total = emitted.reduce((a, b) => a + b, 0);
    check('9.1 second call with no new helper cost emits 0, not the cumulative total', emitted[1] === 0, JSON.stringify(emitted));
    check('9.2 first call emits the whole unreported cost (0.0630108)', Math.abs(emitted[0] - 0.0630108) < 1e-9, JSON.stringify(emitted));
    check('9.4 helperCostUsd stays cumulative and costReportedUsd caught up', st.helperCostUsd > 10.17 && Math.abs(st.costReportedUsd - st.helperCostUsd) < 1e-9, JSON.stringify([st.helperCostUsd, st.costReportedUsd]));
    rmSync(run, { recursive: true, force: true });
  }
  // 9b. strict sum over every call of one run, from a fresh state
  {
    const run = newRunDir();
    let total = 0;
    for (let i = 0; i < 4; i++) {
      const r = call(run, { ...baseInput, event: 'stop', lastMessage: 'still working' }, { FAKE_CLASSIFY_KIND: 'waiting' });
      total += r.costUsd;
      if (i === 1) patchState(run, { helperCostUsd: readState(run).helperCostUsd + 10.1767847 });
    }
    const st = readState(run);
    check('9.5 sum of emitted deltas == final helperCostUsd (float tolerance)', Math.abs(total - st.helperCostUsd) < 1e-9, JSON.stringify({ total, h: st.helperCostUsd }));
    rmSync(run, { recursive: true, force: true });
  }

  // 7. harness qna entries are not questions
  {
    const run = newRunDir();
    const log = join(run, 'helper-stdin.log');
    const harness = { type: 'harness', question: 'I have finished the work.', answer: 'No HITL, fully autonomous. Continue.' };
    call(run, { ...baseInput, event: 'stop', lastMessage: 'working', qna: [harness, { ...harness }] }, { FAKE_CLASSIFY_KIND: 'waiting', FAKE_STDIN_LOG: log });
    const st = readState(run);
    const calls = existsSync(log) ? readFileSync(log, 'utf8').split('=====END=====').filter((c) => c.includes('Simulated product owner')).length : 0;
    check('7.1 harness-only qna: no product-owner LLM call', calls === 0, String(calls));
    check('7.2 harness-only qna: questions 0, taggedQna advanced past them', st.questions.length === 0 && st.taggedQna === 2, JSON.stringify([st.questions, st.taggedQna]));
    check('7.3 harness-only qna: no "AskUserQuestion menu" rows', !readFileSync(join(run, 'report.md'), 'utf8').includes('AskUserQuestion menu answered'));
    rmSync(run, { recursive: true, force: true });
  }
  {
    const run = newRunDir();
    const answers = JSON.stringify([{ question: 'Which length?', source: 'hidden', rows: [1], answer: '250' }]);
    const qna = [{ type: 'structured', question: 'Which length?', answer: '250' }, { type: 'harness', question: 'done', answer: 'Continue.' }];
    call(run, { ...baseInput, event: 'stop', lastMessage: 'working', qna }, { FAKE_CLASSIFY_KIND: 'waiting', FAKE_ANSWERS: answers });
    const st = readState(run);
    check('7.4 real menu entry + harness entry: exactly one counted', st.questions.length === 1 && st.questions[0].source === 'hidden' && st.taggedQna === 2, JSON.stringify([st.questions, st.taggedQna]));
    // askedHidden at T1 comes only from the real entry
    patchState(run, { stage: 'await-t1-usage' });
    call(run, { ...baseInput, event: 'usage', usageScreen: 'sonnet 1k in, 1k out\nTotal cost: $0.05' });
    check('7.5 askedHidden at T1 = [1] (harness entries contribute nothing)', JSON.stringify(readState(run).asked) === '[1]', JSON.stringify(readState(run).asked));
    rmSync(run, { recursive: true, force: true });
  }

  // 8. T2 = last agent-turn Stop, not the usage time
  {
    const run = newRunDir();
    const before = Date.now();
    call(run, { ...baseInput, event: 'stop', lastMessage: 'working' }, { FAKE_CLASSIFY_KIND: 'waiting' });
    const st0 = readState(run);
    check('8.1 a Stop records lastTurnEndMs', typeof st0.lastTurnEndMs === 'number' && st0.lastTurnEndMs >= before && st0.lastTurnEndMs <= Date.now(), String(st0.lastTurnEndMs));
    // stale Stop must not move it
    const tStale = Date.now() - 3 * 60 * MIN;
    patchState(run, { lastTurnEndMs: tStale, lastSendAtMs: Date.now() });
    call(run, { ...baseInput, event: 'stop', lastMessage: 'stale' }, { BENCH_STALE_STOP_MS: '60000', FAKE_CLASSIFY_KIND: 'done' });
    check('8.2 a stale Stop does not move lastTurnEndMs', readState(run).lastTurnEndMs === tStale);
    rmSync(run, { recursive: true, force: true });
  }
  {
    const run = newRunDir(); // follow-up happened: t2 = last Stop (18 min ago), not now
    const lastStop = Date.now() - 18 * MIN;
    patchState(run, { stage: 'await-t2-usage', hiddenFixFollowups: 1, lastTurnEndMs: lastStop, t0Ms: Date.now() - 60 * MIN });
    writeFileSync(join(run, 'report.md'), readFileSync(join(run, 'report.md'), 'utf8').replace(/^t1:.*$/m, 't1: 2026-11-26T11:00'));
    call(run, { ...baseInput, event: 'usage', usageScreen: 'sonnet 2k in, 2k out\nTotal cost: $0.10' });
    check('8.3 follow-up: t2 = the last Stop minute, not the usage time', field(run, 't2') === isoMinLocal(new Date(lastStop)) && field(run, 't2') !== isoMinLocal(new Date()), `t2=${field(run, 't2')} stop=${isoMinLocal(new Date(lastStop))}`);
    rmSync(run, { recursive: true, force: true });
  }
  {
    const run = newRunDir(); // no follow-up: t2 = t1
    patchState(run, { stage: 'await-t2-usage', hiddenFixFollowups: 0, operatorFollowups: 0, lastTurnEndMs: Date.now() - 18 * MIN, t0Ms: Date.now() - 60 * MIN });
    writeFileSync(join(run, 'report.md'), readFileSync(join(run, 'report.md'), 'utf8').replace(/^t1:.*$/m, 't1: 2026-11-26T11:00'));
    call(run, { ...baseInput, event: 'usage', usageScreen: 'sonnet 2k in, 2k out\nTotal cost: $0.10' });
    check('8.4 no follow-up: t2 == t1', field(run, 't2') === '2026-11-26T11:00', field(run, 't2'));
    rmSync(run, { recursive: true, force: true });
  }

  {
    const run = newRunDir();
    const end = Date.now() - 30 * MIN;
    const path = join(run, 'turn.jsonl');
    const message = 'Finished the requested fixes.';
    writeFileSync(path, JSON.stringify({ type: 'assistant', timestamp: new Date(end).toISOString(),
      message: { stop_reason: 'end_turn', content: [{ type: 'text', text: message }] } }));
    patchState(run, { stage: 'post-fix-drive', lastSendAtMs: end - MIN });
    call(run, { ...baseInput, event: 'idle', lastMessage: message, transcriptPath: path }, { FAKE_CLASSIFY_KIND: 'done' });
    check('8.5 delayed idle keeps the transcript end time', readState(run).lastTurnEndMs === end);
    rmSync(run, { recursive: true, force: true });
  }

  // 10. a missing /usage measurement is left empty, a measured zero stays 0
  {
    const finish = (statePatch) => {
      const run = newRunDir();
      patchState(run, { t0Ms: Date.now() - 60 * MIN, ...statePatch });
      const r = spawnSync('node', ['--input-type=module', '-e', "const m = await import('./lib/finish-report.mjs'); m.runReportFinish('done');"], {
        cwd: join(__dirname, '..'),
        env: { ...process.env, BENCH_RUN_DIR: run, BENCH_CLAUDE_BIN: FAKE_CLAUDE },
        encoding: 'utf8',
        timeout: 60_000,
      });
      const text = readFileSync(join(run, 'report.md'), 'utf8');
      const out = { text, err: r.status === 0 ? '' : r.stderr, get: (k) => field(run, k), run };
      return out;
    };
    const snap = (inp, cost) => ({ total_cost_usd: cost, modelUsage: { 'claude-sonnet-5-5': { inputTokens: inp, outputTokens: 20, cacheReadInputTokens: 30, cacheCreationInputTokens: 40, costUSD: cost } }, num_turns: null, session_id: null });
    const empty = { total_cost_usd: 0, modelUsage: {}, num_turns: null, session_id: null };

    let f = finish({});
    check('10.0 finish ran', f.err === '', f.err);
    check('10.1 (a) no snapshots: every t1/t2 usage field empty, not 0', ['t1_input_tokens', 't1_cost_usd', 't2_input_tokens', 't2_output_tokens', 't2_cache_read_tokens', 't2_cache_write_tokens', 't2_cost_usd'].every((k) => f.get(k) === ''), JSON.stringify(['t1_input_tokens', 't2_cost_usd'].map((k) => f.get(k))));
    check('10.2 (a) §8 names what is missing', /Usage NOT measured at T1 \(no \/usage snapshot was taken\) and T2/.test(f.text));
    rmSync(f.run, { recursive: true, force: true });

    f = finish({ usageT1: snap(10, 1.5) });
    check('10.3 (b) only T1 measured: T1 numeric, T2 empty (no fallback to T1)', f.get('t1_input_tokens') === '10' && f.get('t1_cost_usd') === '1.5' && f.get('t2_input_tokens') === '' && f.get('t2_cost_usd') === '', JSON.stringify([f.get('t1_input_tokens'), f.get('t2_input_tokens'), f.get('t2_cost_usd')]));
    check('10.4 (b) §8 names T2 as missing', /Usage NOT measured at T2 \(no \/usage snapshot was taken\)/.test(f.text));
    rmSync(f.run, { recursive: true, force: true });

    f = finish({ usageT1: snap(10, 1.5), usageT2: empty });
    check('10.5 (c) T2 screen unparseable: T2 fields empty, T1 numeric', f.get('t2_input_tokens') === '' && f.get('t2_cost_usd') === '' && f.get('t1_input_tokens') === '10', JSON.stringify([f.get('t2_input_tokens'), f.get('t2_cost_usd')]));
    check('10.6 (c) §8 says the T2 screen had no parseable row', /Usage NOT measured at T2 \(the \/usage screen had no parseable per-model row\)/.test(f.text));
    rmSync(f.run, { recursive: true, force: true });

    f = finish({ usageT1: snap(10, 1.5), usageT2: snap(10, 1.5) });
    check('10.7 control: two genuinely equal measured snapshots stay numeric', f.get('t1_input_tokens') === '10' && f.get('t2_input_tokens') === '10' && f.get('t2_cost_usd') === '1.5', JSON.stringify([f.get('t2_input_tokens'), f.get('t2_cost_usd')]));
    check('10.8 control: no "NOT measured" note', !f.text.includes('Usage NOT measured'));
    rmSync(f.run, { recursive: true, force: true });

    f = finish({ usageT1: parseUsageScreen('Total cost: $2.50'), usageT2: parseUsageScreen('sonnet 101 in, 3 out') });
    check('10.8a each measured field survives a partial screen', f.get('t1_cost_usd') === '2.5' && f.get('t1_input_tokens') === ''
      && f.get('t2_input_tokens') === '101' && f.get('t2_output_tokens') === '3'
      && f.get('t2_cache_read_tokens') === '' && f.get('t2_cache_write_tokens') === '' && f.get('t2_cost_usd') === '');
    rmSync(f.run, { recursive: true, force: true });

    f = finish({ usageT1: snap(0, 0), usageT2: snap(5, 0.25) });
    check('10.9 a real measured zero is written as 0', f.get('t1_input_tokens') === '0' && f.get('t1_cost_usd') === '0', JSON.stringify([f.get('t1_input_tokens'), f.get('t1_cost_usd')]));
    rmSync(f.run, { recursive: true, force: true });
  }
}

console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
