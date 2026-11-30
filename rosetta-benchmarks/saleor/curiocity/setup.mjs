#!/usr/bin/env node
// Preflight for S-CC-06 (rosetta-flow, Claude Code, small): runs the method file's steps
// 1-4 exactly as bench-run.py does (zips, setup, start, health, report.md from the
// template, the isolation check, the step-4 cleanup), then the isolation-problems check
// (D6/S6a: plus an explicit "no MCP servers" check and the D15 folder-trust check) and the
// `ANTHROPIC_API_KEY`-unset guard. It does NOT start the agent or run Curiocity itself
// (that is `curiocity run`, invoked separately, and is outside this script's dangerous-action
// budget per the plan's hard limits) — it only gets the fixed workspace (`~/saleor-benchmark`)
// and the run folder ready for it.
//
// Usage:
//   node setup.mjs             # run steps 1-4 and the checks for real
//   node setup.mjs --plan      # print the method variables and the T0 text only; run nothing
//   BENCH_REPLACE=1 node setup.mjs   # allow replacing a run folder that has uncommitted changes
//
// No dependencies (D6).
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import * as bs from './lib/bench-source.mjs';
import { baseEnv, bash, methodVars, ShellStepError, splitSetupStep } from './lib/shell.mjs';
import { isolationProblems } from './lib/isolation.mjs';
import { fillPreflight } from './lib/report.mjs';
import { preflightModelEffortOk, preflightFullAccessOk, preflightSandboxOff, readEffortLevel, REQUIRED_EFFORT } from './lib/preflight.mjs';

const CURIOCITY_DIR = dirname(fileURLToPath(import.meta.url));

const METHOD = 'rosetta-flow';
const RUNNER = 'claude-code';
const TASK = 'small';

function expandHome(p) {
  if (p === '~') return homedir();
  if (p.startsWith('~/')) return join(homedir(), p.slice(2));
  return p;
}

function plan() {
  const { runId, section } = bs.runSection(METHOD, RUNNER, TASK);
  const step1 = bs.stepBlock(section, 1, 'bash');
  const t0Text = bs.stepBlock(section, 5, 'text').trim();
  const step7 = bs.stepBlock(section, 7, 'text').trim();
  const post = bs.stepBlock(section, 9, 'text').trim();
  const model = /--model (\S+)/.exec(bs.stepBlock(section, 4, 'bash'))[1];
  const startTag = /start_tag: (\S+?)\|/.exec(bs.stepBlock(section, 2, 'bash'))[1];
  const plugin = /Expected: only `([^`@]+)@/.exec(section)[1];
  const env = baseEnv();
  const vars = methodVars(step1, env, bs.REPO);
  // R1: show which `claude` binary the method's own shell steps (step 3's `--version`/
  // `plugin list`/`mcp list`, step 4's start) will actually resolve, so a `--plan` dry run
  // catches a PATH mismatch with the agent binary before any real step runs.
  const claudeWhich = bash('command -v claude', env, { cwd: bs.REPO, check: false, capture: true }).stdout.trim();
  const claudeVersion = bash('claude --version', env, { cwd: bs.REPO, check: false, capture: true }).stdout.trim();
  console.log(
    JSON.stringify(
      {
        run_id: runId,
        model,
        start_tag: startTag,
        plugin,
        vars,
        claude_bin: claudeWhich || '(not found on PATH)',
        claude_version: claudeVersion || '(error)',
        t0: t0Text,
        hidden_check: step7,
        post: post.slice(0, 80) + '…',
      },
      null,
      1,
    ),
  );
}

function assertNoApiKey() {
  if (process.env.ANTHROPIC_API_KEY) {
    throw new Error(
      'ANTHROPIC_API_KEY is set in this shell. The agent must use the method\'s own Claude Code login ' +
        '(CLAUDE_CONFIG_DIR), not API billing, and the claude-cli helper roles must stay keyless. Unset it and retry.',
    );
  }
}

function checkFolderTrust(claudeConfigDir, workspacePath) {
  const claudeJsonPath = join(claudeConfigDir, '.claude.json');
  if (!existsSync(claudeJsonPath)) throw new Error(`setup-error: no .claude.json at ${claudeJsonPath} (D15 folder-trust check)`);
  const data = JSON.parse(readFileSync(claudeJsonPath, 'utf8'));
  const proj = (data.projects || {})[workspacePath];
  if (!proj || proj.hasTrustDialogAccepted !== true) {
    throw new Error(
      `setup-error: ${claudeJsonPath} has no hasTrustDialogAccepted:true for ${workspacePath} (D15). ` +
        'Log in once interactively in that CLAUDE_CONFIG_DIR and accept the folder-trust dialog for the workspace.',
    );
  }
}

