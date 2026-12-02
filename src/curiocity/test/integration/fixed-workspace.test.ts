import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { buildMatrix } from '../../src/config/matrix';
import { resolveCaseConfig } from '../../src/config/merge';
import { caseConfigSchema, topLevelConfigSchema } from '../../src/config/schema';
import type { CaseDefinition } from '../../src/cases/types';
import { DEFAULT_GATE } from '../../src/config/defaults';
import { runSuite } from '../../src/orchestrator/run';
import { loadRun } from '../../src/results/loader';
import { FIXED_WORKSPACE_DIFF_NOTE } from '../../src/curion/lifecycle';
import { listTmpAgentDirs, mockProfile, sweepNewTmpAgentDirs, tmpRunDir } from './helpers';

const tmpBaseline = new Set(listTmpAgentDirs());
afterAll(() => sweepNewTmpAgentDirs(tmpBaseline));

/** A shell script (absolute path) that appends `<word> <epoch ms>` to `$CURIOCITY_WORKSPACE/log.txt`. */
function stampScript(word: string, extra = ''): string {
  const dir = mkdtempSync(join(tmpdir(), 'curio-stamp-'));
  const path = join(dir, `${word}.sh`);
  writeFileSync(
    path,
    `#!/bin/sh\nnode -e 'require("fs").appendFileSync(process.env.CURIOCITY_WORKSPACE + "/log.txt", "${word} " + Date.now() + "\\n")'\n${extra}`,
  );
  chmodSync(path, 0o755);
  return path;
}

function inputs(opts: {
  scene: string;
  workspacePath?: string;
  repeats?: number;
  timeoutSec?: number;
  teardownGraceSec?: number;
  setup?: string[];
  teardown?: string[];
}) {
  const topLevel = topLevelConfigSchema.parse({ codingagents: { mock: mockProfile(opts.scene) } });
  const config = caseConfigSchema.parse({
    agents: ['mock'],
    ...(opts.repeats ? { repeats: opts.repeats } : {}),
    ...(opts.timeoutSec ? { timeoutSec: opts.timeoutSec } : {}),
    ...(opts.teardownGraceSec !== undefined ? { teardownGraceSec: opts.teardownGraceSec } : {}),
    ...(opts.workspacePath ? { workspace: { path: opts.workspacePath } } : {}),
    ...(opts.setup ? { setup: opts.setup } : {}),
    ...(opts.teardown ? { teardown: opts.teardown } : {}),
  });
  const def: CaseDefinition = {
    name: 'fixed',
    ephemeral: false,
    prompt: 'Create out.txt containing hello world.',
    qna: 'If unsure, abort.',
    config,
    ...(opts.workspacePath ? { workspacePath: opts.workspacePath } : {}),
  };
  const resolved = resolveCaseConfig({ caseName: def.name, topLevel, caseConfig: config, evaluateDefault: false });
  return {
    topLevel,
    cases: [def],
    resolvedCases: [resolved],
    matrix: buildMatrix({ topLevel, cases: [resolved] }),
    out: tmpRunDir(),
    concurrency: 2,
    gate: DEFAULT_GATE,
    configDir: process.cwd(),
    keepWorkspace: false,
    mirror: false,
    configSnapshot: {},
  };
}

describe('fixed workspace (case `workspace.path`)', () => {
  it('runs in the given directory, keeps it and its files, writes the diff note', async () => {
    const ws = mkdtempSync(join(tmpdir(), 'curio-fixed-ws-'));
    writeFileSync(join(ws, 'marker.txt'), 'keep me');
    const res = await runSuite(inputs({ scene: 'clean.json', workspacePath: ws }));
    expect(res.trials.map((t) => t.status)).toEqual(['passed']);
    expect(readFileSync(join(ws, 'marker.txt'), 'utf8')).toBe('keep me');
    expect(readFileSync(join(ws, 'out.txt'), 'utf8')).toBe('hello world');
    const trial = loadRun(res.runDir).trials[0]!;
    expect(trial.workspacePath).toBe(ws);
    expect(readFileSync(join(res.runDir, 'trials', 'fixed', 'mock', '1', 'workspace.diff'), 'utf8')).toBe(
      FIXED_WORKSPACE_DIFF_NOTE,
    );
  });

  it('cells that share the directory run one at a time, even with concurrency 2', async () => {
    const ws = mkdtempSync(join(tmpdir(), 'curio-fixed-ser-'));
    const res = await runSuite(
      inputs({
        scene: 'clean.json',
        workspacePath: ws,
        repeats: 2,
        setup: [stampScript('start', 'sleep 1\n')],
        teardown: [stampScript('end')],
      }),
    );
    expect(res.trials.map((t) => t.status)).toEqual(['passed', 'passed']);
    const log = readFileSync(join(ws, 'log.txt'), 'utf8').trim().split('\n').map((l) => l.split(' '));
    expect(log.map(([w]) => w)).toEqual(['start', 'end', 'start', 'end']);
    expect(Number(log[2]![1])).toBeGreaterThanOrEqual(Number(log[1]![1]));
  });
});

describe('soft trial timeout (C2)', () => {
  it('ends the interaction before the hard kill: status timeout, teardown ran, artifacts written', async () => {
    const markerDir = mkdtempSync(join(tmpdir(), 'curio-soft-'));
    const marker = join(markerDir, 'teardown-ran');
    const teardown = join(markerDir, 'teardown.sh');
    writeFileSync(teardown, `#!/bin/sh\ntouch '${marker}'\n`);
    chmodSync(teardown, 0o755);
    const started = Date.now();
    // timeoutSec 20, grace 8 → capped at 20/4 = 5 s → the interaction stops at 15 s;
    // the hard kill would come at 20 s.
    const res = await runSuite(
      inputs({ scene: 'timeout.json', timeoutSec: 20, teardownGraceSec: 8, teardown: [teardown] }),
    );
    expect(res.trials.map((t) => t.status)).toEqual(['timeout']);
    expect(Date.now() - started).toBeLessThan(20_000);
    expect(existsSync(marker)).toBe(true);
    const dir = join(res.runDir, 'trials', 'fixed', 'mock', '1');
    expect(existsSync(join(dir, 'trajectory.jsonl'))).toBe(true);
    expect(existsSync(join(dir, 'screen.log'))).toBe(true);
    // The child wrote a full result (timings present), not the parent's minimal stub.
    expect(loadRun(res.runDir).trials[0]!.timings?.interactMs).toBeGreaterThan(0);
  }, 30_000);
});

describe('soft trial timeout before readiness (C2)', () => {
  it('an agent that never becomes ready still ends with an orderly timeout and artifacts', async () => {
    const started = Date.now();
    const res = await runSuite(inputs({ scene: 'never-ready.json', timeoutSec: 20, teardownGraceSec: 8 }));
    expect(res.trials.map((t) => t.status)).toEqual(['timeout']);
    expect(Date.now() - started).toBeLessThan(20_000);
    expect(existsSync(join(res.runDir, 'trials', 'fixed', 'mock', '1', 'screen.log'))).toBe(true);
  }, 30_000);
});

describe('exit escalation (D14)', () => {
  it('an agent that ignores /exit, SIGHUP and SIGTERM is SIGKILLed; the trial still completes', async () => {
    const logs: string[] = [];
    const res = await runSuite({ ...inputs({ scene: 'ignore-exit.json' }), onLog: (m: string) => logs.push(m) });
    expect(res.trials.map((t) => t.status)).toEqual(['passed']);
    expect(logs).toContain('agent ignored the exit signal: SIGKILL');
  }, 20_000);
});
