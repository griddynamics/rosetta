import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { agentProfileSchema } from '../../src/config/schema';
import { runTrial } from '../../src/curion/lifecycle';
import { checkpointConfigSchema, type CheckpointConfig } from '../../src/shared/checkpoint';
import { FakeModelRouter, type ModelRouter } from '../../src/shared/model-router';
import { mockSpec } from './helpers';

async function trial(scene: string | Record<string, unknown>[], config: Partial<CheckpointConfig>, router: ModelRouter, timeoutSec = 10, qna?: string) {
  const runDir = mkdtempSync(join(tmpdir(), 'curiocity-test-replies-'));
  const spec = mockSpec({
    scene: typeof scene === 'string' ? scene : 'clean.json',
    runDir, timeoutSec, ...(qna ? { qna } : {}), profileOverrides: { freezeMs: 150, stallMs: 50 },
  });
  const scenePath = join(runDir, 'scene.json');
  if (Array.isArray(scene)) {
    writeFileSync(scenePath, JSON.stringify({ banner: 'MOCK READY', steps: scene }));
    spec.profile = { ...agentProfileSchema.parse(spec.profile), envSet: { MOCK_SCENE: scenePath } };
  }
  spec.setup = ['printf "%s" "$CURIOCITY_CTRL_DIR" > .test-ctrl-path'];
  spec.checkpoint = checkpointConfigSchema.parse({
    command: process.execPath, args: ['-e', 'console.log(JSON.stringify({action:"finish"}))'], ...config,
  });
  try {
    const { result } = await runTrial(spec, { baseEnv: { PATH: process.env.PATH ?? '' }, router, pollIntervalMs: 10 });
    if (result.workspacePath) {
      rmSync(readFileSync(join(result.workspacePath, '.test-ctrl-path'), 'utf8'), { recursive: true, force: true });
      rmSync(result.workspacePath, { recursive: true, force: true });
    }
    return result;
  } finally {
    rmSync(runDir, { recursive: true, force: true });
  }
}

