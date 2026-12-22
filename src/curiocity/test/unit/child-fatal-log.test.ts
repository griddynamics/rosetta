import { EventEmitter } from 'node:events';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// A stand-in for the forked Curion: the test drives its IPC messages and exit by hand.
class FakeChild extends EventEmitter {
  pid = 4242;
  stdout = new EventEmitter();
  stderr = new EventEmitter();
  sent: unknown[] = [];
  send(msg: unknown): boolean {
    this.sent.push(msg);
    return true;
  }
  kill(): boolean {
    return true;
  }
}

let fake: FakeChild;
vi.mock('node:child_process', () => ({ fork: () => fake }));

import { runChildTrial } from '../../src/orchestrator/child';
import type { TrialSpec } from '../../src/shared/ipc';

const spec = { caseName: 'c', agentId: 'claude-code', repeat: 1, timeoutSec: 60 } as unknown as TrialSpec;

describe('runChildTrial: a child that fails after the agent finished', () => {
  beforeEach(() => {
    fake = new FakeChild();
  });

  it('logs the fatal text and the child output, and reports launch-error', async () => {
    const logs: string[] = [];
    const done = runChildTrial({ spec, childEnv: {}, timeoutMs: 60_000, onLog: (m) => logs.push(m) });
    fake.stderr.emit('data', Buffer.from('uncaught: boom\n'));
    fake.emit('message', { type: 'fatal', error: "Error: EACCES: permission denied, rmdir '/tmp/ws/saleor/__pycache__'" });
    fake.emit('exit', 0, null);
    const { result, wroteArtifacts } = await done;

    expect(result.status).toBe('launch-error');
    expect(wroteArtifacts).toBe(false);
    const text = logs.join('\n');
    expect(text).toContain('child fatal (c×claude-code#1): Error: EACCES');
    expect(text).toContain('child exited without a result');
    expect(text).toContain('code=0 signal=null status=launch-error');
    expect(text).toContain('uncaught: boom');
  });

  it('says so when the child died without any fatal message', async () => {
    const logs: string[] = [];
    const done = runChildTrial({ spec, childEnv: {}, timeoutMs: 60_000, onLog: (m) => logs.push(m) });
    fake.emit('exit', null, 'SIGKILL');
    const { result } = await done;
    expect(result.status).toBe('agent-crash');
    expect(logs.join('\n')).toContain('signal=SIGKILL status=agent-crash (no fatal message received)');
  });

  it('logs a child error event', async () => {
    const logs: string[] = [];
    const done = runChildTrial({ spec, childEnv: {}, timeoutMs: 60_000, onLog: (m) => logs.push(m) });
    fake.emit('error', new Error('spawn failed'));
    fake.emit('exit', 1, null);
    await done;
    expect(logs.join('\n')).toContain('child error (c×claude-code#1): Error: spawn failed');
  });

  it('stays quiet when the child delivers a result', async () => {
    const logs: string[] = [];
    const done = runChildTrial({ spec, childEnv: {}, timeoutMs: 60_000, onLog: (m) => logs.push(m) });
    fake.emit('message', {
      type: 'result',
      result: { schemaVersion: 2, agent: 'claude-code', case: 'c', repeat: 1, status: 'passed', evaluators: [], turnCount: 1, qna: [] },
    });
    fake.emit('exit', 0, null);
    const { result, wroteArtifacts } = await done;
    expect(result.status).toBe('passed');
    expect(wroteArtifacts).toBe(true);
    expect(logs).toEqual([]);
  });
});
