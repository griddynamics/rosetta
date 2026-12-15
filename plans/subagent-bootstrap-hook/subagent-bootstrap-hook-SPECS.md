<CRITICAL ATTRIBUTION="DO NOT COMPACT/OPTIMIZE/SUMMARIZE/REPHRASE, PASS AS-IS">

# SubagentStart bootstrap payload: tech specs (WHAT)

## TLDR
- The generator assembles a second bootstrap payload, the subagent-start payload, for EVERY target. It has the same entries and order as the session-start payload, and `hookEventName` = `SubagentStart` wherever the entry shape embeds an event name.
- New fixed context key `subagent_bootstrap_hooks`, seeded `''` in `generate.ts`.
- Injected only by the 3 templates that already inject the session payload: Claude, Codex, and the Copilot plugin form. All other targets assemble and size-check the payload but do not inject it.
- The event name is passed as a VALUE. No `if (event)` anywhere (FR-ARCH-0005). Each bootstrap document is walked and size-checked once per target.
- Session-start output stays byte-identical. Claude subagent entries keep `"once": true` (decision 10).
- Requirements (Draft, 2026-12-07): FR-HOOK-0010 (new); FR-HOOK-0005, FR-HOOK-0007, FR-VAR-0070, FR-GEN-0010, FR-GEN-0011, FR-ARCH-0055, FR-SET-0070, DATA-CFG-0007 (amended).
- Design rationale and options: `architecture-notes.md`. Its `once` recommendation and its `buildClaudeSubagentEntry` are SUPERSEDED by decision 10 (keep `once`, no new builder). Steps: `subagent-bootstrap-hook-PLAN.md`.

## 1. Scope
- In:
  - `src/rosettify-plugins` generator: escaping helpers, root-entry constants, payload assembly, 5 assemblers, context seed, 3 templates.
  - Tests and the hook-schema validator.
  - `scripts/verify/ac_hooks_content.py`.
- Out:
  - `src/hooks/**` runtime (bootstrap entries are plain `printf`, never routed through it).
  - `targets.ts` pipeline wiring.
  - `build_policy.py` (already lists `SubagentStart`).
  - Copilot standalone, Cursor and Antigravity templates.
  - The `bootstrap` flag gate. It is inherited unchanged from FR-HOOK-0001 (`plugin-copy.ts` `emitsHooksJson`).

## 2. NFR / ASR
| Id | Constraint | Source |
|---|---|---|
| ASR-1 | No branch on target identity or event. Per-case variation by composition only | FR-ARCH-0005, NFR-0006 |
| ASR-2 | Session-start payload and `SessionStart`/`sessionStart` arrays byte-identical before/after | Architect brief constraint (untraceable to a requirement unit; FR-HOOK-0010 AC2 pins only the event name) |
| ASR-3 | One NFR-0004 size check per document per target; no duplicate report | FR-HOOK-0010, NFR-0004 |
| ASR-4 | Strict render: every placeholder key is seeded; every rendered `.json` parses or is a HARD error | FR-GEN-0011 |
| ASR-5 | Event keys and matchers live in templates only; generator holds no per-target event table | FR-GEN-0011 AC2 |
| ASR-6 | Rendered hooks.json valid at `deterministic_hooks` true and false | FR-GEN-0011, NFR-0005 |

## 3. Component contracts

### 3.0 NEW leaf module `src/rosettify-plugins/src/spec/hook-events.ts`
```ts
export type BootstrapHookEvent = 'SessionStart' | 'SubagentStart';
export const SESSION_START_EVENT: BootstrapHookEvent; export const SUBAGENT_START_EVENT: BootstrapHookEvent;
```
- It imports nothing. `escaping/json-string.ts`, `spec/bootstrap-manifest.ts`, `bootstrap/payload.ts` and the assemblers import from it, so there is no escaping→spec edge or cycle.
- Literal bar (one rule everywhere): no `SessionStart`/`SubagentStart` literal in `src/rosettify-plugins/src/**` outside this module and its type. Comments must not carry them either.

