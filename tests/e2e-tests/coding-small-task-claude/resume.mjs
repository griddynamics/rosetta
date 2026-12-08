#!/usr/bin/env node
// Continue evaluation of a saved S-CC-06 run after the coding session has closed.
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';
import { acquireRun, checkPorts, prepareServices, releaseRun, stopServices, verifyBaseline } from './setup.mjs';
import { CASE_DIR } from './lib/bench-source.mjs';
import { afterRunComplete } from './lib/finish-report.mjs';
import { getField } from './lib/report.mjs';
import { makeTrialPaths, REPOS } from './lib/shell.mjs';

function savedRun(dir) {
  const run = realpathSync(dir);
  const file = (name) => {
    const path = join(run, name);
    if (!lstatSync(path, { throwIfNoEntry: false })?.isFile() || realpathSync(path) !== path) {
      throw new Error(`Missing or linked S-CC-06 artifact: ${name}`);
    }
    return path;
  };
  const report = file('report.md');
  for (const [field, expected] of Object.entries({
    run_id: 'S-CC-06', method: 'rosetta', runner: 'claude-code', start_tag: 'rosetta-v1', status: 'done',
  })) {
    if (getField(report, field) !== expected) throw new Error(`Expected ${field}=${expected} in the saved report`);
  }
  const sessionId = readFileSync(file('agent-session-id'), 'utf8').trim();
  const state = JSON.parse(readFileSync(file('session/controller-state.json'), 'utf8'));
  if (!/^[\da-f-]{36}$/i.test(sessionId) || state.sessionId !== sessionId || state.endStatus !== 'done') {
    throw new Error('The saved report and session evidence must belong to the same completed trial');
  }
  file('session/.save-done');
  file(`session/${sessionId}.jsonl`);
  file('agent-report.md');
  const patches = REPOS.map(repo => {
    const name = `${repo}.diff`;
    return [repo, existsSync(join(run, name)) ? file(name) : null];
  });
  return { run, sessionId, state, report, patches };
}

function restoreBaseline(workspace) {
  const archive = join(CASE_DIR, 'src.zip');
  if (!existsSync(archive)) throw new Error('Stage the source fixture with node build-case.mjs --stage first');
  execFileSync('unzip', ['-q', archive, '-d', workspace]);
  verifyBaseline(workspace);
}

function applySavedChanges(saved, workspace) {
  const root = join(saved.run, 'workspace-root');
  for (const entry of readdirSync(root)) {
    if (REPOS.includes(entry) || entry === '.git' || lstatSync(join(root, entry)).isSymbolicLink()) {
      throw new Error(`Unexpected workspace-root artifact: ${entry}`);
    }
    cpSync(join(root, entry), join(workspace, entry), { recursive: true, verbatimSymlinks: true });
  }
  for (const [repo, patch] of saved.patches) {
    if (patch && lstatSync(patch).size) {
      execFileSync('git', ['apply', '--whitespace=nowarn', '--', patch], { cwd: join(workspace, repo) });
    }
  }
}

function evaluate(name, input, ...args) {
  const result = spawnSync(process.execPath, [join(CASE_DIR, 'evaluators', `${name}.mjs`), ...args], {
    input: JSON.stringify(input), encoding: 'utf8', stdio: ['pipe', 'pipe', 'inherit'],
  });
  if (result.status !== 0) throw result.error || new Error(`${name} evaluator exited ${result.status ?? result.signal}`);
  const values = JSON.parse(result.stdout).values;
  console.log(`${name}: ${values.map(({ name, value }) => `${name}=${value}`).join(', ')}`);
  return Object.fromEntries(values.map(({ name, value }) => [name, value]));
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true, options: { stage: { type: 'string', default: 'all' }, check: { type: 'boolean' } },
  });
  if (positionals.length !== 1 || !['all', 'after-run', 'judge'].includes(values.stage)) {
    throw new Error('Usage: node resume.mjs <saved-run> [--stage all|after-run|judge] [--check]');
  }
  const run = realpathSync(positionals[0]);
  const judge = values.stage !== 'after-run';
  const scratch = mkdtempSync(join(tmpdir(), 'saleor-recovery-'));
  const ctrlDir = join(scratch, `curiocity-ctrl-${basename(scratch)}`);
  const workspace = join(ctrlDir, 'workspace');
  mkdirSync(workspace, { recursive: true });
  const paths = makeTrialPaths(ctrlDir, workspace, run);
  let locked = false;
  let services = false;
  try {
    if (!values.check) {
      acquireRun(run, ctrlDir);
      locked = true;
    }
    const saved = savedRun(run);
    const afterRun = values.stage !== 'judge' && !afterRunComplete(saved.report);
    if (afterRun) restoreBaseline(workspace);
    if (values.check) {
      if (afterRun) applySavedChanges(saved, workspace);
      console.log(`S-CC-06 artifacts verified. After-run: ${afterRun ? 'workspace restored from saved diffs' : 'no workspace needed'}. Judge: ${judge ? 'selected' : 'not selected'}.`);
      return;
    }
    writeFileSync(join(ctrlDir, 'saleor-trial.json'), JSON.stringify(paths));
    // The exported state already includes native classifier and answerer costs.
    writeFileSync(join(ctrlDir, 'saleor.json'), JSON.stringify({ ...saved.state, workspacePath: paths.BENCH_DIR }));
    const input = {
      archived: true, sessionId: saved.sessionId, workspacePath: paths.BENCH_DIR,
      checkpointsPath: join(ctrlDir, 'checkpoints.json'),
    };
    if (afterRun) {
      await checkPorts();
      services = true;
      await prepareServices(paths, { restoreChanges: () => applySavedChanges(saved, workspace) });
      if (evaluate('after-run', input).after_run_ok !== 100) {
        throw new Error('After-run is incomplete. See the saved report for the cause and retry this command.');
      }
      stopServices(paths);
      services = false;
    }
    const final = evaluate('report', input, '--publish');
    if (judge) {
      const score = evaluate('judge', input);
      if (score.judge_skipped !== 100 && (score.judge_ran !== 100 || score.judge_published !== 100)) {
        throw new Error('Judge or publication is incomplete. See the saved report for the cause and retry this command.');
      }
      evaluate('report', input, '--verify');
    }
    if (final.collect_results_ok !== 100) throw new Error('Summary is incomplete. See the saved report for the missing fields.');
  } finally {
    try {
      if (services) stopServices(paths);
    } finally {
      if (locked) releaseRun(run, ctrlDir);
    }
    rmSync(scratch, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
