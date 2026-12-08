# R1 — Code review (coding-flow review_code)

- **Depends on:** S9.
- **Parallel:** no.
- **Executor:** orchestrator spawns a reviewer subagent (fresh), then an engineer for fixes.

## Do
1. **Review** `src/rosettify/src/commands/transcript/**`, the registry, cli and tests against TRANSCRIPT.md (54 units), SPECS, AN §3, and FR-ARCH-0004/0008/0016, FR-HELP-0002, NFR-STAB-0002, NFR-PORT-0001. Give the reviewer the code and the contract, not the author's conclusions.
2. **Findings** → `R1-handoff.md` (severity, file:symbol, FR id).
3. **Fix** blocking/major; re-run the S9 gate.

## Checklist
- [ ] Unit → code → test matrix.
- [ ] No agent branches in `engine/`.
- [ ] No stdio, network or writes under `T/`.
- [ ] Ids only in comments.
- [ ] `coding-flow-state.md` updated.
