#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { SB } from '../lib/bench-source.mjs';
import { makeTrialPaths } from '../lib/shell.mjs';
import { getField } from '../lib/report.mjs';
import { parseUsageScreen } from '../lib/usage-screen.mjs';
import { readContextEndPct } from '../on-completion.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const pass = 'TC-001 | PASS\nTC-002 | PASS';
const fail = 'TC-001 | FAIL | step 6\nTC-002 | PASS';
const usage = readFileSync(join(here, 'fixtures/usage-screen-real.txt'), 'utf8');
const continued = 'No HITL, fully autonomous. Continue.';
const unknown = "I don't have that information. Decide yourself.";
const at = new Date(2026, 10, 26, 11, 0).getTime();

function marks(missed = []) {
  return JSON.stringify(Array.from({ length: 7 }, (_, i) => ({
    row: i + 1, mark: missed.includes(i + 1) ? 'missed' : 'covered',
    matches: missed.includes(i + 1) ? 'no' : 'yes', evidence: 'offline workspace observation',
  })));
}

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'scc06-checkpoint-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const run = join(root, 'run');
  const ctrlDir = join(root, 'ctrl');
  const workspacePath = join(root, 'workspace');
  for (const dir of [run, ctrlDir, workspacePath]) mkdirSync(dir);
  const bin = join(root, 'saleor-benchmark/envs/rosetta/cli/node_modules/.bin');
  mkdirSync(bin, { recursive: true });
  symlinkSync(join(here, 'fake-claude.mjs'), join(bin, 'claude'));
  const paths = makeTrialPaths(ctrlDir, workspacePath, run);
  writeFileSync(join(ctrlDir, 'saleor-trial.json'), JSON.stringify(paths));
  copyFileSync(join(SB, 'templates/run-report-small.md'), join(run, 'report.md'));
  const transcriptPath = join(ctrlDir, 'agent.jsonl');
  writeFileSync(transcriptPath, '');
  const input = {
    ctrlDir, workspacePath, sessionId: 'native-session', transcriptPath, caseDir: dirname(here),
    caseName: 'coding-small-task-claude', agentId: 'claude-code', repeat: 1, index: 1,
    lastMessage: 'Implementation completed.', spawnedAt: at - 5 * 60000,
    stopAt: at, agentPureMs: 180000, qna: [], idleContinuations: [], usageScreen: usage,
  };
  function call(overrides = {}, env = {}) {
    const proc = spawnSync(process.execPath, [join(here, '../on-completion.mjs')], {
      env: {
        HOME: root, PATH: [bin, dirname(process.execPath), '/usr/bin', '/bin'].join(':'), BENCH_RUN_DIR: run,
        FAKE_HIDDEN_ROWS: marks(), FAKE_OPERATOR_RESULT: pass, ...env,
      },
      input: JSON.stringify({ ...input, ...overrides }), encoding: 'utf8', timeout: 8000,
    });
    input.index++;
    if (proc.status !== 0) throw new Error(proc.stderr || proc.error?.message || 'checkpoint failed');
    return JSON.parse(proc.stdout);
  }
  return { run, input, paths, call, state: () => JSON.parse(readFileSync(join(ctrlDir, 'saleor.json'), 'utf8')),
    field: key => getField(join(run, 'report.md'), key), report: () => readFileSync(join(run, 'report.md'), 'utf8') };
}

