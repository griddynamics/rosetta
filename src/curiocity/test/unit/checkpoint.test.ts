import { describe, expect, it } from 'vitest';
import { ClaudeCodeAdapter } from '../../src/agents/claude-code/adapter';
import { CheckpointTurn } from '../../src/interaction/checkpoint-turn';
import { CheckpointError, CheckpointTimeout, runCheckpoint } from '../../src/interaction/checkpoint';

const sessionId = 'test-session';
const input = {
  index: 1, stopAt: 123, agentPureMs: 42, sessionId, caseName: 'case', agentId: 'mock',
  repeat: 1, lastMessage: 'Done.', caseDir: '.', workspacePath: '.', ctrlDir: '.', transcriptPath: '',
  qna: [], idleContinuations: [], waits: 0, waitedMs: 0,
};

function run(code: string, deadlineAt = Date.now() + 2000) {
  return runCheckpoint({
    config: { command: process.execPath, args: ['--input-type=module', '-e', code], timeoutSec: 2, captureUsage: false },
    cwd: process.cwd(), env: {},
  }, input, deadlineAt);
}

describe('checkpoint command contract', () => {
  it('passes the captured turn to a case command', async () => {
    const reply = await run(`
      let input = '';
      for await (const chunk of process.stdin) input += chunk;
      const { lastMessage, agentPureMs } = JSON.parse(input);
      console.log(JSON.stringify({ action: 'follow-up', text: lastMessage + ' ' + agentPureMs }));
    `);
    expect(reply).toEqual({ action: 'follow-up', text: 'Done. 42' });
  });

  it('accepts a wait reply with a whole-second recheck delay', async () => {
    const reply = await run("console.log(JSON.stringify({ action: 'wait', recheckAfterSec: 30, reason: 'validator running' }))");
    expect(reply).toEqual({ action: 'wait', recheckAfterSec: 30, reason: 'validator running' });
  });

  it('tells the command how long it has already waited', async () => {
    const reply = await runCheckpoint({
      config: { command: process.execPath, args: ['--input-type=module', '-e', `
        let raw = ''; for await (const chunk of process.stdin) raw += chunk;
        const { waits, waitedMs } = JSON.parse(raw);
        console.log(JSON.stringify({ action: 'follow-up', text: waits + ':' + waitedMs }));
      `], timeoutSec: 2, captureUsage: false },
      cwd: process.cwd(), env: {},
    }, { ...input, waits: 2, waitedMs: 9000 }, Date.now() + 2000);
    expect(reply).toEqual({ action: 'follow-up', text: '2:9000' });
  });

  it.each([
    "console.log(JSON.stringify({ action: 'wait' }))",
    "console.log(JSON.stringify({ action: 'wait', recheckAfterSec: 0 }))",
    "console.log(JSON.stringify({ action: 'wait', recheckAfterSec: 1.5 }))",
    "console.log(JSON.stringify({ action: 'wait', recheckAfterSec: 5, text: 'extra' }))",
    "console.log('unstructured output')",
    "console.log(JSON.stringify({ action: 'follow-up', text: ' ' }))",
    "console.log(JSON.stringify({ action: 'send', text: 'unknown action' }))",
    "process.stdout.write('a'.repeat(1024 * 1024 + 1))",
    'process.exit(2)',
  ])('rejects invalid command output or failure', async (code) => {
    await expect(run(code)).rejects.toBeInstanceOf(CheckpointError);
  });

  it('bounds a nonresponding process by the earlier trial deadline', async () => {
    await expect(run('setInterval(() => {}, 1000)', Date.now() + 75)).rejects.toBeInstanceOf(CheckpointTimeout);
  });
});

describe('late completion hooks on the Claude transcript', () => {
  const agent = new ClaudeCodeAdapter();
  const user = (text: string) => JSON.stringify({ type: 'user', message: { role: 'user', content: text } });
  const assistant = (...text: string[]) => JSON.stringify({
    type: 'assistant', message: { role: 'assistant', content: text.map((part) => ({ type: 'text', text: part })) },
  });
  const stop = { sessionId, lastAssistantMessage: 'All done.' };
  const old = [user('Task'), assistant('All done.')];
  const events = (...extra: string[]) => agent.parseEvents([...old, ...extra].join('\n'));

  it('drops stale copies until the same reply is observed on the new turn', () => {
    const boundary = new CheckpointTurn(events().length, 'Recheck');
    expect(boundary.take([stop], events())).toEqual([]);
    expect(boundary.take([stop], events(user('Recheck')))).toEqual([]);
    // A hook can beat its own transcript flush. Multiple Claude text blocks
    // constitute one message. The retained Stop now belongs to the new turn.
    expect(boundary.take([], events(user('Recheck'), assistant('All', 'done.')))).toEqual([stop]);
    expect(boundary.take([], events(user('Recheck'), assistant('All', 'done.')))).toEqual([]);
  });

  it.each(['9631', 'f85f', '81d7'])('correlates pasted prompt %s and a final hook across Claude background notifications', (id) => {
    const prompt = 'Check the following.\n\n1. Reopen the product.\n2. Verify its fields.';
    const boundary = new CheckpointTurn(events().length, prompt);
    const pasted = `\n\n<pasted_content id="${id}">\n${prompt}\n</pasted_content id="${id}">\n`;
    const notification = user('<task-notification><status>completed</status></task-notification>');
    const fresh = events(user(pasted), notification, assistant('All done.'), notification);
    expect(fresh[old.length]?.payload).toMatchObject({ text: pasted, submittedText: prompt });
    expect(boundary.take([stop], fresh)).toEqual([stop]);
  });

  it('does not correlate a pasted prompt with mismatched envelope ids', () => {
    const prompt = 'Recheck';
    const boundary = new CheckpointTurn(events().length, prompt);
    const fresh = events(user(`<pasted_content id="f85f">\n${prompt}\n</pasted_content id="81d7">`), assistant('All done.'));
    expect(boundary.take([stop], fresh)).toEqual([]);
  });

  it('retains a genuine question until its prompt and assistant text flush, discarding different old finals', () => {
    const boundary = new CheckpointTurn(0, 'Recheck');
    const stale = { sessionId, lastAssistantMessage: 'An earlier job finished.' };
    const question = { sessionId, lastAssistantMessage: 'Which product?' };
    expect(boundary.take([stop, stale, question], events(assistant(stale.lastAssistantMessage)))).toEqual([]);
    expect(boundary.take([], events(user('Recheck')))).toEqual([]);
    expect(boundary.hasAssistantReply(events(user('Recheck')))).toBe(false);
    const fresh = events(user('Recheck'), assistant(question.lastAssistantMessage));
    expect(boundary.hasAssistantReply(fresh)).toBe(true);
    expect(boundary.take([], fresh)).toEqual([question]);
    expect(boundary.take([question, stale], fresh)).toEqual([]);
  });
});
