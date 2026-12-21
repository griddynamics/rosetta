import { performance } from 'node:perf_hooks';
import { describe, expect, test } from 'vitest';
import {
  evaluateDangerous,
  stripTrailingDotsAndSpaces,
  trimTrailingSlashes,
} from '../src/hooks/dangerous-actions/evaluate';
import type { HookContext } from '../src/runtime/types';

/**
 * Path normalisation trims trailing runs (`/`, and `.` or space on a Windows segment). A regex
 * anchored at `$` retries from every start position when the run is not at the end of the
 * string, so the cost grows with the square of the input. These tests pin two things: the trims
 * stay linear (scaling cases) and they keep the result of the regex they replaced (equivalence).
 */

// Same context, budget and warm-up as dangerous-actions-matcher-scaling.test.ts.
const writeCtx = (filePath: string): HookContext => ({
  ide: 'claude-code',
  event: 'PreToolUse',
  toolKind: 'write',
  toolName: 'Write',
  filePath,
  cwd: '/proj',
  sessionId: null,
  toolInput: { file_path: filePath, content: 'x' },
});

const LATENCY_BUDGET_MS = 250;
// A quadratic trim takes seconds on these inputs, and a synchronous test cannot be interrupted:
// the explicit timeout keeps a slow run failing on the latency assertion, not on the timeout.
const SLOW_BASE_TIMEOUT_MS = 120_000;

// Frozen copies of the regex versions the helpers replaced (the equivalence reference).
const referenceTrimSlashes = (value: string): string => value.replace(/\/+$/, '');
function referenceStripDotsAndSpaces(segment: string): string {
  const stripped = segment.replace(/[. ]+$/, '');
  if (stripped !== '') return stripped;
  const dotsOnly = segment.replace(/ +/g, '');
  return /^\.{1,2}$/.test(dotsOnly) ? dotsOnly : segment;
}

function timedDecision(filePath: string): { result: ReturnType<typeof evaluateDangerous>; elapsedMs: number } {
  for (let i = 0; i < 100; i += 1) {
    evaluateDangerous(writeCtx('/tmp/x'));
  }
  const start = performance.now();
  const result = evaluateDangerous(writeCtx(filePath));
  return { result, elapsedMs: performance.now() - start };
}

describe('trailing-run trims on adversarial paths', () => {
  // A run that does not reach the end of the string (tail `x`) forces a backtracking regex to
  // retry from every start position. Each input is at least 40 000 characters.
  const cases: Array<[string, string]> = [
    ['Windows drive, `. ` run', 'C:\\u\\' + '. '.repeat(20_000) + 'x'],
    ['Windows drive, `/` run', 'C:\\u' + '/'.repeat(40_000) + 'x'],
    ['Windows drive, `\\` run', 'C:\\u' + '\\'.repeat(40_000) + 'x'],
    ['UNC, separator run', '\\\\h' + '\\/'.repeat(20_000) + 'x'],
    ['`~\\`, separator run', '~\\u' + '\\/'.repeat(20_000) + 'x'],
    ['`%USERPROFILE%\\`, separator run', '%USERPROFILE%\\u' + '\\/'.repeat(20_000) + 'x'],
    ['POSIX, `/` run', '/u' + '/'.repeat(40_000) + 'x'],
    // Already linear before the change: kept as regression guards.
    ['guard: Windows drive, `:` run (ADS)', 'C:\\u\\a' + ':'.repeat(40_000) + 'x'],
    ['guard: Windows drive, mixed `. /\\:` run', 'C:\\u\\' + '. /\\:'.repeat(10_000) + 'x'],
    ['guard: POSIX, `. ` run', '/u/' + '. '.repeat(20_000) + 'x'],
    ['guard: POSIX, mixed `. /\\:` run', '/u/' + '. /\\:'.repeat(10_000) + 'x'],
  ];

  test.each(cases)(
    '%s stays within the PreToolUse latency budget',
    (_name, filePath) => {
      expect(filePath.length).toBeGreaterThanOrEqual(40_000);
      const { result, elapsedMs } = timedDecision(filePath);

      expect(result).toBeNull();
      expect(elapsedMs).toBeLessThan(LATENCY_BUDGET_MS);
    },
    SLOW_BASE_TIMEOUT_MS,
  );
});

describe('trimTrailingSlashes equals the regex it replaced', () => {
  test.each([
    '',
    '/',
    '///',
    'a',
    'a/',
    'a///',
    '/a',
    '//a//b//',
    '/home/u/.ssh/id_rsa///',
    'a/x',
    'a\\',
  ])('example %j', (value) => {
    expect(trimTrailingSlashes(value)).toBe(referenceTrimSlashes(value));
  });
});

describe('stripTrailingDotsAndSpaces equals the regex version it replaced', () => {
  test.each([
    'config. ',
    'config...',
    'id_rsa . .',
    '.',
    '..',
    '.. ',
    '. ',
    '...',
    '  ',
    '. . .',
    '',
    'a',
    ' a',
    '.a',
    'a b',
    'a\t',
  ])('example %j', (segment) => {
    expect(stripTrailingDotsAndSpaces(segment)).toBe(referenceStripDotsAndSpaces(segment));
  });
});

describe('exhaustive equivalence over a small alphabet', () => {
  // Every string of length 0-6 over `. /\:ax` (7^0 + ... + 7^6 = 137 257 strings).
  const alphabet = ['.', ' ', '/', '\\', ':', 'a', 'x'];
  function* strings(maxLength: number): Generator<string> {
    let level: string[] = [''];
    yield '';
    for (let length = 1; length <= maxLength; length += 1) {
      const next: string[] = [];
      for (const prefix of level) {
        for (const ch of alphabet) next.push(prefix + ch);
      }
      for (const value of next) yield value;
      level = next;
    }
  }

  test('both trims return what the regex versions returned', () => {
    // Compare first and assert once per mismatch: 137 257 strings stay fast under load.
    const mismatches: string[] = [];
    let checked = 0;
    for (const value of strings(6)) {
      if (
        trimTrailingSlashes(value) !== referenceTrimSlashes(value) ||
        stripTrailingDotsAndSpaces(value) !== referenceStripDotsAndSpaces(value)
      ) {
        mismatches.push(JSON.stringify(value));
      }
      checked += 1;
    }
    expect(mismatches.slice(0, 10)).toEqual([]);
    expect(checked).toBe(137_257);
  }, 60_000);
});
