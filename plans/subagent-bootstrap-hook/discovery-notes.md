# Discovery notes: SubagentStart bootstrap payload

Scope: read-only discovery. Root `/Users/isolomatov/Sources/GAIN/rosetta`. Paths below are repo-relative.
Legend: **[F]** = fact (file:line checked). **[I]** = inference. **[NC]** = not checked.

---

## Q1. Code paths that hardcode SessionStart or build the session payload

**[F] Payload builders hardcode the SessionStart event name.**
- `src/rosettify-plugins/src/escaping/json-string.ts:47` `buildHookPayloadJson`: `{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"${escaped}"}}`
- `src/rosettify-plugins/src/escaping/json-string.ts:61-67` `buildCursorHookPayloadJson` (`{"additional_context":...}`, no event name) and `buildCopilotHookPayloadJson` (`:67`, top-level plus nested, both `SessionStart`).
- `src/rosettify-plugins/src/escaping/json-string.ts:6` and `:42` doc comments also name SessionStart.

**[F] Plugin-root entry constants hardcode SessionStart.**
- `src/rosettify-plugins/src/spec/bootstrap-manifest.ts:33` `CLAUDE_PLUGIN_ROOT_ENTRY`: `hookEventName\\":\\"SessionStart`.
- `src/rosettify-plugins/src/spec/bootstrap-manifest.ts:42` `CODEX_PLUGIN_ROOT_COMMAND`: SessionStart.
- `src/rosettify-plugins/src/spec/bootstrap-manifest.ts:63` and `:71` `COPILOT_PLUGIN_ROOT_BASH` / `_POWERSHELL`: top-level plus nested SessionStart.
- `CURSOR_PLUGIN_ROOT_ENTRY` (`:76-78` area) has no event name (`additional_context` shape).

**[F] Manifest.** `src/rosettify-plugins/src/spec/bootstrap-manifest.ts:` `BOOTSTRAP_MANIFEST_ORDER` lists `plugin-files-mode`, `bootstrap-alwayson`, five r2-only `bootstrap-*`, `__rules_index__`, `__workflows_index__`. No event-specific content; reusable as-is for a second payload (the manifest itself does not name an event).

**[F] Content-agnostic assembler.** `src/rosettify-plugins/src/bootstrap/payload.ts`:
- `:24-27` `buildClaudeBootstrapEntry`, `:31-33` codex, `:38-40` copilot, `:46-48` cursor, `:61-63` antigravity entry shapes (no event name; they only wrap a command or userMessage).
- `:81-` `assembleBootstrapPayload(p, buildEntry, buildRootEntry)` takes callbacks. It has no event name itself. It loops `BOOTSTRAP_MANIFEST_ORDER`, reads bodies from `frames`, applies `applyFolderRewrites`, does the NFR-0004 size check (`MAX_ENTRY_CHARS = 10000`, `:20`), joins with `", "` (`:~166`), and appends the root entry last. A second payload can reuse this with different callbacks.
- Quote (`payload.ts:~92`): "The lead document's body is emitted as-is (leading-newline strip only)". Not related to event name.

**[F] Per-target assemblers (all write the ONE key `bootstrap_hooks`).**
- Claude: `src/rosettify-plugins/src/plugin-processors/plugin-assemble-claude-bootstrap.ts:21-36` — `buildHookPayloadJson` + `wrapInPrintf` + `buildClaudeBootstrapEntry`; root `CLAUDE_PLUGIN_ROOT_ENTRY`; `draft.templateContext = {...; bootstrap_hooks: payload}` at `:35`.
- Codex: `plugin-assemble-codex-bootstrap.ts:21-36` — `buildHookPayloadJson`, `buildCodexBootstrapEntry`, `CODEX_PLUGIN_ROOT_COMMAND`; key at `:35`.
- Copilot: `plugin-assemble-copilot-bootstrap.ts:21-50` — `buildCopilotHookPayloadJson`, `wrapInPrintf` + `wrapInPsWriteOutput`, `COPILOT_PLUGIN_ROOT_BASH/POWERSHELL(p.spec.destination)`; key at `:47`.
- Cursor: `plugin-assemble-cursor-bootstrap.ts:16-42` — `buildCursorHookPayloadJson`, `CURSOR_PLUGIN_ROOT_ENTRY`; key at `:40`. Comment at `:4`: "Cursor template has no {{{bootstrap_hooks}}} placeholder — payload generated but not injected."
- Antigravity: `plugin-assemble-antigravity-bootstrap.ts:13-26` — `assembleBootstrapPayload(..., buildAntigravityBootstrapEntry, () => null)`; key at `:26`. Header `:6-7`: no `{{{bootstrap_hooks}}}` placeholder in Antigravity hooks template. Payload is discarded for injection (FR-VAR-0082).

**[F] generate.ts seeds the template context.**
- `src/rosettify-plugins/src/generate.ts:309-313`:
  ```
  const baseTemplateContext: Record<string, unknown> = {
    release: releaseName,
    deterministic_hooks: release.deterministicHooks,
    bootstrap_hooks: '',
  };
  ```
- `:~318-321` each spec gets `{...baseTemplateContext, destination: spec.destination}` via `createPluginFrame`.
- Comment at `:~300-303`: "Every key a template may reference is plumbed here EXPLICITLY: rendering is strict, so an unplumbed `{{var}}` throws".

**[F] Rendering.** `src/rosettify-plugins/src/plugin-processors/plugin-render-templates.ts`:
- `:~38` `Handlebars.compile(templateStr, { noEscape: false, strict: true })`; `:~41` `compiled(templateContext)`. `{{{bootstrap_hooks}}}` is triple-stache, so raw insertion (file header `:14`, `:19`).
- `:~43-53` `.json` outputs are `JSON.parse`'d; failure is a HARD error and no sibling emitted (FR-GEN-0011).
- Consequence **[F]**: a new placeholder (e.g. `{{{subagent_start_hooks}}}`) with no key in `generate.ts:309-313` throws at render (strict). Each new key must be added there.