test('native answers drive the method, with separate hidden/extra/fallback questions, menus and approvals', t => {
  const f = fixture(t);
  const turns = [
    { type: 'free-text', question: 'Maximum length? Translatable?', answer: '1. Plain text, 250 characters.\n\n2. Yes.', ts: at - 90000 },
    { type: 'free-text', question: 'Approval?', answer: continued, ts: at - 80000 },
    { type: 'structured', question: 'Schema endpoint?', answer: 'http://localhost:8000/graphql/', ts: at - 70000 },
    { type: 'free-text', question: 'Index name?', answer: unknown, ts: at - 60000 },
  ];
  f.input.qna = turns;
  f.input.idleContinuations = [{ text: continued, ts: at - 75000 }];
  const questions = [
    { entry: 0, question: 'Maximum length?', source: 'hidden', rows: [1], answer: 'Plain text, 250 characters.' },
    { entry: 0, question: 'Translatable?', source: 'hidden', rows: [2], answer: 'Yes.' },
    { entry: 2, question: 'Schema endpoint?', source: 'extra', rows: [66], answer: turns[2].answer },
    { entry: 3, question: 'Index name?', source: 'none', rows: [], answer: unknown },
  ];
  for (const { entry, question, answer, source, rows } of questions) {
    (turns[entry].decisions ??= []).push({
      question, answer, references: rows.length ? rows.map(row => source + ':' + row) : [source],
    });
  }
  const hidden = f.call();
  assert.equal(hidden.action, 'follow-up');
  assert.match(hidden.text, /^Don't change any code/);
  assert.doesNotMatch(hidden.text, /^[12]\./m);
  assert.match(hidden.text, /^3\./m);
  assert.equal(f.state().t0Ms, f.input.spawnedAt);
  assert.deepEqual(f.state().asked, [1, 2]);
  assert.deepEqual(f.state().questions, questions.map(({ question, source, rows }) => ({ question, source, rows })));
  assert.equal(f.state().methodSteps, 2);
  assert.equal(f.state().usageT1.total_cost_usd, 0.1624);
  assert.equal(f.state().agentPureMsT1, 180000);
  const fix = f.call({ lastMessage: 'Details from the read-only review.' }, { FAKE_HIDDEN_ROWS: marks([4, 6]) });
  assert.match(fix.text, /1\..*Required decision:.*\n2\..*Required decision:/);
  assert.equal(f.state().marks[1].mark, 'asked');
  assert.equal(f.state().marks[4].mark, 'missed');
  const operator = f.call({}, { FAKE_OPERATOR_RESULT: fail, FAKE_FOLLOWUP: 'Fix TC-001 using its recorded evidence.' });
  assert.equal(operator.text, 'Fix TC-001 using its recorded evidence.');
  writeFileSync(join(f.input.ctrlDir, 'statusline.json'), JSON.stringify({ context_window: { used_percentage: 36.72 } }));
  const post = f.call({ stopAt: at + 16 * 60000, agentPureMs: 250000, usageScreen: 'Total cost            $3.50' });
  assert.match(post.text, /Do not commit anything/);
  assert.ok(post.text.includes(join(f.input.workspacePath, 'run-output')));
  assert.equal(f.state().contextEndPct, 36.7);
  assert.equal(f.state().agentPureMsT2, 250000);
  assert.equal(f.field('t2'), '2026-11-26T11:16');
  const alias = join(dirname(f.input.workspacePath), 'workspace-link');
  symlinkSync(f.input.workspacePath, alias);
  assert.deepEqual(f.call({ workspacePath: alias }), { action: 'finish' });
  const state = f.state();
  assert.equal(state.endStatus, 'done');
  assert.equal(state.questions.length, 4);
  assert.equal(state.hiddenFixFollowups, 1);
  assert.equal(state.operatorFollowups, 1);
  assert.equal(state.operatorCheckRounds, 2);
  assert.ok(Math.abs(state.helperCostUsd - 0.003) < 1e-8);
  assert.equal(readFileSync(join(f.run, 'agent-session-id'), 'utf8').trim(), f.input.sessionId);
  assert.equal(JSON.parse(readFileSync(join(f.run, 'session/usage-t2.json'))).total_cost_usd, 3.50);
  assert.throws(() => f.call({ sessionId: 'stale-attempt' }), /different trial/);
});

test('attribution cannot invent an agent reply or a table row', t => {
  const f = fixture(t);
  const question = { type: 'free-text', question: 'Product or variant?', answer: 'Per product.', ts: at - 1 };
  const decision = { question: question.question, references: ['hidden:3'], answer: question.answer };
  for (const bad of [{ ...decision, references: ['hidden:999'] }, { ...decision, answer: 'Per variant.' }]) {
    assert.throws(() => f.call({ qna: [{ ...question, decisions: [bad] }] }), /Q&A/);
  }
  assert.equal(f.state().endStatus, 'infra-fail');
  assert.equal(f.state().taggedQna, 0);
  assert.deepEqual(f.state().questions, []);
});

test('all seven hidden rows already asked skip verification message and reuse T1 for T2', t => {
  const f = fixture(t);
  const question = { type: 'free-text', question: 'All requirements?', answer: 'Decisions for rows 1–7.', ts: at - 10 };
  f.input.qna = [{ ...question, decisions: [{ question: question.question, answer: question.answer,
    references: [1, 2, 3, 4, 5, 6, 7].map(n => 'hidden:' + n) }] }];
  const text = f.call().text;
  assert.match(text, /^Do not commit/);
  assert.equal(f.field('t2'), f.field('t1'));
  assert.deepEqual(Object.values(f.state().marks).map(g => g.mark), Array(7).fill('asked'));
  assert.equal(f.state().agentPureMsT1, f.state().agentPureMsT2);
  assert.equal(f.state().hiddenFixFollowups, 0);
});

for (const [result, verdict] of [['BLOCKED | Playwright unavailable', 'blocked'], ['TC-001 | PASS', 'incomplete'],
  ['TC-001 | PASS\nTC-001 | FAIL\nTC-002 | PASS', 'incomplete']]) {
  test('preserves the operator outcome for ' + JSON.stringify(result), t => {
    const f = fixture(t);
    f.call();
    const post = f.call({ stopAt: at + 2 * 60000, agentPureMs: 200000 }, { FAKE_OPERATOR_RESULT: result });
    assert.match(post.text, /^Do not commit/);
    assert.equal(f.state().operatorVerdict, verdict);
    assert.equal(f.state().agentPureMsT2, 200000);
    assert.equal(f.field('t2'), f.field('t1'));
  });
}

test('three operator repairs, with no fourth follow-up after the final failed round', t => {
  const f = fixture(t);
  f.call();
  const env = { FAKE_OPERATOR_RESULT: fail, FAKE_FOLLOWUP: 'Fix the observed defect.' };
  for (let i = 1; i <= 3; i++) assert.equal(f.call({}, env).text, env.FAKE_FOLLOWUP);
  assert.match(f.call({}, env).text, /^Do not commit/);
  assert.equal(f.state().operatorFollowups, 3);
  assert.equal(f.state().operatorCheckRounds, 4);
  assert.equal(f.state().operatorVerdict, 'fail');
});

test('ignores a previous operator folder and preserves marks when this attempt produced no result', t => {
  const f = fixture(t);
  f.call();
  const dir = join(f.run, 'operator-check/previous');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'result.md'), pass);
  assert.throws(() => f.call({}, { FAKE_OPERATOR_RESULT: '' }), /one new operator result folder/);
  assert.equal(f.state().endStatus, 'infra-fail');
  assert.equal(f.state().marks[1].mark, 'covered');
});

