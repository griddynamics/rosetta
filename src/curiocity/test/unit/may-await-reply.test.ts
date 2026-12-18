import { describe, expect, it } from 'vitest';
import { mayAwaitReply } from '../../src/interaction/engine';

describe('mayAwaitReply — completion marker must not swallow a turn-final ask', () => {
  it('is true for a message ending with a question mark', () => {
    expect(mayAwaitReply('Which database should the endpoint check?')).toBe(true);
  });

  it('is true for an approval gate that asks for an explicit reply without a question mark', () => {
    expect(
      mayAwaitReply('The spec and plan are **pending review**. Reply `Approve, the plan and specs were reviewed` to proceed.'),
    ).toBe(true);
    expect(mayAwaitReply('To approve the implementation, reply with exactly: "Yes, I approve the implementation".')).toBe(true);
  });

  it('is false for a plain completion summary and for null', () => {
    expect(mayAwaitReply('GET /api/health now returns HTTP 200. All 3 tests pass.')).toBe(false);
    expect(mayAwaitReply(null)).toBe(false);
  });

  it('only looks at the tail of a long message', () => {
    const early = 'Reply `yes` to proceed.\n' + 'Implemented and verified the change. '.repeat(30) + 'Done.';
    expect(mayAwaitReply(early)).toBe(false);
  });
});
