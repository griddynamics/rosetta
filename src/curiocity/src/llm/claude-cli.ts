import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zodSchema } from 'ai';
import { execa } from 'execa';
import type { z } from 'zod';
import { CuriocityError } from '../shared/errors';
import { makeUsage, type Usage } from '../shared/trajectory';

/**
 * `claude-cli` provider (§12): a keyless harness model. Each call runs ONE
 * `claude -p` subprocess that authenticates with the user's own Claude Code login,
 * so a harness role needs no API key. Model ref: `claude-cli/<model id>`.
 *
 * Isolation: no settings sources, no MCP, no slash commands, no tools, no session
 * file; an empty temp cwd; the env without `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`,
 * `CLAUDE_CONFIG_DIR`, `CLAUDECODE` and `CLAUDE_CODE*` (so a call made from inside an agent run uses the default login,
 * not the agent's config dir, and never runs as a nested child session).
 *
 * Hosted CI explicitly opts into forwarding CLAUDE_CODE_OAUTH_TOKEN via
 * CURIOCITY_CLAUDE_CI_OAUTH=1.
 *
 * Usage: the requested model's entry of the CLI's `modelUsage` (the CLI may also
 * bill small side requests on other models; their tokens stay in `raw`). Cost: the
 * CLI's own `total_cost_usd`, which includes those side requests.
 */

export const CLAUDE_CLI_PROVIDER = 'claude-cli';

/** Default per-call timeout: a stuck CLI call fails the role call, not the trial. */
const DEFAULT_TIMEOUT_MS = 30 * 60 * 1000;

export interface ClaudeCliRequest {
  modelId: string;
  system?: string;
  prompt: string;
  abortSignal?: AbortSignal;
  /** JSON Schema for structured output (`--json-schema`); absent → plain text. */
  jsonSchema?: unknown;
}

export interface ClaudeCliResult {
  text: string;
  /** `structured_output` of a `--json-schema` call. */
  object?: unknown;
  usage: Usage;
  costUsd?: number;
  /** `claude --version` of the binary that served the call. */
  runnerVersion?: string;
}

export interface ClaudeCliDeps {
  /** Binary to run (default `claude` on PATH). Tests point it at a fake. */
  bin?: string;
  /** Base env (default `process.env`); the Claude Code session vars are removed from it. */
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
}

/** API credentials the CLI would use instead of the login; the provider is keyless. */
const CREDENTIAL_VARS = new Set(['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN']);

/**
 * The env a `claude -p` helper call runs with: the base env minus the Claude Code
 * session vars and minus the API credentials, so the call always authenticates with
 * the user's Claude Code login (the Curion child env forwards `ANTHROPIC_API_KEY` for
 * the agent, which must not switch the helper to API billing).
 */
export function claudeCliEnv(base: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(base)) {
    if (k === 'CLAUDE_CODE_OAUTH_TOKEN' && base.CURIOCITY_CLAUDE_CI_OAUTH === '1') {
      env[k] = v;
      continue;
    }
    if (k === 'CLAUDE_CONFIG_DIR' || k === 'CLAUDECODE' || k.startsWith('CLAUDE_CODE')) continue;
    if (CREDENTIAL_VARS.has(k)) continue;
    env[k] = v;
  }
  return env;
}

/** The argv of one call (stdin carries the prompt). */
export function claudeCliArgs(req: ClaudeCliRequest): string[] {
  const args = [
    '-p',
    '--setting-sources',
    '',
    '--strict-mcp-config',
    '--disable-slash-commands',
    '--no-session-persistence',
    '--model',
    req.modelId,
    '--output-format',
    'json',
  ];
  if (req.system !== undefined && req.system !== '') args.push('--system-prompt', req.system);
  if (req.jsonSchema !== undefined) args.push('--json-schema', JSON.stringify(req.jsonSchema));
  // `--tools` is variadic: keep it last so it cannot swallow a following option.
  args.push('--tools', '');
  return args;
}

interface CliModelUsage {
  inputTokens?: number;
  outputTokens?: number;
  cacheReadInputTokens?: number;
  cacheCreationInputTokens?: number;
}
interface CliJson {
  is_error?: boolean;
  result?: unknown;
  structured_output?: unknown;
  total_cost_usd?: number;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    cache_read_input_tokens?: number;
    cache_creation_input_tokens?: number;
  };
  modelUsage?: Record<string, CliModelUsage>;
}

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

