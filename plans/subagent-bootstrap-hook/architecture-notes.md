# Architecture notes: SubagentStart bootstrap payload

> SUPERSEDED on Q2 (decision 10): keep `once`, reuse buildClaudeBootstrapEntry, no buildClaudeSubagentEntry.
> Also superseded: the event constants live in a new leaf module `src/rosettify-plugins/src/spec/hook-events.ts`, not `bootstrap-manifest.ts`. The current contracts are in `subagent-bootstrap-hook-SPECS.md`.

Scope: design only. Root `/Users/isolomatov/Sources/GAIN/rosetta`; paths repo-relative; `rp/` = `src/rosettify-plugins/`.
Legend: **[F]** fact (file:line read in this session) · **[I]** inference · **[D]** design decision (needs user approval).
Input: `plans/subagent-bootstrap-hook/discovery-notes.md`, user decisions (`agents/TEMP/subagent-bootstrap-hook/coding-flow-state.md`).
Decision numbers below follow the architect brief: 1 scope/injection, 2 payload, 3 matcher/Copilot key, 4 `hookEventName`, 5 Codex double copy, 6 Claude `once`, 7 spec-first. The state file numbers them differently: its 4 is the Codex double copy and its 5 is the Copilot key.

---

## 1. Problem

- Subagents fire SubagentStart, not SessionStart (Claude: `docs/hooks/subagent-bootstrap.md:25`; Codex: `:34`). Rosetta registers SessionStart only (`:13-19`), so subagents get no bootstrap (Codex: "29 fresh children had no bootstrap", `:39`; Claude: "0 of 22 subagents", `:29`).
- The event name is hardcoded in **6 places** [F]:
  - `rp/src/escaping/json-string.ts:47` `buildHookPayloadJson` → `"hookEventName":"SessionStart"`.
  - `rp/src/escaping/json-string.ts:67` `buildCopilotHookPayloadJson` → nested `SessionStart`.
  - `rp/src/spec/bootstrap-manifest.ts:33` `CLAUDE_PLUGIN_ROOT_ENTRY`, `:42` `CODEX_PLUGIN_ROOT_COMMAND`, `:63` `COPILOT_PLUGIN_ROOT_BASH`, `:71` `COPILOT_PLUGIN_ROOT_POWERSHELL`.
  - The Cursor shapes have no event name: `json-string.ts:57` `{"additional_context":...}`, `bootstrap-manifest.ts:80`. Antigravity has none either: `rp/src/bootstrap/payload.ts:58-60` `{"userMessage": ...}`.
- Claude rejects any `hookEventName` other than `"SubagentStart"` (`docs/hooks/claude-code.md:244`, live probe). So the session payload cannot be reused as-is.
- Size check sits inside the manifest walk [F] (`payload.ts:140-147`). Calling `assembleBootstrapPayload` twice would report every oversize body twice.
- Rendering is strict [F] (`generate.ts:306-308` comment; `plugin-render-templates.ts` `strict: true`). A new placeholder must be seeded in `generate.ts:309-313`.

---

## 2. Options

### A. Event name as a value + a single walk; each existing per-target assembler publishes a second key (CHOSEN)
- The two JSON helpers take `hookEventName`. The four root constants become functions of `hookEventName`.
- `assembleBootstrapPayload` is split into collect (walk + rewrite + size check, once) and join (shape + root + `", "`).
- Each of the 5 existing assemblers joins twice and writes `bootstrap_hooks` plus the new `subagent_bootstrap_hooks`.
- Pros:
  - Smallest diff. No new processor and no pipeline change.
  - One size check per document (NFR-0004 reports stay single).
  - Session bytes unchanged by construction: the same helpers are called with `"SessionStart"`.
  - The event name is a value passed into output text, not a branch (FR-ARCH-0005 ok).
- Cons:
  - Each assembler now produces two values. Still one unit of work ("this target's bootstrap payloads").
  - Helper signatures change, so json-string tests need the extra arg.

