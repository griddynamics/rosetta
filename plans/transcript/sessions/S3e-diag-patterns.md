# S3e — Diagnostics state B: repetition, failure signatures, interventions, delegation, ledger, instruction timeline, outcome

- **Depends on:** S3d.
- **Parallel:** no.
- **Executor:** engineer (sonnet).
- **Gate:** full.

## Owns
- `src/rosettify/src/commands/transcript/engine/diag/{repetition,signatures,interventions,delegation,ledger,instructions,outcome}.ts`
- `engine/analyzer.ts` (registration only)
- `src/rosettify/tests/unit/transcript/engine/diag-b/**`

## Inputs
- SPECS §4.1.1 (`transcript-SPECS.md:164-211`), §6.6 (`:460-491`).
- FR-TRNS-0078, 0079, 0084, 0085, 0086, 0087, 0088.
- `heuristics/artifacts.ts` (move = `move` + `create`; S3c handoff).

## Do
1. **Repetition** (0078): identical calls (hash of tool + collapsed input), failure runs, rewritten files, polling runs (roles wait/sleep/status) with timeouts and timed-out counts.
2. **Signatures** (0079): normalize `errorText` (digits → `#`, paths → `<path>`, hex ids → `<id>`, ≤ 120 chars) into tool + signature; cursor turn-level; `permission_denial` / `hook_block` facets.
3. **Interventions** (0084): interrupt, rejected_call, user_question (answered = non-error result), mid_turn_message (heuristic); `intervention_kind` facet.
4. **Delegation** (0085): spawn rows (prompt words, mode, child first call, re-reads of files the parent read before the spawn ref); subtree totals; cross-thread reads.
5. **Ledger** (0086): snapshot diff vs event replay; created/completed/open; timeline top_n per thread.
6. **Instruction timeline** (0087): skill/rule/agent_definition/hook_context loads + `path_classes` instruction reads; duplicates; threads without hook context where recorded.
7. **Outcome** (0088): net file set, last op wins, move = delete + create; methods, last ref.

## Traps
- Keep hashes and signatures, not raw inputs or error bodies (memory).
- Unverified facts stay marked; formats without a kind report it not recorded.

## Checklist
- [ ] Tests (fake dialect) for every statement clause of 0078, 0079, 0084, 0085, 0086, 0087, 0088.
- [ ] Heap check rerun (S0 bound) with diagnostics on.
- [ ] Coverage report; `coding-flow-state.md`; `S3e-handoff.md`.

FR: 0078, 0079, 0084, 0085, 0086, 0087, 0088; NFR-TRNS-0002.
