import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { expandHome } from '../../src/shared/paths';
import { validateCase } from '../../src/cases/validation';
import { softDeadlineAt } from '../../src/curion/lifecycle';
import { ClaudeCodeAdapter } from '../../src/agents/claude-code/adapter';
import { CLAUDE_CODE_DEFAULT_PROFILE } from '../../src/agents/claude-code/profile';
import { claudeConfigDir, computeTranscriptPath } from '../../src/agents/claude-code/transcript-path';
import { composeLaunchPlan, filterAgentEnv } from '../../src/agents/launch';
import { agentProfileSchema, topLevelConfigSchema } from '../../src/config/schema';
import { preflightAgentHomes } from '../../src/orchestrator/preflight';
import type { TerminalSession } from '../../src/terminal/session';
import type { TrialContext } from '../../src/agents/types';

describe('expandHome', () => {
  it.each([
    ['~', '/h'],
    ['~/a/b', '/h/a/b'],
    ['$HOME', '/h'],
    ['$HOME/x', '/h/x'],
    ['${HOME}/x', '/h/x'],
    ['/abs/~/x', '/abs/~/x'],
    ['~user/x', '~user/x'],
    ['rel/path', 'rel/path'],
  ])('%s → %s', (input, out) => {
    expect(expandHome(input, '/h')).toBe(out);
  });
});

function caseDir(config: Record<string, unknown>, withZip = false): string {
  const dir = mkdtempSync(join(tmpdir(), 'curio-case-'));
  for (const f of ['prompt.md', 'qna.md', 'evaluation.md']) writeFileSync(join(dir, f), 'x');
  writeFileSync(join(dir, 'config.json'), JSON.stringify(config));
  if (withZip) writeFileSync(join(dir, 'src.zip'), '');
  return dir;
}

describe('case validation with a fixed workspace', () => {
  it('needs no src.zip; the workspace path is home-expanded and recorded', () => {
    const ws = mkdtempSync(join(tmpdir(), 'curio-ws-'));
    const res = validateCase(caseDir({ agents: ['mock'], workspace: { path: ws } }), 'c');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.case.workspacePath).toBe(ws);
    expect(res.case.srcZipPath).toBeUndefined();
  });

  it('a workspace path that is not an existing directory skips the case', () => {
    const res = validateCase(caseDir({ agents: ['mock'], workspace: { path: '/nonexistent/curio-ws' } }), 'c');
    expect(res).toEqual({ ok: false, reason: 'workspace.path "/nonexistent/curio-ws" is not an existing directory' });
  });

  it('a relative workspace path resolves against the case folder', () => {
    const dir = caseDir({ agents: ['mock'], workspace: { path: 'ws' } });
    mkdirSync(join(dir, 'ws'));
    const res = validateCase(dir, 'c');
    expect(res.ok && res.case.workspacePath).toBe(join(dir, 'ws'));
  });

  it('a missing file in a fixed-workspace case does not list src.zip', () => {
    const dir = caseDir({ agents: ['mock'], workspace: { path: '/tmp' } });
    rmSync(join(dir, 'qna.md'));
    expect(validateCase(dir, 'c')).toEqual({ ok: false, reason: 'missing files: qna.md' });
  });

  it('without a fixed workspace, src.zip is still required', () => {
    const res = validateCase(caseDir({ agents: ['mock'] }), 'c');
    expect(res).toEqual({ ok: false, reason: 'missing files: src.zip' });
    const ok = validateCase(caseDir({ agents: ['mock'] }, true), 'c');
    expect(ok.ok && ok.case.srcZipPath).toBeTruthy();
  });
});

describe('soft deadline', () => {
  it('stops teardownGraceSec before the hard kill (default 600 s)', () => {
    expect(softDeadlineAt(1000, 172_800, 600)).toBe(1000 + (172_800 - 600) * 1000);
    expect(softDeadlineAt(0, 172_800)).toBe((172_800 - 600) * 1000);
  });
  it('caps the grace at a quarter of timeoutSec', () => {
    expect(softDeadlineAt(0, 1800)).toBe((1800 - 450) * 1000);
    expect(softDeadlineAt(0, 12, 4)).toBe(9000);
  });
});

