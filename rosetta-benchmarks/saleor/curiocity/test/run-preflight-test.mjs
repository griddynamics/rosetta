#!/usr/bin/env node
// Offline tests for lib/preflight.mjs (L4) and lib/report.mjs's fillPreflight() (L1).
// Every fixture here is a throwaway temp file; this never reads/writes the real
// ~/saleor-benchmark/envs/rosetta/claude/settings.json or the tracked curiocity.json (a
// temp copy of curiocity.json's own shape is used instead, so a drift there can never make
// this test silently pass or fail for the wrong reason).
//
// Usage: node test/run-preflight-test.mjs
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { preflightModelEffortOk, preflightFullAccessOk, preflightSandboxOff } from '../lib/preflight.mjs';
import { fillPreflight } from '../lib/report.mjs';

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
  const writeSettings = (obj) => writeFileSync(join(claudeDir, 'settings.json'), JSON.stringify(obj));

  writeSettings({ model: 'claude-sonnet-5-5', effortLevel: 'medium' });
  check('1.1 model + effort both set, neither "auto" -> true', preflightModelEffortOk(claudeDir) === true);

  writeSettings({ model: 'auto', effortLevel: 'medium' });
  check('1.2 model is "auto" -> false', preflightModelEffortOk(claudeDir) === false);

  writeSettings({ model: 'claude-sonnet-5-5', effortLevel: 'auto' });
  check('1.3 effortLevel is "auto" -> false', preflightModelEffortOk(claudeDir) === false);

  writeSettings({ model: 'claude-sonnet-5-5' });
  check('1.4 effortLevel missing -> false', preflightModelEffortOk(claudeDir) === false);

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

console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
