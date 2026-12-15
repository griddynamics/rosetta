# S2 handoff — pure modules (full gate green)

## Delivered (src/rosettify)
- `engine/measure.ts`: `measure`, `isLarge`, `detectKind`, `isOpaqueString`, `countWords/Lines`. Container words = over contained string values (keys not counted); container lines = sum of string lines.
- `engine/render.ts`: `render(value, ctx)`, `RenderCtx` (`level, path?, table{exclude,opaquePaths}, params, ref, type, omissions`), `OmissionTally`, `descriptorOf`, `truncateString`, `excludedPaths`.
- `engine/positions.ts`: `parsePos`, `isPosition`, `comparePhys`, `comparePos` (null across families), `isReversedRange`.
- `engine/area.ts`: `parseArea`, `splitArea`, `formatItem`, `checkAliases`, `nextArea(items, ref, lastPos?)`.
- `engine/threads.ts`: `aliasesFor` (8 -> 16 -> 64), `MAIN_ALIAS`. `engine/warnings.ts`: `WarningSink`.
- Wired `invalid_area` into `checkInput` step 7 (index.ts), for all subcommands.
- `shared/dispatch.ts`: validation usage errors now carry help (helper `withHelp`). plan/specs tests unchanged and green; none asserted no-help.
- Tests: `tests/unit/transcript/pure/*` (7 files), additions in `wiring/run-checks.test.ts`, `tests/unit/shared/dispatch.test.ts`.

## Decisions to review
- Root record is never replaced by a descriptor or cut (only values below it). Reading FR-0032 literally would descriptor a whole record at overview.
- `nextArea`: `ref.thread` is the ALIAS (items hold aliases). A whole-thread item has no end in the grammar, so it needs the optional 3rd arg `lastPos` (throws without). S7 must pass it.
- Array/object truncation keeps items while words <= truncate_words and chars <= large_chars (strict; may keep 0).
- Descriptor of a container is built from its rendered children.
- Alias grammar in area: `main | s<8|16|64 hex>`; unknown alias is `checkAliases(items, known)` after discovery (S7 calls it). Mixed-form ranges (`f1l1-3`) pass parse; ordering after the read (D6).
- `invalid_area` TranscriptError is built in area.ts (errors.ts untouched). `WarningSink` is separate from S1's `WarningCollector` (errors.ts, first-wins); sink merges counts/threads. Engine should use the sink; S1's collector still serves resolve.
- CLI `runTranscriptUnknown` kept: via dispatch an unknown subcommand now reads `field subcommand must be one of: extract, dig, lookup` (with help), via the CLI workaround `unknown_command: summary | valid: ...`. MCP and CLI texts differ.

## Open
- Version unchanged (3.3.1); no git state changes. dispatch.ts lines 82-83 (help lookup failure) uncovered, as before.