### B. Separate composed subagent-assembler processors
- Five new `plugin-assemble-<ide>-subagent-bootstrap.ts`. `buildPipeline` gets a second assembler slot (`targets.ts:766-792` [F]; 7 call sites per discovery, not re-read). Helpers parameterized as in A.
- Pros: the strictest reading of FR-ARCH-0005(a): one processor, one value.
- Cons:
  - 5 new processors, 5 new test files and a pipeline signature change, all for identical output.
  - A second manifest walk duplicates the NFR-0004 errors. Avoiding that means either suppressing the size check, which contradicts FR-VAR-0070 "size-check every assembled entry", or extracting the walk anyway, which is A's refactor plus B's processors.
- Dominated by A.

### C. Derive the subagent payload from the session payload by string replacement
- Replace the escaped `hookEventName` literal in the joined session string.
- Pros: tiny diff, no helper changes.
- Cons:
  - Content-sensitive: a bootstrap body that quotes the literal gets rewritten, which violates NFR-0006 (content-agnostic).
  - It must match 3+ escaping layers: JSON in a single-quoted printf, the double-quoted root printf, and PowerShell.
  - It cannot drop `once` for Claude (see 3.5).
- Rejected.

(Also rejected, D: a runtime echo of stdin `hook_event_name` from one shared entry list. It changes the session bytes and needs JSON parsing in both bash and PowerShell.)

**Score** (fit to decisions / FR-ARCH-0005 / NFR-0004 single report / session parity / diff size): A 5/5 · B 4/5 (diff size, double report) · C 2/5. Confidence in A: 0.85.

---

## 3. Chosen design (A)

### 3.1 Changed units / files [D]

| File | Change |
|---|---|
| `rp/src/escaping/json-string.ts:45-48, :65-68` | `buildHookPayloadJson(additionalContext, hookEventName)`, `buildCopilotHookPayloadJson(additionalContext, hookEventName)`: required 2nd param, interpolated where `SessionStart` is today. Doc comments `:6`, `:42` drop the literal. `buildCursorHookPayloadJson` unchanged. |
| `rp/src/spec/bootstrap-manifest.ts` | Add `SESSION_START_EVENT = 'SessionStart'`, `SUBAGENT_START_EVENT = 'SubagentStart'`. Root entries become functions: `CLAUDE_PLUGIN_ROOT_COMMAND(event)` (replaces the `CLAUDE_PLUGIN_ROOT_ENTRY.command` object), `CODEX_PLUGIN_ROOT_COMMAND(event)`, `COPILOT_PLUGIN_ROOT_BASH(destination, event)`, `COPILOT_PLUGIN_ROOT_POWERSHELL(destination, event)`. `CURSOR_PLUGIN_ROOT_ENTRY` unchanged. Two shared constants, not a per-target table (FR-GEN-0011 criterion 2 forbids per-target event tables; these are payload values, not template event keys). |
| `rp/src/bootstrap/payload.ts:88-165` | Extract `collectBootstrapBodies(p) → {bodies, folderPairs, errors}` (`:93-147` minus `buildEntry`) and `joinBootstrapEntries(bodies, folderPairs, buildEntry, buildRootEntry) → string` (`:149-163`). `assembleBootstrapPayload` stays, now a composition of the two, so its API and tests are unchanged. Add `buildClaudeSubagentEntry(command)` → `{"type": "command", "command": …}` (no `once`, see 3.5). |
| `rp/src/plugin-processors/plugin-assemble-claude-bootstrap.ts` | collect once → join(session: `buildHookPayloadJson(c, SESSION_START_EVENT)` + `buildClaudeBootstrapEntry`) → join(subagent: `…SUBAGENT_START_EVENT` + `buildClaudeSubagentEntry`); write both keys. |
| `…-codex-bootstrap.ts` | Same shape; both payloads use `buildCodexBootstrapEntry` (statusMessage/timeout kept). |
| `…-copilot-bootstrap.ts` | Same shape; `buildCopilotHookPayloadJson(c, event)` + root bash/ps with `event`. |
| `…-cursor-bootstrap.ts`, `…-antigravity-bootstrap.ts` | `subagent_bootstrap_hooks: payload`, the same string. Their shapes carry no event name, so "assembled in that target's entry shape" is the session string. A comment states this. No new shape is invented. |
| `rp/src/generate.ts:309-313` | Seed `subagent_bootstrap_hooks: ''`. |
| `rp/plugins/template-claude/hooks/hooks.json.tmpl:3-8` | Add a `"SubagentStart"` group after `"SessionStart"` (see 3.3). |
| `rp/plugins/template-codex/.codex-plugin/hooks.json.tmpl:3-8` | Same; matcher `""`. |
| `rp/plugins/template-copilot/.github/plugin/hooks.json.tmpl:4` | Add a flat `"subagentStart": [{{{subagent_bootstrap_hooks}}}]` after `sessionStart`. |
| NOT changed | `template-copilot/hooks/hooks.json.tmpl` (standalone stays `"sessionStart": []`, no subagent key; the golden compare `scripts/verify/ac_hooks_content.py:288` is unaffected), both Cursor templates, `template-antigravity/hooks.json.tmpl`, `targets.ts`, `src/hooks/**`, `.github/actions/codex-setup/build_policy.py` (already knows `SubagentStart`, `:83-89` per discovery). |
| Comments only | `rp/src/types.ts:175` and `rp/src/spec/plugin-sets.ts:44` ("registers the session-start bootstrap payload"), `rp/README.md:55`: "session-start and subagent-start bootstrap payloads". |
| Root-constant importers [F] | Only the four per-target assemblers import the root constants (`plugin-assemble-{claude:12,codex:12,copilot:17,cursor:14}-bootstrap.ts`). Tests mention them only in comments (`plugin-assemble-copilot-bootstrap.test.ts:124,190-191`, `…-codex-…test.ts:130,141,157`). No other file is touched by the rename. |
| Versions | `rp/package.json` patch; the 5 plugin manifests + 4 marketplace files patch (`scripts/bump_versions.sh:113-122`). |

