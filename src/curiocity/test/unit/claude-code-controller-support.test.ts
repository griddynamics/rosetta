import { describe, expect, it } from 'vitest';
import { ClaudeCodeAdapter } from '../../src/agents/claude-code/adapter';
import { controllerOutputSchema } from '../../src/interaction/controller';
import type { TerminalSession } from '../../src/terminal/session';

const adapter = new ClaudeCodeAdapter();

describe('claude-code support for the case controller', () => {
  it('parseStopSignal keeps background_tasks (2.1.305 Stop payload)', () => {
    const sig = adapter.parseStopSignal(
      JSON.stringify({
        session_id: 's',
        last_assistant_message: 'LAUNCHED',
        background_tasks: [{ id: 'a6', type: 'subagent', status: 'running', description: 'Sleep spike test' }],
      }),
    );
    expect(sig?.backgroundTasks).toEqual([{ id: 'a6', type: 'subagent', status: 'running', description: 'Sleep spike test' }]);
    expect(adapter.parseStopSignal(JSON.stringify({ session_id: 's', last_assistant_message: 'x' }))?.backgroundTasks).toBeUndefined();
  });

  it('captureUsageScreen types /usage, Enter, waits for the panel, returns it, Esc', async () => {
    const writes: string[] = [];
    const panel = 'Session\nTotal cost: $0.1624\nUsage by model: claude-sonnet-5-5: 1.6k input';
    const session = {
      hasExited: false,
      write: async (x: string) => {
        writes.push(x);
      },
      snapshot: () => (writes.includes('\r') ? panel : '❯ /usage'),
    } as unknown as TerminalSession;
    const screen = await adapter.captureUsageScreen(session);
    expect(screen).toBe(panel);
    expect(writes).toEqual(['/usage', '\r', '\x1b']);
  }, 10_000);
});

describe('controller output contract', () => {
  it.each([
    [{ action: 'send', text: 'Continue.', kind: 'method-step' }, true],
    [{ action: 'send', text: '', kind: 'answer' }, false],
    [{ action: 'send', text: 'x', kind: 'chat' }, false],
    [{ action: 'wait', costUsd: 0.01 }, true],
    [{ action: 'end', status: 'infra-fail' }, true],
    [{ action: 'usage' }, true],
    [{ action: 'end', costUsd: -1 }, false],
  ])('%j → valid %s', (out, ok) => {
    expect(controllerOutputSchema.safeParse(out).success).toBe(ok);
  });
});
