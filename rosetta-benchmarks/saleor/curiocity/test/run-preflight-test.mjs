#!/usr/bin/env node
// Offline tests for lib/preflight.mjs (L4) and lib/report.mjs's fillPreflight() (L1).
// Every fixture here is a throwaway temp file; this never reads/writes the real
// ~/saleor-benchmark/envs/rosetta/claude/settings.json or the tracked curiocity.json (a
// temp copy of curiocity.json's own shape is used instead, so a drift there can never make
// this test silently pass or fail for the wrong reason).
//
// Usage: node test/run-preflight-test.mjs
import { helperEnv } from '../lib/claude-helper.mjs';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, copyFileSync, chmodSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { preflightModelEffortOk, preflightFullAccessOk, preflightSandboxOff } from '../lib/preflight.mjs';
import { fillPreflight } from '../lib/report.mjs';
import { splitSetupStep } from '../lib/shell.mjs';
import * as bs from '../lib/bench-source.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));

let failures = 0;
function check(label, cond, detail) {
  if (cond) console.log(`ok - ${label}`);
  else {
    failures++;
    console.log(`NOT OK - ${label}${detail ? ': ' + detail : ''}`);
  }
}

const TEMPLATE = join(__dirname, '..', '..', 'templates', 'run-report-small.md');
const dir = mkdtempSync(join(tmpdir(), 'preflight-test-'));