**[F] Pipeline wiring.** `src/rosettify-plugins/src/spec/targets.ts`:
- `buildPipeline` at `:766-792`: `bootstrapAssembler` inserted at `:~775` (after `pluginGenerateIndexes`, before `pluginRenderTemplates` at `:~786`). Comment `:784-786`: "The bootstrap payload is injected by pluginRenderTemplates via bootstrap_hooks, plumbed above."
- Assembler per target (from `c.buildPipeline(...)`):
  - `claude` builder `:339`, pipeline `:353` → `pluginAssembleClaudeBootstrap`
  - `cursor` `:359`, pipeline `:391` → cursor assembler
  - `copilot` (plugin) `:403`, pipeline `:429` → copilot assembler; mirror `:413` `.github/plugin/hooks.json → hooks.json`
  - `codex` `:440`, pipeline `:483` → codex assembler; mirror `:450` `.codex-plugin/hooks.json → .codex/hooks.json`
  - `cursor-standalone` builder (~`:490-503`), standaloneTemplates `:503` `['hooks.json.tmpl', '.cursor/hooks.json.tmpl']`, pipeline `:535` → cursor assembler
  - `copilot-standalone` builder (~`:549-560`), standaloneTemplates `:560` `['hooks/hooks.json.tmpl', '.github/hooks/hooks.json.tmpl']`, pipeline `:618` → copilot assembler
  - `antigravity` `:643`, pipeline `:678` → antigravity assembler
- `:692` comment: "remaining index code paths (pluginGenerateIndexes, bootstrap/payload) are retained but dormant".
- `:709` `bootstrapManifest: [...BOOTSTRAP_MANIFEST_ORDER]`; `:713` `bootstrap: c.set.bootstrap`.
- `:262-300` `TARGET_HOOK_MODULES` — bundle-shipping fact only ("holds no event names, matchers, entry shapes or bootstrap slots", `:267-268`). Not affected.

**[F] Types.**
- `src/rosettify-plugins/src/types.ts:48` comment on `templateContext`: "release vars + bootstrap placeholders".
- `:139` `bootstrapManifest: BootstrapEntryRef[]`.
- `:175-176` `/** Whether this set registers the session-start bootstrap payload (DATA-CFG-0007). */ bootstrap: boolean;`.
- `:195-` `BootstrapEntryRef` (FR-HOOK-0009).
- `src/rosettify-plugins/src/spec/plugin-sets.ts:44-45` same `bootstrap` doc, parsed at `:228` (`requireBoolean(obj.bootstrap, ...)`). `plugins.json` (`src/rosettify-plugins/src/...` sets) has one `bootstrap` boolean per set; README sample `src/rosettify-plugins/README.md:55` "registers the session-start bootstrap payload?".

**[F] Templates that inject (the only three + Claude/Codex plugin forms).**
- `src/rosettify-plugins/plugins/template-claude/hooks/hooks.json.tmpl:3-6`: `"SessionStart": [ { "matcher": "startup|clear|compact", "hooks": [{{{bootstrap_hooks}}}] } ]{{#if deterministic_hooks}},{{/if}}`
- `src/rosettify-plugins/plugins/template-codex/.codex-plugin/hooks.json.tmpl:3-6`: `"SessionStart"`, matcher `"startup|resume"`, same placeholder.
- `src/rosettify-plugins/plugins/template-copilot/.github/plugin/hooks.json.tmpl:4`: `"sessionStart": [{{{bootstrap_hooks}}}]{{#if deterministic_hooks}},{{/if}}` (flat, camelCase, no matcher).
- No placeholder: `template-copilot/hooks/hooks.json.tmpl:4` (`"sessionStart": []`), `template-cursor/hooks.json.tmpl`, `template-cursor/hooks/hooks.json.tmpl`, `template-antigravity/hooks.json.tmpl` (grep for `bootstrap_hooks` returns nothing in these).
- Comma handling: each template hard-codes `{{#if deterministic_hooks}},{{/if}}` after the event block (Claude `:8`, Codex `:8`, Copilot `:4`). A new key must carry its own separator logic; the same pattern applies.

**[F] Existing matchers differ from the approved decision.** Claude uses `"startup|clear|compact"` (`hooks.json.tmpl:5`); Codex `"startup|resume"` (`.codex-plugin/hooks.json.tmpl:5`). Decision is matcher `""` for SubagentStart. Not a conflict (separate key) but the subagent group differs in shape.

**[I] Not located:** where the set `bootstrap` flag gates assembly. The four assemblers I read (`plugin-assemble-claude-bootstrap.ts:21-36`, and the others) do not check the flag, and `assembleBootstrapPayload` (`payload.ts:81-`) does not either. FR-HOOK-0001 criterion (FR-HOOK.md:18) says unset flag yields no entries. [NC] I did not find the gate; check `plugin-process-spec-entries.ts` or `targets.ts` `buildPipeline` callers before assuming.

**[I] Double assembly risk.** `assembleBootstrapPayload` pushes NFR-0004 soft errors into the returned `errors` (`payload.ts:~110-118`). If a second assembler runs the same loop, each oversize body is reported twice unless the second pass suppresses errors. Inference only; not tested.

---

## Q2. Tests asserting session payload shape or entry count

