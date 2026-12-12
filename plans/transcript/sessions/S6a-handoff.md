# S6a handoff - overview rows, stats/facets, sections, extract (gate green; test:perf extract RSS ratio FAILS)

## Delivered (src/rosettify, `T` = src/commands/transcript)
- `T/extract.ts` `cmdExtract` real (open, engine `full` + area, alias check after the read, `not_recorded` warnings, `selectSections`, no cut: `cut: []`, `overflowed: false`).
- `T/engine/overview.ts` (`buildOverview`, `effectiveTable`), `overview-calls.ts` (collapse, `failedOperations`), `overview-agg.ts`, `overview-stats.ts` (outside the Owns list: split for the 300-line rule).
- `sections`: all 6 layers (`CommandInput`, `TRANSCRIPT_PARAMS` row + `SECTION_NAMES`, help text, delegate check 4c `invalidSection`, CLI `--sections`, `Params.sections`).
- Output types + schemas dict: `TranscriptStats, FacetItem, TimeBreakdown, SubtreeTotals, OutputChars, LastText`; `ExtractResult` sections optional (only `warnings` required); `ThreadRow/TurnRow/Gap` gain the diagnostics fields; `models` and `Aggregates.hooks` optional (omit, 0070).
- Tests `tests/unit/transcript/engine/extract/` (31 tests), `tests/perf/extract.perf.ts`.
## Failure-count rule (orchestrator addition)
- Cause: `Aggregator.result` put the item-only failure on the item-layer `ToolItem`; `StatsCollector.build` skips item-layer entries, so the stat lost it (also no count when no open call). Thread rows were right.
- Fix: `AggBucket.failedOps` (once per `thread+op`, op = `dupOf ?? callId`) feeds stat `failed_calls`; `CallAnalysis.opDup` marks the second listed entry of one failing op; `CollapsedRun.failed` counts operations; per-layer counts unchanged. Test `failure-count.test.ts` (4 cases + run).
- Sweep of all local Codex sessions: before, 33 sessions had stat != thread sum (e.g. 4 vs 15, 2 vs 7; the brief's 7 vs 12 not reproduced); after, 0.
## Contract patches (additive, via patch path)
- `Metric` + `messages`, `api_errors`, `turn_status` (`dialects/types.ts` union and METRICS); tables: claude records messages, api_errors; codex records messages, turn_status. Claude turn_status = not recorded (no status fact).
- `Params.sections?`, `CommandInput.sections?`; `CallAnalysis.opDup?`; `AggBucket.failedOps`; `TimeBreakdown` type now lives in `output-types.ts` (diag/time.ts re-exports it).
## Decisions to review
- Area (0072): thread rows keep whole-session counts but OMIT time, output_chars, cache_read_share, last_text, subtree.active_s (collectors count in-area only); turn rows, gaps, compactions, aggregates, stats, facets follow the area.
- `compactions`/`compaction_counts` stay top-level and travel with section `diagnostics`; S6b moves them under `diagnostics`. `cut`/`overflowed` travel with `cut`, `turn_ranges` with `turns`, `gap_counts` with `gaps`.
- Facets of recorded dimensions are listed even when empty; no top_n item cut on aggregates yet (S6b step 7); `skills_available` lists every listing.
- Collapse runs on tool name over the turn's call list: Codex call/item layers interleave so those runs rarely collapse.
## Real data (counts/sizes; `agents/TEMP/transcript/dev/s6a-extract-sizes.txt`)
- Default extract bytes: claude medium 170466, claude large 3079831, codex medium 22839, codex large 173602. All but codex-medium exceed ~30 KB (aggregates dominate: 143827 / 2697767 / 112234). stats+facets+threads only: 7853 / 10448 (claude medium / codex large).
- stat failed_calls == thread-row sum in all four (5, 183, 1, 15).
## Perf (G-perf decision needed)
- extract on 18/184 MB: maxRSS 119.56 / 323.23 MB, ratio 2.70 > 1.5; heap delta 4.95 / 14.99 MB (ok, bound 32). Engine alone (no overview) ratio 2.39: not caused by S6a. Bare loop stays 1.25. `extract.perf.ts` asserts the NFR and fails; bounds not loosened.
## Gate
typecheck, typecheck:tests, build green; npm test 112 files / 2416 tests; coverage lines: extract 100, overview 97.6, overview-agg 93.8, aggregates 100. Version unchanged, no git changes.

## Memory investigation (post-S6a, engineer)
- Retention found and fixed: `TurnAnalysis.prompt` held the raw prompt of every turn (heap snapshot at end of 184 MB `index` run: 58.7 MB strings, retainer `state.threads[].turns[].prompt`). Now stored as the overview-level rendering with a placeholder ref (`engine/prompt-bound.ts`, JSON-copied; `bindPromptRef` at output). Meaning change of internal `TurnAnalysis.prompt`; extract output byte-identical on 4 real sessions.
- Churn: `countWords` and `inputKeyOf` whitespace collapse no longer allocate per word (`measure.ts` `isSpace`/`collapseSpace`); sampled allocation 1745 -> 957 MB on 184 MB. Peak live (GC'd, sampled) 184 MB full: 82.2 -> 29.6 MB. Remaining live growth is O(turns) rows (10235 turns, ~750 B each).
- test:perf RSS ratio still FAILS: 95 / 180-185 MB, ratio 1.89-1.94 (was 2.70). Not loosened. V8 new space grows to 64 MB; `--max-semi-space-size=4` gave 120 MB (diagnostic only). Decision needed. New peak-live test passes.
- FR-TRNS-0063: refs per item always capped at top_n, omitted = count - refs (14,623 items on <claude-medium>/<claude-large>, 0 violations). `skills_available` entries carry `names`, `count` only (no refs/omitted): open. Size comes from item counts (files 11,091); item cut is S6b step 7. Counts: `agents/TEMP/transcript/dev/s6a-perf-agg-counts.txt`.
