#!/usr/bin/env node
// Curiocity setup/teardown hooks. Service processes and volumes belong to one trial.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { CASE_DIR, LANGSMITH_PLUGIN_DIR, LANGSMITH_PLUGIN_VERSION, PLUGIN_DIR, REPO, SB, baseEnv, makeTrialPaths, pinnedClaudeBinDir, REPOS, runScript } from './lib/shell.mjs';
import { CLAUDE_CODE_VERSION, isolationProblems } from './lib/isolation.mjs';
import { currentTask, joinLines } from './lib/load-task.mjs';
import { fillPreflight } from './lib/report.mjs';

// --- Preflight: the dedicated Claude profile and the Curiocity launch arguments, for the report ---

/** The cell's pinned effort: S-CC-06 is Sonnet 5.5 at Medium effort. */
const REQUIRED_EFFORT = 'medium';

/** `effortLevel` as written in the method config dir's settings.json, or `null` when the
 *  file or the field cannot be read. */
function effectiveEffort(settings) {
  return settings.env?.CLAUDE_CODE_EFFORT_LEVEL ?? settings.effortLevel ?? null;
}

function readEffortLevel(claudeConfigDir) {
  try {
    const settings = JSON.parse(readFileSync(join(claudeConfigDir, 'settings.json'), 'utf8'));
    return effectiveEffort(settings);
  } catch {
    return null;
  }
}

/** `/model` + effort, read from the method config dir's settings.json (the same file the
 *  real session reads at launch) instead of asking the session. True only when `model` is set
 *  and not "auto" AND `effortLevel` is exactly "medium" (the cell's effort; "high", "auto" or
 *  a missing value all fail). */
export function preflightModelEffortOk(claudeConfigDir) {
  try {
    const settings = JSON.parse(readFileSync(join(claudeConfigDir, 'settings.json'), 'utf8'));
    const model = settings.model;
    return Boolean(model) && model !== 'auto' && effectiveEffort(settings) === REQUIRED_EFFORT;
  } catch {
    return false;
  }
}

/** Full-access mode, read from the agent's own launch profile (curiocity.json's
 *  `codingagents["claude-code"].args`) instead of asking the session: true when
 *  `--dangerously-skip-permissions` is one of the launch args. `curiocityDir` is the folder
 *  holding `curiocity.json` (setup.mjs's own directory in production). */
export function preflightFullAccessOk(curiocityDir) {
  try {
    const curiocityJson = JSON.parse(readFileSync(join(curiocityDir, 'curiocity.json'), 'utf8'));
    const args = (curiocityJson.codingagents && curiocityJson.codingagents['claude-code'] && curiocityJson.codingagents['claude-code'].args) || [];
    return args.includes('--dangerously-skip-permissions');
  } catch {
    return false;
  }
}

/** `/sandbox`, read from settings.json's `sandbox.enabled` instead of asking the session.
 *  Returns `null` (unknown, not "on") when the field itself could not be read, so a caller
 *  never reports a false "off". */
export function preflightSandboxOff(claudeConfigDir) {
  try {
    const settings = JSON.parse(readFileSync(join(claudeConfigDir, 'settings.json'), 'utf8'));
    if (!settings.sandbox || typeof settings.sandbox.enabled !== 'boolean') return null;
    return settings.sandbox.enabled === false;
  } catch {
    return null;
  }
}

// --- Trial setup ---

export function verifyBaseline(workspace) {
  for (const repo of REPOS) {
    const cwd = join(workspace, repo);
    const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
    const status = git('status', '--porcelain');
    if (git('rev-parse', 'HEAD') !== git('rev-parse', 'rosetta-v1') || status) {
      throw new Error(`${repo} must start clean at rosetta-v1${status ? '\n' + status : ''}`);
    }
  }
  for (const file of ['gain.json', 'docs/CONTEXT.md', 'agents/IMPLEMENTATION.md']) {
    if (!existsSync(join(workspace, file))) throw new Error(`missing initialized workspace file: ${file}`);
  }
}

export function checkPorts(ports = [3000, 8000, 9000]) {
  return Promise.all(ports.map(port => new Promise((ok, fail) => {
    const server = createServer();
    server.once('error', error => fail(new Error(`Saleor needs free host port ${port}: ${error.message}`)));
    server.listen({ port, exclusive: true }, () => server.close(ok));
  })));
}

// The native runner creates session/curiocity/run-<timestamp>/trials before setup.
function nativeScaffolds(run) {
  const native = join(run, 'session', 'curiocity');
  for (const dir of [run, join(run, 'session'), native]) {
    if (!lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) return [];
  }
  return readdirSync(native, { withFileTypes: true }).filter(entry => {
    if (!entry.isDirectory() || !/^run-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z$/.test(entry.name)) return false;
    const entries = readdirSync(join(native, entry.name), { withFileTypes: true });
    return entries.length === 1 && entries[0].name === 'trials' && entries[0].isDirectory()
      && readdirSync(join(native, entry.name, 'trials')).length === 0;
  }).map(entry => join('session', 'curiocity', entry.name, 'trials'));
}