**Unit, assembler-specific** (`src/rosettify-plugins/tests/unit/plugin-processors/`):
- `plugin-assemble-claude-bootstrap.test.ts`: key `bootstrap_hooks` set (:41), `bootstrap_hooks_claude` undefined (:49), entries contain `"once": true` (:60), `"type": "command"` (:68), `hookSpecificOutput` in payload (:76), no `additional_context` (:85), no `statusMessage`/`timeout` (:93), no `bash`/`powershell` (:102), plugin-root LAST and marker occurs once (:115, :127, split on `'}, {'`), joined by `", "` (:146), absent docs skipped → 1 doc + root = 2 entries (:157), prefix absent (:171), body as-is (:180), NFR-0004 soft error >10000 (:195, :205, :213).
- `plugin-assemble-codex-bootstrap.test.ts`: `statusMessage` (:59), `timeout: 30` (:67), no `once` (:75), `type` (:83), no `bash` (:91), `hookSpecificOutput` (:100), workspace-root traversal (:112, :120, :128), joined (:145), exactly one root marker and it is last (:156), prefix absent (:178), body as-is (:187), NFR-0004 (:203, :212).
- `plugin-assemble-copilot-bootstrap.test.ts`: `bash` (:61), `powershell` (:69), no `once` (:77), `type` (:85), no `statusMessage` (:93), merged top-level + nested emit for doc entries (:105) and root entry (:119), no lock (:138, :150), plain printf (:160), `Write-Output` (:168), agentPlugins root (:182, :190), joined (:201), one root marker last (:212), prefix absent (:233), body as-is in BOTH copies (:242), NFR-0004 incl. newline-heavy case (:257, :266, :281).
- `plugin-assemble-cursor-bootstrap.test.ts`: `bootstrap_hooks` non-empty (:48, :56), `additional_context` (:75), no `hookSpecificOutput` (:84), no `once`/`statusMessage`/`bash` (:92, :100, :108), `type`/`command` (:117, :125), `CURSOR_PROJECT_DIR` root (:139, :148), joined (:158), root last (:169), prefix (:188), body (:197), NFR-0004 (:213, :222).
- `plugin-assemble-antigravity-bootstrap` test: **no file found** in `tests/unit/plugin-processors/` [NC: may live under `tests/unit/spec/targets-antigravity-output.test.ts`].

**Unit, shared helpers:**
- `tests/unit/escaping/json-string.test.ts:49` expects `'{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"Hello World"}}'`; `:75` expects the Copilot merged form with `SessionStart`. Both pin the literal event name in the helper output.
- `tests/unit/plugin-processors/plugin-render-templates.test.ts:45` template `"SessionStart": []` with `{{#if flag}}`; `:261` template `'{"hooks":{"SessionStart":[{{{bootstrap_hooks}}}]}}'` (raw injection).
- `tests/unit/plugin-processors/plugin-mirror-files.test.ts:55` content `'{"hooks":{"SessionStart":[]}}'`.
- `tests/unit/spec/targets-codex-output.test.ts:216-217` "The rendered SessionStart payload must still contain real bootstrap content": `expect(mirrored).toContain('SessionStart')`.
- `tests/unit/generate.test.ts`, `tests/unit/plugin-processors/plugin-process-spec-entries.test.ts`, `plugin-rewrite-references.test.ts`, `plugin-copy.test.ts`, `plugin-generate-indexes.test.ts` also reference `bootstrap`; I did not open these [NC].

**Hook-schema validators** (`tests/hook-schema/`):
- `claude-codex.schema.test.ts:26-35` shape `{hooks:{PascalEvent:[{matcher,hooks:[{type,command}]}]}}`; `:44-50` `Object.keys(doc.hooks)[0]` must be `SessionStart`. A `SubagentStart` key appended after `SessionStart` keeps this green; placing it first would break it.
- `claude-codex.schema.test.ts:54-76` `bootstrapGroupAccepts(source)` reads `doc.hooks.SessionStart` and tests matcher for `startup|clear|compact` (true) and `resume` (false). Unaffected by a new key.
- `copilot.schema.test.ts:35-42` asserts `'sessionStart' in doc.hooks` and `'SessionStart' not in doc.hooks`. Adding `subagentStart` leaves this green (only checks the PascalCase key is absent).
- `copilot.schema.test.ts:101,109,121-143` Reserved PascalCase `SessionStart` shapes; `:161-166` `sessionStart` must be flat array.
- `cursor.schema.test.ts:33-37` no `sessionStart` key for Cursor; unaffected.
- `antigravity.schema.test.ts:36-43`, `:71-73` no `SessionStart` key for Antigravity. Relevant: a new subagent key must also be absent for Antigravity.
- `validator.ts:84-100` copilot flat-event check covers only `['sessionStart','preCompact']`; a `subagentStart` key is not validated by this function (silent pass). `validator.ts:127-143` reserved PascalCase `SessionStart`/`PreCompact` — the comment says Rosetta "deliberately does not register these". `validator.ts:165-167` `validateCopilotMergedContext` requires `nested.hookEventName === 'SessionStart'`, which would reject a SubagentStart payload if reused. `validator.ts:235-237` Antigravity rejects `SessionStart`.
- `validateClaudeOrCodexDocument` (`validator.ts:~30-60`) checks PascalCase event keys and group shape only; no event allowlist. A `SubagentStart` group would pass.

**E2E** (`tests/e2e/`):
- `bootstrap-session-start.e2e.test.ts` generates r2 and r3 from the REAL `instructions/` tree. Claude: `hooks.SessionStart` grouped; r2 = 7 entries (:131-133), r3 = 3 entries (:140-142), last = root (`:~136-138`). Copilot: flat `hooks.sessionStart`, no `hooks` property on entries (:158); r2 = 7 (:162-164), r3 = 3 (:171-173). Codex: grouped `SessionStart`; r2 = 7 (:190-192), r3 = 3 (:201-203). Each block also checks last entry `statusMessage` = `'Loading Rosetta bootstrap'`, `timeout` = 30, `once` undefined (codex block tail ~:205-210). FR-HOOK-0003 test (:215-) asserts `ALWAYS MUST FULLY READ THIS ENTIRE CONTEXT` not present in `core-claude`, `core-copilot`, `core-codex` payloads for r2/r3. **Any SubagentStart key added to these hooks.json files does not change these counts** because counts are read from `hooks.SessionStart` / `hooks.sessionStart` only. Note `CommandHook` payload may be counted by key path — verified only the key path, not a whole-file count.
- `sample.e2e.test.ts:384-390` core-codex `.codex-plugin/hooks.json` `SessionStart` array must not contain `Rosetta Workflows Index`; asserts `Array.isArray(parsed.hooks.SessionStart)`.
- `parity.e2e.test.ts` and `parity-derive-structure.ts`: reference bootstrap/SessionStart-related paths (grep hit list); content not read [NC].
- `antigravity.e2e.test.ts`: grep hit; not opened [NC].

