# S4 — Claude dialect: vertical slice on real data

- **Depends on:** S3e (S3c done).
- **Parallel:** no.
- **Executor:** engineer (sonnet).
- **Gate:** full.

## Goal
The first real dialect runs the engine on a real Claude session before the contract is frozen, so contract defects surface now.

## Owns
- `T/dialects/claude.ts`, `T/tables/claude.ts`, `T/session/sidecars/claude.ts`
- `src/rosettify/tests/fixtures/transcript/claude.ts`, `src/rosettify/tests/unit/transcript/dialects/claude*.test.ts`
- `src/rosettify/tests/dev/run-engine.mjs` (dev runner over `dist/`; not a test)
- Contract files `T/types.ts`, `T/dialects/types.ts` (patches allowed, listed in the handoff).

## Inputs
- SPECS §4.3 claude column (`transcript-SPECS.md:237-267`), §4.1-4.2 (`:124-236`).
- `formats-claude.md` §1-12; `oracle-qa/README.md:30-39` (wins on conflict).

## Do
1. **Dialect, table, sidecars** per SPECS §4.3. Traps from the profile:
   - group usage = last record; `<synthetic>` → `apiError`;
   - `origin`-less fallback decided at thread end;
   - `queued_command` counted, not a prompt;
   - first records may be `last-prompt` etc.;
   - spawn link via `toolUseResult.agentId`; `meta.model` alias;
   - `persistedOutputPath` outside → pointer;
   - `async_hook_response`;
   - unpaired-looking results without `toolUseResult`.
2. **Fixtures:** main; nested subagents; fork pair with shared uuids; meta; tool-results; `path.win32` variants of `mainFileOf`/discover.
3. **Dev run** on real Claude `<claude-medium>` (medium; path in `oracle-qa/<claude-medium>.json` `files`), read-only. Dump analyzer counts (threads, turns, model calls, tokens, tool calls, failures) to `agents/TEMP/transcript/dev/`. Compare with that key's answers; list mismatches. Fix the dialect, or patch the contract and list the patch.

- **Diagnostics facts** (SPECS §4.3.1 claude column, `transcript-SPECS.md:268-288`): `callRoles`, `instructionPaths`, `notificationKinds` table rows; facts `intervention`, `block`, `plan`, `instruction`, `assistantText`, `durations`, `result.outputChars/errorText/timedOut/isError`, `call.shellVerb/inputKey/timeoutMs`, `spawn.promptWords/mode`; capabilities for each unit the format does not record. Tests per unit: 0052, 0059, 0075, 0076, 0077, 0078, 0079, 0084, 0085, 0086, 0087, 0088, 0089, 0096 (instructionPaths).

## Done when
full gate green; the dev-run comparison is in `S4-handoff.md` (counts only, no session text).

## Checklist
- [ ] Tests: 0012.AC1, 0015.AC1, 0016.AC1, 0017.AC1, 0022.AC1-AC4, 0023.AC1, 0040.AC2, 0050.AC1, 0051.AC1, 0061.AC1, 0066.AC1, 0068.AC1/AC4, 0073.AC1, 0080.AC1, 0082.AC2, 0083.AC2.
- [ ] Coverage report; `coding-flow-state.md`.

FR: 0012, 0015, 0016, 0017, 0022, 0023, 0042, 0050, 0051, 0066, 0068, 0069, 0073, 0080, 0082, 0083; diagnostics 0052, 0059, 0075, 0076, 0077, 0078, 0079, 0084, 0085, 0086, 0087, 0088, 0089, 0096 (instructionPaths).
