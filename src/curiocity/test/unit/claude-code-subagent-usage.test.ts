import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { ClaudeCodeAdapter, STATUSLINE_FILENAME } from '../../src/agents/claude-code/adapter';
import { CLAUDE_CODE_DEFAULT_PROFILE } from '../../src/agents/claude-code/profile';
import { agentProfileSchema } from '../../src/config/schema';
import { usageByModel } from '../../src/shared/trajectory';
import type { CanonicalHookSpec, TrialContext } from '../../src/agents/types';

const adapter = new ClaudeCodeAdapter();
const FIXTURE = join(__dirname, '..', 'fixtures', 'claude-subagents');
const SID = '11111111-2222-4333-8444-555555555555';
const MAIN = join(FIXTURE, `${SID}.jsonl`);

function sessionUsage(transcriptPath: string) {
  const events = adapter.parseEvents(readFileSync(transcriptPath, 'utf8'));
  const counted = adapter.usageEvents(events, transcriptPath);
  return { events, counted, total: adapter.extractUsage(counted), byModel: usageByModel(counted) };
}

describe('ClaudeCodeAdapter — subagent transcripts and usage per model', () => {
  it('usage events carry the model and the message id of the API response', () => {
    const events = adapter.parseEvents(readFileSync(MAIN, 'utf8'));
    const usage = events.filter((e) => e.kind === 'usage');
    expect(usage).toHaveLength(2);
    expect(usage[0]!.payload).toMatchObject({ model: 'claude-sonnet-5-5', messageId: 'msg_main_1', output: 40 });
  });

  it('counts the main transcript plus every subagent transcript, once per message id', () => {
    const { total, byModel } = sessionUsage(MAIN);
    expect(byModel['claude-sonnet-5-5']).toMatchObject({ input: 10, output: 210, cacheRead: 15000, cacheWrite: 1600 });
    expect(byModel['claude-haiku-5-5']).toMatchObject({ input: 10, output: 5, cacheRead: 0, cacheWrite: 700 });
    expect(total).toMatchObject({ input: 20, output: 215, cacheRead: 15000, cacheWrite: 2300 });
    expect(total.total).toBe(20 + 215 + 15000 + 2300);
  });

  it('keeps the trajectory itself main-only (subagent text and tools stay out of it)', () => {
    const { events, counted } = sessionUsage(MAIN);
    expect(events.some((e) => e.kind === 'assistant' && (e.payload as { text: string }).text === 'Listing files.')).toBe(false);
    expect(counted.every((e) => e.kind === 'usage')).toBe(true);
  });

  it('a session with no subagents directory counts the main transcript only', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cc-nosub-'));
    const path = join(dir, `${SID}.jsonl`);
    writeFileSync(path, readFileSync(MAIN, 'utf8'));
    const { total, byModel } = sessionUsage(path);
    expect(total).toMatchObject({ input: 6, output: 60, cacheRead: 4000, cacheWrite: 700 });
    expect(Object.keys(byModel)).toEqual(['claude-sonnet-5-5']);
  });

  it('a transcript path without the .jsonl suffix reads no subagents', () => {
    const events = adapter.parseEvents(readFileSync(MAIN, 'utf8'));
    expect(adapter.usageEvents(events, '/nonexistent/path')).toHaveLength(2);
  });

  it('usageByModel leaves out usage events with no model', () => {
    expect(usageByModel([{ ts: 0, kind: 'usage', payload: { input: 5, output: 1 } }])).toEqual({});
  });
});

describe('ClaudeCodeAdapter — status-line capture (profile captureStatusLine)', () => {
  const spec = (ctrlDir: string): CanonicalHookSpec => ({
    sessionStart: { writeTo: join(ctrlDir, 'session-start.json') },
    stop: { appendTo: join(ctrlDir, 'stop.jsonl') },
  });
  const ctx = (captureStatusLine: boolean | undefined): TrialContext => ({
    agentId: 'claude-code',
    caseName: 'c',
    repeat: 1,
    workspace: '/tmp/ws',
    ctrlDir: '/tmp/ctrl-sl',
    sessionId: 'sid',
    prompt: 'p',
    profile: agentProfileSchema.parse({
      ...CLAUDE_CODE_DEFAULT_PROFILE,
      ...(captureStatusLine !== undefined ? { captureStatusLine } : {}),
    }),
    provision: { mcps: [], plugins: [] },
    startedAt: 0,
  });

  it('adds a statusLine command that writes <ctrlDir>/statusline.json when enabled', async () => {
    const frag = await adapter.renderHooks(spec('/tmp/ctrl-sl'), ctx(true));
    const settings = JSON.parse(frag.files![0]!.content) as { statusLine?: { type: string; command: string } };
    expect(settings.statusLine).toEqual({
      type: 'command',
      command: `cat > '${join('/tmp/ctrl-sl', STATUSLINE_FILENAME)}'`,
    });
  });

  it('adds no statusLine by default', async () => {
    for (const flag of [undefined, false]) {
      const frag = await adapter.renderHooks(spec('/tmp/ctrl-sl'), ctx(flag));
      expect(JSON.parse(frag.files![0]!.content)).not.toHaveProperty('statusLine');
    }
  });
});
