# S6b handoff - diagnostics shaping, 8-step budget cut, uncut part (gate green; test:perf extract RSS ratio still FAILS, known red)

## Delivered (src/rosettify, `T` = src/commands/transcript)
- `T/engine/diagnostics-shape.ts`: `shapeDiagnostics` (every SPECS 6.6 list, aliased refs, top_n items, `omitted_items`, cut slots), `compactionsOf`.
- `T/engine/budget.ts`: `fitToBudget`. Builds the uncut part (all 8 steps applied), then restores steps 8..1 while the whole result (cut list, warnings) fits; a step that removes nothing is skipped; pieces memoised; only selected `sections` are built and counted.
- `T/engine/overview.ts`: `OverviewBuilder` (one piece per section; `buildOverview` = full detail); `extract.ts` uses builder + `fitToBudget`; `engine/diag/index.ts` exports `DIAG_METRICS` (diagnostics `not_recorded` warnings now raised).
- Types/schemas/help: `Diagnostics` + 20 list types, `CutCall.sections`; help notes on cut order and sections.
- Tests `tests/unit/transcript/engine/budget/` (44 tests: step 1-8 on a stub, delegate end-to-end, shape of every list and cut slot).
## Contract patches (S6b; frozen contract, listed for the orchestrator)
- Additive: `ExtractResult.diagnostics`, `Diagnostics`, list types, `CutCall.sections`, `DIAG_METRICS`.
- NOT additive (orchestrator request): `ExtractResult.compactions`/`compaction_counts` moved to `diagnostics.compactions`/`compaction_counts`; `Aggregates.skills_available` array -> `{names?, listings}` (names only in session scope; per-thread: listings only). State: `AggBucket.skillsAvailable` {listings, names?: Set}; item `methods` Set -> string[].
## Decisions to review
- Step 6 removes `refs` arrays, `omitted`, `cause_ref`, `prev_ref`, outcome `ref`; identity refs stay (jump `ref`, drop `ref`, intervention `ref`, signature `first_ref`).
- Diagnostics lists are already top_n at collection: step 7 touches aggregates only; `omitted_items` on diagnostics is always present when a list is short. `spawn_rows` is not top_n (one row per spawn).
- Turn ranges: equal chunks, at most top_n (D8). Empty recorded lists stay as `[]`/`{}`; unrecorded ones are absent.
## Real data (counts/sizes; `agents/TEMP/transcript/dev/s6b-extract-sizes.txt`)
- Default extract bytes: claude <claude-medium> 30852 (uncut, overflowed), claude <claude-large> 173813 (uncut, overflowed), codex <codex-1> 18041 (fits), codex <codex-2> 31633 (uncut, overflowed). Uncut part: thread rows dominate on <claude-large> (98860 B for 98 threads), diagnostics 28353, session 19366.
## Memory (<claude-large> analyzer state, heap snapshot, reachable from state root)
- 9.99 -> 6.65 MB. skills_available names 0.37 -> 0; per-item `methods` Set (and push-grown arrays) -> exact-size arrays. Refs: 14349 items / 25133 refs, 0 items over top_n, 0 string refs.
## Perf
- test:perf x5: ratio 1.685 1.735 1.662 1.677 1.702 (was 1.89-1.94); peak live 184 MB 25.36 25.36 24.75 25.37 24.78 MB (bound 40, growth max ~29.6-29.8); heap delta 2.9-3.8 MB. Only the RSS-ratio test fails. Breakdown (real 183 MB run): new space 64 MB vs 16 MB on the small run; old space 21.6 MB; state ~7 MB.
## Gate
typecheck, typecheck:tests, build green; npm test 116 files / 2466 tests; coverage lines: budget 100, aggregates 100, overview 100. Version unchanged, no git changes.