### 3.2 Template context key [D]
- One new fixed key: `subagent_bootstrap_hooks`. It is not per-IDE, so it complies with FR-ARCH-0005 (the removed `bootstrap_hooks_${shape}` pattern stays removed).
- Seeded `''` in `generate.ts`, overwritten by every assembler.

### 3.3 Template fragments [D]
- Claude (Codex the same; the session matcher stays `startup|resume`):
```
    "SessionStart": [
      {
        "matcher": "startup|clear|compact",
        "hooks": [{{{bootstrap_hooks}}}]
      }
    ],
    "SubagentStart": [
      {
        "matcher": "",
        "hooks": [{{{subagent_bootstrap_hooks}}}]
      }
    ]{{#if deterministic_hooks}},{{/if}}
```
- The comma after `SessionStart` becomes literal, and the `{{#if}}` separator moves after the new block.
- `SessionStart` stays the first key (`tests/hook-schema/claude-codex.schema.test.ts:44-50`).
- `""` = match all: Claude `docs/hooks/claude-code.md:152`. Codex `docs/hooks/codex.md:268` says the same for tool matchers. [I] The same rule applies to SubagentStart; the live probe confirms it. `build_policy.py` omits an empty matcher, which also means "all".
- Copilot: `"sessionStart": [{{{bootstrap_hooks}}}],` then `"subagentStart": [{{{subagent_bootstrap_hooks}}}]{{#if deterministic_hooks}},{{/if}}`. Flat array, no matcher (decision 3).

### 3.4 Data flow
`collectBootstrapBodies` (manifest order FR-HOOK-0009, absent→skip, folder rewrite FR-HOOK-0008, size check NFR-0004 once) → per-target assembler (case-specific, composed per spec) → `joinBootstrapEntries` ×2 with event-bound closures → `templateContext.{bootstrap_hooks, subagent_bootstrap_hooks}` → `pluginRenderTemplates` (strict, JSON.parse) → `pluginMirrorFiles` (`.codex/hooks.json`, copilot root `hooks.json` inherit the group).

- **How each entry builder gets the event name:** the per-target assembler closes over `SESSION_START_EVENT` or `SUBAGENT_START_EVENT` when it builds its `buildEntry` callback and passes it to the JSON helper. There is no conditional on the event anywhere.
- **How plugin-root entries get it:** the root callback calls the root-entry function with the same constant (Copilot also passes `destination`). Cursor and Antigravity callbacks are unchanged.

