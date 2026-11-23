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
    env: { ...base, BENCH_RUN_DIR: runDir, BENCH_CLAUDE_BIN: FAKE_CLAUDE, ...env },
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

console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