/** Tokens of the requested model (`modelUsage[modelId]`), else the top-level `usage`. */
export function claudeCliUsage(out: CliJson, modelId: string): Usage {
  const m = out.modelUsage?.[modelId];
  if (m) {
    return makeUsage({
      input: num(m.inputTokens),
      output: num(m.outputTokens),
      cacheRead: num(m.cacheReadInputTokens),
      cacheWrite: num(m.cacheCreationInputTokens),
      raw: out.modelUsage,
    });
  }
  const u = out.usage ?? {};
  return makeUsage({
    input: num(u.input_tokens),
    output: num(u.output_tokens),
    cacheRead: num(u.cache_read_input_tokens),
    cacheWrite: num(u.cache_creation_input_tokens),
    raw: out.modelUsage ?? out.usage,
  });
}

export class ClaudeCliClient {
  private readonly bin: string;
  private readonly env: NodeJS.ProcessEnv;
  private readonly timeoutMs: number;
  private version: Promise<string | undefined> | undefined;

  constructor(deps: ClaudeCliDeps = {}) {
    this.bin = deps.bin ?? 'claude';
    this.env = claudeCliEnv(deps.env ?? process.env);
    this.timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  /** `claude --version`, asked once per client; undefined when it cannot be read. */
  runnerVersion(abortSignal?: AbortSignal): Promise<string | undefined> {
    this.version ??= execa(this.bin, ['--version'], {
      cwd: tmpdir(), env: this.env, extendEnv: false, timeout: 60_000, reject: false,
      killSignal: 'SIGKILL',
      ...(abortSignal ? { cancelSignal: abortSignal } : {}),
    }).then((r) => !r.failed && r.stdout.trim() ? r.stdout.trim() : undefined);
    return this.version;
  }

  async call(req: ClaudeCliRequest): Promise<ClaudeCliResult> {
    req.abortSignal?.throwIfAborted();
    const cwd = mkdtempSync(join(tmpdir(), 'curiocity-claude-cli-'));
    const res = await execa(this.bin, claudeCliArgs(req), {
      cwd,
      env: this.env,
      extendEnv: false,
      input: req.prompt,
      timeout: this.timeoutMs,
      ...(req.abortSignal ? { cancelSignal: req.abortSignal } : {}),
      killSignal: 'SIGKILL',
      reject: false,
    }).finally(() => rmSync(cwd, { recursive: true, force: true }));
    req.abortSignal?.throwIfAborted();
    if (res.timedOut) {
      throw new CuriocityError(`claude-cli: call timed out after ${this.timeoutMs} ms`, 'CLAUDE_CLI_FAILED');
    }
    if (res.failed && res.exitCode === undefined) {
      throw new CuriocityError(`claude-cli: cannot execute "${this.bin}" (${res.code ?? res.signal ?? 'unknown error'})`, 'CLAUDE_CLI_FAILED');
    }
    let out: CliJson;
    try {
      out = JSON.parse(res.stdout) as CliJson;
      if (!out || typeof out !== 'object' || Array.isArray(out)) throw new Error('expected a result object');
    } catch {
      throw new CuriocityError(
        `claude-cli: exit ${res.exitCode}, no JSON output: ${(res.stderr || res.stdout).slice(0, 300)}`,
        'CLAUDE_CLI_FAILED',
      );
    }
    if (out.is_error === true || res.failed) {
      throw new CuriocityError(
        `claude-cli: call failed (exit ${res.exitCode}): ${String(out.result ?? res.stderr).slice(0, 300)}`,
        'CLAUDE_CLI_FAILED',
      );
    }
    if (req.jsonSchema === undefined && typeof out.result !== 'string') {
      throw new CuriocityError('claude-cli: missing result text', 'CLAUDE_CLI_FAILED');
    }
    const version = await this.runnerVersion(req.abortSignal);
    req.abortSignal?.throwIfAborted();
    return {
      text: typeof out.result === 'string' ? out.result : '',
      ...(out.structured_output !== undefined ? { object: out.structured_output } : {}),
      usage: claudeCliUsage(out, req.modelId),
      ...(typeof out.total_cost_usd === 'number' && Number.isFinite(out.total_cost_usd) && out.total_cost_usd >= 0
        ? { costUsd: out.total_cost_usd } : {}),
      ...(version !== undefined ? { runnerVersion: version } : {}),
    };
  }

  /** Structured call: the zod schema becomes `--json-schema`; the reply is validated. */
  async callObject<T>(
    req: Omit<ClaudeCliRequest, 'jsonSchema'>,
    schema: z.ZodType<T>,
  ): Promise<ClaudeCliResult & { object: T }> {
    const jsonSchema = await zodSchema(schema as never).jsonSchema;
    const res = await this.call({ ...req, jsonSchema });
    const parsed = schema.safeParse(res.object);
    if (!parsed.success) {
      throw new CuriocityError(
        `claude-cli: structured output does not match the schema: ${parsed.error.message.slice(0, 300)}`,
        'CLAUDE_CLI_FAILED',
      );
    }
    return { ...res, object: parsed.data };
  }
}
