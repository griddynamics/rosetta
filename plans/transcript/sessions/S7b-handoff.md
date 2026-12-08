# S7b handoff - lookup probes, tool/role filters (gate green; test:perf: only the known-red extract RSS ratio fails)
`T` = src/rosettify/src/commands/transcript
## Delivered
- New: `T/probes.ts` (load file/inline/list, validation, role sets), `T/engine/probe-sink.ts` (matchers, counts, order, verdicts), `T/engine/entry-filter.ts` (kind/tool/role filter + call index, shared by plain lookup and probes).
- Changed: `T/lookup.ts` (probe sink on the same pass; `query` optional), `T/engine/search.ts` (`makeWalker`, `compileQuery`: one string-walk shared by `makeSearcher` and probes), `T/index.ts` (checks), `T/errors.ts` (`invalid_probe`, `tooManyProbes`, `invalidRole`, `probes` in path errors), `T/params.ts` (+ `probe-list` type), `T/schemas.ts`, `T/help-content.ts`, `T/output-types.ts` (`ProbeRow`, `ProbeOrder`, `ProbeSummary`), `T/types.ts` (`TranscriptProbe`, `Params.tool/role/probes`), `registry/types.ts` (`tool`, `role`, `probes`).
- Tests `tests/unit/transcript/probes/{load,eval,surfaces}.test.ts` (55), `tests/perf/probes.perf.ts`, dev runner `tests/dev/run-probes.mjs`. One S1 test updated: lookup required fields are now `[agent, path]`.
## Contract patches (additive)
- `Params.tool?`, `Params.role?`, `Params.probes?: TranscriptProbe[]`; `TranscriptProbe`; `LookupResult.probes?`, `probe_summary?`; `ErrorCode` `invalid_probe`; `ParamType` `probe-list`; `CommandInput.tool/role/probes`. No engine/dialect interface change.
## Decisions
- Verdict precedence: table `not_recorded` > count bounds fail > order fail > order `not_recorded` > pass. Order is evaluated only when the probe itself has a match; the other probe without a match = `fail` with a reason.
- Session scope: earliest timed occurrence of each probe (ms, ties by processing order); both untimed in one thread = processing order; untimed across threads = `not_recorded`. Thread scope: first occurrence per thread, only threads holding both; none = `fail` with reason.
- `role` matches an entry role of the entry's own facts, or the call role of its call or of the call its result answers (`tool` the same). Unknown role: plain lookup `invalid_parameter`, probe `invalid_probe`.
- Probe `area`: grammar errors = `invalid_probe`; unknown alias or missing positions in a probe area are not reported (count 0). Copy rule per probe: skipped with no area at all, else under the owner ref.
- Unknown probe fields are `invalid_probe` (strict; my choice, not in SPECS). An empty list = no probes.
## Real data (counts only; `agents/TEMP/transcript/dev/s7b-*.json`, probe file `probes-generic.json`, 10 generic probes)
- Verdicts pass/fail/not_recorded: claude <claude-medium> 7/2/1 (1435 B), claude <claude-large> 7/2/1 (5330 B), codex <codex-1> 5/4/1 (1356 B), codex <codex-2> 5/4/1 (1919 B). The fails are the other agent's edit-tool probes and their order probes (no match), not defects.
## Perf and gate
- probes(200): ratio 1.294 (wall 489 / 4400 ms), heap delta 2.86 MB; dig 1.099; lookup 1.313 (S7: 1.326-1.344; one earlier run 1.380, noise); extract 1.674 (known red). Gate: npm test 123 files / 2569 tests.
- Coverage lines: probes 100, probe-sink 99.05, entry-filter 100, search 100, lookup 100.
## Open issue (table/dialect mismatch; tables not edited)
- Role probes on the 4 sessions: `not_recorded` with count > 0 for `message` (claude 2 / 90) and `prompt`, `injected` (codex 27, 13 / 18, 20): the dialect facts carry these roles, `knownTypes` does not list them. `spawn` is `not_recorded` on both agents with count 0.
- Also: `schemas.ts` split (`T/probe-schemas.ts`); query `invalid_regex` is checked before probes.
## Not done
- Version bump, requirement docs, MEMORY.md. No git changes.
