# S3b — Contract additions, copies, aggregates, stats/facets counts, profiles

- **Depends on:** S3a (S3c done).
- **Parallel:** no.
- **Executor:** engineer (sonnet).
- **Gate:** full.

## Owns
- `T/types.ts`, `T/dialects/types.ts` (additive, SPECS §4.1.1)
- `src/rosettify/src/commands/transcript/engine/{copies,aggregates,stats}.ts` (siblings; `analyzer.ts` only registers them)
- `engine/run.ts` profiles `full | index | search`
- `tests/fixtures/transcript/fake-dialect.ts` (all `EntryFacts` fields, incl. §4.1.1)
- `src/rosettify/tests/unit/transcript/engine/state/**`

## Inputs
- SPECS §4.1-4.2 + §4.1.1 (`transcript-SPECS.md:124-236`), §6.6 stats/facets (`:460-491`).
- AN §3.2-3.3, §3.7 (`architecture-notes.md:130-165,221-241`).
- `sessions/S3a-handoff.md` (contract refinements, sink API).

## Do
1. **Contract additions:** SPECS §4.1.1 fields, `CallRole`, `AgentTable.callRoles/instructionPaths/notificationKinds`, new `Metric` values. Whole-package tsc green.
2. **`copies.ts`:** owner-first membership (extract/lookup); key → owner ref for the in-area key set K (dig); heuristic marks; `copied_history` warning (FR-TRNS-0099).
3. **Aggregates:** injected counts, hooks, skills/rules, messages, spawns, artifact maps with refs capped at `top_n`.
4. **Stats/facets counts** (FR-TRNS-0074): every stats total and facet dimension counted from raw facts, area-aware (0072). Capabilities decide omit vs 0.
5. **Profiles** and the final sink interface.
6. **Memory check:** heap check on a 200k-record fake stream (S0 bound).

## Done when
full gate green; contract additions listed in `S3b-handoff.md`.

## Checklist
- [ ] Tests: 0039.AC1-AC2, 0051.AC1-AC3 (engine side), 0063 (engine side), 0070 (capabilities), 0074 (all stats fields and facet dimensions on fake data; `other` folding; not-recorded omission), 0083 (engine side).
- [ ] Short reviewer check of AN §3.7 bounds.
- [ ] Coverage report; `coding-flow-state.md`.

FR: 0039, 0051, 0061, 0063, 0070, 0074, 0082, 0083, 0099 (`copied_history`); NFR-TRNS-0002.
