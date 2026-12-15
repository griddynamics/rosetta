# S3d handoff - diagnostics A: roles, output chars, context jumps, time, cache, assistant text (full gate green)

## Delivered (src/rosettify, `T` = src/commands/transcript)
- `T/engine/diag/`: `roles.ts` (`callRoleOf`, `CallRegistry` pairs calls and results once), `output-chars.ts`, `context-jumps.ts`, `time.ts`, `cache.ts`, `assistant-text.ts`; extra: `context.ts` (FactCtx), `positions-log.ts` (compaction positions), `index.ts` (`Diagnostics`: one place to register and feed collectors; S3e adds its parts here).
- State: `AnalyzerState.diag?: DiagnosticsState {outputChars?, contextJumps?, cache?, waitUserS?, notRecorded: Metric[]}`. Metric not "recorded" in the table: not collected, absent, named in `notRecorded` (S6a passes it to `reportNotRecorded(..., only)`).
- On rows: `TurnAnalysis.{assistantTexts,lastTextPos,outputChars,time}`, `ThreadAnalysis.{outputChars,time,cacheReadShare,lastText}`, `CallAnalysis.role`, `GapAnalysis.{nextRole,nextReasoningTokens,nextThinkingMs}`, `StatsCounts.{activeS,waitUserS}`. Time fields use the output names (`model_s`, ..., `recorded` in ms). Refs are native (`Ref`/pos), aliases at output.
- `path_classes` on all 6 layers: `CommandInput`, `TRANSCRIPT_PARAMS` row (type `json-list`, extract, default []), schema (`oneOf` string / list of objects), `index.ts` check 4b (`parsePathClasses`, bad item -> `invalid_parameter: path_classes item N: ...`), CLI `--path-classes <json>`, help. `Params.path_classes: PathClass[]`.

## Edits outside Owns (registration, small)
- `analyzer.ts` (+18 lines, 326 total): calls `col.diag.fact/endThread`; `tokens()` now returns "counted"; `entryMs` (facts of an entry without own time use the entry's); `CallRec.role`; `t.cause` kept on the model call (`McRec.cause`) so deferred usage finds its cause.
- `collect.ts` (owns `diag`, computes `waitUserS`/`activeS`), `run.ts` (passes table+params), `turns.ts` (`turnIndexer`), `thread-data.ts`, `analysis-types.ts`, `stats.ts` (2 type fields), `errors.ts` (`invalidPathClasses`), `fake-dialect.ts` (`path_classes: []` in FAKE_PARAMS).

## Decisions to review
- Time is cut into slices between timed entries in file order, one kind per slice (model > tool > wait_subagents > wait_user): counters only, no per-call list. Slices count when both ends are in the area. Calls never answered stop counting at the next real turn.
- wait_user: last entry before a prompt to the prompt; none before the first turn; candidate starts that are not turns are no wait (demoted notification start = wait_subagents). Session `wait_user_s` = union over threads; `active_s` = wall - it.
- Turn wall = first time of the turn to first time of the next (last turn: last time), so its wait_user is inside it. sleep/status/plan count as tool.
- Context jump cause = last tool result or injected input since the previous model call; a prompt clears it (my reading, not in 0076).
- Cache drop cause: model change checked before compaction. Deferred usage without `model` takes the thread's latest session model.
- `tool_output_chars` stat stays with the aggregator (same number); output omits it by `statsAvailability`.
- `callRoles`, `notificationKinds` rows are NOT in the agent tables (outside Owns): 0052.AC1/AC2 are proven on the fake table; S4/S5/S8 add rows.

## Gate
Full gate green: 95 files, 2178 tests. Coverage own paths (diag + analyzer + collect + params): diag 96.8/94.8/97.0/99.3 (stmts/branch/funcs/lines), analyzer 97.0/94.7, params 100/96.5. Heap, 200k records, all five collectors on, result kept: 9.1 MB (bound 32 MB; S3b baseline 5.4 MB). Version unchanged, no git changes.
