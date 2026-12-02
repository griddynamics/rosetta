import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { runTrial } from '../../src/curion/lifecycle';
import { buildChildEnv } from '../../src/orchestrator/env';
import { FakeModelRouter, type FakeRouterScript } from '../../src/shared/model-router';
import type { TrialSpec } from '../../src/shared/ipc';
import { listTmpAgentDirs, mockSpec, sweepNewTmpAgentDirs, type MockSpecArgs } from './helpers';

/**
 * Case controller (§6) on the mock agent: every final-message Stop and the first
 * freeze window go to an external program; the fast classifier and the free-text
 * workhorse are never called (no router is injected unless a test needs the menu
 * workhorse, so any other LLM call fails the trial).
 */

const tmpBaseline = new Set(listTmpAgentDirs());
afterAll(() => sweepNewTmpAgentDirs(tmpBaseline));

const CTL = join(__dirname, '..', 'fixtures', 'scripted-controller.mjs');
const baseEnv = buildChildEnv();

interface CtlInput {
  event: string;
  turn: number;
  lastMessage: string | null;
  backgroundTasks: unknown[];
  qna: Array<{ type: string; question: string }>;
  usageScreen?: string;
  ctrlDir: string;
  workspacePath: string;
}

async function run(
  responses: unknown[],
  args: MockSpecArgs,
  opts: { router?: FakeRouterScript; spec?: Partial<TrialSpec> } = {},
) {
  const dir = mkdtempSync(join(tmpdir(), 'curio-ctl-'));
  const responsesPath = join(dir, 'responses.json');
  const logPath = join(dir, 'calls.jsonl');
  writeFileSync(responsesPath, JSON.stringify(responses));
  const spec: TrialSpec = {
    ...mockSpec(args),
    controller: { command: process.execPath, args: [CTL, responsesPath, logPath], timeoutSec: 60 },
    ...opts.spec,
  };
  const router = opts.router ? new FakeModelRouter(opts.router) : undefined;
  const { result } = await runTrial(spec, { baseEnv, ...(router ? { router } : {}) });
  const inputs: CtlInput[] = existsSync(logPath)
    ? readFileSync(logPath, 'utf8')
        .trim()
        .split('\n')
        .map((l) => JSON.parse(l) as CtlInput)
    : [];
  return { result, inputs, router };
}