**Fixtures** (`tests/fixtures/sample-plugins/`):
- `template-claude/hooks/hooks.json.tmpl:3` `"SessionStart": [`.
- `template-codex/.codex-plugin/hooks.json.tmpl:1` one-line `{"hooks":{"SessionStart":[{"matcher":"startup|resume","hooks":[{{{bootstrap_hooks}}}]}]}}`.
- `template-copilot/.github/plugin/hooks.json.tmpl:1` `{"version":1,"hooks":{"sessionStart":[{{{bootstrap_hooks}}}]}}`.
- `template-copilot/hooks/hooks.json.tmpl:1` `{"version":1,"hooks":{"sessionStart":[]}}`.
- Fixtures are used by `sample.e2e.test.ts`. A new template placeholder in real templates would require matching fixture templates or fixtures will fail strict render [I].
- Also `tests/fixtures/sample-instructions/r3/core/rules/bootstrap-alwayson.md` and `plugin-files-mode.md` feed the payload.

**`src/hooks` tests** (not the generator): `src/hooks/tests/e2e/*.e2e.test.ts` and `tests/fixtures/codex-session-start.json` etc. are runtime-hook fixtures, not bootstrap payloads. See Q6.

---

## Q3. Requirement units

Folder is `docs/requirements/plugin-generator/` (lowercase). `docs/REQUIREMENTS/` does not exist.

| Unit | File:line | Status / impl | Mentions SessionStart / session-start / count / bootstrap_hooks |
|---|---|---|---|
| FR-HOOK-0001 | FR-HOOK.md:5 | Approved / Implemented | statement `:7`: "build session-start context entries ... A set whose bootstrap flag is unset shall yield no entries at all." Criteria `:16-19` (present files, flag unset, core). |
| FR-HOOK-0005 | FR-HOOK.md:96 | Approved / Implemented | statement `:98` "emit each bootstrap entry in the target IDE's hook schema". Criteria `:109-112` hardcode entry shapes; `:112` copilot embedded JSON: `{"additionalContext":"<body>","hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"<body>"}}`; `:113` "published as the shared `bootstrap_hooks` context value, which the target's hook configuration template injects raw". |
| FR-HOOK-0007 | FR-HOOK.md:121 | Approved / Implemented | statement `:123`: "exactly one additional, SEPARATE session-start entry (the final entry)"; criteria `:132` "exactly one plugin-root path entry"; `:133` "SessionStart payload entry count equals the number of bootstrap-manifest documents ... plus one"; `:136` claude root `hookEventName\":\"SessionStart`; `:138` copilot root nested `hookEventName` SessionStart; `:139` cursor root not injected. |
| FR-HOOK-0009 | FR-HOOK.md:185 | Approved / Implemented | `:187` manifest order, `plugin-files-mode` first; `:196` "entries appear in manifest order". Event-agnostic. |
| FR-HOOK-0004 | FR-HOOK.md:68 | (not extracted) | `:70` payload never carries folder-index docs; `:81` `includeIndexEntries`. |
| FR-HOOK-0003 | FR-HOOK.md:49 | Deprecated (per impl notes `:64`) | prefix removed. |
| FR-VAR-0070 | FR-VAR.md:9 | Approved (User, isolomatov-gd, 2026-09-02) / Implemented | statement: "A target shall deliver bootstrap via session-start hooks if and only if BOTH the building set declares its bootstrap flag AND that target's hook configuration template pro[vides a placeholder]". Criteria `:~18-22`: "no bootstrap payload and the same content is delivered by its auto-loaded rules". Notes `:~27-40`: Copilot "registers its session-start block under the camelCase `sessionStart` key only ... Registering the PascalCase key beside it would double-deliver in the CLI." Named `bootstrap_hooks` key in implementationNotes. |
| FR-GEN-0011 | FR-GEN.md:137 | Approved / Implemented | statement: literal template per document; criteria: `{{{bootstrap_hooks}}}` raw; rendering throws on unplumbed variable; malformed JSON is a hard error. |
| NFR-0004 | NFR.md:113 | Approved / Implemented | 10000-char soft error on ORIGINAL body, measured before IDE wrapping. Applies to "any single bootstrap context entry". |
| NFR-0006 | NFR.md:148 | Approved / Implemented | no per-release or per-content branching. Relevant only as principle. |
| FR-ARCH-0005 | FR-ARCH.md (~line 90s) | Approved / Implemented | no processor branches on identity or identity-discriminant flag; notes `:~110` record removal of `bootstrap_hooks_${shape}` dynamic key. A new subagent key must be a fixed name, not a per-shape key. |
| FR-ARCH-0055 | FR-ARCH.md:857 | Approved / Implemented | `pluginAssembleBootstrap()` "session-start bootstrap context payload ... per the FR-HOOK bootstrap requirements" and records placeholder key-values into `templateContext`. Implementation names the 4 assemblers (not antigravity or standalone). |
| FR-SET-0070 | FR-SET.md:298 | Approved (2026-11-05) / Implemented | statement `:307`: "Each set shall declare a bootstrap flag and a hook list". Criteria `:329` (AC1) "a set declares the bootstrap flag set ... render, for every target who..."; `:334` (AC5) "emit no entry from any set's declared hook list" when deterministic hooks false. |
| FR-VAR-0082 | FR-VAR.md:402 | Approved / Implemented | Antigravity: bootstrap via `trigger: always_on` rule, "shall not deliver bootstrap through a session-start hook". Criteria: hooks.json carries no bootstrap payload. |
| FR-VAR-0081 | FR-VAR.md:381 | (not extracted) | Antigravity content mapping. |
| FR-VAR (per-target delivery notes) | FR-VAR.md:89, :116, :146, :201, :275, :304, :356 | — | Plugin summaries say "Bootstrap via **session-start hooks**" for Claude/Cursor/Copilot/Codex and "no session-start bootstrap hook" for cursor-standalone (:275), copilot-standalone (:304); these are the lines a SubagentStart delivery would change. |
| STRUCTURES.md | STRUCTURES.md:7, :19, :32, :53, :65, :78, :93 | — | Section headers: "bootstrap: session-start hooks" for claude/cursor/copilot/codex; "NO session-start bootstrap hook" for cursor-standalone, copilot-standalone, antigravity. Line :34 and :43: copilot `hooks/hooks.json` "standalone-form (sessionStart: [])". Line :15 "bootstrap payload injected where the set declares it". |
| TRACE.md | TRACE.md:99 (`FR-HOOK-0001` → G11, Test), :175 | — | Traceability row; FR-HOOK-0009 etc. [NC: did not open the full trace matrix] |
| CHANGES.md | CHANGES.md:1 | — | Newest-first `## YYYY-MM-DD — title`, `**Files:**` line, bullets naming each unit changed, status transitions `Approved -> Draft` etc. Example `:145` `FR-HOOK-0007` counts corrected (7 r2 / 3 r3). `:420` section "Correct FR-HOOK-0007 r3 session-start entry counts". |

