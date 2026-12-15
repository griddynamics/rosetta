# S5 handoff - Codex dialect on real data; CONTRACT FROZEN (full gate green)

## Delivered (src/rosettify, `T` = src/commands/transcript)
- `T/dialects/codex.ts` (+ `codex-{store,state,events,calls,items,content}.ts`, each < 300 lines), `T/tables/codex.ts` (callRoles, instructionPaths, notificationKinds, capabilities).
- Fixtures `tests/fixtures/transcript/codex.ts`; tests `tests/unit/transcript/dialects/codex-{discover,facts,diag,edge}.test.ts` + `codex-helpers.ts`.
- Store: root rule (`storeRootOf`, win32 tested), first-record-only scan, transitive join, continuation join, `f<k>l<n>` without ordinal. Facts: turns by `turn_id` (prompt read ahead), usage (`token_usage_record` by response_id, else `token_count` on a changed total), running call key, failures per layer, spawn link (`SubAgentActivity` item or `agent_id`), messages, plan, skills, AGENTS, `timed_out`.
## Contract changes (additive, then FROZEN)
- `EntryFacts.call.dupOf?: string` (item repeats the direct call with this id; engine counts the operation once: artifacts the call already had are dropped from the counted view, `failed calls` count one per operation, `ToolItem.opFailed`).
- `EntryFacts.copied.ownerless?: true` (`T/dialects/types.ts`, `engine/copies.ts`): a heuristic copy carries no owner ref (fork prefix is shifted against the parent).
- `SessionFile.dialect?: unknown` (`T/types.ts`): opaque read hints set by `discover` (codex: file index k, next first ordinal, overlap hashes, confirmed boundary); survives a shallow copy.
- FROZEN: `T/types.ts`, `T/dialects/types.ts`, engine shapes. S8a is the only patch owner.
## Real data (counts only; `agents/TEMP/transcript/dev/s5-*`)
- Answer keys, ids checked 17 + 20 of 49 per key. Medium key (no usage records): pass 13, diff 1 (CO-49: prompt-based vs `task_started` turns), tolerance 3 (CO-06 1 s, CO-36 equal). Large key: pass 18, diff 1 (CO-04, below), tolerance 1 (CO-23 rounding). Not checked: CO-10/11, 13-19, 22, 24/25, 27-31, 33-35, 37-40, 43-46, 48.
- Equal to the keys: threads/parents, models, calls, tokens (all, peak), failures as union of layers, gaps, copies = start-1, tool counts, messages, spawn rows, compaction count, last text.
- Sweep of 265 local root sessions (493 threads): 0 errors, 0 unknown types, 2.1 s. Token sum equals the raw last cumulative in 463 of 493 threads; of 30 others 6 are fork children (engine excludes copied history), 17 multi-file threads (both branches counted), 7 older single-event threads.
- 78 of 273 spawn calls have no child: 67 outputs are not JSON, 11 have none; no started item (consistent with failed spawns, text not read).
- Non-fork children (guardian) carry parent turn ids: 15 records flagged, 5 identical in the parent, 10 own. Fixed: only roots and forks claim copy keys; 5 true copies stay counted twice.
## Contradictions / findings
- FR-TRNS-0015/0042 cite "overlapping ordinals are byte-identical" (oracle-qa README): in the large session all 7 overlapping ordinals differ. Per coordinator the RULE stands: a repeated (thread, ordinal) is read once, the earlier file's record kept, one `anomaly` warning per thread with the count of differing records (7 here). Root is back to 6 turns / 6 prompts + 1 mid-turn injected (key 6/7). The overlap records of the later file (its task_started) are dropped.
- Items vs direct calls (5 sessions): each `exec_command` has a `CommandExecution`, each `apply_patch` a `FileChange` (same id in old versions; ids prefixed `item:`). Both layers stay listed; one operation counts once in aggregates, stats, facets and diagnostics (`dupOf`). Item commands are not shell-parsed.
## Decisions to review
- Extra user prompts in a running turn (3 in the medium session): injected `mid_turn_user`, no `mid_turn_message` intervention (0084 names no codex source).
- Fork child role = nickname when no `agent_role`; guardian = `guardian`. Item layer has no `outputChars` (CO-33 differs by definition). `compacted` only.
- Open (S3c heuristics, not mine): a shell variable (`$f`) appears as a file path in cross-thread reads.
## Gate
typecheck, typecheck:tests, build, npm test: 109 files, 2385 tests green. Own files stmts/branch: calls 98/86, content 96/89, events 99/81, items 100/82, state 98/91, store 97/89, codex 98/94. Version unchanged, no git changes.
