# S8a — Copilot CLI + VS Code dialects + workspace sidecars (contract-patch owner)

- **Depends on:** S7b.
- **Parallel:** with S8b. In-group gate.
- **Executor:** engineer (sonnet).
- **Frozen except through this session:** `T/types.ts`, `T/dialects/types.ts` (contract-patch path, PLAN). Frozen for both: `T/engine/**`, `T/heuristics/**`, `T/dialects/index.ts`.

## Owns
- `T/dialects/copilot-{cli,vscode}.ts`, `T/tables/copilot.ts`, `T/session/sidecars/copilot.ts`
- `src/rosettify/tests/fixtures/transcript/copilot.ts`, `src/rosettify/tests/unit/transcript/dialects/copilot*.test.ts`
- Contract patches requested by S8b or itself (additive only, logged in `S8a-handoff.md`).

## Inputs
- SPECS §4.3 copilot columns (`transcript-SPECS.md:237-267`).
- `formats-copilot.md` S1, S4, §14; `oracle-qa/README.md:51-53`.

## Do
1. **CLI dialect.**
   - classify: `events.jsonl` + `session.start`. Another name with `session.start`, or a jb partition → `unsupported_store`.
   - Inline threads by `agentId`; line positions.
   - `endSession` shutdown sums.
2. **VS Code dialect:**
   - classify, `twinOf` (`path.win32` tests); replay 0/1/2 (`i` → `stale_refs`);
   - entries `i` / `i.j`; `subAgentInvocationId` threads;
   - `errorDetails`/`isCanceled` → turn end status.
3. **Table:** both stores.
4. **Sidecars:** `workspace.yaml` minimal reader (block scalars; failure → `sidecar_unreadable`); `workspace.json`.
5. **Fixtures** per the oracle shapes `<copilot-cli-1>`, `<copilot-vscode-1>`; `.json` with and without twin.

- **Diagnostics facts** (SPECS §4.3.1 copilot-cli and copilot-vscode column, `transcript-SPECS.md:268-288`): `callRoles`, `instructionPaths`, `notificationKinds` table rows; facts `intervention`, `block`, `plan`, `instruction`, `assistantText`, `durations`, `result.outputChars/errorText/timedOut/isError`, `call.shellVerb/inputKey/timeoutMs`, `spawn.promptWords/mode`; capabilities for each unit the format does not record. Tests per unit: 0052, 0059, 0075, 0077, 0079, 0084, 0085, 0086, 0087, 0096 (instructionPaths); 0076/0089 not recorded.

## Rules
- Tests import the own dialect module directly, not `T/dialects/index.ts` (a sibling's half-written file breaks that import).
- A contract patch must be additive, typecheck the whole package, and be announced to the orchestrator before S8b continues.

## Checklist
- [ ] Tests: 0002.AC2-AC3, 0012.AC2, 0016.AC3, 0022 (workspace.yaml / workspace.json read + unreadable warning), 0023.AC3, 0042.AC3-AC4, 0043.AC2, 0050.AC3, 0068.AC3, 0083.AC1, 0092.AC6.
- [ ] Coverage report; `coding-flow-state.md`; `S8a-handoff.md`.

FR: 0002, 0012, 0016, 0022, 0023, 0042, 0043, 0050, 0066, 0068, 0069, 0073, 0080, 0082, 0083; diagnostics 0052, 0059, 0075, 0077, 0079, 0084, 0085, 0086, 0087, 0096 (instructionPaths); 0076/0089 not recorded.