**Criteria that mention SessionStart / session-start / counts / bootstrap_hooks** (list for the architect):
- FR-HOOK.md:7, :16-19, :51(prefix), :98, :107-114, :123, :132-140, :187, :196.
- FR-VAR.md:7 (`bootstrap_hooks`), :11, :89, :116, :146, :201, :235 (codex "session-start hook payload ... contains no index entry"), :275, :304, :404-405.
- FR-GEN.md:137 criteria on `{{{bootstrap_hooks}}}`.
- FR-ARCH.md:859 (`session-start bootstrap context payload`).
- FR-SET.md:329, :334.
- NFR.md: NFR-0004 criteria (no "session" word; refers to "bootstrap context entry").
- Explicit tension to resolve in requirements: FR-VAR-0070 "session-start hooks iff ..." and FR-HOOK-0005:112/:138 hardcode `hookEventName: "SessionStart"`. A SubagentStart payload contradicts these unless a new unit is added.

**[I]** No existing requirement unit covers SubagentStart. A new FR (and FR-VAR-0070 amendment) would be needed before code (per "spec before code" in the brief).

---

## Q4. Verify scripts and pre-commit

- `scripts/verify/ac_hooks_content.py` (B2 "hooks.json content gate"):
  - `:26-28` usage; `:61-70` set/hook map; `:76-118` `EXPECTED`-style spec per target: `"paths"`, `"identical"`, `"distinct"`, `"standalone_form"`, `"plugin_form"`. Paths are file-level; no event keys listed.
  - `:86-88` codex `.codex/hooks.json` mirror identical to `.codex-plugin/hooks.json`.
  - `:96-100` copilot: `hooks.json` identical to `.github/plugin/hooks.json`; `hooks/hooks.json` distinct.
  - `:222-230` standalone form must carry a present, EMPTY `sessionStart`: `elif hooks["sessionStart"] != []: c.fail(... "must carry an EMPTY sessionStart")`. A new `subagentStart` key is not checked here (silent pass) unless added.
  - `:286-307` golden compare: `gold = gold_dir / "core-copilot/hooks/hooks.json"` (`:288`), compared at `:302-307` ("matches golden standalone form"). **Risk [I]:** adding any key (e.g. `subagentStart: []`) to `template-copilot/hooks/hooks.json.tmpl` changes bytes and would break the golden compare unless the golden is regenerated. Golden directory (`--golden`, `:251`) not located [NC].
  - Does not check entry counts or hook event names beyond the above.
- `scripts/verify/ac_counts.py`: grep for "hook" returns nothing. No hook-count check.
- `docs/definitions/live_counts.json`: grep for session/hook returns nothing. No hook fields. (Not opened in full [NC].)
- `scripts/pre_commit.py`:
  - `:102` `Check(name="hooks build", ...)`.
  - `:109` `Check(name="plugin sync", runner=lambda: run_command(["npx", "-y", "rosettify-plugins@latest", "--release", "r3", "--deterministic-hooks", "false", "--publish", "rosetta,rosetta-light"]))`.
  - `:112` `verify hooks content` runs `ac_hooks_content.py` with no args (default tree; I did not verify the default path).
  - **Anomaly [F]:** the plugin-sync step runs the PUBLISHED npm `rosettify-plugins@latest`, not `src/rosettify-plugins` in the working tree. A local change to the generator is not exercised by pre-commit until published. [I] This affects how the SubagentStart change can be verified locally.
- Answer: a new `SubagentStart` GROUP in the Claude/Codex hooks.json does not break `ac_hooks_content.py` (it does not inspect event keys for claude/codex). A new key in copilot standalone WOULD break the golden compare [I]. A `subagentStart` key in the plugin form is not checked by any verify script.

---

## Q5. Codex build_policy.py and .codex/hooks.json mirror

