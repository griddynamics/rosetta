# S4 handoff - Claude dialect on real data (full gate green)

## Delivered (src/rosettify, `T` = src/commands/transcript)
- `T/dialects/claude.ts` (+ helpers `claude-facts|attach|content|state.ts`, each < 300 lines), `T/tables/claude.ts` (all rows incl. callRoles, instructionPaths, notificationKinds), `T/session/sidecars/claude.ts` (meta, tool-results folder, persisted inside/outside).
- Fixtures `tests/fixtures/transcript/claude.ts`; tests `tests/unit/transcript/dialects/claude-{discover,facts,engine,diag,malformed}.test.ts` (+ helpers), `engine/core/copied-flag.test.ts`; dev runner `tests/dev/run-engine.mjs` (over `dist/`, counts only).
## Contract and engine patches (all additive)
- `ThreadInfo.meta` + `ThreadMeta` (`T/types.ts`): sidecar values when read.
- `EntryFacts.mc` (opens a model call at its first record: a text-only call keeps its place and cause); `result.persisted {path,size}` (pointer; inside/outside via `persistedKind`; rendering is S7).
- `ThreadState.flags.copied`: set by `run.ts` after every record; the dialect reads it so deferred facts never point into copied history (FR-0051; fork test fails without it).
- `analyzer.ts`: `spawnCalls` + `metaLink` (thread linked by sidecar `toolUseId` when the spawn result has no agentId, FR-0050); thread role falls back to the spawn's `subagent_type` (FR-0023). `stats.ts`: `f.mc` counts the call.
## Real data (medium session, answer key 41 comparable ids; counts only)
- Pass (38): threads/parents/roles, models, 17 prompts and lines, start/end/wall, calls 169+37, tokens main+all, peaks+lines, tool counts, failures, Write/Edit paths (set), changedFiles set, Read counts, web, skills, instructions/skill_listing, hooks, gaps 24 / 4973 s, compaction, spawn rows, shares, messages, interventions, turn wall top 3, context jump + cause, repeated, failure run, signature, cache drop + mean, assistant texts, last text, total output chars.
- Diff (3): CL-36 wait_user 13954 vs 13405 (12927 prompt gaps + 1027 ask_user calls; key's previous-event rule differs by 478 s); CL-39 top rewritten 10 vs 2, CL-44 cross-thread reads 22 vs 0 (engine counts shell-heuristic and format artifacts, key counts Write/Edit and Read only).
- Partial: CL-11 distinct paths equal, per-path counts merge methods; CL-34 class split (project 372k/mixed 207k/instruction 90k vs 276k/333k/92k; total 701168 equal); CL-13 41 vs 14, CL-15 69 vs 34 distinct (S3c heuristics).
- Not checked: CL-24 (phase attribution, not engine), CL-25 (no context-window field; per-call tool time is derived from timestamps, key says not recorded), CL-27/30-33 only trivially (0 sends, 2 handbacks).
- Large session (key 33): 98 threads, 5554 calls, tokens all equal key; 8 failed spawns unlinked without sidecar, 0 with it; parents main 49 / subagent 48 and roles equal key; peers/origin counts equal. Key's SendMessage total (107) differs from the file now (45): unexplained. Default run without the sidecar: same refs and counts (FR-0040.AC1). 0 copied records in either session: forks proven on synthetic data only.
## Deviations and decisions to review
- `hook_additional_context` paired with a `hook_success` (same toolUseID + hookName) is no second run; unpaired = one run, ok not recorded; always an instruction load (coordinator follow-up).
- Table rows beyond SPECS 4.3.1: callRoles `TaskOutput` wait, `Sleep` sleep, `BashOutput`/`TaskList`/`TaskGet` status (oracle README polling set); injected label `queued_notification` (commandMode task-notification) in notificationKinds; instructionPaths `attachment.content`.
- Skill load = one fact positioned at the Skill call, with body chars (else the instruction collector counts call and body twice).
- Turn end = last timestamped user/assistant/attachment/system record before the next prompt (deferred fact), so turn wall equals the key.
- Meta `finished`/`spawnDepth`/`requestShape` sit in `ThreadInfo.meta` for S6a; `tool-results` content reading is S7.
## Open
- `analyzer.ts` is 353 lines (was 342). Engine counts rewritten files and cross-thread reads over every artifact method (see CL-39/44). discover is host-path only (win32 covered for `mainFileOf` and `persistedKind`).
## Gate
typecheck, typecheck:tests, build, npm test: 105 files, 2315 tests green. Coverage own files (stmts/branch): claude-facts 99/98, claude-attach 100/96, claude-content 100/94, claude-state 98/98, claude 96/96, sidecars 100/100, table 100/100. Version unchanged, no git changes.
