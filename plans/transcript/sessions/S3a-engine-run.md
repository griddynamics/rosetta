# S3a — Engine run loop + analyzer core

- **Depends on:** S2.
- **Parallel:** with S3c (heuristics). In-group gate.
- **Executor:** engineer (sonnet).

## Owns
- `src/rosettify/src/commands/transcript/engine/{run,analyzer}.ts`
- `src/rosettify/tests/fixtures/transcript/fake-dialect.ts` (minimal)
- `src/rosettify/tests/unit/transcript/engine/core/**`
- May refine the contract draft in `T/types.ts`, `T/dialects/types.ts` (S3c does not touch them).

## Inputs
- SPECS §3 stage rules and processing order (`transcript-SPECS.md:88-96`), §4.1 (`:123-173`).
- AN §3.2-3.3, §3.7 (`architecture-notes.md:130-165,221-241`).

## Do
1. **`runEngine`:**
   - stage chain S2-S6; processing order (main → (start, id); Codex ancestors first);
   - thread scope; `endThread`/`endSession`; `files[].lines`;
   - `unknown_type`, `malformed_line`.
2. **Analyzer core:**
   - threads and tree (`unlinked_thread`); turns with thread-end assignment (AN §3.3);
   - pairing; failures by method and layer;
   - model calls, tokens by class per model, `api_errors`, peak context, first call;
   - timing, gaps in file order, `anomaly`.
3. **Minimal fake dialect** for these facts.

## Traps
- Analysis reads raw-derived facts only (FR-TRNS-0030 reworded, 0039).
- No agent-name branches in `engine/`.
- Retained state is per AN §3.7 only.

## Done when
In-group gate green.

## Checklist
- [ ] Tests: 0036.AC1, 0037.AC1-AC3, 0039.AC3, 0050.AC1-AC2, 0066.AC1/AC3, 0068.AC1, 0069.AC1-AC2, 0073.AC1.
- [ ] `coding-flow-state.md`; `S3a-handoff.md`.

FR: 0036, 0037, 0039, 0050, 0066, 0068, 0069, 0073 (engine side).
