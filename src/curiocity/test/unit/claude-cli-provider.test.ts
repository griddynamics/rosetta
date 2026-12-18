import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ClaudeCliClient, claudeCliArgs, claudeCliEnv } from '../../src/llm/claude-cli';
import { buildRouter } from '../../src/curion/router-factory';
import type { TrialSpec } from '../../src/shared/ipc';
import { CostMeter } from '../../src/llm/cost-meter';
import { MeteredRouter, RealModelRouter } from '../../src/llm/router';
import { costRollup } from '../../src/stats/cost-rollup';
import { DEFAULT_GATE } from '../../src/config/defaults';
import { trialResultSchema } from '../../src/results/schema';
import { makeUsage } from '../../src/shared/trajectory';

const scratch: string[] = [];
const FAKE = join(__dirname, '..', 'fixtures', 'fake-claude-cli.mjs');

interface Logged {
  args: string[];
  pid: number;
  cwd: string;
  cwdEntries: string[];
  env: Record<string, string>;
  stdin: string;
}

function client(mode: string, extraEnv: Record<string, string> = {}, timeoutMs?: number) {
  const dir = mkdtempSync(join(tmpdir(), 'fake-claude-log-'));
  scratch.push(dir);
  const log = join(dir, 'calls.jsonl');
  const env = { PATH: process.env.PATH, FAKE_CLAUDE_MODE: mode, FAKE_CLAUDE_LOG: log, ...extraEnv };
  const c = new ClaudeCliClient({ bin: FAKE, env, ...(timeoutMs !== undefined ? { timeoutMs } : {}) });
  const calls = (): Logged[] =>
    existsSync(log)
      ? readFileSync(log, 'utf8')
          .split('\n')
          .filter((l) => l.trim() !== '')
          .map((l) => JSON.parse(l) as Logged)
      : [];
  return { c, calls };
}

const KIND = z.object({ kind: z.enum(['done', 'question']) });