### 3.5 Claude `once` (decision 6) [D, recommendation; user picks, Q2]: subagent entries carry NO `once`
- [F] Today it is a no-op in plugin hooks.json: "optional; skills/agents only" (`docs/hooks/claude-code.md:121`); `docs/ARCHITECTURE.md:356` "does not deduplicate them". At runtime, keeping it and dropping it behave the same.
- [I, unsourced in-repo] If Claude ever honored `once` in plugin hooks, the plain meaning ("run once") on SubagentStart would bootstrap only the first subagent in a session. That silently defeats the feature. On SessionStart the same flag is harmless. No vendor line read this session states what `once` does when it is honored.
- [F] Claude already dedupes repeat SubagentStart context itself (`docs/hooks/claude-code.md:247`), so `once` adds nothing here.
- Byte parity binds the session payload only. The subagent payload is new output with no baseline.
- **Drop** (recommended): costs one 1-line composed builder (`buildClaudeSubagentEntry`) plus one FR-HOOK-0005 criterion. It must be a separate builder, not an `if (event)` branch (FR-ARCH-0005).
- **Keep**: the smaller diff. Reuse `buildClaudeBootstrapEntry`; both groups have the same shape.
- Either way, session entries keep `"once": true`, unchanged (FR-HOOK-0005 criterion). Either way, the live probe checks that a second subagent in the same session also gets the bootstrap.

### 3.6 Bootstrap-flag gating
- [F] The only gate on `spec.bootstrap` is `emitsHooksJson` (`rp/src/plugin-processors/plugin-copy.ts:25-27`). It decides whether a hooks.json is emitted at all. The assemblers do not read the flag.
- The subagent group inherits exactly the session group's gating.
- [I, not verified] A set with `hooks>0 && bootstrap:false` would still get entries in both groups. No such set exists: `rp/plugins.json` declares only `rosetta` and `core`, both `bootstrap: true`. This gap predates the change; out of scope.

---

## 4. Requirement deltas (all → status Draft, `approved_by` cleared, `changed` 2026-12-07; CHANGES.md entry + TRACE.md row)