### 3.1 `src/rosettify-plugins/src/spec/bootstrap-manifest.ts`
| Symbol (after) | Replaces | Contract |
|---|---|---|
| `CLAUDE_PLUGIN_ROOT_COMMAND(event): string` | `CLAUDE_PLUGIN_ROOT_ENTRY.command` | Same text, with `SessionStart` → `${event}` |
| `CODEX_PLUGIN_ROOT_COMMAND(event): string` | const of the same name | same |
| `COPILOT_PLUGIN_ROOT_BASH(destination, event): string` | `(destination)` | same; nested `hookEventName` only (top-level has none) |
| `COPILOT_PLUGIN_ROOT_POWERSHELL(destination, event): string` | `(destination)` | same |
| `CURSOR_PLUGIN_ROOT_ENTRY` | — | unchanged (no event name) |

Invariant: `f(SESSION_START_EVENT)` returns the same bytes as today's constant.

### 3.2 `src/rosettify-plugins/src/escaping/json-string.ts`
```ts
buildHookPayloadJson(additionalContext: string, hookEventName: BootstrapHookEvent): string
buildCopilotHookPayloadJson(additionalContext: string, hookEventName: BootstrapHookEvent): string
```
- The second argument is required, with no default. `BootstrapHookEvent` is imported from `spec/hook-events.ts`.
- `buildCursorHookPayloadJson` is unchanged.
- The literal bar of §3.0 applies; doc comments name no event literal.

### 3.3 `src/rosettify-plugins/src/bootstrap/payload.ts`
```ts
collectBootstrapBodies(p: PluginProcessingFrame): { bodies: string[]; folderPairs: Array<[string, string]>; errors: GenError[] }
joinBootstrapEntries(bodies: string[], folderPairs: Array<[string, string]>, buildEntry: EntryBuilderFn, buildRootEntry: RootEntryBuilderFn): string
assembleBootstrapPayload(p, buildEntry, buildRootEntry): { payload; errors }   // unchanged API = collect ∘ join
```
- `collect` covers today's manifest walk: absent→skip, index gating, leading-newline strip, folder rewrite for docs only, and the NFR-0004 check.
- `join` applies `buildEntry` per body (a `null` result skips that entry), appends the root entry last when it is non-null, and joins with `', '`.
- Existing entry builders are unchanged. No new Claude builder: `buildClaudeBootstrapEntry` serves both payloads, with `once`.

### 3.4 Assemblers `src/rosettify-plugins/src/plugin-processors/plugin-assemble-<ide>-bootstrap.ts`
Each assembler collects once, then calls `join` once per event. It writes `templateContext.bootstrap_hooks` and `templateContext.subagent_bootstrap_hooks`, and appends `errors` once.

| ide | doc entry (per `ev`) | root entry (per `ev`) | `subagent_bootstrap_hooks` |
|---|---|---|---|
| claude | `buildClaudeBootstrapEntry(wrapInPrintf(buildHookPayloadJson(c, ev)))` | `buildClaudeBootstrapEntry(CLAUDE_PLUGIN_ROOT_COMMAND(ev))` | join with `SUBAGENT_START_EVENT` |
| codex | `buildCodexBootstrapEntry(wrapInPrintf(buildHookPayloadJson(c, ev)))` | `buildCodexBootstrapEntry(CODEX_PLUGIN_ROOT_COMMAND(ev))` | join with `SUBAGENT_START_EVENT` |
| copilot | `buildCopilotBootstrapEntry(printf(j), ps(j))`, `j = buildCopilotHookPayloadJson(c, ev)` | bash/ps root fns `(dest, ev)` + `applyFolderRewrites` | join with `SUBAGENT_START_EVENT` |
| cursor | unchanged | unchanged | `= bootstrap_hooks` (same string; shape has no event) |
| antigravity | unchanged | `() => null` | `= bootstrap_hooks` |

