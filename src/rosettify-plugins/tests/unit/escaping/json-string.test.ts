// PARITY-1 — JSON string escaping for additionalContext payload
import { describe, it, expect } from 'vitest';
import { jsonStringEscape, buildHookPayloadJson, buildCopilotHookPayloadJson } from '../../../src/escaping/json-string.js';

describe('jsonStringEscape', () => {
  it('escapes backslash as \\\\', () => {
    expect(jsonStringEscape('\\')).toBe('\\\\');
  });

  it('escapes double-quote as \\"', () => {
    expect(jsonStringEscape('"')).toBe('\\"');
  });

  it('escapes newline as \\n', () => {
    expect(jsonStringEscape('\n')).toBe('\\n');
  });

  it('escapes tab as \\t', () => {
    expect(jsonStringEscape('\t')).toBe('\\t');
  });

  it('escapes carriage return as \\r', () => {
    expect(jsonStringEscape('\r')).toBe('\\r');
  });

  it('passes through regular characters unchanged', () => {
    expect(jsonStringEscape('Hello, World!')).toBe('Hello, World!');
  });

  it('handles empty string', () => {
    expect(jsonStringEscape('')).toBe('');
  });

  it('handles Unicode characters above control range', () => {
    expect(jsonStringEscape('café')).toBe('café');
  });

  it('escapes control characters as \\uXXXX', () => {
    // 0x01 is a control char
    const result = jsonStringEscape('\x01');
    expect(result).toBe('\\u0001');
  });
});

describe('buildHookPayloadJson', () => {
  it('produces compact JSON payload object', () => {
    const result = buildHookPayloadJson('Hello World', 'SessionStart');
    expect(result).toBe(
      '{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"Hello World"}}'
    );
  });

  it('escapes newlines in additionalContext', () => {
    const result = buildHookPayloadJson('Line1\nLine2', 'SessionStart');
    expect(result).toContain('"additionalContext":"Line1\\nLine2"');
  });

  it('escapes double quotes in additionalContext', () => {
    const result = buildHookPayloadJson('Say "hello"', 'SessionStart');
    expect(result).toContain('\\"hello\\"');
  });

  it('escapes backslashes in additionalContext', () => {
    const result = buildHookPayloadJson('path\\to\\file', 'SessionStart');
    expect(result).toContain('path\\\\to\\\\file');
  });
});

// Bug 2 (docs/hooks/copilot.md): Copilot needs additionalContext at BOTH top-level
// (Copilot CLI honors this) AND nested in hookSpecificOutput (VS Code honors this).
describe('buildCopilotHookPayloadJson', () => {
  it('produces compact JSON payload with BOTH top-level and nested additionalContext', () => {
    const result = buildCopilotHookPayloadJson('Hello World', 'SessionStart');
    expect(result).toBe(
      '{"additionalContext":"Hello World","hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"Hello World"}}'
    );
  });

  it('is valid JSON', () => {
    const result = buildCopilotHookPayloadJson('Say "hello"\nLine2', 'SessionStart');
    expect(() => JSON.parse(result)).not.toThrow();
    const parsed = JSON.parse(result);
    expect(parsed.additionalContext).toBe('Say "hello"\nLine2');
    expect(parsed.hookSpecificOutput.additionalContext).toBe('Say "hello"\nLine2');
  });
});

// T1 — FR-HOOK-0005 AC6, FR-HOOK-0010 AC2: the event name is a value argument; SessionStart output
// is byte-identical to the pre-change literal, SubagentStart differs only in the event name.
describe('hook payload builders — event name as a value (T1)', () => {
  it('buildHookPayloadJson: SessionStart equals the pre-change literal; SubagentStart swaps only the event', () => {
    expect(buildHookPayloadJson('x', 'SessionStart')).toBe(
      '{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"x"}}'
    );
    expect(buildHookPayloadJson('x', 'SubagentStart')).toBe(
      '{"hookSpecificOutput":{"hookEventName":"SubagentStart","additionalContext":"x"}}'
    );
  });

  it('buildCopilotHookPayloadJson: event is nested only; top-level has none; SessionStart equals the pre-change literal', () => {
    expect(buildCopilotHookPayloadJson('x', 'SessionStart')).toBe(
      '{"additionalContext":"x","hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"x"}}'
    );
    const sub = JSON.parse(buildCopilotHookPayloadJson('x', 'SubagentStart'));
    expect(sub).toEqual({
      additionalContext: 'x',
      hookSpecificOutput: { hookEventName: 'SubagentStart', additionalContext: 'x' },
    });
    expect('hookEventName' in sub).toBe(false);
  });
});
