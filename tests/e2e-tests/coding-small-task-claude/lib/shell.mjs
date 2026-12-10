// Inputs shared by the Saleor setup hook, completion checkpoint and report writers.
import { spawnSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { CASE_DIR, SB, PLUGIN_DIR } from './bench-source.mjs';

export const REPOS = ['saleor', 'saleor-dashboard', 'react-storefront'];
const ENV_DIR = join(homedir(), 'saleor-benchmark/envs/rosetta');

export function pinnedClaudeBinDir() {
  return join(ENV_DIR, 'cli/node_modules/.bin');
}

export function makeTrialPaths(ctrlDir, workspace, runDir) {
  return {
    SB, B: join(SB, 'scripts/bench.sh'), BENCH_DIR: realpathSync(workspace),
    BENCH_PROJECT: `saleor-${basename(ctrlDir).toLowerCase().replace(/[^a-z0-9-]/g, '-')}`,
    ENV_DIR, CLAUDE_CONFIG_DIR: join(ENV_DIR, 'claude'), PLUGIN_DIR, RUN: resolve(runDir),
  };
}

// The setup hook writes this only after initializing the current trial's report.
export function trialPaths(ctrlDir) {
  if (!ctrlDir || !isAbsolute(ctrlDir)) throw new Error('an absolute Curiocity control directory is required');
  const paths = JSON.parse(readFileSync(join(ctrlDir, 'saleor-trial.json'), 'utf8'));
  if (!paths.RUN || !isAbsolute(paths.RUN) || !paths.BENCH_DIR || !isAbsolute(paths.BENCH_DIR)) {
    throw new Error('invalid Saleor trial paths');
  }
  return paths;
}

export function baseEnv(paths) {
  const env = {
    ...process.env,
    PATH: [pinnedClaudeBinDir(), dirname(process.execPath), process.env.PATH].filter(Boolean).join(':'),
    ...(paths && { BENCH_DIR: paths.BENCH_DIR, BENCH_PROJECT: paths.BENCH_PROJECT, BENCH_COMPOSE_OVERRIDE: join(CASE_DIR, 'compose.yaml') }),
  };
  delete env.CLAUDE_CONFIG_DIR;
  return env;
}

/** Execute a trusted method block with caller-supplied paths. */
/** Run a bash script file from this case's scripts/ folder. */
export function runScript(name, env, { cwd, check = true, capture = false } = {}) {
  const path = join(CASE_DIR, 'scripts', name);
  const result = spawnSync('bash', [path], {
    cwd, env, encoding: 'utf8', stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
  });
  if (check && result.status !== 0) throw new Error(`${name} failed (exit ${result.status})`);
  return result;
}

export function bash(script, env, { cwd, check = true, capture = false } = {}) {
  const result = spawnSync('bash', ['-c', script], {
    cwd, env, encoding: 'utf8', stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
  });
  if (check && result.status !== 0) throw new Error(`shell step failed (exit ${result.status}): ${script.split('\n')[0]}`);
  return result;
}
