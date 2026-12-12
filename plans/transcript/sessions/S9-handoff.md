# S9 handoff - integration, e2e, cross tests, coverage gate (full gate green)
`T` = src/rosettify/src/commands/transcript; tests under src/rosettify/tests.
## Delivered
- e2e on the built binary: `e2e/transcript.e2e.test.ts` (5 stores x 3 subcommands, 12 error codes +-help, help examples run, `--area` before query, probes file+inline, >1 MB piped `full`, read-only), `e2e/transcript-sessions.ts` (synthetic session per store), transcript block in `e2e/mcp.e2e.test.ts` (CLI vs MCP identical for 5 stores, probes rows, errors, help).
- cross: `unit/transcript/cross/{data-not-code,stability,read-only,output-hygiene,no-network,windows-paths,defaults}.test.ts` + `helpers.ts`; `perf/all.perf.ts` (4 subcommands, 184 MB, heap bound 32 MB + built-binary run).
- help: notes (regex ReDoS caution, option order) and 2 examples (`area_cli`, `regex_cli`).
## Real bug found by the piped-1 MB test
- `frontends/cli.ts`: `process.exit` right after a large `stdout.write` cut piped output at 64 KB (exit 0, invalid JSON). Fixed for transcript paths with `exitFlushed` (empty-write callback). Other commands' exits unchanged.
## S9 fix list (all tests added)
1 placeholder test replaced, dead `stubDialect` removed. 2 `SubtreeTotals.tokens` optional, omitted when empty. 3 `effectiveTable(t, p, sqlite)`: model/context_pct recorded only when read; the not_recorded warning stays. 4 `timestamps` not_recorded warning when the format records times but the session has none. 5 PATH mask needs path-like token (aborted/interrupted stays text). 6 `dig-emit` uses `dialect.recordAt`. 7 session_name/summary/client/workspace_folder warn, only where a switch supplies them (not claude/codex/cursor). 8 `session.tokens`, `session.context_snapshot` (additive), `stats.tokens` merged from shutdown sums. 9 `time.ts`: trailing slices after the last working entry go to wait_user at thread end. 10 copilot branches 80.8 -> 97.2 (files each >= 90).
## Contract (additive)
`TranscriptSession.tokens?`, `context_snapshot?`; `SubtreeTotals.tokens` now optional (loosened, schema required list shortened).
## Gate
typecheck, typecheck:tests, build, npm test 2870 passed; test:coverage 97.87 stmts / 93.8 branches / 98.73 lines; test:perf only the known-red extract RSS ratio (1.713).
## Deviations / open
- No CI `test:perf` step added: PLAN "Known red" says no CI perf job while red. `.github/workflows/ci-rosettify.yml` untouched (it also lacks `typecheck:tests`).
- Data-not-code test: the table role label is not read by the engine (roles come from dialect code); the test proves known-type, call-role rows instead.
- Fix 9 changes copilot CLI real-session wait_user (idle until shutdown now counted): key 5869 vs tool 12208 on <copilot-cli-1>; S10 to re-check against the key.
- 71 TRNS ids in the contract doc now (plan says 54); every id is named in unit/e2e/perf tests (id-shaped grep; 0031, 0041 got `cross/aliases-exclude.test.ts`).
- Fix 9 checked on real keys: Claude (2 sessions) and VS Code unchanged; Codex -2 s; copilot CLI wait_user 5701 -> 12208 = exactly the 6506.6 s from the last turn_end to the final shutdown.
- Open: `stubDialect` export removed (dead); `stats.tokens` overridden by shutdown sums (not equal to row sums); VS Code `recordAt` replays the log per entry (not timed on a large session); Cursor `subtree.model_calls: 0` is emitted though not recorded; table role labels (`knownTypes` values) are not read by the engine (FR-TRNS-0036 wording); skills coding/testing/sensitive-data and PLAN reading loaded late.
- Real data (counts only): `agents/TEMP/transcript/dev/s9-real.json`.
