# S3e handoff - diagnostics B: repetition, signatures, interventions, delegation, ledger, instructions, outcome (full gate green)

## Delivered (src/rosettify, `T` = src/commands/transcript)
- `T/engine/diag/`: `repetition.ts` (0078), `signatures.ts` (0079), `interventions.ts` (0084), `delegation.ts` (0085, + `subtreeTotals`), `ledger.ts` (0086), `instructions.ts` (0087), `outcome.ts` (0088), `top-list.ts` (`TopList`, `hash64`). All registered in `diag/index.ts` (`Diagnostics.fact/endThread/result`).
- State: `DiagnosticsState.{repetition,signatures,interventions,delegation,ledger,instructions,outcome}` (always set on full profile). Refs native (`Ref` or thread+pos strings); S6a aliases them. `notRecorded` now holds 13 metrics (A first, then interrupt, rejected_call, mid_turn_message, permission_denial, hook_block, hook_context, agent_definition, fork_mode).
- `ThreadAnalysis.subtree?: {tokens, modelCalls, toolCalls, activeS?, threads}` set in `analyzer.finish` (2 lines).
- `StatsCounts` optional fields: repeatedCalls, failureRuns, rewrittenFiles, pollingCalls, interventions, ledgerItems/Completed/OpenAtEnd, filesCreated/Modified/Deleted (set in `collect.ts`; `user_question` is added to the `intervention_kind` facet there).
- Small edits outside Owns: `diag/context.ts` + `roles.ts` (`PairedCall.layer`), `analysis-types.ts`, `stats.ts` (type), `collect.ts`, `analyzer.ts` (+5 lines, 337 total), `tests/.../diag-a/roles-chars.test.ts` (notRecorded now 13).
- Tests: `tests/unit/transcript/engine/diag-b/` (4 files, 37 tests): every clause/AC of 0078, 0079, 0084-0088; memory test.

## Decisions to review
- Stats meaning: `repeated_calls`/`failure_runs`/`rewritten_files` = number of items (groups, runs, files); `polling_calls` = calls inside loops of 2+. Counting on the call layer only (item-layer facts skipped) for repeats, runs and polling; rewritten files count call and item layer facts once per path per fact (revisit with Codex data, S5).
- Failure signatures keep the NORMALIZED signature text (<= tool + 120 chars), not a hash: the output needs it (SPECS 4.1.1 "only the signature string is kept"). Capped at 4096 distinct; at the cap singletons are purged, the rest counts in `untracked`. Failures without `errorText` are counted in `noText`, not grouped. Identical calls keep a 64-bit hash (16 hex) + refs only.
- Cut of the error line: tool prefix is not part of the 120. Mask order: paths, uuid, hex ids (8+ with a digit, `0x..`), digit runs. Cursor turn-end error = tool `turn`.
- Ledger: created = items first seen; completed = moves into completed/complete/done (first seen completed counts); open_at_end = items in the last list not completed/deleted/cancelled. Replay covers the whole thread, counts and timeline only facts in the area. Timeline top_n per thread.
- Instruction loads: chars from the dialect fact, else the paired result `outputChars` (0 if none). Per-fact dedupe by kind+name. Timeline cap 500 per thread (`omitted`), kind counts and duplicates complete (5000 distinct names). `noHookContext` = threads with in-area facts and no hook_context load, only when `hook_context` is recorded.
- Outcome: created = first write/create on a path not read earlier; edit/delete first = modified; last op delete/move = deleted (a created-then-deleted path is `deleted`, per 0088). Tracked paths capped at 50000.
- Interventions: events list = first top_n in processing order; counts complete; `user_question` method "format"; unanswered = `answered:false`. Counting is not gated by metric (dialect emits only what it records).
- Spawn rows need `result.spawnLink`; rows without it are not produced. Re-read = child read whose parent first read is before the spawn position (incomparable positions: counted).

## Gate
Full gate green: typecheck, typecheck:tests, build, npm test (99 files, 2215 tests). Coverage own paths (stmts/branch): repetition 100/98.6, signatures 96.2/90, interventions 97.4/90.9, delegation 99.0/97.1, ledger 96.8/90.7, instructions 99.0/95.6, outcome 94.2/95.9; lines 100 each. Heap, 200k records, all collectors incl. B, result kept: 9.99 MB (bound 32 MB; S3d 9.1). Version unchanged, no git changes.
