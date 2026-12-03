// Run the method's shell blocks with nvm and read the benchmark paths set by step 1.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const REPOS = ['saleor', 'saleor-dashboard', 'react-storefront'];
const NVM = 'if [[ "$(node -v 2>/dev/null)" != v24.* && -s "$HOME/.nvm/nvm.sh" ]]; then source "$HOME/.nvm/nvm.sh" >/dev/null && nvm use 24 >/dev/null; fi; export PATH="$HOME/saleor-benchmark/envs/rosetta/cli/node_modules/.bin:$PATH"; ';

// R1: the method file's step 1 pins `ENV_DIR="$HOME/saleor-benchmark/envs/rosetta"`, and
// curiocity.json's `claude-code` profile launches the agent from
// `~/saleor-benchmark/envs/rosetta/cli/node_modules/.bin/claude`. The method's own shell
// steps (step 3's `claude --version`/`plugin list`/`mcp list`, step 4's start) must see that
// SAME binary first on PATH, not whatever `claude` happens to resolve to on the interactive
// PATH (e.g. `~/.local/bin/claude`, a different version). ENV_DIR is a fixed path (not yet a
// variable at this point in the Node port), so it is reproduced here rather than threaded in.
export function pinnedClaudeBinDir() {
  return join(homedir(), 'saleor-benchmark', 'envs', 'rosetta', 'cli', 'node_modules', '.bin');
}

/** Use the pinned Claude binary and nvm's Node 24 for shell steps. Helpers use the operator's login. */
export function baseEnv() {
  const r = spawnSync('bash', ['-c', NVM + 'printf %s "$PATH"'], { encoding: 'utf8' });
  const path = (r.stdout || '').trim() || process.env.PATH;
  const binDir = pinnedClaudeBinDir();
  const fullPath = existsSync(binDir) ? `${binDir}:${path}` : path;
  const env = { ...process.env, PATH: fullPath };
  delete env.CLAUDE_CONFIG_DIR;
  return env;
}

export class ShellStepError extends Error {}

/** Run a method block in Bash with nvm loaded. Throw on failure unless check is false. */
export function bash(script, env, { cwd, check = true, capture = false } = {}) {
  const r = spawnSync('bash', ['-c', NVM + script], {
    cwd,
    env,
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
  });
  if (check && r.status !== 0) {
    const firstLine = script.split('\n')[0].slice(0, 80);
    throw new ShellStepError(`shell step failed (exit ${r.status}): ${firstLine}`);
  }
  return r;
}

/** Splits the method file's step 2 (BENCHMARKS.md / methods/rosetta-flow.md) into the part that
 *  PREPARES the stack and the part that REPLACES the run folder.
 *
 *  Step 2 reads `$B from-zips && $B setup && $B start && sleep 60 && $B health`, and on the
 *  NEXT line `rm -rf "$RUN" && mkdir ...`. In a plain shell a failure in the chain does not stop
 *  that next line, so a failed `from-zips`/`setup`/`start` still wiped the previous run folder
 *  and the later, independent `health` poll could still pass on an already running stack.
 *  The caller runs `prep` with its exit code checked, waits `sleepSec`, polls health, and only
 *  then runs `rest` (the folder replacement and the `sed` edits), also exit-checked.
 *
 *  Fails closed: if step 2 no longer has exactly this shape it throws, so an edited method file
 *  can never silently bring the old "wipe even on failure" behaviour back. */
export function splitSetupStep(step2) {
  const lines = String(step2).replace(/\s+$/, '').split('\n');
  const idx = lines.findIndex((l) => /^\$B from-zips && \$B setup && \$B start && sleep \d+ && \$B health(\s|$)/.test(l));
  if (idx === -1) {
    throw new Error(
      'step 2 of the method file no longer has the expected "$B from-zips && $B setup && $B start && sleep N && $B health" line; ' +
        'update lib/shell.mjs splitSetupStep() together with the method file',
    );
  }
  const sleepSec = Number(/sleep (\d+)/.exec(lines[idx])[1]);
  // The documented manual command uses nvm and BSD sed. CI already selects Node 24
  // and uses GNU sed, so retain the method's work while adapting those commands.
  const prefix = lines.slice(0, idx).map((line) =>
    line.replace(/^nvm use 24\s*&&\s*$/, '[[ "$(node -v)" == v24.* ]] &&'));
  const prep = [...prefix, '$B from-zips && $B setup && $B start'].join('\n');
  const rest = lines.slice(idx + 1).join('\n').replace(/^sed -i '' /m,
    process.platform === 'linux' ? 'sed -i ' : "sed -i '' ");
  if (!/rm -rf "\$RUN"/.test(rest)) throw new Error('step 2 of the method file has no `rm -rf "$RUN"` line after the stack chain; update splitSetupStep()');
  return { prep, sleepSec, rest };
}

/** Read the six benchmark paths exported by step 1. */
export function methodVars(step1, env, cwd) {
  const script = step1 + '\nprintf "%s\\n" "$SB" "$BENCH_DIR" "$ENV_DIR" "$CLAUDE_CONFIG_DIR" "$B" "$RUN"';
  const r = bash(script, env, { cwd, capture: true });
  const keys = ['SB', 'BENCH_DIR', 'ENV_DIR', 'CLAUDE_CONFIG_DIR', 'B', 'RUN'];
  const lines = (r.stdout || '').trim().split('\n');
  const vals = lines.slice(-6);
  const out = Object.fromEntries(keys.map((k, i) => [k, vals[i] || '']));
  if (keys.some((k) => !out[k])) throw new Error(`step 1 did not set every variable: ${JSON.stringify(out)}`);
  return out;
}