The event constant is bound in the closure. It is never tested.

### 3.5 `src/rosettify-plugins/src/generate.ts` `baseTemplateContext`
`{ release, deterministic_hooks, bootstrap_hooks: '', subagent_bootstrap_hooks: '' }`

### 3.6 Templates (`src/rosettify-plugins/plugins/`)
- `template-claude/hooks/hooks.json.tmpl` and `template-codex/.codex-plugin/hooks.json.tmpl`:
  - The `SessionStart` block (matcher kept: `startup|clear|compact` for Claude, `startup|resume` for Codex) gets a literal `,`.
  - Then:
```
    "SubagentStart": [ { "matcher": "", "hooks": [{{{subagent_bootstrap_hooks}}}] } ]{{#if deterministic_hooks}},{{/if}}
```
  - Formatting: multi-line, matching the `SessionStart` block's indentation.
  - `SessionStart` stays the first key under `hooks`.
- `template-copilot/.github/plugin/hooks.json.tmpl`:
  - `"sessionStart": [{{{bootstrap_hooks}}}],`
  - `"subagentStart": [{{{subagent_bootstrap_hooks}}}]{{#if deterministic_hooks}},{{/if}}`
- Unchanged:
  - `template-copilot/hooks/hooks.json.tmpl` (keeps `"sessionStart": []`, no subagent key).
  - Both Cursor templates and `template-antigravity/hooks.json.tmpl`.
- Mirrors (`.codex/hooks.json`, Copilot root `hooks.json`) inherit through `pluginMirrorFiles`.

### 3.7 Comments only
`src/rosettify-plugins/src/types.ts` `PluginSpec.bootstrap`, `src/rosettify-plugins/src/spec/plugin-sets.ts` `PluginSetDecl.bootstrap`, `src/rosettify-plugins/README.md` sample: "registers the session-start and subagent-start bootstrap payloads".

## 4. Data flow
`collectBootstrapBodies` → assembler (`join` ×2: session, subagent) → `templateContext` → `pluginRenderTemplates` (strict; JSON.parse) → `pluginMirrorFiles` → `pluginWrite`.

## 5. Emitted shape (r3 `rosetta` set, 3 entries per payload)
| Output document | Key | Group | Entries | Embedded event |
|---|---|---|---|---|
| `<set>-claude/hooks/hooks.json` | `SubagentStart` | 1, matcher `""` | plugin-files-mode, bootstrap-alwayson, root; each `"once": true` | `SubagentStart` |
| `<set>-codex/.codex-plugin/hooks.json` = `.codex/hooks.json` | `SubagentStart` | 1, matcher `""` | same 3; statusMessage + timeout 30 | `SubagentStart` |
| `<set>-copilot/.github/plugin/hooks.json` = `hooks.json` | `subagentStart` (flat) | — | same 3; bash + powershell | top-level `additionalContext` + nested `SubagentStart` |
| Copilot standalone, Cursor ×2, Antigravity | none | — | — | — |

## 6. Error handling
| Fault | Behavior |
|---|---|
| Unseeded `subagent_bootstrap_hooks` | Strict render throws (FR-GEN-0011). Prevented by 3.5 |
| Template renders invalid JSON (comma placement) | HARD error, document not emitted (FR-GEN-0011). Guarded by hook-schema tests at both postures |
| Document > 10000 chars | Exactly 1 soft error per target and document; output still emitted; exit 1 (NFR-0004) |
| Published generator older than the templates (`pre_commit.py:109` uses `@latest`) | Plugin sync throws. Owner rule `pre_commit.py:104-108`: build with the local generator and run checks individually; CI publishes on merge |

## 7. Test cases (→ AC)
- `ACn` is the n-th `<criteria>` of the unit as written in `docs/REQUIREMENTS/plugin-generator/` (these units carry no AC ids).
- FR-HOOK-0010 AC5 (no output where there is no placeholder) is covered by T8 and T10.
- The flag-unset case is not a FR-HOOK-0010 criterion. FR-HOOK-0001 and FR-HOOK-0007 AC4 own it; see A3.

