# S8b — Cursor dialect + SQLite

- **Depends on:** S7b.
- **Parallel:** with S8a. In-group gate.
- **Executor:** engineer (sonnet).
- **Frozen:** `T/types.ts`, `T/dialects/types.ts` (request patches via the orchestrator → S8a), `T/engine/**`, `T/heuristics/**`, `T/dialects/index.ts`.

## Owns
- `T/dialects/cursor.ts`, `T/tables/cursor.ts`, `T/session/sqlite.ts`
- `src/rosettify/tests/fixtures/transcript/cursor.ts`, `src/rosettify/tests/unit/transcript/dialects/cursor*.test.ts`

## Inputs
- SPECS §4.3 cursor column (`transcript-SPECS.md:237-267`), §2 (`:27-40`).
- `formats-cursor.md` §1-14; `oracle-qa/README.md:55`; AN §1 probe (`architecture-notes.md:18-47`).

## Do
1. **Dialect:**
   - classify, `mainFileOf` (`<id>/subagents/`), discover (`path.win32` tests);
   - `<user_query>` turns; wrapper tags → injected;
   - `<timestamp>` parse (minute, offset kept, approx);
   - `turn_ended` → turn status;
   - spawn tools; spawn ref null.
2. **Table:** aliases, exclude, capabilities (switch `include_sqlite`).
3. **`sqlite.ts`:**
   - lazy injectable loader; `emitWarning` capture → logger;
   - `readOnly`; macOS default; `sqlite_path`;
   - values; `sqlite_unavailable` reasons.
4. **Schema research:** locate `composerHeaders` / `composerData:<id>` keys. Use a COPY of `state.vscdb` (+ `-wal`/`-shm`) in scratch when disk allows; otherwise `readOnly` on the live file. Never a writable open. Record table and key names only.
5. **Fixtures:** parent with no tools; parent with 12 subagents via `CallDynamicTool`. A WAL-mode temp DB copied without `-wal`/`-shm` checks no new files, unchanged mtimes and a graceful `sqlite_unavailable`.

- **Diagnostics facts** (SPECS §4.3.1 cursor column, `transcript-SPECS.md:268-288`): `callRoles`, `instructionPaths`, `notificationKinds` table rows; facts `intervention`, `block`, `plan`, `instruction`, `assistantText`, `durations`, `result.outputChars/errorText/timedOut/isError`, `call.shellVerb/inputKey/timeoutMs`, `spawn.promptWords/mode`; capabilities for each unit the format does not record. Tests per unit: 0052, 0059, 0079, 0084, 0085, 0086, 0087; 0075/0076/0077/0089 not recorded.

## Traps
- Never pair calls.
- Model, tokens and times are omitted, not 0.
- SQLite values never attach to entries.
- Linux/Windows without `sqlite_path` → "no database location".
- Live DB: key lookups only.

## Checklist
- [ ] Tests: 0017 (cursor `not_main_file`), 0015 (cursor subagent discovery), 0021.AC1-AC5, 0023.AC2, 0036.AC2, 0066.AC2, 0069.AC3, 0070.AC2, 0073.AC3, NFR-TRNS-0001 (WAL fixture).
- [ ] Coverage report; `coding-flow-state.md`; `S8b-handoff.md` (+ SQLite key findings).

FR: 0015, 0016, 0017, 0021, 0023, 0036, 0050, 0066, 0069, 0070, 0073, 0082; NFR-TRNS-0001; diagnostics 0052, 0059, 0079, 0084, 0085, 0086, 0087; 0075/0076/0077/0089 not recorded.