function assertOutputTarget(run) {
  if (!existsSync(run)) return;
  if (!lstatSync(run).isDirectory()) throw new Error(`expected a report directory: ${run}`);
  const root = readdirSync(run);
  if (!root.length) return;
  const scaffolds = nativeScaffolds(run);
  if (scaffolds.length && root.length === 1 && root[0] === 'session'
      && readdirSync(join(run, 'session')).length === 1
      && readdirSync(join(run, 'session', 'curiocity')).length === scaffolds.length) return;
  throw new Error(`The Saleor report directory must be new or empty: ${run}`);
}

function lockPath(run) { return join(dirname(run), '.' + basename(run) + '.scc06-lock'); }

export function acquireRun(run, ctrlDir) {
  mkdirSync(dirname(run), { recursive: true });
  const lock = lockPath(run);
  try { mkdirSync(lock); } catch (error) {
    if (error.code === 'EEXIST') throw new Error(`another S-CC-06 trial owns ${run}; inspect ${lock}/owner`);
    throw error;
  }
  writeFileSync(join(lock, 'owner'), realpathSync(ctrlDir));
}

export function releaseRun(run, ctrlDir) {
  const lock = lockPath(run);
  if (existsSync(join(lock, 'owner')) && readFileSync(join(lock, 'owner'), 'utf8') === realpathSync(ctrlDir)) {
    rmSync(lock, { recursive: true });
  }
}

function runChild(command, args, paths, opts = {}) {
  execFileSync(command, args, { cwd: paths.BENCH_DIR, env: baseEnv(paths), stdio: 'inherit', ...opts });
}

export async function prepareServices(paths, { restoreChanges } = {}) {
  runChild(paths.B, ['setup'], paths);
  if (restoreChanges) {
    verifyBaseline(paths.BENCH_DIR);
    restoreChanges();
    runChild(paths.B, ['migrate-trial'], paths);
  }
  runChild(paths.B, ['start'], paths);
  for (let attempt = 0; attempt < 16; attempt++) {
    const result = spawnSync(paths.B, ['health'], { cwd: paths.BENCH_DIR, env: baseEnv(paths), stdio: 'ignore' });
    if (result.status === 0) return;
    if (attempt < 15) await delay(15_000);
  }
  throw new Error('Saleor API, dashboard and storefront did not become healthy in the trial workspace');
}

export function stopServices(paths) {
  runChild(paths.B, ['dispose-trial'], paths);
}

function isolate(paths) {
  const { BENCH_DIR, CLAUDE_CONFIG_DIR, PLUGIN_DIR } = paths;
  const env = { ...baseEnv(paths), ...paths, CLAUDE_CONFIG_DIR, PLUGIN_DIR, LANGSMITH_PLUGIN_DIR };
  if (!existsSync(join(PLUGIN_DIR, '.claude-plugin/plugin.json'))) throw new Error('stage the pinned Rosetta plugin with build-case.mjs --stage');
  if (!existsSync(join(LANGSMITH_PLUGIN_DIR, '.claude-plugin/plugin.json'))) {
    throw new Error(`stage the LangSmith tracing plugin: cp -R ~/.claude/plugins/cache/langsmith-claude-code-plugins/langsmith-tracing/${LANGSMITH_PLUGIN_VERSION} ${LANGSMITH_PLUGIN_DIR}`);
  }
  // These checks inspect the exact workspace and session plugin the trial launches.
  const output = runScript('isolation-check.sh', env, { cwd: BENCH_DIR, capture: true }).stdout;
  const issues = isolationProblems(output, CLAUDE_CODE_VERSION, 'rosetta-v1', 'rosetta', process.env.ALLOW_VERSION === '1', PLUGIN_DIR,
    [{ name: 'langsmith-tracing', version: LANGSMITH_PLUGIN_VERSION, path: LANGSMITH_PLUGIN_DIR }]);
  return { output, issues };
}

function trustWorkspace(paths) {
  const { BENCH_DIR, CLAUDE_CONFIG_DIR } = paths;
  const profile = join(CLAUDE_CONFIG_DIR, '.claude.json');
  if (existsSync(profile) && JSON.parse(readFileSync(profile, 'utf8')).projects?.[BENCH_DIR]?.hasTrustDialogAccepted) return;
  // Claude persists trust for this exact temporary workspace; no task prompt is sent.
  runChild('python3', [join(CASE_DIR, 'lib/trust-folder.py'), join(pinnedClaudeBinDir(), 'claude'), BENCH_DIR, profile], paths, {
    env: { ...baseEnv(paths), CLAUDE_CONFIG_DIR },
  });
}