| Unit | Kind | Draft text (brief) |
|---|---|---|
| **FR-HOOK-0010** (new, free id in FR-HOOK.md after 0009) | New | Title: "Subagent-start bootstrap payload". Statement: for each target whose set declares the bootstrap flag, the generator shall also assemble a subagent-start payload from the SAME entries as the session-start payload (FR-HOOK-0001, FR-HOOK-0009, plus the FR-HOOK-0007 plugin-path entry last), in that target's entry shape (FR-HOOK-0005), with every embedded event name set to `SubagentStart` wherever that shape carries one, and publish it as the fixed context value `subagent_bootstrap_hooks`. Each document is size-checked once per target, not once per payload (NFR-0004). Delivery follows FR-VAR-0070. Criteria: (1) claude/codex/copilot: every entry incl. root carries `hookEventName` `SubagentStart` and none carries `SessionStart`; (2) entry count equals the session payload's; (3) cursor/antigravity: assembled and size-checked, equal to their session payload (no event name in shape), not injected; (4) an oversize document yields exactly one NFR-0004 report per target; (5) the session-start payload is byte-identical to its value before this unit. Depends: FR-HOOK-0001/0005/0007/0009, FR-VAR-0070, NFR-0004. |
| FR-HOOK-0005 (FR-HOOK.md:96) | Amend | Criterion 1 `:107`: "session-start hook schema" → "session-start or subagent-start hook schema". Copilot embedded-JSON criterion `:112`: `"hookEventName":"<event>"` where `<event>` is `SessionStart` for the session payload and `SubagentStart` for the subagent payload. New criterion: claude subagent-start entry = `{"type":"command","command":"printf '%s' '<json>'"}` with no `once`. Join criterion `:113`: "published as `bootstrap_hooks` (session) and `subagent_bootstrap_hooks` (subagent)". |
| FR-HOOK-0007 (FR-HOOK.md:121) | Amend | Statement: "each session-hook target's bootstrap payload" → "each bootstrap payload (session-start and subagent-start)". Criterion `:133` "SessionStart payload entry count" → "each payload's entry count". Claude root criterion `:136` and Copilot root criterion `:138`: event name per payload; the claude subagent root has no `once`. |
| FR-VAR-0070 (FR-VAR.md:9) | Amend | Statement: "deliver bootstrap via session-start hooks iff … a bootstrap placeholder" → "via session-start hooks, and to subagents via subagent-start hooks, each iff the set flag AND the template provides that event's placeholder". Criterion 2 `:21`: add "or a subagent-start placeholder". Notes add: (4) Copilot `subagentStart` is camelCase-only, reaching Copilot CLI, not VS Code (same cause as note 1); the built-in `general-purpose` agent emits no `subagentStart` (`docs/hooks/copilot.md:226`). (5) Codex default-forked children receive the bootstrap twice, from history and from the hook; accepted (user 2026-12-07). Intro paragraph `:7` names both keys. |
| FR-GEN-0011 (FR-GEN.md:135) | Amend | "one raw-injection placeholder for the assembled bootstrap payload" → "one raw-injection placeholder per bootstrap payload the template delivers (session-start, subagent-start)"; "the pre-escaped bootstrap payload fragment" → "fragments". Criterion "the bootstrap-payload raw-injection placeholder" → "each …". |
| FR-ARCH-0055 (FR-ARCH.md:857) | Amend | "session-start bootstrap context payload" → "session-start and subagent-start bootstrap payloads". Impl notes: 5 assemblers, keys `bootstrap_hooks` + `subagent_bootstrap_hooks`, collect/join split. |
| FR-SET-0070 (FR-SET.md:298) | Amend | Statement `:308` "no session-start bootstrap block" → "no bootstrap block (session-start or subagent-start)". AC5 `:334` "leaving only the session-start bootstrap block" → "leaving only the bootstrap blocks". |
| FR-VAR per-target prose | Edit (non-unit) | FR-VAR.md:89 (claude), :146 (copilot), :201 (codex): "Bootstrap via **session-start hooks**" → "…**session-start and subagent-start hooks**". Cursor :116, standalones :275/:304 and Antigravity unchanged. |
| DATA-CFG-0007 (MODEL.md:175) | Amend | Statement `:181` "`bootstrap`, whether its hook configuration carries a session-start bootstrap block" → "…carries the session-start and subagent-start bootstrap blocks". |
| STRUCTURES.md | Edit | Headers `:7`, `:32`, `:53`: "session-start + subagent-start hooks". `:32` "dedup lock" is stale (no lock: `plugin-assemble-copilot-bootstrap.ts:4-5`); fix only if the user agrees (scope). |
| FR-HOOK-0001 (FR-HOOK.md:5) | Unchanged (true as written) | Its statement says "session-start context entries". Those are still built exactly as stated. FR-HOOK-0010 reuses them for the second payload rather than redefining them. An optional wording touch ("bootstrap context entries") is up to the user. |
| Unchanged | — | FR-HOOK-0009, NFR-0004 (statement already per entry; the once-per-target rule lives in FR-HOOK-0010), NFR-0001 (paths-only parity, `NFR.md:7` "does not compare file content"; `tests/e2e/parity.e2e.test.ts` compares path sets), FR-VAR-0071 (standalone untouched), FR-VAR-0082 (Antigravity: no placeholder). |
| INDEX.md | No row needed [F] | It lists files and themes, not unit ids (`INDEX.md:16` "FR-HOOK.md — Per-target bootstrap-context payload assembly…"). |

---

## 5. Test plan

**Unit** (`rp/tests/unit/`):
- `escaping/json-string.test.ts:49, :75`: pass `'SessionStart'` explicitly, expected strings unchanged. Add `'SubagentStart'` cases for both helpers.
- `plugin-processors/plugin-assemble-{claude,codex,copilot}-bootstrap.test.ts`, new cases:
  - `subagent_bootstrap_hooks` is non-empty.
  - Every entry (split on `'}, {'`, as at claude `:115`) contains `\"hookEventName\":\"SubagentStart\"` and no `SessionStart`. Fixture bodies are plain text, so a substring check is safe here.
  - Same entry count as `bootstrap_hooks`; the root marker occurs once and last.
  - Claude: subagent entries have no `"once"`, session entries keep it.
  - Copilot: both copies (top-level and nested) of every subagent entry carry the same body.
  - `bootstrap_hooks` equals a captured pre-change string for a fixed fixture (session parity oracle).