describe('case controller (§6)', () => {
  it('stop → send (hidden check) → stop → end; no fast classifier, no workhorse', async () => {
    const { result, inputs } = await run(
      [
        { action: 'send', text: 'Was each handled?', kind: 'hidden-check', meta: { rows: [1] } },
        { action: 'end', status: 'done' },
      ],
      { scene: 'ctl-hidden-check.json' },
    );
    expect(result.status).toBe('passed');
    expect(result.controller?.calls.map((c) => [c.event, c.action])).toEqual([
      ['stop', 'send'],
      ['stop', 'end'],
    ]);
    expect(result.controller?.status).toBe('done');
    expect(result.qna).toEqual([
      expect.objectContaining({ type: 'harness', kind: 'hidden-check', answer: 'Was each handled?', meta: { rows: [1] } }),
    ]);
    expect(inputs.map((i) => i.lastMessage)).toEqual([
      'All done: the feature is implemented and tests pass.',
      'Row 1 is handled in models.py.',
    ]);
    expect(inputs[0]!.ctrlDir).not.toBe('');
  });

  it('wait: nothing is typed, the turn stays open, the call time is harness time', async () => {
    const { result, inputs } = await run(
      [{ action: 'wait', sleepMs: 600 }, { action: 'end' }],
      { scene: 'ctl-waiting.json', profileOverrides: { freezeMs: 5000 } },
    );
    expect(result.status).toBe('passed');
    expect(result.qna).toEqual([]);
    expect(inputs[0]!.backgroundTasks).toEqual([{ id: 'a1', type: 'subagent', status: 'running' }]);
    const timeline = result.timings!.timeline!;
    expect(timeline).toHaveLength(1);
    const t = timeline[0]!;
    expect(t.harnessPausedMs).toBeGreaterThanOrEqual(550);
    // The whole wait is agent time except the controller call itself (the call time
    // counts as harness time even though the agent kept working during it).
    expect(result.timings!.agentPureMs).toBe(t.stopAt - t.turnStart - t.harnessPausedMs!);
    expect(result.timings!.harnessReactMs).toBeGreaterThanOrEqual(t.harnessPausedMs!);
    expect(result.timings!.agentPureMs).toBeGreaterThanOrEqual(800);
  });

  it('every final-message Stop reaches the controller, in order (two Stops back to back)', async () => {
    const { result, inputs } = await run([{ action: 'wait' }, { action: 'end' }], { scene: 'ctl-two-stops.json' });
    expect(result.status).toBe('passed');
    expect(inputs.map((i) => [i.event, i.lastMessage])).toEqual([
      ['stop', 'First final message.'],
      ['stop', 'Second final message.'],
    ]);
  });

  it('a menu answered by the workhorse shows up in the next controller input', async () => {
    const { result, inputs, router } = await run(
      [{ action: 'end' }],
      { scene: 'ctl-menu.json' },
      { router: { entries: [{ role: 'workhorse', text: 'json' }] } },
    );
    expect(result.status).toBe('passed');
    expect(router!.calls.map((c) => c.role)).toEqual(['workhorse']);
    expect(inputs[0]!.qna).toEqual([expect.objectContaining({ type: 'structured', question: 'Which output format?' })]);
  });

  it('idle → wait → (episode reset) → idle → end; a long call does not end in agent-hung', async () => {
    const { result, inputs } = await run(
      [{ action: 'wait' }, { action: 'wait', sleepMs: 700 }, { action: 'end', status: 'infra-fail' }],
      { scene: 'ctl-idle.json', profileOverrides: { freezeMs: 200 } },
    );
    expect(result.status).toBe('passed');
    expect(inputs.map((i) => i.event)).toEqual(['stop', 'idle', 'idle']);
    expect(inputs[1]!.lastMessage).toBe('Waiting for my background work.');
    expect(result.controller?.status).toBe('infra-fail');
  });

  it('idle with a real "done": the controller moves on (post prompt), not "Continue."', async () => {
    const { result } = await run(
      [{ action: 'wait' }, { action: 'send', text: 'Write the report.', kind: 'post-prompt' }, { action: 'end' }],
      { scene: 'ctl-idle-done.json', profileOverrides: { freezeMs: 200 } },
    );
    expect(result.status).toBe('passed');
    expect(result.controller?.calls.map((c) => [c.event, c.action, c.kind])).toEqual([
      ['stop', 'wait', undefined],
      ['idle', 'send', 'post-prompt'],
      ['stop', 'end', undefined],
    ]);
  });

  it('usage: the engine captures the usage screen and calls again with event "usage"', async () => {
    const { result, inputs } = await run(
      [{ action: 'usage' }, { action: 'send', text: 'Check.', kind: 'hidden-check' }, { action: 'end' }],
      { scene: 'ctl-hidden-check.json' },
    );
    expect(result.status).toBe('passed');
    expect(inputs.map((i) => i.event)).toEqual(['stop', 'usage', 'stop']);
    expect(inputs[1]!.usageScreen).toBe(''); // the mock CLI has no usage screen
  });

  it('controller cost is reported apart from the agent', async () => {
    const { result } = await run(
      [
        { action: 'send', text: 'Check.', kind: 'hidden-check', costUsd: 0.25 },
        { action: 'end', costUsd: 0.5 },
      ],
      { scene: 'ctl-hidden-check.json' },
    );
    expect(result.controller?.costUsd).toBeCloseTo(0.75, 6);
    expect(result.cost?.controllerCostUsd).toBeCloseTo(0.75, 6);
    expect(result.controller?.calls.every((c) => c.ms >= 0)).toBe(true);
  });

  it.each([
    ['a nonzero exit', { exitCode: 3 }, /controller exited 3/],
    ['output that is not JSON', { raw: 'nope' }, /no JSON object/],
    ['an invalid action', { action: 'fly' }, /controller output is invalid/],
  ])('%s → trial eval-error, error kept, evaluators not run', async (_name, response, re) => {
    const { result } = await run([response], { scene: 'ctl-hidden-check.json' });
    expect(result.status).toBe('eval-error');
    expect(result.controller?.error).toMatch(re);
  });

  it('the soft deadline during a controller call kills its process group; status timeout', async () => {
    const pids = join(mkdtempSync(join(tmpdir(), 'curio-ctl-pids-')), 'pids.json');
    const started = Date.now();
    const { result } = await run(
      [{ action: 'wait', sleepMs: 60_000, spawnSleeper: pids }],
      { scene: 'ctl-hidden-check.json', timeoutSec: 12 },
      { spec: { teardownGraceSec: 4 } },
    );
    // Soft deadline at 12 − min(4, 12/4) = 9 s; the hard kill would come at 12 s.
    expect(result.status).toBe('timeout');
    expect(Date.now() - started).toBeLessThan(12_000);
    const { controller, sleeper } = JSON.parse(readFileSync(pids, 'utf8')) as { controller: number; sleeper: number };
    for (const pid of [controller, sleeper]) {
      expect(() => process.kill(pid, 0)).toThrow();
    }
  }, 20_000);
});
