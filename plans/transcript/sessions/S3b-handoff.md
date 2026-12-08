# S3b handoff - contract additions, copies, aggregates, stats/facets counts, profiles (full gate green)

## Delivered (src/rosettify, `T` = src/commands/transcript)
- Contract (additive, whole-package tsc green): `T/dialects/types.ts` has every SPECS 4.1.1 field (call shellVerb/inputKey/timeoutMs/spawn promptWords+mode, result outputChars/opaqueChars/errorText/timedOut/isError, intervention, block, plan, instruction, assistantText, durations, turn.end.errorText), `CallRole`, `AgentTable.callRoles/instructionPaths/notificationKinds`, the 13 new `Metric` values (also in `emptyTable`).
- BEYOND 4.1.1 (needs freeze review): `EntryFacts.copied?: {method:"heuristic"; owner?: string}` (dialect decides a copy without a key; owner defaults to the parent thread, same pos).
- `engine/copies.ts` `CopyIndex({keep:"thread"|"ref", watch?})`: `decide(thread,pos,facts,parent)` -> `CopyMark{method:"key"|"heuristic", owner?: Ref}`; `ownerOf(key)`; `warn()` emits ONE `copied_history` (count = copied records, threads). Owner = first holder (processing order). Same thread repeating a key is not a copy.
- `engine/aggregates.ts` `Aggregator`: per session and per thread buckets (files, tools, skills loaded/available, rules, hooks, web, mcp, spawns, injected, messages, toolOutputChars). Native refs, capped at `top_n` per item at collection; `ranked()` sorts by count desc. S6a applies the top_n item cut, aliases and `omitted` (= count - refs.length).
- `engine/stats.ts`: `StatsCollector`, `StatsState{counts, facets: Record<Dimension, Map>}`, `facetItems(map, topN, label?)` (other + distinct), `statsAvailability(table)`, `reportNotRecorded(table, warnings, aliases, activeSwitches, only?)` (one warning per metric; engine does NOT call it: S6a passes the metrics it omits).
- `engine/collect.ts` (Collectors), `engine/area-filter.ts` (`areaFilter(AreaItem[])`), `engine/type-check.ts` (moved out of analyzer.ts).
- `engine/run.ts`: profiles `full` (analysis+collectors+copies), `index` (analysis+copies), `search` (copies only, no analysis; state.threads empty). `EngineSpec.area?: AreaItem[]`, `EngineSpec.copies?: CopyIndex`. Final sink API: `onEntry(e, fact, view, copy?: CopyMark)`; copies reach sinks, never counts.
- `AnalyzerState.aggregates/stats/copiedRecords`, `ThreadAnalysis.copied`. Errors texts: `copiedHistoryMessage`, `notRecordedMessage`.
- Fake dialect: `FakeRec` covers all facts (shortcuts kind, ns, art, spawnArgs, copyKey, copied, outChars, skill, rule, hook, block, intervention, plus `x` passthrough for any field).

## Decisions to review
- Counting scope: non-copied facts in the area (aggregates AND stats). Turn analysis sees all non-copied records. A copy keeps only the thread ref range (firstPos/lastPos).
- `tool_calls`/tool facet = call layer only; files count artifacts of both layers (item and direct call of one operation both count; revisit in S5 on real Codex data).
- distinct_files and file_reads/writes/edits/deletes use ops read, write+create, edit, delete; list/search/copy/move are not counted. A file artifact with no op is op `unspecified`.
- web: kind url always; kind query only from a websearch/fetch tool. web_host facet only for urls. mcp server missing -> `unknown`. permission_denial/hook_block facet value = tool of the paired call, else `unknown`.
- injected/turns/prompts/failed_turns come from thread analysis at thread end (turn firstPos in area); a record outside any turn is not counted. model facet counts when usage arrives (model else the current model else `unknown`).
- Not done here (S3d/S3e): active_s, wait_user_s, repeated_calls, failure_runs, rewritten_files, polling, interventions stat object, ledger and outcome counts.
- Heap: 200k records, full profile, result kept alive: 5.4 MB (bound 32 MB). Test has a 60 s timeout (1 s per test cannot hold for 200k records).
- analyzer.ts is 308 lines (was 296; type-check moved out).

## Gate
Full gate green (typecheck, typecheck:tests, build, npm test 2119 passed). Coverage own paths (engine/*): aggregates 100% lines/95.8% branches, copies 100/97.0, stats 99.0/98.2, run 100/77.8 (the branches are S3a error paths).
