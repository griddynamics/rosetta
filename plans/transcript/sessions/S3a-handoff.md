# S3a handoff - engine run + analyzer core (in-group gate green)

## Delivered (src/rosettify)
- `engine/run.ts`: `runEngine(EngineSpec) -> {state, files, stopped}`; `Sink {onEntry(e,f,view)->"stop"|void, onThreadEnd}`; `mainThreadOf`; `Profile` type (index/search NOT implemented: S3b).
- `engine/analyzer.ts` (+ `thread-data.ts`, `turns.ts`, `analysis-types.ts`, `order.ts`): threads/tree, turns assigned at thread end, pairing, failures (method, layer), model calls, tokens per model, peak/first call, timing, gaps, anomaly. `AnalyzerState`/`ThreadAnalysis` hold native refs; aliases are formatted at output.
- `session/jsonl.ts`: `readJsonl(f, w, opts)` - shared reader for line dialects: `malformed_line` (once per file, count), skips blank/cut lines, sets `f.lines`.
- Fake dialect `tests/fixtures/transcript/fake-dialect.ts` (+ `makeFakeSession`); tests `tests/unit/transcript/engine/core/*` (3 files + helpers).
- ONE warning mechanism: S1 `WarningCollector` deleted (errors.ts); `session/{resolve,files}.ts` use `WarningSink`; its test removed from wiring/run-checks (sink tests in pure/warnings cover it). Engine adds every warning with `count: 1`; keys: path+value (unknown_type), file index (malformed_line), constant (anomaly, unlinked_thread with `threads`). Texts in errors.ts.

## Contract refinements (additive, whole-package tsc clean)
- `ThreadInfo.start?` (orders threads; dialects set it from heads); `SessionFile.lines?` (set by readJsonl).
- `EntryFacts.pos?` (deferred facts: group usage, turn close; analyzer places them in the turn of that position), `call.mc?` (key of the issuing model call, = `tokens.key`), `turn.start.fallback?` (Claude 0066 candidates; with `flags.hasOrigin` they become injected inputs, else turn starts).
- Dialect must set `ThreadState.flags.hasOrigin` itself. Inline-thread dialects set `EntryFacts.thread`/`RawEntry.thread`.

## Decisions to review
- `tool_calls` = call-layer calls only; item layer appears in `layers` (avoids double count of one operation).
- `failed_turns` counts failed, aborted and canceled.
- Warning `first_ref` alias uses the thread set known at that moment (inline threads may differ from final alias only on hash collision).
- Tool-call durations kept per call (`CallAnalysis.ms`) only when >= 0; negative -> one `anomaly` warning.
- 0036.AC1 "mark each with the other's ref" is the dig index (S3b/S7); S3a covers id pairing and failure marks.
- calls_per_model_call needs dialects to set `call.mc`; mean is over the turn's model calls.

## For S3b / later
- Copies, aggregates, profiles hook into `runEngine` (scope, sinks) and `Analyzer.fact`. analyzer.ts is 296 lines; add siblings rather than growing it.
- `OmittedItems`, aggregates, `partnerOf` are not started.

## Gate
In-group: vitest engine/core + wiring + pure/warnings + cross: 113 passed. tsc (both configs) filtered to own paths: no output. Coverage own engine files: 99.7% lines, 92.3% branches.