afterEach(() => {
  vi.unstubAllEnvs();
  for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('claude-cli provider: one isolated `claude -p` per call', () => {
  it('argv: isolation flags, model, JSON output, system prompt, schema; `--tools ""` last', () => {
    const args = claudeCliArgs({ modelId: 'm1', system: 'SYS', prompt: 'p', jsonSchema: { type: 'object' } });
    expect(args.slice(0, 5)).toEqual(['-p', '--setting-sources', '', '--strict-mcp-config', '--disable-slash-commands']);
    expect(args).toContain('--no-session-persistence');
    expect(args.slice(args.indexOf('--model'), args.indexOf('--model') + 2)).toEqual(['--model', 'm1']);
    expect(args.slice(args.indexOf('--output-format'), args.indexOf('--output-format') + 2)).toEqual(['--output-format', 'json']);
    expect(args.slice(args.indexOf('--system-prompt'), args.indexOf('--system-prompt') + 2)).toEqual(['--system-prompt', 'SYS']);
    expect(JSON.parse(args[args.indexOf('--json-schema') + 1]!)).toEqual({ type: 'object' });
    expect(args.slice(-2)).toEqual(['--tools', '']);
    const plain = claudeCliArgs({ modelId: 'm1', prompt: 'p' });
    expect(plain).not.toContain('--system-prompt');
    expect(plain).not.toContain('--json-schema');
  });

  it('env drops API credentials, CLAUDE_CONFIG_DIR, CLAUDECODE and CLAUDE_CODE*; keeps the rest', () => {
    const env = claudeCliEnv({
      PATH: '/bin',
      HOME: '/h',
      ANTHROPIC_API_KEY: 'sk-test',
      ANTHROPIC_AUTH_TOKEN: 'tok-test',
      CLAUDE_CONFIG_DIR: '/cfg',
      CLAUDECODE: '1',
      CLAUDE_CODE_ENTRYPOINT: 'cli',
      ANTHROPIC_MODEL: 'x',
    });
    expect(env).toEqual({ PATH: '/bin', HOME: '/h', ANTHROPIC_MODEL: 'x' });
  });

  it('passes the subscription token only with the hosted opt-in', () => {
    const base = { CLAUDE_CODE_OAUTH_TOKEN: 'fixture-token', CLAUDE_CODE_SESSION_ID: 'nested' };
    expect(claudeCliEnv(base)).toEqual({});
    expect(claudeCliEnv({ ...base, CURIOCITY_CLAUDE_CI_OAUTH: '1' })).toEqual({
      CURIOCITY_CLAUDE_CI_OAUTH: '1', CLAUDE_CODE_OAUTH_TOKEN: 'fixture-token',
    });
  });

  it('text call: prompt on stdin, empty temp cwd removed after, usage of the requested model, runner cost and version', async () => {
    const { c, calls } = client('ok', { CLAUDE_CONFIG_DIR: '/agent/cfg', CLAUDE_CODE_X: '1', ANTHROPIC_API_KEY: 'sk-test' });
    const r = await c.call({ modelId: 'claude-opus-5-5', system: 'S', prompt: 'hello' });
    expect(r.text).toBe('pong');
    expect(r.usage).toMatchObject({ input: 3, output: 40, cacheRead: 100, cacheWrite: 900 });
    expect(r.costUsd).toBeCloseTo(0.021, 6);
    expect(r.runnerVersion).toBe('9.9.9 (Claude Code)');
    const [call] = calls();
    expect(call!.stdin).toBe('hello');
    expect(call!.cwdEntries).toEqual([]);
    expect(existsSync(call!.cwd)).toBe(false);
    expect(call!.env.CLAUDE_CONFIG_DIR).toBeUndefined();
    expect(call!.env.CLAUDE_CODE_X).toBeUndefined();
    expect(call!.env.ANTHROPIC_API_KEY).toBeUndefined();
  });

  it('falls back to the top-level usage when modelUsage has no entry for the model', async () => {
    const { c } = client('toplevel-usage');
    const r = await c.call({ modelId: 'claude-opus-5-5', prompt: 'x' });
    expect(r.usage).toMatchObject({ input: 7, output: 8, cacheRead: 9, cacheWrite: 10 });
  });

  it('keeps unavailable dollar costs unknown, including partially metered roles', async () => {
    const { c } = client('missing-cost');
    const r = await c.call({ modelId: 'm', prompt: 'x' });
    expect(r.costUsd).toBeUndefined();
    const meter = new CostMeter();
    meter.record('fast', 'claude-cli/m', r.usage, 0, { costUsd: 0.1 });
    meter.record('fast', 'claude-cli/m', r.usage, 0, r);
    expect(meter.runnerCostByRole()).toEqual({});
  });

  it('object call: zod schema → --json-schema; structured_output validated', async () => {
    const { c, calls } = client('object');
    const r = await c.callObject({ modelId: 'claude-opus-5-5', prompt: 'x' }, KIND);
    expect(r.object).toEqual({ kind: 'done' });
    const args = calls()[0]!.args;
    expect(JSON.parse(args[args.indexOf('--json-schema') + 1]!)).toMatchObject({
      type: 'object',
      properties: { kind: { enum: ['done', 'question'] } },
    });
  });

  it.each([
    ['is-error', /call failed .*Credit balance/],
    ['not-json', /no JSON output/],
    ['missing-text', /missing result text/],
  ])('mode %s → a clear error', async (mode, re) => {
    const { c } = client(mode);
    await expect(c.call({ modelId: 'm', prompt: 'x' })).rejects.toThrow(re);
  });

  it('structured output that fails the schema → error', async () => {
    const { c } = client('bad-object');
    await expect(c.callObject({ modelId: 'm', prompt: 'x' }, KIND)).rejects.toThrow(/does not match the schema/);
  });

  it('aborts an in-flight CLI helper and releases its temporary working directory', async () => {
    const { c, calls } = client('hang');
    const signal = new AbortController();
    const pending = c.call({ modelId: 'm', prompt: 'x', abortSignal: signal.signal });
    await vi.waitFor(() => expect(calls()).toHaveLength(1));
    const [call] = calls();
    signal.abort(new Error('trial deadline'));
    await expect(pending).rejects.toThrow('trial deadline');
    expect(existsSync(call!.cwd)).toBe(false);
    expect(() => process.kill(call!.pid, 0)).toThrow();
  });

  it('a call over the timeout is killed and fails', async () => {
    const { c } = client('hang', {}, 500);
    await expect(c.call({ modelId: 'm', prompt: 'x' })).rejects.toThrow(/timed out/);
  });
});

describe('claude-cli in the model router and the cost block', () => {
  it('needs no API key; metered calls carry runner cost and version per role', async () => {
    const { c } = client('object');
    const models = { fast: 'claude-cli/claude-opus-5-5', workhorse: 'claude-cli/claude-opus-5-5' };
    const meter = new CostMeter();
    const router = new MeteredRouter(new RealModelRouter({ models, keys: {}, claudeCli: c }), meter, models);
    const res = await router.generateObject('fast', { prompt: 'x' }, KIND);
    expect(res.object).toEqual({ kind: 'done' });
    expect(res.model).toBe('claude-cli/claude-opus-5-5');
    expect(meter.runnerCostByRole()).toEqual({ fast: 0.021 });
    expect(meter.runnerVersions()).toEqual({ 'claude-cli/claude-opus-5-5': '9.9.9 (Claude Code)' });
    expect(meter.byRole().fast).toMatchObject({ input: 3, output: 40 });
  });

  it('routes native trial model refs through the CLI on PATH with no API keys', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'curiocity-provider-path-'));
    scratch.push(dir);
    symlinkSync(FAKE, join(dir, 'claude'));
    symlinkSync(process.execPath, join(dir, 'node'));
    vi.stubEnv('PATH', dir);
    vi.stubEnv('FAKE_CLAUDE_LOG', '');
    vi.stubEnv('FAKE_CLAUDE_MODE', 'object');
    const models = { fast: 'claude-cli/fast', workhorse: 'claude-cli/workhorse' };
    const meter = new CostMeter();
    const router = buildRouter({ models, keys: {} } as TrialSpec, meter);
    expect((await router.generateObject('fast', { prompt: 'Classify' }, KIND)).object.kind).toBe('done');
    // Both calls reuse the same client and its isolated launch environment.
    expect((await router.generateText('workhorse', { prompt: 'Answer' })).text).toBeTruthy();
    expect(meter.runnerCostByRole()).toEqual({ fast: 0.021, workhorse: 0.021 });
  });

  it('cost-rollup uses the runner cost for that role (cost source "runner")', () => {
    const t = trialResultSchema.parse({
      schemaVersion: 2,
      agent: 'a',
      case: 'c',
      repeat: 1,
      status: 'passed',
      cost: {
        workhorse: makeUsage({ input: 3, output: 40 }),
        models: { workhorse: 'claude-cli/claude-opus-5-5' },
        roleCostUsd: { workhorse: 0.5 },
        runnerVersions: { 'claude-cli/claude-opus-5-5': '9.9.9 (Claude Code)' },
      },
    });
    const block = costRollup.compute([t], { gate: DEFAULT_GATE }) as Record<string, unknown>;
    const items = block.items as Array<{ source: string; usd?: number; unpriced: boolean; costSource?: string }>;
    expect(items.find((i) => i.source === 'workhorse')).toMatchObject({ usd: 0.5, unpriced: false, costSource: 'runner' });
    expect(block.usd).toBeCloseTo(0.5, 6);
    expect(block.unpricedModels).toEqual([]);

    // A historical trial can lack the runner USD field. Price just its usage.
    const model = 'claude-cli/claude-opus-5-5';
    const old = trialResultSchema.parse({
      ...t, repeat: 2, cost: { workhorse: makeUsage({ input: 1_000_000 }), models: { workhorse: model } },
    });
    const combined = costRollup.compute([t, old], {
      gate: DEFAULT_GATE, pricing: { [model]: { inputPer1M: 2, outputPer1M: 3 } },
    });
    expect(combined.usd).toBe(2.5);
    expect(combined.byModel).toMatchObject({ [model]: { usd: 2.5 } });
  });
});
