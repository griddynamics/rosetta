# S7b — Lookup probes, tool/role filters (stage 2)

- **Depends on:** S7.
- **Parallel:** no. S8a/S8b start after S7b.
- **Executor:** engineer (sonnet).
- **Gate:** full + `test:perf` (lookup with 200 probes on the 184 MB fixture).

## Goal
Caller-supplied probes give pass / fail / not_recorded verdicts with refs in one lookup call, on the same engine pass and search profile as lookup. This turns optimize-harness's "expected → observed → verdict" per changed line into one call.

## Owns (T = `src/rosettify/src/commands/transcript/`)
- Create: `T/probes.ts` (parse, file/inline load, validation), `T/engine/probe-sink.ts` (matchers, counts, order, verdicts).
- Modify (sequential after S7):
  - `T/lookup.ts` (wire probes, tool/role filters, `missing_query` only without probes);
  - `T/output-types.ts`, schemas dict and help (`ProbeRow`, `ProbeOrder`, `probe_summary`, `TranscriptProbe`);
  - `T/errors.ts` (`invalid_probe`).
- Inputs `probes`, `tool`, `role` on all 6 layers: `src/rosettify/src/registry/types.ts`, `T/params.ts`, `T/schemas.ts`, `T/index.ts` checks, `src/rosettify/src/frontends/cli.ts` (lookup `[query]` becomes optional; `--probes`, `--tool`, `--role`), help.
- Tests: `src/rosettify/tests/unit/transcript/probes/**`, `src/rosettify/tests/perf/probes.perf.ts`.

## Inputs
- SPECS §6.7 (`transcript-SPECS.md:495-535`), §5.2 rows `query`/`tool`/`role`/`probes` and §5.3 step 6 (`:301-348`), §6.3 (`:422-433`).
- FR-TRNS-0097, 0098, 0096 (amended), 0003 (amended), 0099 (amended), 0052 (call roles), 0070.

## Do
1. **Inputs:**
   - `probes` (path or inline JSON string; object array on MCP), `tool`, `role` on the 6 layers; lookup query optional when `probes` is given;
   - limits and errors per SPECS §6.7: > 200 → `invalid_parameter`; malformed / duplicate / unknown or cyclic order / bad regex → `invalid_probe`; missing file → `path_not_found`.
2. **Plain-lookup filters:** `tool` and `role` narrow entries (0096).
3. **Probe sink** on the lookup pass:
   - match per probe with filters `tool`/`role`/`area`/`kind`; copied entries under the owner;
   - first/last ref, threads, first ref per thread;
   - verdicts: count bounds, then order (`thread` and `session` scope per §6.7), then `not_recorded` from table capabilities/roles with a reason;
   - `probe_summary`; rows never cut.
4. **Help:** probe file schema, one example file, notes (caller data only; the tool ships no probes).

## Traps
- No second pass and no second matcher implementation: probes reuse the lookup search profile (FR-TRNS-0030 one engine).
- `not_recorded` is decided from the table (callRoles, knownTypes, capabilities), never from a zero count.
- Session-scope order across threads without recorded time → `not_recorded`.
- The command holds no probe names or patterns of its own (0097); tests use synthetic probe files.

## Done when
- full gate + perf green;
- a synthetic **baseline vs candidate** pair (two fake sessions of one agent; the candidate adds a skill load, removes a re-read and reorders plan/edit) run with ONE probe file gives the expected verdict flips with refs;
- CLI and MCP give identical results for the same probe file.

## Checklist
- [ ] Tests: 0097.AC1-AC4, 0098.AC1-AC4, 0096.AC1-AC4 (incl. tool/role filters), `missing_query` only without probes, `invalid_probe` per reason, order `thread` and `session` scope, copied entry counted once, rows not cut by `max_matches`.
- [ ] Baseline vs candidate test.
- [ ] Perf: 200 probes on the 184 MB fixture (ratio + heap).
- [ ] Coverage report; `coding-flow-state.md`; `S7b-handoff.md`.

FR: 0003, 0096, 0097, 0098, 0099; NFR-TRNS-0002.
