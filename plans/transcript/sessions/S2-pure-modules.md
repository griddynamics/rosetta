# S2 — Pure engine modules

- **Depends on:** S1.
- **Parallel:** no.
- **Executor:** engineer (sonnet).
- **Gate:** full.

## Owns
- `src/rosettify/src/commands/transcript/engine/{measure,render,positions,area,warnings,threads}.ts`
- `src/rosettify/tests/unit/transcript/pure/**`

## Inputs
- SPECS §6.4 (`transcript-SPECS.md:366-378`), §4.2 (`:174-198`), §7 (`:383-402`).
- AN §3.5 (`architecture-notes.md:202-211`).
- FR-TRNS-0031-0035, 0037, 0040-0042, 0092.

## Do
1. **`measure`, `detectKind`:** incl. `json` (parse only `{`/`[`-led strings).
2. **`render`:** exclude → opaque → recurse → measure → level handling with the SPECS §6.4 markers; omission tally per (type, path).
3. **`positions`:** grammar; `PhysKey` comparator for ints, `f<k>l<n>`, `i`, `i.j`.
4. **`parseArea`/`nextArea`:** D6 rules.
5. **`warnings`:** dedupe collector. **`aliasesFor`:** 8 → 16 → full on collision.

## Traps
- Containers are measured over the rendered children (0032.AC5).
- Opaque values are descriptors at `full` too.
- Truncation is capped by words or chars, whichever ends first.

## Done when
full gate green.

## Checklist
- [ ] Tests: 0031.AC1-AC2, 0032.AC1-AC5, 0033.AC1-AC2, 0034.AC1-AC4, 0035.AC1-AC3, 0037 dedupe, 0041.AC1-AC2, 0042 grammar, 0092.AC1-AC5 (parse/compare).
- [ ] Coverage report for own paths; `coding-flow-state.md`; `S2-handoff.md`.

FR: 0031, 0032, 0033, 0034, 0035, 0037, 0040, 0041, 0042, 0092.
