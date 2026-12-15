# S6b — Diagnostics section shaping, 8-step budget cut, uncut part

- **Depends on:** S6a.
- **Parallel:** no.
- **Executor:** engineer (sonnet).
- **Gate:** full + `test:perf`.

## Owns
- `src/rosettify/src/commands/transcript/engine/{diagnostics-shape,budget}.ts`
- `T/output-types.ts` (extend), the schemas dict entries for the §6.6 types, `T/help-content.ts` (sections and cut notes)
- `src/rosettify/tests/unit/transcript/engine/budget/**`

## Inputs
- SPECS §6.5 (8 steps; `transcript-SPECS.md:447-459`), §6.6 (`:460-491`).
- AN §3.6 (`architecture-notes.md:212-220`; step count superseded).
- FR-TRNS-0064, 0065, 0071 (amended), 0075-0079, 0084-0089 (output side).

## Do
1. **Shape `diagnostics`:** every §6.6 list from the S3d/S3e state, top_n + `omitted`, refs formatted with aliases; per-thread ledger and instruction timelines; compactions moved here.
2. **`cutToBudget`:**
   - the 8 steps of FR-TRNS-0071 (SPECS §6.5) applied structurally;
   - whole-result measurement; `cut` entries with follow-up calls; D8 at step 5;
   - `overflowed` + `budget_exceeded`; warnings never cut;
   - with `sections`, only the selected sections count toward the budget.
3. **Uncut part:** exactly the FR-TRNS-0071 list (stats and facets included).
4. **Schemas dict / help:** every new named type (FR-HELP-0002).

## Checklist
- [ ] Tests: 0064.AC1, 0065.AC1-AC2, 0071.AC1-AC2 plus one test per step 1-8; the uncut part matches FR-TRNS-0071; output-side tests for 0075-0079, 0084-0089 cut slots.
- [ ] Perf rerun; coverage report; `coding-flow-state.md`; `S6b-handoff.md`.

FR: 0064, 0065, 0071, 0075, 0076, 0077, 0078, 0079, 0084, 0085, 0086, 0087, 0088, 0089 (output); FR-HELP-0002.
