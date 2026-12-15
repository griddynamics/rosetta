# S7 handoff - dig (two passes) and lookup (gate green; test:perf: only the known-red extract RSS ratio fails)
`T` = src/rosettify/src/commands/transcript
## Delivered
- `T/dig.ts` (`cmdDig(p, hooks?)`, hook `afterPass1`), `T/lookup.ts`; new (outside Owns, 300-line rule): `T/engine/{dig-index,dig-emit,area-match,area-scope,search}.ts`.
- Tests `tests/unit/transcript/engine/dig-lookup/` (44), `tests/perf/dig-lookup.perf.ts`, dev runner `tests/dev/run-dig-lookup.mjs` (counts and sizes only).
## Contract patches (additive; whole-package tsc green)
- `Sink.onRecord(e, facts, view, owner, copy?)` once per entry, also with 0 facts (`onEntry` stays per fact); `SessionFile.window?` (`readJsonl` honours it, sets `f.lines` only without one); optional `Dialect.readPersisted` (Claude implements); `DigEntry.copied_unowned?`, `DigEntry.persisted_output?` (types + schemas); `OmissionTally.addAll`.
## Design (deviations from the SPECS diagram)
- Pass 1 = two `search` runs: A over the area threads (copy keys K); B over area threads + all threads before the last of them, `CopyIndex({keep:"ref", watch:K})`, files read up to the byte length statted before A. It keeps per item (entry under the first item holding it): offset, line, type, role (of the fact with the call/result), tool, artifacts, partner, owner ref, persisted pointer; per-item cap budget/40+2.
- Pass 2 does not use `dialect.read`/`facts`: it re-reads each line (`readLines` start/end/startLine), parses and renders. Budget = bytes of the whole serialized result; first entry whole.
- Mixed-form ranges hold the entries between the end entries; reversed end keys = `invalid_area` after pass 1; absent range ends and single positions go to `missing`.
- lookup: `search` profile; set = truncated excludes +/- add/remove, minus `instructionPaths` (also under an excluded parent), opaque skipped, no large-field cut; one match per entry; text = case-insensitive, `regex` = case-sensitive (my reading of 0096). No area: every copy skipped; area: copy reported under owner ref unless the owner entry is inside the area.
- Persisted output only with `include_tool_results`: inside `tool-results/` read and rendered by level; outside = pointer (`read:false`); unreadable = one `sidecar_unreadable`.
## Known limits and finding
- Overlapping items can repeat entries across `next` calls; a warning raised while rendering an entry later left out can push the result over budget; `pair` holds the first partner only.
- RENDER (S2, unchanged): confirmed on a synthetic record, at `truncated` a container is cut again after its child was truncated (`content:{$truncated 100 words}` + 2 words = 102 > 100, `content` dropped, `$more` left). Real <claude-medium> main (487 entries): 129 carry `$more`; 20 of 45 tool results have `$more` and no `$truncated` (counter also covers legitimate cuts). My inference: conflicts with 0034.AC1. Dig tests use `toolUseResult.stdout` to avoid it.
## Real data (`agents/TEMP/transcript/dev/s7-*.json`)
- Default dig bytes (budget 32000), truncated: 30207-31930 on every thread tried, all over 30 KB; full: 17128-31779 (first entry whole). Lookup thread sets equal raw thread sets in all four (instruction marker 97/97, 3/3, 2/2, 5/5; skill marker 67/67, 1/1, 0/0, 0/0). Default lookup bytes up to 43992 (no lookup budget). Persisted: 2/2 and 27/27 read, 0 warnings.
## Perf and gate
- dig ratio 1.197 (wall 63/381 ms), lookup 1.344 (85/615 ms); bounds 1.5 and 32 MB heap. extract ratio 1.701 (known red); peak live 24.48 MB.
- typecheck, typecheck:tests, build green; npm test 120 files / 2510 tests. Coverage lines: dig, lookup, area-match, area-scope, jsonl, search 100; dig-index 98.1; dig-emit 95.7. Not done: version bump, render fix, S7b filters, MEMORY.md entries unread. No git changes.
## Render fix (coordinator request, after the above)
- `render.ts`: a container is measured without `$truncated`/`$descriptor`/`$more` markers its children carry; `cutItems` always keeps the first item. Test: dig `content:{$truncated}` case keeps content (667 unit tests in transcript).
- <claude-medium> main dig, tool results with `$more` and no `$truncated`: before 20 of 45, after 5 of 39; the 5 are legitimate item cuts (`toolUseResult` 5, `toolUseResult.questions[]` 3, `message.content[]` 1). Gate: npm test 120 files / 2511 tests; test:perf only the known-red ratio (1.687), peak live 25.37 MB, dig 1.108, lookup 1.326.
