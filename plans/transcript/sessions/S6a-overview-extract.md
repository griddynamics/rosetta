# S6a — Overview rows, stats/facets shaping, sections, extract (+ perf)

- **Depends on:** S5.
- **Parallel:** no.
- **Executor:** engineer (sonnet).
- **Gate:** full + `test:perf`.

## Owns
- `src/rosettify/src/commands/transcript/engine/overview.ts`
- `T/extract.ts`, `T/output-types.ts` (extend)
- `sections` on all 6 layers
- `src/rosettify/tests/unit/transcript/engine/extract/**`, `src/rosettify/tests/perf/extract.perf.ts`

## Inputs
- SPECS §6.1 (`transcript-SPECS.md:354-408`), §6.6 stats/facets (`:460-491`), §5.2 `sections` (`:301-335`), §4.2 row rule (`:212-236`).
- FR-TRNS-0056, 0060-0063, 0067, 0070, 0072, 0074.

## Do
1. **`buildOverview`:**
   - session; thread rows incl. 0061 fields and the new row fields (time, subtree, output_chars, cache share, last_text);
   - turn rows incl. status, assistant texts, time, output_chars;
   - collapse runs; gaps with next-role labels; session/thread aggregates;
   - `stats` and `facets` shaped from S3b counts;
   - capability omit vs 0 + `not_recorded`; area narrowing (0072); overview render of prompt / spawn args / compaction values.
2. **`sections`** (0056): all 6 layers; unknown name → `invalid_parameter`; return only the selected sections + `warnings`.
3. **`cmdExtract`** (no cut yet: S6b).
4. **Perf:** extract on 18/184 MB fixtures (ratio + heap).
5. **Real smoke:** extract on Claude `<claude-medium>` and Codex `<codex-1>`; record bytes.

## Checklist
- [ ] Tests: 0056 (selection, unknown name, warnings always), 0060.AC1, 0061.AC1-AC2, 0062.AC1-AC2, 0063.AC1-AC2, 0067.AC1, 0070.AC1-AC2, 0072.AC1, 0074 (output shape; area-aware).
- [ ] Perf numbers; coverage report; `coding-flow-state.md`; `S6a-handoff.md`.

FR: 0056, 0060, 0061, 0062, 0063, 0067, 0070, 0072, 0074; NFR-TRNS-0002.
