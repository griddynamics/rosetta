// Reads the operator check's `result.md` (checks/execute/small-task-execute.md, Phase 5):
// one line per case, `TC-001 | PASS` or `TC-001 | FAIL | step ...`, and the same for TC-002.
// The small task has exactly these two required cases, so an overall `pass` needs an
// unambiguous PASS for BOTH. A missing case, a case with both PASS and FAIL, or text that has
// no verdict line at all is NOT a pass: it is reported as `incomplete`.
//
// No dependencies (D6).

export const REQUIRED_CASES = ['TC-001', 'TC-002'];

/** `{ kind, failed?, missing?, conflicting? }` with kind one of:
 *   - `blocked`    empty result or a `BLOCKED` marker (protocol: stops the UI verdict);
 *   - `fail`       at least one case has a FAIL line (and no PASS for that same case);
 *   - `incomplete` no FAIL, but a required case has no verdict or a conflicting one;
 *   - `pass`       every required case has PASS lines only. Repeated identical PASS lines are fine. */
export function parseOperatorResult(text) {
  const res = String(text || '');
  if (!res.trim() || /^(?:TC-00[12]\s*\|\s*)?BLOCKED\b/m.test(res)) return { kind: 'blocked' };
  const verdicts = Object.fromEntries(REQUIRED_CASES.map((c) => [c, new Set()]));
  for (const [, id, value] of res.matchAll(/^(TC-00[12])[ \t]*\|([^\n]*)/gm)) {
    const verdict = value.trim();
    verdicts[id].add(verdict === 'PASS' ? 'PASS' : /^FAIL(?:\s*\||$)/.test(verdict) ? 'FAIL' : 'invalid');
  }
  const conflicting = REQUIRED_CASES.filter((c) => verdicts[c].has('invalid') || (verdicts[c].has('PASS') && verdicts[c].has('FAIL')));
  const failed = REQUIRED_CASES.filter((c) => verdicts[c].has('FAIL') && !verdicts[c].has('PASS'));
  const missing = REQUIRED_CASES.filter((c) => verdicts[c].size === 0);
  if (conflicting.length) return { kind: 'incomplete', conflicting, missing };
  if (failed.length) return { kind: 'fail', failed };
  if (missing.length) return { kind: 'incomplete', conflicting: [], missing };
  return { kind: 'pass' };
}