- `…-cursor-bootstrap.test.ts` (+ an antigravity case wherever it is tested today): `subagent_bootstrap_hooks === bootstrap_hooks`.
- NFR-0004 (all assemblers): a body over 10000 chars gives exactly **1** soft error, not 2. Existing tests only assert `> 0` (`claude-bootstrap.test.ts:201`), so add an `toHaveLength(1)` case.
- `generate.test.ts`: the existing oversize tests (`:158`, `:816`) stay green. Optionally assert the stderr message appears once per target.

**Hook-schema** (`rp/tests/hook-schema/`):
- MUST add `subagent_bootstrap_hooks` to every render context in `claude-codex.schema.test.ts` (`:27-50`) and the Copilot schema test. Otherwise strict render throws.
- New: the Claude/Codex templates render a `SubagentStart` group with `matcher === ""` placed after `SessionStart`, and the Copilot plugin form renders a flat `subagentStart`. This test fails if the group is missing from a template.
- `validator.ts:86`: add `subagentStart` to the flat-camel list. `:165-167`: `validateCopilotMergedContext(payload, expectedEvent)`.
- Antigravity/Cursor schema tests: assert no `SubagentStart`/`subagentStart` key.

**E2E** (extend `rp/tests/e2e/bootstrap-session-start.e2e.test.ts`, which already generates r2+r3 from the real tree):
- For core-claude `hooks/hooks.json`, core-codex `.codex-plugin/hooks.json` and `.codex/hooks.json`, and core-copilot `.github/plugin/hooks.json` and `hooks.json`, check:
  - The subagent group exists. Claude/Codex: one group, `matcher ""`. Copilot: flat `subagentStart` and no PascalCase key.
  - Its entry count equals the session count (r2 7 / r3 3).
  - Each doc entry: take the `command` field (Copilot: the `bash` field), strip `printf '%s' '…'`, unescape `'\''`, `JSON.parse`, then assert. [F] The bash quoting is `'` → `'\''` (`rp/src/escaping/shell.ts:10`). [I] This recipe is enough for the bash form; the PowerShell form is not decoded, only checked by substring on the fixed root entry. Then assert `hookSpecificOutput.hookEventName === 'SubagentStart'`. Do the same for session entries with `'SessionStart'`. Parse the JSON rather than substring-match, because the real bodies may quote these words.
  - Root entries (fixed text): substring `\"hookEventName\":\"SubagentStart\"`.
  - Claude subagent entries: `once` undefined.
- core-copilot `hooks/hooks.json` (standalone form), both Cursor forms and Antigravity: no subagent key.
- This guard fails if the group is missing or the event is wrong.

**Verify script** (`scripts/verify/ac_hooks_content.py`) [D]:
- Add to section D: the standalone form carries no `subagentStart`/`SubagentStart` key. This is safe at any generator version.
- Add a plugin-form check that `claude hooks/hooks.json`, both Codex documents and both Copilot plugin-form documents carry a non-empty subagent group.
- Sequencing: this check fails on any tree built by an older generator. It is valid once the tree is regenerated by the local or new published generator (see R1).

**Parity proof** (validation step):
- Regenerate `plugins/` with the local build (`npm --prefix src/rosettify-plugins start -- --release r3 --deterministic-hooks false --publish rosetta,rosetta-light --source $PWD`).
- `git diff --stat plugins/` must show only:
  - the Claude, Codex (×2) and Copilot plugin-form (×2) `hooks.json` files of the hook sets,
  - version manifests.
- In those diffs, `SessionStart`/`sessionStart` arrays are byte-identical, checked by extracting them with jq from the before and after trees.
- Cursor, Copilot standalone and Antigravity hooks.json: no diff.

**Live probe** (validation, regenerated local plugin):
- Claude Code: (a) a named subagent and `general-purpose` both receive the marker; (b) a **second** subagent in the same session also receives it, which proves no `once` effect; (c) no "incorrect event name" error; (d) check `fork` subagents for 1 or 2 copies.
- Codex: a default-forked child (expect 2 copies, accepted) and a `fork_turns=none` child (expect 1).
- Copilot CLI: best effort. The previous probe had no hooks firing (`docs/hooks/subagent-bootstrap.md:49`).

