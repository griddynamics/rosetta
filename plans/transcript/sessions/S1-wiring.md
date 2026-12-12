# S1 — Wiring: inputs on all 6 layers, routing, output types, resolve/discover, contract draft

- **Depends on:** S0 (gate passed).
- **Parallel:** no.
- **Executor:** engineer (sonnet).
- **Gate:** full.

## Goal
`transcript` is registered on the CLI and MCP with every input on every layer and every usage error. Output types, schemas dict and `outputSchema` exist. Resolve and discover run over an injectable dialect registry. The contract draft and the stubs exist.

## Owns (T = `src/rosettify/src/commands/transcript/`)
- Create:
  - `T/{index,params,schemas,help-content,errors,types,output-types}.ts`, `T/session/{resolve,files}.ts`, `T/dialects/{types,index}.ts`;
  - stubs `T/{extract,dig,lookup}.ts`, `T/dialects/{claude,codex,copilot-cli,copilot-vscode,cursor}.ts`, `T/tables/{claude,codex,copilot,cursor,shell,files}.ts`;
  - `src/rosettify/tests/unit/transcript/wiring/**`, `src/rosettify/tests/unit/transcript/cross/real-content-scan.test.ts`.
- Modify: `src/rosettify/src/registry/{types.ts,index.ts}`, `src/rosettify/src/frontends/cli.ts`.

## Inputs
- SPECS §2 (`transcript-SPECS.md:26-39`), §3 (`:40-96`), §4.1 (`:123-173`), §5 (`:230-288`), §6 intro + shapes (`:289-382`), §7 (`:383-402`).
- Mirror:
  - `src/rosettify/src/commands/specs/index.ts` `runSpecs`, `specsToolDef` (`outputSchema`);
  - `src/rosettify/src/frontends/cli.ts:293-461`, `:476-494` (unknown-subcommand fallthrough), `:527-541` (`--help` precheck);
  - `src/rosettify/src/registry/types.ts:21-85`, `src/rosettify/src/registry/index.ts:1-12`;
  - `src/rosettify/src/shared/dispatch.ts` `validateInput`.

## Do
1. **Inputs.** Every SPECS §5.2 field on the 6 layers from `TRANSCRIPT_PARAMS`. CLI list options are non-variadic and repeatable; dig area is a trailing variadic positional; lookup query is one positional. Add the `--help` precheck and the unknown-subcommand fallthrough.
2. **`runTranscript`:** checks §5.3 1-7 (incl. the `unsupported_agent` detail); lazy `cmd*` stubs.
3. **Output types.** `T/output-types.ts` holds every §6 named type; the schemas dict entries; `transcriptToolDef.outputSchema`.
4. **Resolve/discover:** `resolveSession`, `discoverSession` over the injected registry (S0 codes).
5. **Contract draft:** `T/types.ts`, `T/dialects/types.ts` per SPECS §4.1 (not frozen yet); `T/dialects/index.ts`.
6. **Real-content scan test** (SPECS §9) runs from now on.

## Traps
- No schema `enum` on `agent`/`level`; enum on `subcommand`.
- Positivity is checked in the delegate.
- No subcommand → `ok(help)`.
- No static engine imports in `T/index.ts`.
- No ids in authored strings.
- Path logic uses `node:path` only (NFR-PORT-0001).

## Done when
- full gate green;
- `transcript extract gemini /x` → `unsupported_agent` listing the 4 values, with help;
- `transcript summary` → usage error with help;
- `transcript dig claude /x` → missing `area`;
- `--level overview` → `invalid_level`;
- `lookup claude /x --area s01 "git push"` keeps the query (unit test on the row parser);
- MCP `tools/list` shows the subcommand enum.

## Checklist
- [ ] params ↔ schema/help/CLI/`CommandInput` consistency test (type-checked via `typecheck:tests`).
- [ ] Tests: 0001.AC3, 0002.AC1, 0003.AC1-AC2, 0012.AC3-AC4, 0015.AC5, 0030.AC2, 0090.AC2, 0099.AC1-AC2, 0096.AC3, `missing_query`.
- [ ] Coverage report for own paths; `coding-flow-state.md` updated; `S1-handoff.md`.

FR: 0001, 0002, 0003, 0012, 0015 (codex_root check), 0016, 0017 (driver), 0020, 0038, 0090, 0099; NFR-TRNS-0003 (scan).
