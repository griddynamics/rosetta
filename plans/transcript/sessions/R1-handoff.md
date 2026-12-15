# R1 handoff - fixes for review-code-1 (full gate green)
`T` = src/rosettify/src/commands/transcript.
## Fixed
- F1: `stats.tokens` = record sums only (`engine/overview.ts`); shutdown totals only in `session.tokens`. Test `copilot-sidecar-output.test.ts` now compares stats with the thread-row sum. Real copilot CLI <copilot-cli-1>: stats.tokens {output:2576}, session.tokens {input:143, cache_read:200906, cache_write:71413, output:5554}.
- F2: one rule, `engine/recorded.ts` (`whenRecorded`, `isRecorded`). Gated: `subtree.model_calls` (model_calls), aggregate `failed` (tools, hooks, mcp), collapsed-run `failed`, `turn_ranges[].failed`, `stats.failure_runs` (STAT_METRIC -> per_call_failures). Types/schemas: those fields optional. Cross test `unit/transcript/cross/not-recorded-fields.test.ts` (5 stores x default/cut; fails when the gate is removed).
- F3: reason "include_sqlite is on but the database was unavailable (see sqlite_unavailable)" / "...holds no value"; `context_pct` reported (switch-gated list). `reportNotRecorded` got an optional `on` map.
- F4: `recordAt(f, pos, memo)`; the VS Code replay runs once per dig call (memo owned by `EntryReader`). Synthetic 3.6 MB log (400 requests x 150 parts): dig default 1824 -> 127 ms, dig budget 300000 (2389 entries) 15595 -> 126 ms; extract 118 -> 103 ms. Test: replay once per memo.
- F5: `AgentTable.store` ("cli"/"vscode", set in the copilot tables); the engine has no agent literal.
- F10: `session/sidecars/persisted.ts`: realpath of folder and file, relative path = outside, cap 4 MiB; over the cap -> `$descriptor` (counted over a stream) + `anomaly` warning. 3 tests in dig.test.ts.
- F12: `pretest:coverage` builds; heap test uses a `settle()` loop (gc + setImmediate until stable); bound 32 MB unchanged.
- F19: table header comments (4 tables) say tables declare roles, dialects emit them, the guard test (claude, codex) keeps them consistent. No behavior change.
- Low: F7 (`transcript` must be the command word; e2e test), F8 (dead const), F14 (comment), F23 (SPECS example).
## Deferred
- F6 none needed. F9 file splits: not cheap/safe in this pass. F11 schema-validation test: new test infra, own session. F13 version, F20 git path, F21 implementation status: forbidden or S14. F15 unverified, needs heap snapshot. F16 and F17: need a decision (FR amendment / NFR reading). F18 documented. F22: dedupe of `withHelp` touches dispatch.ts shared with other work.
- `OverviewInput.dialectId` is now unused (tests pass it); left to avoid test churn.
## Gate
typecheck, typecheck:tests, build, npm test 2889 passed (148 files); test:coverage 97.87 stmts / 93.79 branches / 98.73 lines; test:perf only the known-red extract RSS ratio.