test('unknown usage remains distinct from zero and partial observations', t => {
  const f = fixture(t);
  f.call({ usageScreen: undefined });
  f.call({ usageScreen: 'Total cost: $0.00' });
  assert.equal(f.state().usageT1.total_cost_usd, null);
  assert.equal(f.state().usageT2.total_cost_usd, 0);
  assert.deepEqual(f.state().usageT1.modelUsage, {});
  const parsed = parseUsageScreen(usage);
  assert.equal(parsed.modelUsage['claude-sonnet-5-5'].cacheReadInputTokens, 287000);
  assert.equal(parsed.modelUsage['claude-haiku-5-5'].cacheReadInputTokens, 0);
  assert.equal(parseUsageScreen('sonnet 1.6k in, 755 out').modelUsage.sonnet.inputTokens, 1600);
  assert.equal(readContextEndPct(f.input.ctrlDir), null);
  writeFileSync(join(f.input.ctrlDir, 'statusline.json'), JSON.stringify({ context_window: { context_window_size: 100, current_usage: { input_tokens: 8, cache_read_input_tokens: 1 } } }));
  assert.equal(readContextEndPct(f.input.ctrlDir), 9);
});

// CURIOCITY_CLI points to the built runner in a Curiocity source checkout (its mock PTY
// and miniature source fixture are used below). Only models, service setup and evaluators
// are substituted. Case discovery, native Q&A, completion handling and trial I/O are real.
test('packaged Curiocity runs the Saleor method in one PTY', { skip: !process.env.CURIOCITY_CLI }, t => {
  const cli = process.env.CURIOCITY_CLI;
  const fixtures = join(dirname(cli), '../test/fixtures');
  const root = mkdtempSync(join(tmpdir(), 'scc06-native-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const name = 'coding-small-task-claude';
  const original = dirname(here);
  const c = join(root, 'cases', name);
  const bin = join(root, 'saleor-benchmark/envs/rosetta/cli/node_modules/.bin');
  const run = join(root, 'report');
  for (const dir of [c, bin, run]) mkdirSync(dir, { recursive: true });
  for (const file of ['prompt.md', 'qna.md', 'evaluation.md', 'on-completion.mjs']) copyFileSync(join(original, file), join(c, file));
  symlinkSync(join(original, 'lib'), join(c, 'lib'));
  symlinkSync(join(here, 'fake-claude.mjs'), join(bin, 'claude'));
  copyFileSync(join(fixtures, 'cases/hello-world/src.zip'), join(c, 'src.zip'));
  copyFileSync(join(SB, 'templates/run-report-small.md'), join(run, 'report.md'));

  const spec = JSON.parse(readFileSync(join(original, 'config.json')));
  const profile = JSON.parse(readFileSync(join(original, 'curiocity.json')));
  spec.timeoutSec = 20;
  spec.teardownGraceSec = 3;
  spec.setup = ['setup.mjs'];
  spec.teardown = [];
  spec.evaluators = [{ use: 'external', command: process.execPath, args: ['verify.mjs'] }];
  writeFileSync(join(c, 'config.json'), JSON.stringify(spec));
  writeFileSync(join(c, 'setup.mjs'), [
    '#!/usr/bin/env node',
    "import { writeFileSync } from 'node:fs'; import { join } from 'node:path';",
    "const { CURIOCITY_CTRL_DIR: ctrl, CURIOCITY_WORKSPACE: ws, BENCH_RUN_DIR: RUN } = process.env;",
    "writeFileSync(join(ctrl, 'saleor-trial.json'), JSON.stringify({RUN, BENCH_DIR:ws, SB:ws, B:ws, BENCH_PROJECT:'fake', PLUGIN_DIR:ws}));",
  ].join('\n'));
  chmodSync(join(c, 'setup.mjs'), 0o755);
  writeFileSync(join(c, 'verify.mjs'), [
    "import { readFileSync, writeFileSync } from 'node:fs'; import { dirname, join } from 'node:path';",
    "let raw=''; for await (const chunk of process.stdin) raw+=chunk; const input=JSON.parse(raw);",
    "const native=JSON.parse(readFileSync(input.checkpointsPath));",
    "const state=JSON.parse(readFileSync(join(dirname(input.checkpointsPath), 'saleor.json')));",
    "if (native.sessionId!==input.sessionId || state.sessionId!==input.sessionId || state.endStatus!=='done') process.exit(1);",
    "writeFileSync(join(process.env.BENCH_RUN_DIR,'verified.json'),JSON.stringify({state,native}));",
    "console.log(JSON.stringify({values:[{name:'session-evidence',value:100}]}));",
  ].join('\n'));

  // The runner's unit fixture reads each newline as Enter. Claude preserves embedded
  // newlines in bracketed pastes. Give the fixture the same semantics for the full
  // hidden-check, correction and post-implementation prompts.
  const agent = join(root, 'mock.mjs');
  const fixtureText = readFileSync(join(fixtures, 'mock-agent/index.mjs'), 'utf8');
  const delimiter = "  while ((idx = stdinBuf.indexOf('\\n')) >= 0) {";
  assert.ok(fixtureText.includes(delimiter), 'mock PTY framing changed');
  writeFileSync(agent, fixtureText.replace(delimiter, [
    '  while (true) {',
    "    const paste = stdinBuf.startsWith('\\x1b[200~');",
    "    const close = paste ? stdinBuf.indexOf('\\x1b[201~') : 0;",
    "    if (close < 0 || (idx = stdinBuf.indexOf('\\n', close)) < 0) break;",
  ].join('\n')));
  const question = 'What is the maximum length?';
  const done = message => [{ type: 'stop', message, complete: true }, { type: 'await-input' }];
  const meter = cost => [{ type: 'print', text: '\x1b[2J\x1b[HUsage by model:\nTotal cost: $' + cost }, { type: 'sleep', ms: 100 }];
  const steps = [
    { type: 'stop', message: question }, { type: 'await-input' },
    ...meter('3.35'), ...done('Implementation ready.'), ...done('The read-only review is complete.'),
    ...meter('7.33'), ...done('The correction is complete.'),
    { type: 'stop', message: 'Diffs and report saved.', complete: true },
  ];
  const scene = join(root, 'scene.json');
  writeFileSync(scene, JSON.stringify({ banner: 'MOCK READY', steps }));
  profile.codingagents['claude-code'] = {
    adapter: 'mock', command: process.execPath, args: [agent, '{prompt}'], envSet: { MOCK_SCENE: scene },
    strategy: 'json-only', submit: 'paste+enter', readiness: { bannerPattern: 'MOCK READY', quietMs: 50 },
    freeze: { windowMs: 5000 }, stall: { quietMs: 100 },
  };
  writeFileSync(join(root, 'profile.json'), JSON.stringify(profile));
  const result = spawnSync(process.execPath, [cli, 'run', '--source', join(root, 'cases'),
    '--case', name, '--agent', 'claude-code', '--config', join(root, 'profile.json'), '--out', join(root, 'out')], {
    cwd: root, encoding: 'utf8', timeout: 29000, env: {
      PATH: [bin, dirname(process.execPath), '/usr/bin', '/bin'].join(':'), LANG: 'en_US.UTF-8', TMPDIR: root,
      HOME: root, BENCH_RUN_DIR: run,
      FAKE_HIDDEN_ROWS: marks([4]), FAKE_OPERATOR_RESULT: pass,
    },
  });
  const dir = join(root, 'out', readdirSync(join(root, 'out'))[0], 'trials', name, 'claude-code/1');
  const trial = JSON.parse(readFileSync(join(dir, 'trial.json')));
  assert.equal(result.status, 0, JSON.stringify({ trial, stdout: result.stdout, stderr: result.stderr }));
  assert.equal(trial.status, 'passed');
  const { native, state } = JSON.parse(readFileSync(join(run, 'verified.json')));
  assert.equal(trial.qna.length, 1);
  assert.equal(trial.qna[0].answer, 'Plain text, max 250 characters.');
  assert.deepEqual(trial.qna[0].decisions, [{ question, answer: trial.qna[0].answer, references: ['hidden:1'] }]);
  assert.equal(state.helperCostUsd, 0.002); // hidden-row grading + operator check only
  assert.deepEqual(trial.cost.roleCostUsd, { fast: 0.001, workhorse: 0.001 });
  assert.deepEqual(native.checkpoints, trial.checkpoints);
  assert.deepEqual(trial.checkpoints.map(c => c.action), ['follow-up', 'follow-up', 'follow-up', 'finish']);
  assert.ok(trial.checkpoints.every(c => c.sessionId === state.sessionId));
  assert.match(trial.checkpoints[0].text, /^Don't change any code/);
  assert.match(trial.checkpoints[1].text, /^These points are not handled yet/);
  assert.match(trial.checkpoints[2].text, /^Do not commit/);
  assert.deepEqual(state.asked, [1]);
  assert.equal(state.hiddenFixFollowups, 1);
  assert.equal(state.marks[4].mark, 'missed');
  assert.equal(state.operatorVerdict, 'pass');
  assert.equal(state.usageT1.total_cost_usd, 3.35);
  assert.equal(state.usageT2.total_cost_usd, 7.33);
});
