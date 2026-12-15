# S3d — Diagnostics state A: call roles, output chars, context jumps, time breakdown, cache, assistant text

- **Depends on:** S3b.
- **Parallel:** no (shares the analyzer registration with S3e).
- **Executor:** engineer (sonnet).
- **Gate:** full.

## Owns
- `src/rosettify/src/commands/transcript/engine/diag/{roles,output-chars,context-jumps,time,cache,assistant-text}.ts`
- `engine/analyzer.ts` (registration only)
- `path_classes` on all 6 layers: `registry/types.ts`, `T/params.ts`, schemas, `T/index.ts` checks, CLI, help
- `src/rosettify/tests/unit/transcript/engine/diag-a/**`

## Inputs
- SPECS §4.1.1 (`transcript-SPECS.md:164-211`), §5.2 rows `sections`/`path_classes` (`:301-335`), §6.1 row fields (`:354-408`), §6.6 (`:460-491`).
- FR-TRNS-0052, 0059, 0075, 0076, 0077, 0089; FR-TRNS-0003 (amended).

## Do
1. **Roles** (0052): assign `CallRole` from `table.callRoles` by normalized tool or `shell:<verb>`; no row → no role.
2. **`path_classes`** (0003, 0075): input on all 6 layers (glob, first match wins, `instruction` flag; bad item → `invalid_parameter`).
3. **Output chars** (0075): per tool, thread, turn and class (`mixed`, `none`, `unclassified`); opaque counted separately; top_n largest refs per class.
4. **Context jumps** (0076): per thread vs the previous call; never compared across a compaction; cause = the last tool result or injected input between the two calls, `heuristic`.
5. **Time breakdown** (0077): per thread and turn, intervals in file order, overlap priority model > tool > wait_subagents > wait_user; `active`; recorded durations beside; gap `next_role` / next reasoning.
6. **Cache reuse** (0089): per-call share, thread mean, top_n drops with model-change/compaction cause.
7. **Assistant text** (0059, 0088 part): count and last ref per turn; last descriptor and ref per thread.

## Traps
- Characters, never token estimates (0075).
- Unrecorded → omitted + `not_recorded` (copilot per-call context, cursor time breakdown, non-claude/codex cache).
- No per-call lists beyond `top_n` (memory).

## Checklist
- [ ] Tests (fake dialect) for every statement clause of 0052, 0059, 0075, 0076, 0077, 0089, plus `path_classes` validation (0003).
- [ ] Coverage report; `coding-flow-state.md`; `S3d-handoff.md`.

FR: 0003 (path_classes), 0052, 0059, 0075, 0076, 0077, 0088 (thread last text), 0089.