function ctx(profileOverrides: Record<string, unknown>): TrialContext {
  return {
    agentId: 'claude-code',
    caseName: 'c',
    repeat: 1,
    workspace: '/tmp/ws-none',
    ctrlDir: '/tmp/ctrl',
    sessionId: 'sid-1',
    prompt: 'p',
    profile: agentProfileSchema.parse({ ...CLAUDE_CODE_DEFAULT_PROFILE, ...profileOverrides }),
    provision: { mcps: [], plugins: [] },
    startedAt: 0,
  };
}

describe('CLAUDE_CONFIG_DIR awareness (claude-code)', () => {
  it('claudeConfigDir: envSet value (home-expanded) else <home>/.claude', () => {
    expect(claudeConfigDir('/h')).toBe('/h/.claude');
    expect(claudeConfigDir('/h', { CLAUDE_CONFIG_DIR: '~/envs/claude' })).toBe('/h/envs/claude');
    expect(claudeConfigDir('/h', { CLAUDE_CONFIG_DIR: '/abs/cfg' })).toBe('/abs/cfg');
  });

  it('the computed transcript fallback uses the configured dir', async () => {
    const adapter = new ClaudeCodeAdapter();
    const c = ctx({ envSet: { CLAUDE_CONFIG_DIR: '/abs/cfg' } });
    const located = await adapter.locateTranscript(c);
    expect(located).toEqual({
      kind: 'fallback',
      path: computeTranscriptPath(homedir(), c.workspace, 'sid-1', '/abs/cfg'),
    });
    expect(located.path.startsWith('/abs/cfg/projects/')).toBe(true);
  });

  it('preflight probes the configured dir: present → ok, missing → error', () => {
    const cfg = mkdtempSync(join(tmpdir(), 'curio-cfg-'));
    const top = (dir: string) =>
      topLevelConfigSchema.parse({ codingagents: { 'claude-code': { envSet: { CLAUDE_CONFIG_DIR: dir } } } });
    expect(preflightAgentHomes(['claude-code'], top(cfg)).ok).toBe(true);
    const bad = preflightAgentHomes(['claude-code'], top(join(cfg, 'missing')));
    expect(bad.ok).toBe(false);
    expect(bad.errors[0]).toContain(join(cfg, 'missing'));
  });
});

describe('home expansion in launch', () => {
  it('profile command and envSet values', async () => {
    const adapter = new ClaudeCodeAdapter();
    const c = ctx({ command: '~/tools/claude', envSet: { CLAUDE_CONFIG_DIR: '$HOME/cfg', OTHER: 'plain' } });
    const plan = await composeLaunchPlan(adapter, c, {
      sessionStart: { writeTo: '/tmp/ctrl/session-start.json' },
      stop: { appendTo: '/tmp/ctrl/stop.jsonl' },
    });
    expect(plan.command).toBe(join(homedir(), 'tools/claude'));
    expect(plan.env['CLAUDE_CONFIG_DIR']).toBe(join(homedir(), 'cfg'));
    expect(filterAgentEnv({}, [], { A: '~/x', B: 'y~' })).toEqual({ A: join(homedir(), 'x'), B: 'y~' });
  });
});

describe('claude-code terminate with background work (D14)', () => {
  function fakeSession(screens: string[]) {
    const writes: string[] = [];
    let i = 0;
    const s = {
      hasExited: false,
      write: async (x: string) => {
        writes.push(x);
      },
      snapshot: () => screens[Math.min(i++, screens.length - 1)] ?? '',
    };
    return { session: s as unknown as TerminalSession, writes };
  }

  it('confirms the "Background work is running" dialog with Enter', async () => {
    const { session, writes } = fakeSession(['❯ /exit', 'Background work is running\n❯ 1. Exit and stop tasks']);
    await new ClaudeCodeAdapter().terminate(session);
    expect(writes).toEqual(['/exit\r', '\r']);
  });

  it('sends only /exit when no dialog shows', async () => {
    const { session, writes } = fakeSession(['bye']);
    (session as unknown as { hasExited: boolean }).hasExited = true;
    await new ClaudeCodeAdapter().terminate(session);
    expect(writes).toEqual(['/exit\r']);
  });
});