describe('opt-in interaction budgets', () => {
  it('passes a judge approval pause to the checkpoint and keeps genuine questions in Q&A', async () => {
    const waiting = `The first rating stage is done; the operator still needs to approve.
- Step 5 Validator → waiting for the operator's "Approved, continue." → PENDING
- Step 6 Totals → script run without reading it → FULLY`;
    const question = 'Are we waiting for "Approved, continue."?';
    const router = new FakeModelRouter({
      entries: [
        { object: { classification: 'question' } },
        { text: 'Inspect the storefront diff.' },
      ],
    });
    const result = await trial([
      { type: 'stop', message: question },
      { type: 'await-input' },
      { type: 'stop', message: waiting },
      { type: 'await-input' },
      { type: 'stop', message: 'Updated totals. [JUDGE_STAGE_COMPLETE]' },
      { type: 'await-input' },
      { type: 'stop', message: 'Validator and totals completed. [JUDGE_STAGE_COMPLETE]' },
    ], {
      stopMessagePattern: String.raw`\[JUDGE_STAGE_COMPLETE\]\s*$|\bwaiting for[^\n?!]{0,80}"Approved, continue\."`,
      args: ['--input-type=module', '-e', `
        let raw = '';
        for await (const data of process.stdin) raw += data;
        const index = JSON.parse(raw).index;
        const prompts = ['Self-challenge', 'Approved, continue.'];
        console.log(JSON.stringify(index < 3 ? {action: 'follow-up', text: prompts[index - 1]} : {action: 'finish'}));
      `],
    }, router);
    expect(result.status).toBe('passed');
    expect(result.qna.map(entry => entry.answer)).toEqual(['Inspect the storefront diff.']);
    expect(result.checkpoints?.map(point => [point.action, point.text])).toEqual([
      ['follow-up', 'Self-challenge'], ['follow-up', 'Approved, continue.'], ['finish', undefined],
    ]);
    expect(router.calls.map(call => call.kind)).toEqual(['object', 'text']);
  });

  it('checks the free-text reply limit before submitting the answer', async () => {
    const router = new FakeModelRouter({ entries: [{ object: { classification: 'question' } }] });
    const result = await trial('free-text-question.json', { maxRepliesBeforeCompletion: 0 }, router);
    expect(result.status).toBe('eval-error');
    expect(router.calls.map(c => c.kind)).toEqual(['object']);
    expect(result.qna).toHaveLength(0);
  });

  it('allows exactly 30 pre-completion replies, including a declarative approval pause', async () => {
    const approval = 'No HITL, fully autonomous. Continue.';
    const steps = Array.from({ length: 31 }, (_, i) => [
      { type: 'stop', message: i === 0 ? 'Awaiting your plan approval.' : `Question ${i}?` },
      { type: 'await-input' },
    ]).flat();
    const router = new FakeModelRouter({
      entries: Array.from({ length: 31 }, (_, i) => [
        { object: { classification: 'question' } },
        { text: i === 0 ? approval : 'A product answer.' },
      ]).flat(),
    });
    const result = await trial(steps, { maxRepliesBeforeCompletion: 30 }, router, 60, 'For an approval pause, reply exactly ' + approval);
    expect(result.status).toBe('eval-error');
    expect(result.qna).toHaveLength(30);
    expect(result.qna[0]).toMatchObject({ type: 'free-text', question: 'Awaiting your plan approval.', answer: approval });
    expect(router.calls[0]?.req.system).toContain('decision or approval');
    expect(router.calls[1]?.req.system).toContain(approval);
    expect(router.calls.filter(c => c.kind === 'text')).toHaveLength(30);
  });

  it('keeps later questions native after the first completion exhausts a zero-reply budget', async () => {
    const router = new FakeModelRouter({ entries: [{ object: { classification: 'question' } }, { text: 'Product A.' }] });
    const result = await trial([
      { type: 'stop', message: 'First pass complete.', complete: true },
      { type: 'await-input' },
      { type: 'stop', message: 'Which product?' },
      { type: 'await-input' },
      { type: 'stop', message: 'Follow-up complete.', complete: true },
    ], {
      maxRepliesBeforeCompletion: 0,
      args: ['--input-type=module', '-e', `
        let raw = '';
        for await (const data of process.stdin) raw += data;
        const index = JSON.parse(raw).index;
        console.log(JSON.stringify(index === 1 ? {action: 'follow-up', text: 'Check the product.'} : {action: 'finish'}));
      `],
    }, router);
    expect(result.status).toBe('passed');
    expect(result.qna.map(entry => entry.answer)).toEqual(['Product A.']);
    expect(result.checkpoints?.map(point => point.action)).toEqual(['follow-up', 'finish']);
  });

  it('keeps structured menu answers outside the free-text cap', async () => {
    const router = new FakeModelRouter({ entries: [{ text: 'Yes, approved' }, { text: 'Yes, approve' }] });
    const result = await trial('two-gates.json', { maxRepliesBeforeCompletion: 0 }, router);
    expect(result.status).toBe('passed');
    expect(result.qna.map(entry => entry.type)).toEqual(['structured', 'structured']);
  });

  it('waits across freeze windows for an active background task without advancing the checkpoint', async () => {
    const router = new FakeModelRouter({ entries: [] });
    const result = await trial([
      { type: 'stop', message: 'A review is running.', backgroundTasks: ['review'], complete: true },
      { type: 'sleep', ms: 500 },
      { type: 'stop', message: 'Review complete.', complete: true },
    ], { idleContinue: { text: 'Continue.', maxReplies: 2 } }, router);
    expect(result.status).toBe('passed');
    expect(result.checkpoints?.map(point => point.lastMessage)).toEqual(['Review complete.']);
    expect(result.idleContinuations).toEqual([]);
  });

  const shell = { id: 'sh1', type: 'shell', status: 'running' };
  const held = { type: 'stop', message: 'All done.', complete: true, backgroundTasks: [shell] };
  const done = { object: { classification: 'done' } };

  it('stops waiting for a quiet background shell, also when later Stops still report it', async () => {
    const router = new FakeModelRouter({ entries: [done] });
    const result = await trial([
      held,
      { type: 'await-input' },
      { ...held, message: 'Follow-up done.' },
    ], {
      backgroundShellQuietSec: 1,
      args: ['--input-type=module', '-e', `
        let raw = '';
        for await (const data of process.stdin) raw += data;
        const index = JSON.parse(raw).index;
        console.log(JSON.stringify(index === 1 ? {action: 'follow-up', text: 'Check again.'} : {action: 'finish'}));
      `],
    }, router, 20);
    expect(result.status).toBe('passed');
    expect(result.checkpoints?.map(point => point.lastMessage)).toEqual(['All done.', 'Follow-up done.']);
    expect(router.calls).toHaveLength(1);
  });

  it('does not complete on a quiet shell while the agent says it is still working', async () => {
    const working = { object: { classification: 'working' } };
    // Classified at the Stop, after the shell is given up, and at the freeze window.
    const router = new FakeModelRouter({ entries: [working, working, working] });
    const result = await trial([
      { type: 'stop', message: 'Waiting for the tests.', backgroundTasks: [shell] },
    ], { backgroundShellQuietSec: 1, idleContinue: { text: 'Continue.', maxReplies: 1 } }, router);
    expect(result.status).toBe('eval-error');
    expect(result.idleContinuations?.map(entry => entry.text)).toEqual(['Continue.']);
    expect(result.checkpoints).toEqual([]);
  });

  it.each([
    ['a subagent is also running', [shell, { id: 'a1', type: 'subagent', status: 'running' }], 1],
    ['the case sets no quiet limit', [shell], undefined],
  ])('keeps waiting when %s', async (_name, backgroundTasks, backgroundShellQuietSec) => {
    const router = new FakeModelRouter({ entries: [] });
    const result = await trial([{ ...held, backgroundTasks }], { backgroundShellQuietSec }, router, 3);
    expect(result.status).toBe('timeout');
    expect(result.checkpoints).toEqual([]);
  });

  it('records each configured idle continuation and stops when the budget is spent', async () => {
    const router = new FakeModelRouter({ entries: [] });
    const result = await trial('freeze.json', { idleContinue: { text: 'Continue.', maxReplies: 2 } }, router);
    expect(result.status).toBe('eval-error');
    expect(result.idleContinuations?.map(entry => entry.text)).toEqual(['Continue.', 'Continue.']);
    expect(result.qna).toHaveLength(0);
  });

  it('reclassifies an unanswered message once at freeze and completes without an idle nudge', async () => {
    const router = new FakeModelRouter({ entries: [
      { object: { classification: 'working' } },
      { object: { classification: 'done' } },
    ] });
    const result = await trial('clean-llm-done.json', { idleContinue: { text: 'Continue.', maxReplies: 2 } }, router);
    expect(result.status).toBe('passed');
    expect(result.checkpoints?.map(point => point.action)).toEqual(['finish']);
    expect(result.idleContinuations).toEqual([]);
  });

  it.each(['later Stop', 'idle recognition'] as const)('bills the waiting classifier to the harness at %s', async mode => {
    const scripted = new FakeModelRouter({ entries: [
      { object: { classification: 'working' } }, { object: { classification: 'done' } },
    ] });
    let helperStart = 0;
    let helperEnd = 0;
    const router: ModelRouter = {
      generateText: scripted.generateText.bind(scripted),
      generateObject: async (role, req, schema) => {
        if (!helperStart) {
          helperStart = Date.now();
          await new Promise(resolve => setTimeout(resolve, 75));
          helperEnd = Date.now();
        }
        return scripted.generateObject(role, req, schema);
      },
    };
    const scene = [{ type: 'stop', message: 'Still working.' }];
    const result = mode === 'later Stop'
      ? await trial([...scene, { type: 'sleep', ms: 175 }, { type: 'stop', message: 'Now finished.' }], {}, router)
      : await trial(scene, { idleContinue: { text: 'Continue.', maxReplies: 2 } }, router);
    expect(result.status).toBe('passed');
    const timings = result.timings!;
    const turn = timings.timeline![0]!;
    expect(helperEnd).toBeGreaterThan(helperStart);
    const paused = turn.harnessPausedMs ?? 0;
    if (mode === 'later Stop') {
      expect(paused).toBeGreaterThanOrEqual(helperEnd - helperStart);
    } else {
      // Idle resolution closes the turn at its original Stop, before the first
      // classification. Its whole duration is already inside the reaction leg.
      expect(turn.stopAt).toBeLessThanOrEqual(helperStart);
      expect(turn.reactionDoneAt).toBeGreaterThanOrEqual(helperEnd);
      expect(paused).toBe(0);
    }
    expect(timings.agentPureMs).toBe(turn.stopAt - turn.turnStart - paused);
    expect(timings.harnessReactMs).toBe(turn.reactionDoneAt - turn.stopAt + paused);
    expect(timings.harnessReactMs).toBeGreaterThanOrEqual(helperEnd - helperStart);
    expect(result.checkpoints?.[0]?.agentPureMs).toBe(timings.agentPureMs);
  });

  it('answers a question recognized at freeze using native Q&A', async () => {
    const router = new FakeModelRouter({ entries: [
      { object: { classification: 'working' } },
      { object: { classification: 'question' } },
      { text: 'out.txt' },
    ] });
    const result = await trial('free-text-question.json', {
      idleContinue: { text: 'Continue.', maxReplies: 2 },
      maxRepliesBeforeCompletion: 0,
    }, router);
    expect(result.status).toBe('passed');
    expect(result.qna.map(entry => entry.answer)).toEqual(['out.txt']);
    expect(result.idleContinuations).toEqual([]);
  });

  it('aborts a slow native answer before it can submit to the terminal', async () => {
    const scripted = new FakeModelRouter({ entries: [{ object: { classification: 'question' } }] });
    let signal: AbortSignal | undefined;
    const slow: ModelRouter = {
      generateObject: scripted.generateObject.bind(scripted),
      generateText: async (_role, req) => {
        signal = req.abortSignal;
        return new Promise((_resolve, reject) => signal?.addEventListener('abort', () => reject(signal?.reason), { once: true }));
      },
    };
    const result = await trial('free-text-question.json', {}, slow, 2);
    expect(signal?.aborted).toBe(true);
    expect(result.status).toBe('timeout');
    expect(result.qna).toHaveLength(0);
  });
});
