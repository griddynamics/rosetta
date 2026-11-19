// Shell helpers shared by setup.mjs and (indirectly) the controller/evaluators: run a bash
// script the same way bench-run.py does (`bash -c NVM + script`, NVM sourced first so `claude`/
// `node` resolve the same as an interactive terminal), and read the method-file step 1
// variables out of the environment it sets. Faithful port of bench-run.py's `base_env`,
// `bash` and `method_vars`. No dependencies (D6).
import { spawnSync } from 'node:child_process';

export const REPOS = ['saleor', 'saleor-dashboard', 'react-storefront'];
const NVM = 'source "$HOME/.nvm/nvm.sh" >/dev/null 2>&1; nvm use 24 >/dev/null 2>&1; ';

/** bench-run.py's `base_env`: PATH with nvm's node 24 on it; CLAUDE_CONFIG_DIR unset (helpers
 *  use the user's own login; the agent gets the method's dir via its own envSet). */
export function baseEnv() {
  const r = spawnSync('bash', ['-c', NVM + 'printf %s "$PATH"'], { encoding: 'utf8' });
  const path = (r.stdout || '').trim() || process.env.PATH;
  const env = { ...process.env, PATH: path };
  delete env.CLAUDE_CONFIG_DIR;
  return env;
}

export class ShellStepError extends Error {}

/** Run a shell script (method-file block) the way bench-run.py's `bash()` does: cwd = the
 *  rosetta checkout, nvm sourced first. Throws ShellStepError on a non-zero exit unless
 *  `check:false`. */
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

/** Port of bench-run.py's `method_vars`: run step 1, then print the six variables it sets. */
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
