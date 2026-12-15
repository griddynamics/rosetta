# V1 — Implementation validation (coding-flow impl_validation, validator)

- **Depends on:** S10.
- **Parallel:** no.
- **Executor:** validator subagent (fresh).

## Do
1. Validate the implementation against SPECS and TRANSCRIPT.md: git changes, unit → code → test matrix (54 units), gaps.
2. Run the built CLI locally on one small real session per agent/store (read-only). Check each output's shape against SPECS §6 and that the CLI and MCP results are identical.
3. Run the real-content scan on `git diff`.
4. Report to `V1-handoff.md` (pass/fail per unit, gaps with evidence).

## Done when
The report is written; failures go back to the orchestrator before H1.

## Checklist
- [ ] 54-unit matrix.
- [ ] Local runs recorded (counts only).
- [ ] `coding-flow-state.md` updated.
