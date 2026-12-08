# S7 — dig (two passes) and lookup (+ perf)

- **Depends on:** S6b.
- **Parallel:** no.
- **Executor:** engineer (sonnet).
- **Gate:** full + `test:perf`.

## Owns
- `T/{dig,lookup}.ts`
- `T/output-types.ts` (extend); `engine/run.ts` sink additions (no contract change)
- `src/rosettify/tests/unit/transcript/engine/dig-lookup/**`
- `src/rosettify/tests/perf/dig-lookup.perf.ts`

## Inputs
- SPECS §3 diagram (`transcript-SPECS.md:98-121`), §6.2-6.3 (`:409-433`), §6.5 (`:447-459`).
- AN §3.2 (`architecture-notes.md:130-152`).

## Do
1. **`cmdDig`:**
   - pass 1 index over the AN §3.2 scope, recording each file's byte length read;
   - `invalid_area` after pass 1;
   - pass 2 in item order from offsets, never past the pass-1 length (`readLines` `end`);
   - size per entry (D11); first entry whole; `next`/`missing`/`omitted`.
2. **`cmdLookup`:** search profile; exclude(truncated) + opaque, except `table.instructionPaths`, which are always searched (FR-TRNS-0096 amended); text/regex; `kind`, `area`; `total` + `max_matches`; snippets; owner refs.
3. **Perf:** dig on a subagent area (reads main + earlier subagents) and lookup on the 184 MB fixture; record wall and RSS.
4. **Real smoke:** dig and lookup on Claude `<claude-medium>` and Codex `<codex-1>`.

## Traps
- A range on a shared file returns only its alias.
- Overlapping items yield each entry once, in item order.
- `full` never cuts a field.
- Warnings are scoped to the files read (D7).

## Checklist
- [ ] Tests: 0096 instruction text searchable when excluded (fake table), 0030.AC1, 0040.AC1, 0043.AC1, 0051.AC3, 0090.AC1, 0091.AC1-AC2, 0092.AC1-AC6, 0095.AC1-AC2, 0096.AC1-AC3, plus an append-between-passes test (injectable hook).
- [ ] Perf numbers; coverage report; `coding-flow-state.md`; `S7-handoff.md`.

FR: 0030, 0040, 0043, 0051, 0090, 0091, 0092, 0095, 0096; NFR-TRNS-0002.
