# S9 — Integration, cross-cutting tests, coverage gate

- **Depends on:** S8a, S8b (joined; orchestrator full gate). (S7b precedes them.)
- **Parallel:** no.
- **Executor:** engineer (sonnet).
- **Gate:** full + `test:coverage` ≥ 90/90 + `test:perf`.

## Owns
- `src/rosettify/tests/e2e/transcript.e2e.test.ts`, `src/rosettify/tests/e2e/mcp.e2e.test.ts`
- `src/rosettify/tests/unit/transcript/cross/**`
- `src/rosettify/tests/perf/all.perf.ts`
- `.github/workflows/ci-rosettify.yml` (`test:perf` step)
- `T/help-content.ts` (examples and notes; schemas and inputs come from S1/S6/S7)

## Inputs
- SPECS §5-6 (`transcript-SPECS.md:289-491`), §8-9 (`:512-554`).
- `tests/e2e/specs.e2e.test.ts`, `tests/e2e/mcp.e2e.test.ts:196-201`, `tests/unit/specs/leakage.test.ts`.

## Do
1. **e2e:**
   - each subcommand × agent; every FR-TRNS-0099 code ± help;
   - CLI vs MCP identical result; `transcript --help`; `--area` before the query;
   - a ≥ 1 MB `full` output parses after `spawnSync`.
   - lookup `--probes` with a file and inline JSON; CLI vs MCP identical probe rows.
2. **Help:** examples and notes (incl. regex ReDoS caution). Check every input + default and the schemas dict completeness (FR-HELP-0002).
3. **Cross tests:** data-not-code; append stability; switch stability; read-only (copied store, all switches); no cost keys; leakage; no network modules; params ↔ layers; Windows path variants; real-content scan.
4. **Perf:** all subcommands; CI step.
5. **Coverage:** ≥ 90/90.

## Checklist
- [ ] Tests: 0001.AC1-AC2, 0003.AC3, 0020.AC1, 0038.AC1-AC2, 0040.AC1, 0043.AC1, 0067.AC1, 0080.AC3, NFR-TRNS-0001.AC1, NFR-TRNS-0002.AC1.
- [ ] grep report: all 54 ids referenced by tests.
- [ ] `coding-flow-state.md`; `S9-handoff.md`.

FR: 0001, 0003, 0020, 0038, 0040, 0043, 0067, 0080; NFR-TRNS-0001, 0002, 0003.