| # | Level | Case | Covers |
|---|---|---|---|
| T1 | unit json-string | both helpers × both events; `SessionStart` output equals today's literal | FR-HOOK-0005 AC6, FR-HOOK-0010 AC2 |
| T2 | unit bootstrap-manifest | root fns × both events; `SESSION_START_EVENT` result equals the pre-change string | FR-HOOK-0007 AC5, AC7 |
| T3 | unit assemblers claude/codex/copilot | every subagent entry, root included, has `SubagentStart` and no `SessionStart`; session entries have `SessionStart`; entry count and order equal session; root marker once and last | FR-HOOK-0010 AC1–AC3; FR-HOOK-0007 AC1, AC2 |
| T4 | unit claude | subagent entries carry `"once": true` | FR-HOOK-0005 AC3 |
| T5 | unit copilot | top-level and nested body equal in every subagent entry | FR-HOOK-0005 AC6 |
| T6 | unit cursor/antigravity | `subagent_bootstrap_hooks === bootstrap_hooks` | FR-HOOK-0010 AC4 |
| T7 | unit NFR-0004 (all 5) | body of 11000 chars → `errors` has length 1 | FR-HOOK-0010 AC6 |
| T8 | hook-schema | Claude/Codex: `SubagentStart` group, matcher `""`, key after `SessionStart`, valid at both postures. Copilot plugin form: flat `subagentStart`, no PascalCase `SubagentStart`. Copilot standalone, Cursor, Antigravity: no subagent key | FR-VAR-0070 AC4–AC6, FR-GEN-0011 |
| T9 | e2e (r2 + r3, real `instructions/`) | outputs of §5: decode each doc entry's `command`/`bash` (`printf '%s' '…'`, `'\''` unescape) → `JSON.parse` → `hookSpecificOutput.hookEventName`; session = `SessionStart`, subagent = `SubagentStart`; counts r2 7 / r3 3 | FR-HOOK-0010 AC1–AC3, FR-VAR-0070 AC4, AC5 |
| T10 | verify script | standalone form has no subagent key; Claude, Codex ×2 and Copilot plugin form ×2 have a non-empty subagent group | FR-VAR-0070 AC4–AC6 |
| T11 | mutation | removing the subagent group from any of the 3 templates, or passing `SessionStart` for the subagent join, fails T8/T9 | guard proof |

The validator `tests/hook-schema/validator.ts` changes:
- `subagentStart` joins the flat-camel list.
- `validateCopilotMergedContext(payload, expectedEvent: BootstrapHookEvent)`.

Rule: every test render context gains `subagent_bootstrap_hooks`. These are the contexts that render real templates under strict mode (grep `bootstrap_hooks:` in `src/rosettify-plugins/tests`):
- `tests/hook-schema/claude-codex.schema.test.ts:29,38,47,73`
- `tests/hook-schema/copilot.schema.test.ts:29,38,48,58,72`
- `tests/unit/spec/targets-codex-output.test.ts:110`
- `tests/unit/spec/targets-antigravity-output.test.ts:106`
- Not affected: `tests/unit/plugin-processors/plugin-render-templates.test.ts:262`. It renders an inline template that does not reference the new key.
- Forced signature edits (2nd argument): `tests/hook-schema/copilot.schema.test.ts:29,38,89,125` (`buildCopilotHookPayloadJson`) and `tests/unit/escaping/json-string.test.ts:47,54,59,64,73,80`.

## 8. Security
- No new input surface. Payload bodies go through the existing escaping (`jsonStringEscape`, `wrapInPrintf`, `wrapInPsWriteOutput`).
- The event name is a fixed constant, never user data.

## 9. Dependencies
- Runtime facts: `docs/hooks/subagent-bootstrap.md`, `docs/hooks/claude-code.md` § SubagentStart, `docs/hooks/codex.md` § SubagentStart, `docs/hooks/copilot.md` § SubagentStart / subagentStart.
- Codex managed-hooks transpile: `.github/actions/codex-setup/build_policy.py` `KNOWN_EVENTS` includes `SubagentStart`. An empty matcher is omitted, which means "all".

## 10. Assumptions [I]
- A1: Codex `""` matcher on SubagentStart matches every agent type. The docs state this for tool matchers only; the live probe confirms it.
- A2: Claude ignores `once` in plugin hooks.json, as for SessionStart (`docs/hooks/claude-code.md` "skills/agents only"). The live probe checks a second subagent.
- A3: `hooks>0 && bootstrap:false` sets would emit both payloads, because the only gate is `emitsHooksJson` and the assemblers never read `spec.bootstrap`. The same gap exists today against FR-HOOK-0001 AC3 and FR-HOOK-0007 AC4. No such set exists in `src/rosettify-plugins/plugins.json`. Not changed here; open question for the user.

## 11. Files affected
- Code:
  - `src/rosettify-plugins/src/spec/hook-events.ts` (NEW)
  - `src/rosettify-plugins/src/{escaping/json-string.ts, spec/bootstrap-manifest.ts, bootstrap/payload.ts, generate.ts, types.ts, spec/plugin-sets.ts}`
  - `src/rosettify-plugins/src/plugin-processors/plugin-assemble-{claude,codex,copilot,cursor,antigravity}-bootstrap.ts`
  - `src/rosettify-plugins/README.md`
- Templates: `src/rosettify-plugins/plugins/template-claude/hooks/hooks.json.tmpl`, `template-codex/.codex-plugin/hooks.json.tmpl`, `template-copilot/.github/plugin/hooks.json.tmpl`.
- Existing tests, forced edits (§7 rule): `tests/hook-schema/{claude-codex,copilot}.schema.test.ts`, `tests/hook-schema/validator.ts`, `tests/unit/escaping/json-string.test.ts`, `tests/unit/spec/{targets-codex-output,targets-antigravity-output}.test.ts`.
- New and extended tests: `tests/unit/plugin-processors/plugin-assemble-{claude,codex,copilot,cursor}-bootstrap.test.ts` (+ antigravity case), `tests/e2e/bootstrap-session-start.e2e.test.ts`. All paths are under `src/rosettify-plugins/`.
- Verify script: `scripts/verify/ac_hooks_content.py`.
- Version: `src/rosettify-plugins/package.json`, `src/rosettify-plugins/package-lock.json`.
- Instruction: `instructions/r3/core/skills/orchestration/SKILL.md`.
- Generated set 1 (generator change, S4), 10 files: `plugins/rosetta{,-light}-claude/hooks/hooks.json`, `plugins/rosetta{,-light}-codex/{.codex-plugin,.codex}/hooks.json`, `plugins/rosetta{,-light}-copilot/{hooks.json,.github/plugin/hooks.json}`.
- Generated set 2 (instruction change, S12b): every `plugins/rosetta*/**/orchestration/SKILL.md` copy.
- Requirements (done, Draft): `docs/REQUIREMENTS/plugin-generator/{FR-HOOK,FR-VAR,FR-GEN,FR-ARCH,FR-SET,MODEL,STRUCTURES,GLOSSARY,TRACE,CHANGES}.md`.
- Docs:
  - `docs/hooks/{subagent-bootstrap,claude-code,codex,copilot,cursor}.md`
  - `docs/ARCHITECTURE.md`
  - web copies via `sync-web-site`: `docs/web/docs/architecture.md`, `docs/web/llms-full.txt`, plus any `docs/web/**` copy of the files above that the skill maps.
- Conditional (user permission required): `.claude/skills/optimize-harness/SKILL.md`. PR #546 body (outward-facing).

</CRITICAL>
