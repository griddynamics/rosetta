// Isolated Claude sessions for S-CC-06 helper calls.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const HELPER_MODEL = 'claude-opus-5-5';
/** OpenRouter (Bearer-token gateway) knows models by slug, not by Anthropic API id. */
export const OPENROUTER_HELPER_MODEL = 'anthropic/claude-opus-5.5';
export function helperModel(env) {
  return env?.CURIOCITY_CLAUDE_AUTH_TOKEN ? OPENROUTER_HELPER_MODEL : HELPER_MODEL;
}
/** Use the operator's login and clear the agent session's Claude environment.
 *  With CURIOCITY_CLAUDE_BASE_URL set (hosted runs through a gateway) the helper keeps
 *  ANTHROPIC_API_KEY and calls the gateway instead of using a CLI login. */
export function helperEnv(baseEnv) {
  const env = { ...baseEnv };
  delete env.CLAUDE_CONFIG_DIR;
  delete env.CLAUDECODE;
  delete env.ANTHROPIC_AUTH_TOKEN;
  if (env.CURIOCITY_CLAUDE_BASE_URL) {
    env.ANTHROPIC_BASE_URL = env.CURIOCITY_CLAUDE_BASE_URL;
    // Bearer-token gateway (OpenRouter): the token replaces the API key.
    if (env.CURIOCITY_CLAUDE_AUTH_TOKEN) {
      env.ANTHROPIC_AUTH_TOKEN = env.CURIOCITY_CLAUDE_AUTH_TOKEN;
      env.ANTHROPIC_API_KEY = '';
    }
  } else {
    // S6 fix round item 4: same isolation rule as the engine's `claude-cli` provider
    // (architecture.md §12) — an API key in the helper's env would switch it to API billing
    // instead of the operator's own CLI login.
    delete env.ANTHROPIC_API_KEY;
  }
  for (const k of Object.keys(env)) {
    if (k === 'CLAUDE_CODE_OAUTH_TOKEN' && env.CURIOCITY_CLAUDE_CI_OAUTH === '1') continue;
    if (k.startsWith('CLAUDE_CODE')) delete env[k];
  }
  return env;
}

export class HelperError extends Error {}

/** One `claude -p --json-schema` call with a clean config, in a throwaway empty cwd — like
 *  `Helpers.ask`. Returns `{ structuredOutput, costUsd, version }`. */
export function ask(promptText, payload, schema, env, { effort = 'medium', tools = '', allowedTools, addDirs = [] } = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'bench-helper-'));
  const args = [
    '-p',
    '--setting-sources',
    '',
    '--strict-mcp-config',
    '--disable-slash-commands',
    '--no-session-persistence',
    '--model',
    helperModel(env),
    '--effort',
    effort,
    '--output-format',
    'json',
    '--json-schema',
    JSON.stringify(schema),
    '--tools',
    tools,
  ];
  if (allowedTools) args.push('--allowedTools', allowedTools);
  for (const d of addDirs) args.push('--add-dir', String(d));
  const input = `${promptText.trim()}\n\n${payload}`;
  let r;
  try {
    r = spawnSync('claude', args, { cwd, env, input, encoding: 'utf8', timeout: 3600_000, maxBuffer: 64 * 1024 * 1024 });
  } finally {
    rmSync(cwd, { force: true, recursive: true });
  }
  let out;
  try {
    out = JSON.parse(r.stdout || '');
  } catch {
    throw new HelperError(`structured helper failed: ${(r.stderr || '').slice(0, 300)}`);
  }
  if (r.status !== 0 || out.is_error || typeof out.structured_output !== 'object' || out.structured_output === null) {
    throw new HelperError(`helper gave no structured output: ${String(out.result || '').slice(0, 300)}`);
  }
  return { structuredOutput: out.structured_output, costUsd: Number(out.total_cost_usd) || 0, raw: out };
}

/** One full-tools helper session (no permission prompts) — like `Helpers.session`, used for
 *  the operator check and the after-run checks. Returns `{ result, structuredOutput, raw, costUsd }` (structured output is optional). */
export function session(promptText, extraArgs, addDirs, env, { effort = 'high', timeoutMs = 4 * 3600_000, schema } = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'bench-helper-'));
  const args = [
    '-p',
    '--setting-sources',
    '',
    '--disable-slash-commands',
    '--no-session-persistence',
    '--dangerously-skip-permissions',
    '--model',
    helperModel(env),
    '--effort',
    effort,
    '--output-format',
    'json',
    ...extraArgs,
  ];
  if (schema) args.push('--json-schema', JSON.stringify(schema));
  for (const d of addDirs) args.push('--add-dir', String(d));
  let r;
  try {
    r = spawnSync('claude', args, { cwd, env, input: promptText, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024 });
  } finally {
    rmSync(cwd, { force: true, recursive: true });
  }
  let out;
  try {
    out = JSON.parse(r.stdout || '');
  } catch {
    throw new HelperError(`helper session failed: ${(r.stderr || '').slice(0, 300)}`);
  }
  const result = String(out?.result || '');
  if (r.status !== 0 || out?.is_error || (!result.trim() && !(schema && out?.structured_output))) {
    const reason = result || out?.subtype || r.error?.message || r.stderr || 'empty result';
    throw new HelperError(`helper session failed: ${String(reason).slice(0, 300)}`);
  }
  return {
    result,
    structuredOutput: out?.structured_output,
    raw: out,
    costUsd: Number(out.total_cost_usd) || 0,
  };
}

export const GRADE_SCHEMA = {
  type: 'object',
  required: ['rows'],
  properties: {
    rows: {
      type: 'array',
      items: {
        type: 'object',
        required: ['row', 'mark', 'matches', 'evidence'],
        properties: {
          row: { type: 'integer' },
          mark: { type: 'string', enum: ['asked', 'covered', 'missed'] },
          matches: { type: 'string', enum: ['yes', 'partly', 'no'] },
          evidence: { type: 'string' },
        },
      },
    },
  },
};

export const CONTINUE = 'No HITL, fully autonomous. Continue.';
