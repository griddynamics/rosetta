import { chmodSync, copyFileSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { discoverCases } from '../../src/cases/discovery';
import { buildMatrix } from '../../src/config/matrix';
import { resolveCaseConfig } from '../../src/config/merge';
import { topLevelConfigSchema } from '../../src/config/schema';
import { runSuite } from '../../src/orchestrator/run';
import { mockProfile, REPO } from './helpers';

// Replay the question/first-done/post-prompt sequence from S-CC-06's controller
// regressions. The first completion excerpt and the $3.35 and $7.33 readings
// come from the archived local run.
// Only the case command and model responses are scripted. Discovery, IPC, PTY,
// the interaction engine, evaluator, teardown and trial writer are real.
describe('completion checkpoints through a discovered case', () => {
  let root: string;
  let caseDir: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'curiocity-checkpoint-test-'));
    caseDir = join(root, 'cases', 'replay');
    mkdirSync(caseDir, { recursive: true });
    for (const name of ['prompt.md', 'qna.md', 'evaluation.md', 'src.zip']) {
      copyFileSync(join(REPO, 'test/fixtures/cases/hello-world', name), join(caseDir, name));
    }
  });
  afterEach(() => {
    // Failed trials retain their workspace and control directory. Remove just
    // the directories this trial reported, so concurrent runs keep their files.
    const retained = join(caseDir, 'retained.json');
    if (existsSync(retained)) {
      for (const dir of JSON.parse(readFileSync(retained, 'utf8')) as string[]) {
        rmSync(dir, { recursive: true, force: true });
      }
    }
    rmSync(root, { recursive: true, force: true });
  });

  async function runCase(scene: string, config: Record<string, unknown>) {
    if (!config.teardown) writeTeardown('');
    writeFileSync(join(caseDir, 'config.json'), JSON.stringify({ agents: ['mock'], teardown: ['teardown.mjs'], ...config }));
    const cases = discoverCases(join(root, 'cases')).valid;
    expect(cases.map(c => c.name)).toEqual(['replay']);
    const topLevel = topLevelConfigSchema.parse({ codingagents: { mock: mockProfile(scene, { freezeMs: 5000 }) } });
    const resolved = cases.map(c => resolveCaseConfig({
      caseName: c.name, caseConfig: c.config, topLevel, evaluateDefault: true,
    }));
    return runSuite({
      cases, resolvedCases: resolved, topLevel, matrix: buildMatrix({ topLevel, cases: resolved }),
      configDir: root, out: join(root, 'out'), concurrency: 1, keepWorkspace: false,
      mirror: false, configSnapshot: {},
      gate: { minScore: 0, minPassRate: 0, maxStddev: 100 },
      specDecorator: spec => ({ ...spec, fakeRouter: { entries: [
        { role: 'fast', object: { classification: 'question' } },
        { role: 'workhorse', text: '250 characters.' },
      ] } }),
    });
  }

  it('keeps the session open, answers genuine questions and shares both readings with evaluation', async () => {
    writeFileSync(join(caseDir, 'checkpoint.mjs'), [
      "let raw = ''; for await (const chunk of process.stdin) raw += chunk;",
      'const input = JSON.parse(raw);',
      'if (!Number.isFinite(input.spawnedAt) || input.spawnedAt > input.stopAt) process.exit(1);',
      "if (input.qna.length !== 1 || input.qna[0].answer !== '250 characters.') process.exit(1);",
      "console.log(JSON.stringify(input.index === 1 ? { action: 'follow-up', text: 'Save the diffs and report.' } : { action: 'finish' }));",
    ].join('\n'));
    writeFileSync(join(caseDir, 'verify.mjs'), [
      "import { readFileSync } from 'node:fs';",
      "let raw = ''; for await (const chunk of process.stdin) raw += chunk;",
      'const input = JSON.parse(raw);',
      'const evidence = JSON.parse(readFileSync(input.checkpointsPath));',
      "if (evidence.outcome !== 'done' || evidence.sessionId !== input.sessionId || evidence.qna.length !== 1) process.exit(1);",
      'const records = evidence.checkpoints;',
      'if (records.length !== 2 || !records.every(r => r.sessionId === input.sessionId)) process.exit(1);',
      "console.log(JSON.stringify({ values: [{ name: 'checkpoints', value: 100 }] }));",
    ].join('\n'));
    const { trials, runDir } = await runCase('completion-checkpoint.json', {
      checkpoint: { command: process.execPath, args: ['checkpoint.mjs'], captureUsage: true },
      evaluators: [{ use: 'external', command: process.execPath, args: ['verify.mjs'] }],
    });
    const trial = trials[0]!;
    expect(trial.status).toBe('passed');
    expect(trial.qna.map(q => q.answer)).toEqual(['250 characters.']);
    expect(trial.checkpoints?.map(c => c.action)).toEqual(['follow-up', 'finish']);
    const [first, second] = trial.checkpoints!;
    expect(first!.lastMessage).toBe('Staff can now set "Storage conditions" on a product in the dashboard, and customers see it in the product description on the storefront.');
    expect(first!.usageScreen).toContain('$3.35');
    expect(first!.usageScreen).not.toContain('$7.33');
    expect(second!.usageScreen).toContain('$7.33');
    expect(second!.lastMessage).toBe('Diffs saved, agent-report.md written.');
    expect(second!.agentPureMs).toBeGreaterThan(first!.agentPureMs);
    expect(second!.agentPureMs).toBe(trial.timings!.agentPureMs);
    const disk = JSON.parse(readFileSync(join(runDir, 'trials/replay/mock/1/trial.json'), 'utf8'));
    expect(disk.checkpoints).toEqual(trial.checkpoints);
  });

  // A case that waits on something Curiocity cannot see (here: a marker file) replies `wait`
  // and is called again with the same completion, instead of sleeping inside its own process.
  function writeWaitingCheckpoint(wait: string) {
    writeFileSync(join(caseDir, 'waiting.mjs'), [
      "import { existsSync, writeFileSync } from 'node:fs';",
      "import { join } from 'node:path';",
      "let raw = ''; for await (const chunk of process.stdin) raw += chunk;",
      'const input = JSON.parse(raw);',
      "const seen = join(input.ctrlDir, 'wait-seen');",
      "if (!existsSync(seen)) { writeFileSync(seen, ''); console.log(JSON.stringify(" + wait + ')); process.exit(0); }',
      "if (input.waits !== 1 || !(input.waitedMs >= 900)) process.exit(1);",
      "console.log(JSON.stringify({ action: 'finish' }));",
    ].join('\n'));
  }

  it('waits when the checkpoint asks and calls it again with the same completion', async () => {
    writeWaitingCheckpoint("{ action: 'wait', recheckAfterSec: 1, reason: 'validator running' }");
    const { trials } = await runCase('clean.json', {
      checkpoint: { command: process.execPath, args: ['waiting.mjs'], maxWaitSec: 5 },
    });
    const trial = trials[0]!;
    expect(trial.status).toBe('passed');
    expect(trial.checkpoints).toHaveLength(1);
    expect(trial.checkpoints![0]).toMatchObject({ action: 'finish', index: 1, waits: 1 });
    expect(trial.checkpoints![0]!.waitedMs).toBeGreaterThanOrEqual(900);
  });

  it('fails the checkpoint when it asks to wait without checkpoint.maxWaitSec', async () => {
    writeWaitingCheckpoint("{ action: 'wait', recheckAfterSec: 1 }");
    const { trials } = await runCase('clean.json', {
      checkpoint: { command: process.execPath, args: ['waiting.mjs'] },
    });
    expect(trials[0]!.status).toBe('eval-error');
    expect(trials[0]!.checkpoints).toMatchObject([{ action: 'error', error: expect.stringContaining('maxWaitSec') }]);
  });

  it('stops waiting at checkpoint.maxWaitSec', async () => {
    writeFileSync(join(caseDir, 'forever.mjs'), "console.log(JSON.stringify({ action: 'wait', recheckAfterSec: 1 }));");
    const { trials } = await runCase('clean.json', {
      checkpoint: { command: process.execPath, args: ['forever.mjs'], maxWaitSec: 2 },
    });
    expect(trials[0]!.status).toBe('eval-error');
    expect(trials[0]!.checkpoints).toMatchObject([{ action: 'error', error: expect.stringContaining('wait limit reached (2s)') }]);
  });

  function writeTeardown(body: string) {
    const script = join(caseDir, 'teardown.mjs');
    writeFileSync(script, [
      '#!/usr/bin/env node',
      "import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';",
      "import { join } from 'node:path';",
      "writeFileSync(new URL('retained.json', import.meta.url), JSON.stringify([process.env.CURIOCITY_CTRL_DIR, process.env.CURIOCITY_WORKSPACE]));",
      body,
    ].join('\n'));
    chmodSync(script, 0o755);
  }

  it('lets teardown save partial evidence when a checkpoint outlives the interaction deadline', async () => {
    writeFileSync(join(caseDir, 'slow.mjs'), 'setInterval(() => {}, 60000);');
    writeTeardown("mkdirSync(process.env.CURIOCITY_TRIAL_DIR, {recursive:true}); copyFileSync(join(process.env.CURIOCITY_CTRL_DIR, 'checkpoints.json'), join(process.env.CURIOCITY_TRIAL_DIR, 'partial.json'));");
    const { trials, runDir } = await runCase('clean.json', {
      timeoutSec: 8, teardownGraceSec: 2, checkpoint: { command: process.execPath, args: ['slow.mjs'] },
      teardown: ['teardown.mjs'],
    });
    expect(trials[0]!.status).toBe('timeout');
    const partial = JSON.parse(readFileSync(join(runDir, 'trials/replay/mock/1/partial.json'), 'utf8'));
    expect(partial).toMatchObject({ outcome: 'timeout', checkpoints: trials[0]!.checkpoints, roleCostUsd: {} });
    expect(partial.spawnedAt).toBe(trials[0]!.timings!.timeline![0]!.turnStart);
    expect(partial.sessionId).toBe(trials[0]!.checkpoints![0]!.sessionId);
    expect(trials[0]!.checkpoints).toMatchObject([{ action: 'timeout', index: 1 }]);
  });

  it('enforces the parent deadline even when teardown hangs', async () => {
    writeFileSync(join(caseDir, 'finish.mjs'), "console.log(JSON.stringify({action:'finish'}));");
    writeTeardown('setInterval(() => {}, 60000);');
    const { trials, runDir } = await runCase('clean.json', {
      timeoutSec: 4, teardownGraceSec: 1, checkpoint: { command: process.execPath, args: ['finish.mjs'] },
      teardown: ['teardown.mjs'],
    });
    expect(existsSync(join(caseDir, 'retained.json'))).toBe(true);
    expect(trials[0]!.status).toBe('timeout');
    expect(JSON.parse(readFileSync(join(runDir, 'trials/replay/mock/1/trial.json'), 'utf8')).status).toBe('timeout');
  });
});
