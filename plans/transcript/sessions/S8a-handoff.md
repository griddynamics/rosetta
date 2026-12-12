# S8a handoff - Copilot CLI + VS Code dialects, sidecars (in-group gate green)
`T` = src/rosettify/src/commands/transcript
## Delivered
- `T/dialects/copilot-cli.ts` (+ `copilot-cli-facts.ts`), `copilot-vscode.ts` (+ `copilot-vscode-facts.ts`, `copilot-vscode-replay.ts`), shared `copilot-shared.ts`; `T/tables/copilot.ts` (`copilotCliTable`, `copilotVscodeTable`); `T/session/sidecars/copilot.ts` (flat-YAML reader, workspace.json).
- Fixtures `tests/fixtures/transcript/copilot.ts`; tests `tests/unit/transcript/dialects/copilot-{cli-discover,cli-facts,vscode-discover,vscode-facts,table,sidecar-output}.test.ts` + `copilot-helpers.ts` (85 tests, table role guard included).
## Contract patches (additive, whole-package tsc clean)
- `SessionFiles.workspace?: WorkspaceMeta`, `SessionFiles.sqlite?: SqliteValues` (S8b request); forwarded by `session/files.ts`, `extract.ts`, emitted by `engine/overview.ts` `sessionOf` (`session.workspace`, `session.sqlite`).
- `Dialect.recordAt?(f, pos)`: record of a replayed entry. NOT yet called by `engine/dig-emit.ts` (frozen): dig pass 2 re-parses the log line at `file/line/offset`, so on VS Code it returns the mutation-log line (or the whole `.json`), not the part. Needs a 5-line change there.
## Decisions
- Inline threads: `RawEntry.thread` from `agentId` (CLI) / `subAgentInvocationId` (VS Code); `spawnLink` on the spawning call's result when discovery found the child.
- CLI: `system.message` carries no time (wait for the human ends at the prompt); turn end = last turn_end/abort; shutdown sums in `endSession`; `skill.invoked` = same load as a `skill` call.
- VS Code: response timed at `modelState.completedAt`; model calls = rounds; tokens on round 0 (input = context = promptTokens); `auto` model -> `resolvedModel`; tool-part-to-round join by id (suffix `__vscode-n`), else by position when counts and tool names agree.
- Helper files `copilot-shared.ts`, `copilot-*-facts.ts`, `copilot-vscode-replay.ts` are outside the Owns glob (size limit).
## Real data (counts; agents/TEMP/transcript/dev/s8a-*)
- Keys: CLI <copilot-cli-1> and VS Code <copilot-vscode-1> checked on threads, models, calls, tokens, peak, tools, failures, hooks, gaps counts, turn walls, texts, spawn row. Diffs: CLI wait_user 5701 vs 5869.5, gap `to` refs 47/98 vs 46/97; VS Code gaps are request starts.
- Sweep 189 files: 0 errors, 0 unknown types, 99 real `i` truncations (all cut), 1 unlinked CLI thread.
## Open
- Not emitted by wiring: `reportNotRecorded` ROW_METRICS lacks session_name/summary/client/workspace_folder (0023.AC3 does not warn in extract). 0068.AC3: `state.session` has no consumer in overview.
- Branch coverage of own files 80.8% (stmts 96, lines 98).
- `wiring/resolve.test.ts` "placeholder dialects throw" is red (cursor no longer a stub; S8b).