function main() {
  if (process.argv.includes('--plan')) return plan();

  assertNoApiKey();

  const { section } = bs.runSection(METHOD, RUNNER, TASK);
  const step1 = bs.stepBlock(section, 1, 'bash');
  const step2 = bs.stepBlock(section, 2, 'bash');
  const step3 = bs.stepBlock(section, 3, 'bash');
  const startTag = /start_tag: (\S+?)\|/.exec(step2)[1];
  const plugin = /Expected: only `([^`@]+)@/.exec(section)[1];

  const env = baseEnv();
  const v = methodVars(step1, env, bs.REPO);

  // Dirty-run-folder guard (plan row 31 / Parity matrix): replaces the `--replace` CLI flag
  // bench-run.py takes, since this script has no CLI flags of its own beyond --plan.
  const dirty = spawnSync('git', ['status', '--porcelain', '--', v.RUN], { cwd: bs.REPO, encoding: 'utf8' }).stdout;
  if (dirty.trim() && process.env.BENCH_REPLACE !== '1') {
    throw new Error(`${v.RUN} has uncommitted changes. Commit it first (it stays in git history), or set BENCH_REPLACE=1.`);
  }

  // The cell is Sonnet 5.5 at Medium effort: any other effort (or a missing/unreadable one)
  // would make the run a different cell, so stop here, before T0, instead of only leaving the
  // pre-flight box unticked.
  const effort = readEffortLevel(v.CLAUDE_CONFIG_DIR);
  if (effort !== REQUIRED_EFFORT) {
    throw new Error(
      `effort check FAIL: ${join(v.CLAUDE_CONFIG_DIR, 'settings.json')} has effective effortLevel=${effort === null ? '(missing or unreadable)' : JSON.stringify(effort)}, ` +
        `but this cell requires "${REQUIRED_EFFORT}". Fix the pinned settings, then run setup again. The benchmark agent has not started.`,
    );
  }

  console.log(`${new Date().toISOString()} steps 1-2: zips, setup, start, health, then the new report`);
  // Fail closed (review finding 1): the stack is prepared and its exit code CHECKED first; the
  // previous run folder is replaced only after the stack is prepared and healthy.
  const { prep, sleepSec, rest } = splitSetupStep(step2);
  try {
    bash(step1 + '\n' + prep, env, { cwd: bs.REPO });
  } catch (e) {
    if (e instanceof ShellStepError) {
      throw new Error(`setup preparation (from-zips / setup / start) failed: ${e.message}. The previous run folder ${v.RUN} was NOT touched.`);
    }
    throw e;
  }
  spawnSync('sleep', [String(sleepSec)]);

  let healthy = false;
  for (let i = 0; i < 12; i++) {
    const r = bash(step1 + '\n"$B" health', env, { cwd: bs.REPO, check: false, capture: true });
    if (r.status === 0) {
      healthy = true;
      break;
    }
    spawnSync('sleep', ['15']);
  }
  if (!healthy) throw new Error(`health: the stack is not OK after ${sleepSec}s + 3 minutes. The previous run folder ${v.RUN} was NOT touched.`);

  // Only now replace the run folder and fill the report template (step 2's second part).
  try {
    bash(step1 + '\n' + rest, env, { cwd: bs.REPO });
  } catch (e) {
    if (e instanceof ShellStepError) throw new Error(`replacing the run folder failed: ${e.message}`);
    throw e;
  }
  const reportPath = join(v.RUN, 'report.md');
  if (!existsSync(reportPath)) throw new Error(`step 2 did not create ${reportPath}`);

  console.log('step 3: isolation check');
  try {
    bash(step1 + '\n' + step3, env, { cwd: bs.REPO });
  } catch (e) {
    if (e instanceof ShellStepError) throw new Error(`isolation check could not run: ${e.message}`);
    throw e;
  }
  const isolationText = readFileSync(join(v.RUN, 'isolation.txt'), 'utf8');
  const problems = isolationProblems(isolationText, section, startTag, plugin, process.env.ALLOW_VERSION === '1');
  const pass = problems.length === 0;

  // L1 + L4: paste the isolation output into report section 1 and tick the pre-flight boxes
  // deterministically, BEFORE throwing on a FAIL -- a failed run's report must still show the
  // isolation output and the cause, not be left with the template's unfilled placeholders.
  fillPreflight(reportPath, {
    isolationText,
    pass,
    problems,
    healthOk: healthy,
    modelEffortOk: preflightModelEffortOk(v.CLAUDE_CONFIG_DIR),
    fullAccessOk: preflightFullAccessOk(CURIOCITY_DIR),
    sandboxOff: preflightSandboxOff(v.CLAUDE_CONFIG_DIR),
  });

  if (!pass) throw new Error('isolation check FAIL:\n- ' + problems.join('\n- '));

  // D15: the workspace's folder-trust must already be accepted in the method's config dir
  // (the engine's PTY launch has no dialog-pattern step for a brand-new trust prompt here,
  // since §10.1's default option is "No, exit" and the workspace must be pre-trusted).
  checkFolderTrust(v.CLAUDE_CONFIG_DIR, expandHome('~/saleor-benchmark'));

  // Step 4 cleanup (bench-run.py :638-640): old session logs for this workspace, and any
  // run-output left from a previous manual run, so session-usage.py / the `save` evaluator
  // read only this run's log.
  const projectsDir = join(v.CLAUDE_CONFIG_DIR, 'projects');
  if (existsSync(projectsDir)) {
    for (const entry of readDirSafe(projectsDir)) {
      if (entry.includes('saleor-benchmark')) rmSync(join(projectsDir, entry), { recursive: true, force: true });
    }
  }
  rmSync(join(v.BENCH_DIR, 'run-output'), { recursive: true, force: true });

  console.log(`setup OK: ${v.RUN} is ready. Next: node "$CURIOCITY_CLI" run --config curiocity.json --source cases`);
}

function readDirSafe(dir) {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

main();