- `.github/actions/codex-setup/build_policy.py:83-89` `KNOWN_EVENTS` includes `"SubagentStart"` (plus SessionStart, PreCompact, etc.). Comment `:82`: "HookEventsToml ... An event outside this set is skipped rather than written". So a `SubagentStart` group **flows through** (not skipped).
- `build_policy.py:103-~135` `render_hooks(path, warn)`: iterates `events.items()`, skips unknown events with a warning, writes `[[hooks.<Event>]]`, optional `matcher = ...` only if non-empty string (so `""` is omitted, which matches "matcher ''"), and `[[hooks.<Event>.hooks]]` with `type = "command"`; non-command handlers skipped.
- `build_policy.py:157-158` CLI `--hooks-json` promotes the plugin hooks.json to managed hooks. `:180-196` transpile; warns and emits "no Rosetta hooks" when absent.
- `.codex/hooks.json`: **does not exist in the repo** (`.codex/` contains only `agents/`). It is a sync-time mirror produced by `pluginMirrorFiles` from `.codex-plugin/hooks.json` (`targets.ts:450`). Verify script expects the mirror (`ac_hooks_content.py:86-88`).
- Codex runtime evidence: `docs/hooks/codex.md:33` "SubagentStart — inject additionalContext ✅ live probe (Codex 0.174.0, 2026-12-05)". `:194` "Spawned threads do not fire SessionStart". `:198` `## SubagentStart` section; `:213` `hookSpecificOutput.hookEventName` = `"SubagentStart"`.
- [I] A SubagentStart group flows through both build_policy.py and the mirror unchanged, provided the template renders valid JSON. [NC] I did not run build_policy.py or its tests.

---

## Q6. src/hooks runtime adapter

- `src/hooks/src/runtime/ide-registry.ts:10` `SessionStart: { 'claude-code': 'SessionStart', 'codex': 'SessionStart', 'cursor': 'sessionStart', 'windsurf': null, 'copilot': 'sessionStart', 'antigravity': null }`. No `SubagentStart` row (grep of `src/hooks/src` for `SubagentStart` returns nothing).
- Ide row files `src/hooks/src/runtime/ide-rows/{claude-code,codex,copilot,cursor,antigravity}.ts` map internal event names to SessionStart/sessionStart (e.g. `claude-code.ts:7`, `codex.ts:7`, `copilot.ts:5`, `cursor.ts:8`). `antigravity.ts:5` comment: CLI rewrites SessionStart to null.
- `src/hooks/src/adapters/copilot.ts:39` infers `SessionStart` from input shape (`'source' in raw` or `initialPrompt`). No subagent branch.
- `src/hooks/src/adapters/codex-output.ts:16` `CodexEvent` union has `SessionStart`, `SubagentStop`, `Stop` (no SubagentStart); `:61-70` SessionStart output schema "DERIVED FROM codex.md (lower confidence)".
- `src/hooks/src/adapters/codex.ts:70` "Other wired events (SessionStart / SubagentStop / Stop): no active hook emits output through here".
- `src/hooks/src/runtime/run-hook.ts:82-86` builds `hookSpecificOutput: { hookEventName: ctx.event ?? '' ... }` (uses the incoming event name, not a hardcoded SessionStart).
- **Answer:** no runtime code parses or depends on SessionStart bootstrap entries. The bootstrap entries are plain `printf` commands in hooks.json and do not pass through `src/hooks`. [I] A SubagentStart registration needs no runtime change. [NC] I did not run the src/hooks tests.

---

## Q7. Docs that state "SessionStart bootstrap only" or describe registered hooks