export function initializeReport(paths, ctrlDir, output, problems) {
  const { RUN, CLAUDE_CONFIG_DIR } = paths;
  const work = mkdtempSync(join(dirname(RUN), '.scc06-report-'));
  const prepared = join(work, 'new');
  const previous = join(work, 'previous');
  mkdirSync(prepared);
  let published = false;
  try {
    let report = readFileSync(join(SB, 'templates/run-report-small.md'), 'utf8');
    for (const [field, value] of Object.entries({
      run_id: 'S-CC-06', method: 'rosetta', runner: 'claude-code',
      model: 'claude-sonnet-5-5', start_tag: 'rosetta-v1', setup_mark: 'official',
    })) report = report.replace(new RegExp('^' + field + ':.*$', 'm'), field + ': ' + value);
    writeFileSync(join(prepared, 'report.md'), report);
    writeFileSync(join(prepared, 'isolation.txt'), output);
    fillPreflight(join(prepared, 'report.md'), {
      isolationText: output, pass: !problems.length, problems, healthOk: true,
      modelEffortOk: preflightModelEffortOk(CLAUDE_CONFIG_DIR), fullAccessOk: preflightFullAccessOk(CASE_DIR),
      sandboxOff: preflightSandboxOff(CLAUDE_CONFIG_DIR),
    });
    assertOutputTarget(RUN);
    for (const scaffold of nativeScaffolds(RUN)) mkdirSync(join(prepared, scaffold), { recursive: true });
    if (existsSync(RUN)) renameSync(RUN, previous);
    try {
      renameSync(prepared, RUN);
      writeFileSync(join(ctrlDir, 'saleor-trial.json'), JSON.stringify(paths), { flag: 'wx' });
      published = true;
    } catch (error) {
      if (!existsSync(prepared)) renameSync(RUN, prepared);
      if (existsSync(previous)) renameSync(previous, RUN);
      throw error;
    }
  } finally {
    // Keep the previous report available for recovery if the filesystem rejected rollback.
    if (published || !existsSync(previous)) rmSync(work, { recursive: true, force: true });
  }
}

async function main() {
  if (process.argv.includes('--plan')) {
    console.log(JSON.stringify({ run_id: currentTask().runId, model: 'claude-sonnet-5-5', start_tag: 'rosetta-v1',
      plugin: PLUGIN_DIR, t0: joinLines(currentTask().agentPrompt) }, null, 2));
    return;
  }
  const workspace = process.env.CURIOCITY_WORKSPACE;
  const ctrlDir = process.env.CURIOCITY_CTRL_DIR;
  if (!workspace || !ctrlDir) throw new Error('run setup as the Curiocity case hook');
  const run = process.env.BENCH_RUN_DIR || (process.env.CURIOCITY_TRIAL_DIR && join(process.env.CURIOCITY_TRIAL_DIR, 'saleor'));
  if (!run) throw new Error('Missing Curiocity trial output directory');
  const paths = makeTrialPaths(ctrlDir, workspace, run);
  const started = join(ctrlDir, 'saleor-services.json');
  if (process.argv.includes('--stop')) {
    // A failed setup before ownership was acquired must never touch a different trial.
    try {
      if (existsSync(started)) {
        const owner = JSON.parse(readFileSync(started, 'utf8'));
        if (owner.workspace !== paths.BENCH_DIR || owner.project !== paths.BENCH_PROJECT) throw new Error('Saleor service ownership mismatch');
        stopServices(paths);
        rmSync(started);
      }
    } finally { releaseRun(paths.RUN, ctrlDir); }
    return;
  }
  // Local runs use the Claude CLI login. Hosted runs set CURIOCITY_CLAUDE_BASE_URL and authenticate with a gateway key.
  if (process.env.CURIOCITY_CLAUDE_BASE_URL) {
    if (!process.env.ANTHROPIC_API_KEY && !process.env.CURIOCITY_CLAUDE_AUTH_TOKEN) {
      throw new Error('CURIOCITY_CLAUDE_BASE_URL is set but neither ANTHROPIC_API_KEY nor CURIOCITY_CLAUDE_AUTH_TOKEN is');
    }
  } else if (process.env.ANTHROPIC_API_KEY) {
    throw new Error('S-CC-06 requires a Claude CLI login; unset ANTHROPIC_API_KEY, or set CURIOCITY_CLAUDE_BASE_URL to use a gateway key');
  }
  if (!process.version.startsWith('v24.')) throw new Error('use Node 24 for S-CC-06');
  const inside = relative(paths.BENCH_DIR, paths.RUN);
  if (!inside || (inside !== '..' && !inside.startsWith('..' + sep))) throw new Error('the report directory must be outside the agent workspace');
  assertOutputTarget(paths.RUN);
  verifyBaseline(workspace);
  if (!existsSync(join(REPO, 'test-library/saleor-seed.dump'))) throw new Error('missing shared Saleor database seed');
  if (readEffortLevel(paths.CLAUDE_CONFIG_DIR) !== REQUIRED_EFFORT) throw new Error('the benchmark Claude profile must use medium effort');
  acquireRun(paths.RUN, ctrlDir);
  await checkPorts();
  writeFileSync(started, JSON.stringify({ project: paths.BENCH_PROJECT, workspace: paths.BENCH_DIR }));
  await prepareServices(paths);
  const { output, issues } = isolate(paths);
  initializeReport(paths, ctrlDir, output, issues);
  if (issues.length) throw new Error('isolation check failed:\n' + issues.join('\n'));
  trustWorkspace(paths);
  verifyBaseline(workspace);
  console.log(`S-CC-06 workspace ready at ${workspace}; report at ${paths.RUN}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
