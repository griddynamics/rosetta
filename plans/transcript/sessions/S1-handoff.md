# S1 handoff — wiring (gate green)

## Delivered (src/rosettify)
- `src/commands/transcript/`: `index.ts` (runTranscript, `transcriptToolDef`), `params.ts` (TRANSCRIPT_PARAMS `as const`, resolveParams, cliOptionsFor, buildTranscriptInput), `schemas.ts` (inputSchema, per-subcommand inputs, 48 output shapes, envelope outputSchema), `help-content.ts` (descriptions, inputs+defaults, notes), `errors.ts` (TranscriptError, WarningCollector, all authored strings), `types.ts`, `output-types.ts` (+ `OUTPUT_TYPE_NAMES`), `session/{resolve,files}.ts`, `dialects/{types,index}.ts`, 5 throwing stub dialects, empty tables, stub `extract|dig|lookup.ts`.
- Modified: `registry/types.ts` (CommandInput + 22 fields), `registry/index.ts`, `frontends/cli.ts` (`registerTranscriptSubs` exported, `--help` precheck, unknown-subcommand fallthrough).
- Tests: `tests/unit/transcript/wiring/*` (4 files + fake-dialects), `cross/real-content-scan.test.ts`.

## For next sessions
- Import direction: params -> help-content -> schemas -> index. Schemas dict is attached to helpContent in index.ts.
- Positionals are optional at the parser, so missing fields come back as JSON from the delegate.
- Step 7 of the check order (area grammar, `invalid_area`) is NOT done: add it in `checkInput` (index.ts) when `parseArea` exists (S2).
- `cmd*` stubs call `openSession(p)` (resolve + discover, default registry) and then return `not_available: ...`. Replace the return in S6/S7. With a real file today the stub dialects throw, so the call ends as `internal_error: the <id> dialect is not available yet`.
- `resolveSession(p, registry)` / `openSession(p, registry = defaultRegistry)` take the injected registry. Tests build fakes in `wiring/fake-dialects.ts` (S3a's `fake-dialect.ts` is separate).
- Draft shapes not fixed by SPECS (additive changes allowed until freeze): ResolvedSession, SessionFile(s)/ThreadInfo, TranscriptError/Warnings, Switches, TokenClasses, LayerCount `{tool_calls, failed_calls?}`, WorkspaceMeta, OmittedItems, SessionState, Level.
- Stub `tables/{shell,files}.ts` export placeholder objects for S3c to replace.

## Deviations and open items
- `transcript summary` / bad MCP subcommand: `dispatch` rejects the enum value before the delegate and attaches no help (shared behavior). CLI works around it: unknown subcommand calls the delegate directly and attaches help (`runTranscriptUnknown`). MCP bad subcommand still returns the usage error WITHOUT help. Fix would be in `shared/dispatch.ts` (not owned): enrich validation errors with help. Orchestrator to decide.
- `readLines` signature in SPECS §3 (`{start?}`) differs from S0's (`end`, `startLine`); SPECS not edited (not owned).
- Scan test covers `tests/fixtures/transcript/**` and `T/tables/**` (SPECS says `tests/fixtures/**`); other fixture folders are not ours.
- 0003.AC1 (60-word value is large) is covered only as input resolution (`large_words` carried); behavior lands with the engine. 0030.AC2 covered at the delegate (`invalid_level` for `overview`).
- No e2e on dist (not owned); done-when commands were run by hand on dist and match.
- Version unchanged (3.3.1), no git state changes.
