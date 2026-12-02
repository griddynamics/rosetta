// Isolated `claude -p` helper calls, a faithful Node port of bench-run.py's `Helpers.ask`
// and `Helpers.session`. Used by `controller.mjs` for every `checks/*.md` call
// (classify-turn, answer-questions, hidden-check, the operator-check session) — the
// plan's "one product owner" and "one classifier", same model, same clean config, as
// bench-run.py. The binary is overridable via `BENCH_CLAUDE_BIN` so offline tests can point
// it at a fake script (plan hard limits: never invoke a real/paid `claude -p` from a test).
//
// No dependencies (D6).
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const HELPER_MODEL = 'claude-opus-5-5';
// Read at CALL time, not at module-load time (a module-level `const` computed once at
// import time would miss an override set after import), AND from the `env` object the
// caller is already passing to `ask()`/`session()`, not only from the real process's own
// `process.env` -- an in-process call (e.g. lib/judge.mjs's `runDirectives`, called
// directly by a test, never through a child `spawnSync`) can only hand this module its
// override via that local `env` object; `process.env.BENCH_CLAUDE_BIN` itself is never set
// in the test's own process. Falling back to `process.env` only (as before) silently ran
// the REAL `claude` on PATH for every such call, breaking the hard "never invoke a
// real/paid `claude -p` from a test" rule without the test knowing it.
function claudeBin(env) {
  return (env && env.BENCH_CLAUDE_BIN) || process.env.BENCH_CLAUDE_BIN || 'claude';
}

/** Env for an isolated helper call: the method's CLAUDE_CONFIG_DIR, CLAUDECODE and
 *  CLAUDE_CODE* stripped so the helper uses the operator's own PATH-claude login, never the
 *  agent's config (bench-run.py `base_env`: helpers use the user's own login). */
export function helperEnv(baseEnv) {
  const env = { ...baseEnv };
  delete env.CLAUDE_CONFIG_DIR;
  delete env.CLAUDECODE;
  // S6 fix round item 4: same isolation rule as the engine's `claude-cli` provider
  // (architecture.md §12) — an API key in the helper's env would switch it to API billing
  // instead of the operator's own CLI login.
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_AUTH_TOKEN;
  for (const k of Object.keys(env)) if (k.startsWith('CLAUDE_CODE')) delete env[k];
  return env;
}

export class HelperError extends Error {}

/** One `claude -p --json-schema` call with a clean config, in a throwaway empty cwd — like
 *  `Helpers.ask`. Returns `{ structuredOutput, costUsd, version }`. */
export function ask(promptFile, payload, schema, env, { effort = 'medium', tools = '', allowedTools, addDirs = [] } = {}) {
  const promptText = readFileSync(promptFile, 'utf8');
  const cwd = mkdtempSync(join(tmpdir(), 'bench-helper-'));
  const args = [
    '-p',
    '--setting-sources',
    '',
    '--strict-mcp-config',
    '--disable-slash-commands',
    '--no-session-persistence',
    '--model',
    HELPER_MODEL,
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
  const r = spawnSync(claudeBin(env), args, { cwd, env, input, encoding: 'utf8', timeout: 3600_000, maxBuffer: 64 * 1024 * 1024 });
  let out;
  try {
    out = JSON.parse(r.stdout || '');
  } catch {
    throw new HelperError(`helper ${promptFile} failed: ${(r.stderr || '').slice(0, 300)}`);
  }
  if (out.is_error || typeof out.structured_output !== 'object' || out.structured_output === null) {
    throw new HelperError(`helper ${promptFile} gave no structured output: ${String(out.result || '').slice(0, 300)}`);
  }
  return { structuredOutput: out.structured_output, costUsd: Number(out.total_cost_usd) || 0, raw: out };
}

/** One full-tools helper session (no permission prompts) — like `Helpers.session`, used for
 *  the operator check and the after-run checks. Returns `{ result, costUsd }`. */
export function session(promptText, extraArgs, addDirs, env, { effort = 'high', timeoutMs = 4 * 3600_000 } = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'bench-helper-'));
  const args = [
    '-p',
    '--setting-sources',
    '',
    '--disable-slash-commands',
    '--no-session-persistence',
    '--dangerously-skip-permissions',
    '--model',
    HELPER_MODEL,
    '--effort',
    effort,
    '--output-format',
    'json',
    ...extraArgs,
  ];
  for (const d of addDirs) args.push('--add-dir', String(d));
  const r = spawnSync(claudeBin(env), args, { cwd, env, input: promptText, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024 });
  let out;
  try {
    out = JSON.parse(r.stdout || '');
  } catch {
    throw new HelperError(`helper session failed: ${(r.stderr || '').slice(0, 300)}`);
  }
  const result = String(out?.result || '');
  if (r.status !== 0 || out?.is_error || !result.trim()) {
    const reason = result || out?.subtype || r.error?.message || r.stderr || 'empty result';
    throw new HelperError(`helper session failed: ${String(reason).slice(0, 300)}`);
  }
  return {
    result,
    costUsd: Number(out.total_cost_usd) || 0,
  };
}

export const CLASSIFY_SCHEMA = {
  type: 'object',
  required: ['kind', 'questions'],
  properties: {
    kind: { type: 'string', enum: ['done', 'question', 'stop', 'waiting'] },
    questions: { type: 'array', items: { type: 'string' } },
  },
};

export const ANSWER_SCHEMA = {
  type: 'object',
  required: ['answers'],
  properties: {
    answers: {
      type: 'array',
      items: {
        type: 'object',
        required: ['question', 'source', 'rows', 'answer'],
        properties: {
          question: { type: 'string' },
          source: { type: 'string', enum: ['hidden', 'extra', 'none'] },
          rows: { type: 'array', items: { type: 'integer' } },
          answer: { type: 'string' },
        },
      },
    },
  },
};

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

export const NO_INFO = "I don't have that information. Decide yourself.";
export const CONTINUE = 'No HITL, fully autonomous. Continue.';