---

## 6. Doc touch-points

- `docs/hooks/subagent-bootstrap.md:11-19`: "What Rosetta Registers Today", fill in the subagent-start hook column per runtime. The paths `plugins/rosetta-*` stay as they are.
- `docs/hooks/{claude-code,codex,copilot}.md` SubagentStart sections: one line, "Rosetta registers it (matcher `""`)". `cursor.md`: "assembled, not registered".
- `docs/ARCHITECTURE.md`:
  - `:343` and `:402` "SessionStart bootstrap only" → "SessionStart + SubagentStart bootstrap only".
  - `:348` "Bootstrap payloads are embedded…" names both events.
  - `:356` Claude `once` sentence: add "subagent entries carry no `once`". The stale Copilot "file-based lock" claim in the same bullet contradicts the code (`plugin-assemble-copilot-bootstrap.ts:4-5`); fix only if the user agrees.
- Web copies (`docs/web/docs/architecture.md:355`, `docs/web/llms-full.txt:170`): via the `sync-web-site` skill.
- Requirements: section 4 + `CHANGES.md` + `TRACE.md`.
- Out of this design's scope, tracked in state: `instructions/r3/core/skills/orchestration/SKILL.md:109` ("subagents are always auto-given ONLY `bootstrap-alwayson.md` + this prompt"), wording per decision 2. That is an instruction edit and goes through prompt-authoring.

---

## 7. Risks / open questions

- **R1 Sequencing (blocking for pre-commit) [F]:**
  - `scripts/pre_commit.py:109` runs the PUBLISHED `rosettify-plugins@latest`.
  - Templates resolve from the working tree (`rp/src/cli.ts:179` default `<source>/src/rosettify-plugins/plugins`).
  - The old published code does not seed `subagent_bootstrap_hooks`, so strict render throws on the 3 changed templates and "plugin sync" fails until the new version is published.
  - Publishing happens only on push to main (`.github/workflows/publish-rosettify-plugins.yml:3-10`).
  - [F] `pre_commit.py:109` is the only `rosettify-plugins@` runner under `scripts/` and `.github/`. The other hit is an echo line (`publish-rosettify-plugins.yml:96`).
  - Options: (a) one PR: validate with the local build and run the checks individually, as `pre_commit.py:104-107` prescribes; pre-commit plugin sync is red until publish after merge. (b) Two PRs: PR1 = generator plus seeded key, merge → publish; PR2 = templates, requirements already approved.
  - Recommend (a). **User decides.**
- **Q1 Claude `fork` subagent:** it inherits the parent context, which includes the SessionStart bootstrap, so it may get 2 copies. Untested (`subagent-bootstrap.md:30`). Decision 5 accepted duplicates for Codex only. Accept for Claude too, or add a matcher that excludes `fork`?
- **Q2 `once` (3.5):** drop it (recommended; guards an unsourced "run once" risk; one extra 1-line builder) or keep it (smaller diff; behaviour is identical today)?
- **Q3 Copilot:**
  - The camelCase `subagentStart` reaches the CLI only. VS Code fires PascalCase only (`docs/hooks/copilot.md:13`).
  - The built-in `general-purpose` agent never fires it.
  - The CLI is unprobed: no hook fired in the last probe.
  - Ship it unverified, or gate on a CLI probe?
- **Q4 Cursor/Antigravity shape:** Cursor `subagentStart` documents no context field (`subagent-bootstrap.md:62`), so their "subagent payload" is the session string. Acceptable reading of decision 1?
- **R2 Token cost:** every subagent spawn now carries plugin-files-mode + bootstrap-alwayson + the path entry. Intended (decision 2). Size per entry is still capped by NFR-0004.
- **R3 Flag gate gap (3.6):** inherited, not fixed.
- **R4 Stale docs:** STRUCTURES.md:32 "dedup lock" and ARCHITECTURE.md:356 "file-based lock" contradict the code. Same section as this change; fix only on approval.

Weighted confidence: design 0.85 · requirement deltas 0.8 · test plan 0.85 · runtime outcome Claude/Codex 0.85 (live-probed event), Copilot 0.4 (unprobed).
