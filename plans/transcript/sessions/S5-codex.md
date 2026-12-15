# S5 — Codex dialect; contract freeze

- **Depends on:** S4.
- **Parallel:** no.
- **Executor:** engineer (sonnet).
- **Gate:** full.

## Owns
- `T/dialects/codex.ts`, `T/tables/codex.ts`
- `src/rosettify/tests/fixtures/transcript/codex.ts`, `src/rosettify/tests/unit/transcript/dialects/codex*.test.ts`
- Contract files (patch, then FREEZE at session end).

## Inputs
- SPECS §4.3 codex column (`transcript-SPECS.md:237-267`).
- `formats-codex.md` §1-12; `oracle-qa/README.md:40-50`.

## Do
1. **Store and threads:**
   - store root rule (`node:path`, `path.relative`; win32 tests), `codex_root`;
   - first-record-only scan; transitive linking;
   - continuation join by `ordinal`; overlap once; `f<k>l<n>`.
2. **Facts:**
   - turns by `turn_id`;
   - `token_usage_record`, else deduped `token_count`; model of the turn;
   - failures by layer; spawn args; `agent_message`;
   - copy key `turn_id` over the ancestor chain.
3. **Table:** discriminators; MCP name normalization; exclude/opaque; injected tags; capabilities.
4. **Fixtures:** continuation in another day folder with 7 overlapping ordinals; guardian without parent; fork child; eval folder.
5. **Dev run** on real Codex `<codex-1>` (read-only) with the S4 runner; compare with its key.
6. **Freeze** the contract and record it in `S5-handoff.md`.

- **Diagnostics facts** (SPECS §4.3.1 codex column, `transcript-SPECS.md:268-288`): `callRoles`, `instructionPaths`, `notificationKinds` table rows; facts `intervention`, `block`, `plan`, `instruction`, `assistantText`, `durations`, `result.outputChars/errorText/timedOut/isError`, `call.shellVerb/inputKey/timeoutMs`, `spawn.promptWords/mode`; capabilities for each unit the format does not record. Tests per unit: 0052, 0059, 0075, 0076, 0077, 0078, 0079, 0084, 0085, 0086, 0087, 0088, 0089, 0096 (instructionPaths).

## Traps
- Only line 1 of store rollouts is scanned; the deeper head read applies to session files only.
- Cumulative fields are never summed per file.
- `exec` JS is not shell-parsed.
- `subagent_history_start_ordinal` only confirms; other copy decisions are heuristic.

## Checklist
- [ ] Tests: 0015.AC2-AC5, 0016.AC2, 0017.AC2, 0036.AC1, 0037.AC1-AC2, 0042.AC1-AC2, 0050.AC2, 0051.AC2, 0060.AC1, 0061.AC2, 0063.AC2, 0066.AC3, 0068.AC2, 0070.AC1, 0073.AC2, 0080.AC2, 0082.AC1, 0092.AC5.
- [ ] Coverage report; `coding-flow-state.md`.

FR: 0012, 0015, 0016, 0017, 0036, 0042, 0050, 0051, 0066, 0068, 0069, 0073, 0080, 0082, 0083; diagnostics 0052, 0059, 0075, 0076, 0077, 0078, 0079, 0084, 0085, 0086, 0087, 0088, 0089, 0096 (instructionPaths).
