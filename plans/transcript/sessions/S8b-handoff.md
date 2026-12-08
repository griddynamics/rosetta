# S8b handoff - Cursor dialect, table, SQLite source (in-group gate green; full gate NOT run: G3 shares one tree)
`T` = src/rosettify/src/commands/transcript
## Delivered
- `T/dialects/cursor.ts` (classify, `mainFileIn`/`subagentsDirOf`/`stemOf` with `pm`, discover, read, facts), helpers `cursor-content.ts` (text, `<timestamp>`, tools, artifacts, tolerant args), `cursor-facts.ts` (user, assistant, turn_ended); `T/tables/cursor.ts`; `T/session/sqlite.ts`.
- Fixtures `tests/fixtures/transcript/cursor.ts` (threads, session writer, WAL `state.vscdb` builder); tests `tests/unit/transcript/dialects/cursor-{discover,facts,sqlite,extract}.test.ts` + `cursor-helpers.ts` (75 tests).
## Decisions
- Tool name stays the one the file records (`CallDynamicTool` counts as such, key by-tool counts equal); inner tool only decides kind (`Task` spawn, `TodoWrite` plan) and the mcp artifact `cursor/Task`. Role `plan` for a dynamic TodoWrite is not set (callRoles keys by name); the plan facts still feed the ledger.
- Dynamic `Task` arguments are a JSON string with one stray `}` (all 31 local calls): tolerant decode; unparsable = no `promptWords`, never 0.
- `mid_turn_message` only for a prompt right after a prompt (wrapper records between do not count). Offset kept as written (`UTC-4`). TodoWrite `merge:true` = create/update events per item, else snapshot.
- SQLite open: WAL file with both sidecars = plain `readOnly`; with neither = URI `immutable=1` (a plain read-only open CREATES `-wal`/`-shm`, measured); exactly one = `sqlite_unavailable`. Tool counts by key range `bubbleId:<id>:`..`;` with `json_extract`.
## Contract / wiring gaps (not patched; reported)
- SqliteValues have no route to `session.sqlite`: `discover` returns `CursorSessionFiles.sqlite` but `discoverSession` (session/files.ts) copies only files/threads/heads and `sessionOf` never emits it. Needs additive `SessionFiles.sqlite?: SqliteValues`, pass-through in `discoverSession`, emit in `engine/overview.ts sessionOf`. Until then 0021.AC1 is proven at dialect level only.
- `effectiveTable` flips `model`/`context_pct` to recorded when the switch is on even if the DB was unavailable (0021.AC2 "model not recorded" then holds only by the warning).
- `tests/unit/transcript/wiring/resolve.test.ts` "placeholder dialects throw" uses the cursor stub: red now (outside Owns). Needs another stub or removal after G3.
- Engine: thread row `subtree.tokens` is `{}` for cursor (0070.AC2 wants no token field).
## Real data (counts only; `agents/TEMP/transcript/dev/s8b-*`)
- Keys cursor-<cursor-1>, cursor-<cursor-2>: equal = threads 1/13, parent link, prompts 18/103 (lines), tool counts by name (all 11), per-thread calls (13), total 1033, start/end/wall 399540 s (+UTC-4), repeated Shell 16, most rewritten 101, ask_user 20, assistant texts max 22 mean 2.42 (+18/4.22), last text L475/L94, spawn calls 31 (cursor/Task), 0 unlinked, no model/tokens/hooks.
- Differences (code follows file): CU-33 interrupts key 0, file has 12 `User aborted...` ends in main (13 in all threads); CU-36 key none, 18 dynamic TodoWrite calls feed a ledger of 39 items; CU-34 key 0 spawn rows, engine has 31 spawn calls and 0 rows (no result link); CU-31 key 0 polling, 4 `sleep` shell calls give role sleep; CU-14/35 reads 331 vs 119 and cross-thread reads 38 vs 15 (shell heuristic); back-to-back ends collapse (main turns ok 84, failed 9, aborted 1, none 9 vs ends 85/12/2).
- Sweep 337 parents / 836 threads / 28,916 calls (= profile), 0 errors, 0 warnings, 0.9 s. Extract of the large session is 36,312 B (over 30 KB) with one `budget_exceeded`; small 7,509 B.
## SQLite research (copy in scratch, deleted; live DB read-only, mtimes unchanged)
- Tables: `composerHeaders(composerId, createdAt, lastUpdatedAt, ..., value JSON incl. contextUsagePercent)`, `cursorDiskKV` keys `composerData:<id>` (modelConfig.modelName, fullConversationHeadersOnly[bubbleId,type]) and `bubbleId:<id>:<bubbleId>` (toolFormerData: toolCallId, modelCallId, name, status, rawArgs, result, error).
- No native bubble-to-line key (JSONL has no ids; 2 of 780 ids appear in text). Heuristic (name map + argument equality, in order) aligns 330 of 337 mapped calls in <cursor-2>; user bubbles 98 vs 103 records (67 text matches); <cursor-1> has 107 tool bubbles and 0 JSONL tool_use. Not reliable; no H-cursor proposal.
## Not done
Version, requirement docs, MEMORY.md, full gate, git. 