try {
  // ================= 1. preflightModelEffortOk =================
  const claudeDir = join(dir, 'claude');
  mkdirSync(claudeDir, { recursive: true });
  const auth = { CLAUDE_CODE_OAUTH_TOKEN: 'fixture-token', CLAUDE_CODE_SESSION_ID: 'nested', ANTHROPIC_API_KEY: 'test' };
  check('local helpers use their login', helperEnv(auth).CLAUDE_CODE_OAUTH_TOKEN === undefined);
  const hosted = helperEnv({ ...auth, CURIOCITY_CLAUDE_CI_OAUTH: '1' });
  check('hosted helpers and nested judge keep only the subscription credential',
    hosted.CLAUDE_CODE_OAUTH_TOKEN === 'fixture-token' && !hosted.CLAUDE_CODE_SESSION_ID && !hosted.ANTHROPIC_API_KEY);

  const writeSettings = (obj) => writeFileSync(join(claudeDir, 'settings.json'), JSON.stringify(obj));

  writeSettings({ model: 'claude-sonnet-5-5', effortLevel: 'medium' });
  check('1.1 model + effort both set, neither "auto" -> true', preflightModelEffortOk(claudeDir) === true);

  writeSettings({ model: 'claude-sonnet-5-5', effortLevel: 'medium', env: { CLAUDE_CODE_EFFORT_LEVEL: 'high' } });
  check('1.1a profile environment overrides the medium setting', preflightModelEffortOk(claudeDir) === false);
  writeSettings({ model: 'auto', effortLevel: 'medium' });
  check('1.2 model is "auto" -> false', preflightModelEffortOk(claudeDir) === false);

  writeSettings({ model: 'claude-sonnet-5-5', effortLevel: 'auto' });
  check('1.3 effortLevel is "auto" -> false', preflightModelEffortOk(claudeDir) === false);

  writeSettings({ model: 'claude-sonnet-5-5' });
  check('1.4 effortLevel missing -> false', preflightModelEffortOk(claudeDir) === false);

  writeSettings({ model: 'claude-sonnet-5-5', effortLevel: 'high' });
  check('1.4b effortLevel "high" -> false (the cell is Medium)', preflightModelEffortOk(claudeDir) === false);

  check('1.5 settings.json missing entirely -> false (never throws)', preflightModelEffortOk(join(dir, 'does-not-exist')) === false);

  // ================= 2. preflightSandboxOff =================
  writeSettings({ sandbox: { enabled: false } });
  check('2.1 sandbox.enabled:false -> true', preflightSandboxOff(claudeDir) === true);

  writeSettings({ sandbox: { enabled: true } });
  check('2.2 sandbox.enabled:true -> false', preflightSandboxOff(claudeDir) === false);

  writeSettings({});
  check('2.3 no sandbox field at all -> null (unknown, never a false "off")', preflightSandboxOff(claudeDir) === null);

  check('2.4 settings.json missing entirely -> null', preflightSandboxOff(join(dir, 'does-not-exist')) === null);

  // ================= 3. preflightFullAccessOk =================
  const curDir = join(dir, 'curiocity-fixture');
  mkdirSync(curDir, { recursive: true });
  const writeCuriocityJson = (args) =>
    writeFileSync(join(curDir, 'curiocity.json'), JSON.stringify({ codingagents: { 'claude-code': { args } } }));

  writeCuriocityJson(['{prompt}', '--dangerously-skip-permissions', '--model', 'claude-sonnet-5-5']);
  check('3.1 launch args include --dangerously-skip-permissions -> true', preflightFullAccessOk(curDir) === true);

  writeCuriocityJson(['{prompt}', '--model', 'claude-sonnet-5-5']);
  check('3.2 launch args missing it -> false', preflightFullAccessOk(curDir) === false);

  check('3.3 curiocity.json missing entirely -> false (never throws)', preflightFullAccessOk(join(dir, 'does-not-exist')) === false);

  // ================= 4. fillPreflight: FAIL path (isolation check failed) =================
  {
    const reportPath = join(dir, 'report-fail.md');
    copyFileSync(TEMPLATE, reportPath);
    fillPreflight(reportPath, {
      isolationText: 'some isolation.txt content\n',
      pass: false,
      problems: ['plugin rosetta is not installed', 'a repo has uncommitted changes'],
      healthOk: true,
      modelEffortOk: true,
      fullAccessOk: true,
      sandboxOff: true,
    });
    const text = readFileSync(reportPath, 'utf8');
    check('4.1 Result is FAIL', text.includes('- Result: `FAIL`'));
    check('4.2 Cause lists the problems', text.includes('- Cause, if FAIL: `plugin rosetta is not installed; a repo has uncommitted changes`'));
    check('4.3 isolation-passed box stays unticked on FAIL', /- \[ \] Isolation check passed/.test(text));
    check('4.4 isolation output still pasted even on FAIL', text.includes('some isolation.txt content'));
  }

  // ================= 5. fillPreflight: unverifiable checks never silently ticked =================
  {
    const reportPath = join(dir, 'report-unverifiable.md');
    copyFileSync(TEMPLATE, reportPath);
    fillPreflight(reportPath, {
      isolationText: 'x\n',
      pass: true,
      problems: [],
      healthOk: true,
      modelEffortOk: false,
      fullAccessOk: false,
      sandboxOff: null,
    });
    const text = readFileSync(reportPath, 'utf8');
    check('5.1 "Method is active" stays unticked with a reason', /- \[ \] Method is active[^\n]*NOT independently verified/.test(text));
    check('5.2 "BENCHMARKS.md section 4 open" stays unticked with a reason', /- \[ \] BENCHMARKS\.md section 4 open[^\n]*NOT independently verified/.test(text));
    check('5.3 model/effort box unticked when preflightModelEffortOk is false', /- \[ \] Model and effort checked/.test(text));
    check('5.4 full-access box unticked when preflightFullAccessOk is false', /- \[ \] Full-access mode on/.test(text));
    check('5.5 in-session /sandbox reported as "unknown" when sandboxOff is null', text.includes('`unknown (from the method config dir'));
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}

// ================= 6. review finding 1: setup fails closed, the previous run folder survives =================
{
  const step2 = bs.stepBlock(bs.runSection('rosetta-flow', 'claude-code', 'small').section, 2, 'bash');
  const { prep, sleepSec, rest } = splitSetupStep(step2);
  check('6.1 prep holds the stack chain but neither the health poll nor the run-folder wipe', /from-zips/.test(prep) && /\$B start/.test(prep) && !/health/.test(prep) && !/rm -rf/.test(prep), prep);
  check('6.2 rest holds the run-folder replacement and the report edits', /rm -rf "\$RUN"/.test(rest) && /sed -i/.test(rest), rest);
  check('6.3 sleepSec comes from the method file', sleepSec === 60, String(sleepSec));

  let drift = '';
  try {
    splitSetupStep(step2.replace('$B start', '$B restart-it'));
  } catch (e) {
    drift = String(e.message);
  }
  check('6.4 an edited step 2 shape throws (fail closed, never the old "wipe on failure")', /no longer has the expected/.test(drift), drift);
  let noRm = '';
  try {
    splitSetupStep('$B from-zips && $B setup && $B start && sleep 60 && $B health\necho nothing');
  } catch (e) {
    noRm = String(e.message);
  }
  check('6.5 a step 2 without the rm -rf line throws', /no `rm -rf/.test(noRm), noRm);

  // Behaviour: for each failing sub-step, running `prep` exits non-zero and the previous run
  // folder is still there, even though a LATER independent health check would pass.
  const w = mkdtempSync(join(tmpdir(), 'setup-split-'));
  try {
    const stub = join(w, 'b-stub.sh');
    writeFileSync(stub, '#!/bin/bash\n[ "$1" = "$FAIL" ] && exit 23\nexit 0\n');
    chmodSync(stub, 0o755);
    const runDir = join(w, 'run');
    mkdirSync(runDir);
    writeFileSync(join(runDir, 'report.md'), 'previous run\n');
    for (const failing of ['from-zips', 'setup', 'start']) {
      const r = spawnSync('bash', ['-c', 'nvm() { :; }\n' + prep], { env: { ...process.env, B: stub, FAIL: failing, RUN: runDir }, encoding: 'utf8' });
      check(`6.6 ${failing} fails -> prep exits non-zero`, r.status !== 0, `status=${r.status}`);
      check(`6.7 ${failing} fails -> previous run folder untouched`, existsSync(join(runDir, 'report.md')) && readFileSync(join(runDir, 'report.md'), 'utf8') === 'previous run\n');
    }
    const ok = spawnSync('bash', ['-c', 'nvm() { :; }\n' + prep], { env: { ...process.env, B: stub, FAIL: 'none', RUN: runDir }, encoding: 'utf8' });
    check('6.8 all sub-steps ok -> prep exits 0', ok.status === 0, `status=${ok.status}`);
  } finally {
    rmSync(w, { recursive: true, force: true });
  }
}

console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