- `docs/ARCHITECTURE.md:402`: "Available hooks (synced into every plugin and standalone when deterministic hooks are enabled; the shipped plugins are currently generated with `--deterministic-hooks false`, so they carry SessionStart bootstrap only):"
- `docs/ARCHITECTURE.md:356`: "Copilot session locking ... the generated hooks include a file-based lock ensuring each bootstrap entry fires exactly once per session." (Stale: `payload.ts` has no lock; `plugin-assemble-copilot-bootstrap.test.ts:138-150` asserts no lock. [F] contradiction.)
- `docs/ARCHITECTURE.md:341-343` plugin generation intro (no bootstrap claim).
- `docs/web/docs/architecture.md:355`: "...so they carry the r3 content with SessionStart bootstrap only".
- `docs/web/llms-full.txt:170`: "shipped plugins are built with `--deterministic-hooks false` → SessionStart bootstrap only (advisory hooks omitted)." (Generated web copy; also `docs/web/_site/llms-full.txt` and `docs/web/_site/docs/architecture/index.html` exist as built outputs.)
- `docs/web/docs/architecture.md:310` and `docs/web/.jekyll-cache/...` (cache, ignore).
- `docs/hooks/subagent-bootstrap.md:11-19` "What Rosetta Registers Today" table: Claude `SessionStart` matcher `startup|clear|compact`, Codex `startup|resume`, Copilot `sessionStart`, Copilot standalone `sessionStart: []`, Cursor `{}`; "Subagent-start hook: none" for all five. Paths use `plugins/rosetta-claude/...` (`:15`), `plugins/rosetta-codex/...` (`:16`), `plugins/rosetta-copilot/...` (`:17`), which do not match source template folders (`plugins/template-*`) [I: output naming differs; not verified].
- `docs/hooks/subagent-bootstrap.md:25-30` (Claude): "Agent-tool subagents fire `SubagentStart` ... not `SessionStart`"; "hookEventName must be SubagentStart. Otherwise ... `Hook returned incorrect event name: expected 'SubagentStart' but got 'SessionStart'`". Confirms decision 4.
- `docs/hooks/subagent-bootstrap.md:34` Codex spawned threads fire SubagentStart never SessionStart.
- `docs/hooks/subagent-bootstrap.md:45` Copilot `subagentStart` "additionalContext ... prepended to the subagent's first user message (official docs)".
- `docs/hooks/subagent-bootstrap.md:46` built-in `general-purpose` does not emit `subagentStart` (official docs). [F] relevant to whether the copilot subagent hook will fire for all subagents.
- `docs/hooks/subagent-bootstrap.md:49` Copilot CLI probe: hooks did not fire at all (likely workspace admission, `trustedFolders` empty). Cause not confirmed.
- `docs/hooks/subagent-bootstrap.md:57` JetBrains provenance not recorded.
- `docs/hooks/subagent-bootstrap.md:61-62` Cursor `subagentStart` fires; documented output only `permission` and `user_message`; no context injection. Consistent with Cursor not injecting.
- `docs/hooks/copilot.md:84-85` table: `SubagentStart` R4 not observed; `subagentStart` R1 "not emitted by the built-in general-purpose agent".
- `docs/hooks/copilot.md:222-264` section `## SubagentStart / subagentStart`: input/output tables; `:238-241` `additionalContext` optional, prepended; `:262-264` VS Code "unverified".
- `docs/hooks/claude-code.md:33` `SubagentStart - inject additionalContext ... ✅ live probe (Claude Code 2.1.337, 2026-12-05)`; `:141` matcher `^rosetta:architect$`; `:224-244` section; `:239` JSON `{ "hookSpecificOutput": { "hookEventName": "SubagentStart", "additionalContext": "text" } }`.
- `docs/hooks/codex.md:33, :128, :169, :194, :198-213`.
- `docs/hooks/copilot.md:38` "Confirmed firing: `SessionStart` ... `SubagentStop`, `Stop`" (no subagentStart confirmed firing).
- `instructions/r3/core/skills/harness/references/hooks/claude-code.md:32` "SessionStart — inject additionalContext (nested) | reaches model"; `:57` "Session context injection | `SessionStart`"; `:130` SessionStart matcher sources; `:138` `SubagentStart | agent type | (as SubagentStop) | R1`; `:189-212` SessionStart section. **No SubagentStart injection section in this copy** [F]; compare `docs/hooks/claude-code.md:224`.
- `instructions/r3/core/skills/harness/references/configure/claude-code.md`, `configure/codex.md`, `configure/cursor.md`, `configure/github-copilot.md`, `configure/antigravity.md`, `configure/windsurf.md` contain SessionStart/sessionStart mentions [NC: not opened individually; grep hit only].
- `instructions/r3/core/skills/harness/references/hooks/` also contains `devin/hooks.v1.json`, `copilot-cli-logs.txt`, `cursor-run3-logs.txt` (logs; not docs).
- `PLUGINS.md:3` "Rosetta plugins bundle the bootstrap rule ..."; no SessionStart mention. `INSTALLATION.md:570` "Step 2: Add Bootstrap Rule (HTTP and STDIO modes ONLY)" (MCP mode; not hook). `USAGE_GUIDE.md:15` "loads Rosetta's bootstrap rules automatically"; `:435` subagent orchestration "Subagents start with fresh context". No "SessionStart bootstrap only" statement in these three files.
- `docs/requirements/plugin-generator/PLUGINS`-style docs: see Q3 (FR-VAR.md:89,116,146,201,275,304 "Bootstrap via session-start hooks").
- `docs/hooks/claude/hooks.json`, `docs/hooks/codex/hooks.json` exist (not opened [NC]).

---

## Q8. Versioning

- `scripts/bump_versions.sh` `PLUGIN_MARKETPLACE_FILES` (`:113-122`): 
  - `src/rosettify-plugins/plugins/template-claude/.claude-plugin/plugin.json`
  - `.../template-cursor/.cursor-plugin/plugin.json`
  - `.../template-copilot/.github/plugin/plugin.json`
  - `.../template-codex/.codex-plugin/plugin.json`
  - `.../template-antigravity/plugin.json`
  - `.claude-plugin/marketplace.json`, `.cursor-plugin/marketplace.json`, `.github/plugin/marketplace.json`, `.agents/plugins/marketplace.json`
- Also bumped: `src/rosetta-cli/pyproject.toml`, `src/rosetta-mcp-server/pyproject.toml`, `src/ims-mcp-server/pyproject.toml` (`:185-187`), `src/helm-charts/rosetta-mcp-server/Chart.yaml` (`:255`), `src/rosettify/package.json` (`:270`), `src/rosettify-plugins/package.json` (`:274`), `src/rosettify-prompts/package.json` (`:278`), `src/curiocity/package.json` (`:282`).
- Bump types: patch default per brief; `bump_semver` `:~62-70`; prerelease `bump_pre` `:~30-40`. The `"n"` argument in `bump_file_json ... "n"` (`:270-282`) is not interpreted by me [NC].
- **Current versions (read):**
  - `rosettify-plugins` package: **3.5.6** (`src/rosettify-plugins/package.json:3`).
  - Plugins (marketplace and plugin.json): **3.1.35** in `template-claude/.claude-plugin/plugin.json:2`, `template-cursor/.cursor-plugin/plugin.json:2`, `template-copilot/.github/plugin/plugin.json:2`, `template-codex/.codex-plugin/plugin.json:2`, `template-antigravity/plugin.json:3`, `.claude-plugin/marketplace.json:10`.
  - Not read: `.cursor-plugin/marketplace.json`, `.github/plugin/marketplace.json`, `.agents/plugins/marketplace.json` [NC].
- Brief said "prefer patch increase". `bump_versions.sh` is interactive (`ask_yn`, `read -r`), so it cannot run non-interactively as-is [I].

---

## Q9. Anything surprising

