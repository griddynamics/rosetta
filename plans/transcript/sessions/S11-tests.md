# S11 — Tests and test review (coding-flow tests, review_tests)

- **Depends on:** H1 approved.
- **Parallel:** no.
- **Executor:** engineer (sonnet), then a reviewer subagent (fresh), then fixes.

## Do
1. Bring tests up to date with the S10 changes: every AC of the 54 units has a test naming its id; coverage ≥ 90/90; perf green; `typecheck:tests` green.
2. **Reviewer:**
   - weak assertions;
   - fake-dialect-only tests where a dialect fixture is needed;
   - internal mocks (allowed: fs paths, the sqlite loader);
   - flakiness (3 runs);
   - the real-content scan passes.
3. Fix the findings; write `S11-handoff.md`.

## Checklist
- [ ] AC → test matrix.
- [ ] 3 consecutive green runs.
- [ ] `coding-flow-state.md` updated.