1. **Requirements conflict [F].** `FR-VAR-0070` (FR-VAR.md:9) says delivery is "session-start hooks if and only if" flag and placeholder. `FR-HOOK-0005` criteria (FR-HOOK.md:112, :138) hardcode `hookEventName: "SessionStart"`. The approved decision adds a second event. Requirements need a new unit and amendment before code (per brief "spec before code").
2. **Strict render [F].** `generate.ts:309-313` is the only place a template key is plumbed; a new placeholder without it throws (`plugin-render-templates.ts`, strict mode). Plumb the key there.
3. **Single shared-key convention [F].** FR-VAR-0070 and FR-ARCH-0005 forbid per-IDE dynamic keys (`bootstrap_hooks_${shape}` was removed). A subagent payload needs a fixed name (e.g. a separate context key) and must be documented in FR-VAR-0070 / FR-ARCH-0055 / STRUCTURES.md.
4. **Plugin-root entries hardcode SessionStart [F]** (bootstrap-manifest.ts:33, :42, :63, :71). The subagent payload needs its own root-entry builders (or a parameter). The `CURSOR_PLUGIN_ROOT_ENTRY` has no event name.
5. **Assembler does not check the bootstrap flag [I, NC].** See Q1. Might be gated elsewhere.
6. **Copilot subagentStart has no matcher but a named-agent filter [F].** `docs/hooks/copilot.md:~236` matcher is optional regex tested against `agentName`; decision uses no matcher: OK. `copilot.md:~230`: built-in `general-purpose` does not emit `subagentStart`. So Copilot subagent coverage is partial; the architect should decide whether that is acceptable.
7. **Copilot subagent instructions [F].** `docs/hooks/copilot.md:~230`/R5: custom-agent subagents do not receive repository instructions unless `include-custom-instructions: true`. The subagentStart payload would supply the bootstrap; this is the reason the hook exists for Copilot. Not an in-repo conflict.
8. **Claude matcher `""` [F].** Claude SubagentStart matcher is matched against agent type (`docs/hooks/claude-code.md:141`, `subagent-bootstrap.md:25`). Empty matcher = all agent types (decision 3). Claude docs describe matcher values like `^rosetta:architect$`. OK.
9. **Codex `KNOWN_EVENTS` already includes SubagentStart [F]** (`build_policy.py:88`). Good sign.
10. **pre-commit uses published npm package [F]** (`scripts/pre_commit.py:109`). Local generator changes are not what the plugin-sync step builds.
11. **Stale doc [F].** `docs/ARCHITECTURE.md:356` says Copilot hooks include a file-based session lock. `plugin-assemble-copilot-bootstrap.test.ts:138-150` asserts no lock, and `bootstrap-manifest.ts` has no lock. Docs drift; unrelated to SubagentStart but touches the same section.
12. **Stale doc paths [F].** `docs/hooks/subagent-bootstrap.md:15-17` uses `plugins/rosetta-claude/...` naming.
13. **Claude's existing matcher `startup|clear|compact` [F] (template-claude/hooks/hooks.json.tmpl:5).** Unrelated to subagent but notable: `resume` is intentionally excluded (claude-codex.schema.test.ts:79-82).
14. **Codex SessionStart does not fire for spawned threads [F]** (`docs/hooks/codex.md:194`, `subagent-bootstrap.md:34`), so Codex subagents currently get no bootstrap at all (subagent-bootstrap.md:39: "29 fresh children had no bootstrap").
15. **Copilot CLI probe hooks did not fire at all [F]** (`subagent-bootstrap.md:49`). The Copilot subagentStart result is untested.
16. **Cursor standalone / copilot standalone use the same assembler as their plugin forms [F]** (targets.ts:535, :618) but their templates have no placeholder. So a SubagentStart payload built for them would be assembled and discarded (matches FR-VAR-0070 criterion). Assembly errors (NFR-0004) still surface for them.
17. **Antigravity has no subagent hook in the decision [F].** Its hooks.json has no placeholder (template-antigravity/hooks.json.tmpl) and FR-VAR-0082 forbids session-start bootstrap. Keep it out.
18. **Trailing SessionStart counts are the only numeric guard [F].** `bootstrap-session-start.e2e.test.ts` counts `hooks.SessionStart` / `hooks.sessionStart` only. A SubagentStart key is outside the count, so the test stays green, but no test would catch a missing subagent group. A new e2e guard is needed [I].

---

## Not verified / not checked [NC]

- No tests were run. No generator run. No pre_commit. No git state changed.
- Not opened: `tests/e2e/parity.e2e.test.ts` body, `antigravity.e2e.test.ts` body, `tests/unit/generate.test.ts`, `plugin-process-spec-entries.test.ts`, `plugin-rewrite-references.test.ts`, `plugin-copy.test.ts`, `plugin-generate-indexes.test.ts`, `plugin-mirror-files.test.ts` body (only grep hits).
- `docs/definitions/live_counts.json` read only via grep (no hook fields found).
- `scripts/verify/ac_structure.sh`, `ac_links.sh`, `ac_crossrefs.py` not read for hook content.
- Golden directory used by `ac_hooks_content.py --golden` not located.
- `src/rosettify-plugins/plugins.json` not opened directly (grep only).
- Plugin-set `bootstrap` flag gate (Q1 [I]) not located.
- `TRACE.md` full matrix not read; only line 99 and 175 grep.
- `instructions/r3/core/skills/harness/references/configure/*.md` not opened.
- `.cursor-plugin/marketplace.json`, `.github/plugin/marketplace.json`, `.agents/plugins/marketplace.json` version values not read.
- `bump_file_json` `"n"` argument meaning not confirmed.
- Did not check whether `docs/hooks/claude/hooks.json` or `docs/hooks/codex/hooks.json` contain SessionStart definitions.
- The "Claude Code rejects other values" claim is from the brief and `docs/hooks/claude-code.md:244` (live probe, Claude Code 2.1.337). Not re-verified.
- Anything beyond grep was not validated against a live runtime.
