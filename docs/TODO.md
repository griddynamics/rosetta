This file contains grep compatible list of very concise improvements, suggestions, large TODOs, etc. Do not create TOC, it should come from grep.

## REVIEW: Split plugins from marketplace

**What:** Have plugins.json extracted from marketplace and marketplace just references the file/folder. To make it reusable.

## TODO: Hooks — lint-format-advisory deferred

**Status:** Deferred — moved from `docs/plans/2026-05-05-lint-format-advisory.md`

- **Strict plan-step dedup** — read `plans/<name>/plan.json` and skip the advisory if a syntax/type/lint/format step is already present; currently only time-based throttle prevents double-nudge.
- **Actual linter invocation** — replace the advisory with on-demand execution of language-appropriate tooling (per-extension map: `ruff` for `.py`, `eslint`/`tsc` for `.ts`/`.js`, `prettier` for `.css`/`.html`, etc.).
- **Session-long throttle TTL** — extend `src/hooks/src/runtime/throttle.ts` with a per-hook `ttlMs` option so `lint-format-advisory` can dedupe per `(session, filePath)` for the entire session lifetime, not just 5 seconds.


## TODO: Hooks adapter gaps (from QA 2026-05-23)

- **Gemini CLI hook validation** — https://github.com/griddynamics/rosetta/issues/93
- **Unknown-tool fallback live test** — https://github.com/griddynamics/rosetta/issues/95
- **Adapter as public consumable module** — https://github.com/griddynamics/rosetta/issues/96
- **OpenCode + JetBrains/Junie validation** — https://github.com/griddynamics/rosetta/issues/97
- **VS Code hook support** — https://github.com/griddynamics/rosetta/issues/98

## TODO: Requirements — split oversized plugin-generator requirement files

`docs/REQUIREMENTS/plugin-generator/` files over the 300-line refactor threshold, deferred from the
profiles change so that change stayed reviewable:
- `FR-ARCH.md` — 898 lines. Split by concern (VFS/directives · processor tiers · pipeline · parity).
- `FR-COPY.md` — 418 lines. Candidate split: extract model handling (FR-COPY-0020/0021/0022/0080/0081/
  0082/0083/0084) into `FR-MODEL.md`, preserving ids.
- `FR-CLI.md` — 338 lines.
IDs must stay stable across any split; update INDEX.md and cross-references.

## TODO: Requirements — `FR-ARCH-*` id prefix is ambiguous across components

`FR-ARCH-0016` is defined only in `docs/REQUIREMENTS/rosettify/ARCH.md`, while
`docs/REQUIREMENTS/plugin-generator/FR-ARCH.md` defines its own `FR-ARCH-0001..0059`. One prefix,
two components, so a bare `FR-ARCH-00NN` reference is ambiguous repo-wide. Consider component-scoped
prefixes (e.g. `FR-PGARCH-*` vs `FR-RSARCH-*`) or a documented qualification convention.
No current cross-component citation is broken.

## TODO: plugin-generator — requirement ids embedded in emitted log messages

`src/rosettify-plugins/src/generate.ts` and `plugin-processors/plugin-process-spec-entries.ts` pass
requirement ids inside logger message strings (e.g. `'FR-ARCH-0050: plugin-processor start'`,
`'FR-ARCH-0049: excluded file ghost frame ...'`). These are emitted output, visible under `--verbose`,
and conflict with the standing rule that requirement ids belong in code comments only, never in
user-facing strings. Pre-existing (present at HEAD before the build-profiles change); the two
equivalent defects in `--help` text were fixed with that change. Move the ids into adjacent comments
and leave the log messages plain.

## TODO: instructions — lightweight agent documents duplicate their base counterparts

`instructions/r3/core/agents/<agent>~profile-lightweight-only~overwrite~.md` (ten files) are full
copies of the ten base agent documents differing in exactly one line: the `model:` candidate list.
A FilenameDirective override replaces a whole document, so there is no partial-override mechanism
today; a base agent edit must be mirrored by hand into its light twin or the two silently diverge.
Options: a frontmatter-only override kind (apply just the declared keys, inherit the body), or a
per-profile model-list map keyed by document path. Guard in the meantime: `diff` each pair and
expect exactly one changed line.

## TODO: instructions — harness configure references: newest models added 2026-10-13, superseded ones kept

On 2026-10-13 the newest models were added to `instructions/r3/core/skills/harness/references/configure/{claude-code,github-copilot,cursor,codex,opencode,windsurf}.md`, using each vendor's own id format: Claude Code full ids and aliases, Copilot display names, Cursor ids with bracketed options, Codex ids, OpenCode `provider/model_id` (checked against Models.dev), Windsurf effort-suffixed `model_uid`. Superseded entries were kept (Cursor legacy lines on purpose). Still open: Cursor ids for GPT 6.1 Sol, Gemini 3.8 Flash and Grok 4.7 are inferred from Cursor's naming pattern, not quoted from its docs; Windsurf docs do not confirm a `model:` field in workflow files and list no Haiku 5.5; Codex docs name Max and Ultra effort levels but not the config values, so `model_reasoning_effort` keeps `minimal|low|medium|high|xhigh`. Copilot lists `Grok 4.7`, which the generator's Copilot map still lacks (next TODO). The text below is the earlier note.

`instructions/r3/core/skills/harness/references/configure/{claude-code,codex,cursor,github-copilot,opencode,windsurf}.md` document
what each IDE itself accepts (e.g. `configure/cursor.md`: "The `model` field accepts the following model
id values", listing `gpt-5.1-codex-max`, `grok-code-fast-1`, `composer-2-fast`). They were deliberately
left out of the issue #187 model upgrade because rewriting them asserts IDE capabilities we cannot
source, so they still name `claude-opus-4-8`, `gpt-5.4-medium`, `gemini-3.1-pro` and friends — and they
DO ship into every plugin. Refresh each list against that IDE's own published model list, then
regenerate. Same reasoning left `docs/hooks/**` alone: those are captured payloads and transcripts,
i.e. recorded evidence, not choices.

## TODO: instructions — model tier cues overlap now that one Gemini spans all three tiers

The schema tier taxonomy (`docs/schemas/*.md`) keys tiers off token
substrings: large `{opus, high, sol, argon}`, medium `{sonnet, medium, ..., luna-high}`, small `{haiku, flash,
mini, low, luna, ...}`. With every non-Pro Gemini collapsed to `gemini-3.8-flash`, `flash` now appears at all
three efforts, so `flash` sitting only in the small tier is misleading. The same is now true of `luna`:
the former workhorse `terra` tier was folded into `gpt-6-luna` (effort raised one step), so `luna`
spans small (`gpt-6-luna`, `-medium`), medium (`-high`) and large (`-xhigh`) by effort alone. The dead
`pro` cue was removed and `argon` (the Gemini Pro tier since 2026-10-14) joined the large cue; `flash` stays in the small tier. Deciding whether tier membership should key off the effort suffix instead is a
taxonomy decision.

## TODO: plugin-generator — no Copilot identifier established for Grok or Composer

`src/rosettify-plugins/src/spec/model-maps.ts` maps `grok-4.7*` and `composer-2.5` for Cursor
(identity values; the repo's authoring catalogue names both as Cursor models, and the superseded
`grok-4.6*` and `grok-4.5` upgrade forward to `grok-4.7`) but carries no Copilot entry for either, so those tokens
are dropped from Copilot's `subagent_required_model` lists. That records only that no Copilot-native identifier has been established here — it is NOT a
finding that Copilot lacks the models. Resolve by confirming what Copilot calls them and adding the
entries, or by recording a sourced decision that Copilot does not offer them.

## TODO: models — identifiers assumed in the 2026-10-13 upgrade (Claude 5.5 / GPT-6.1 Sol / GPT-6 Luna / Gemini 3.8 Flash / Grok 4.7)

Claude Code ids (`claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`) come from the Claude API
model table. The Cursor short ids and Copilot display names (`Claude Opus 5.5`, `GPT-6.1 Sol`,
`GPT-6 Luna`, `Gemini 3.8 Flash`) follow the generator's existing naming pattern; they are not checked
against either IDE's published model list. Not verified: that `openai/codex-action` (pinned v1.11)
accepts `model: gpt-6-luna` with `effort: xhigh` in the `repo-plan` and `repo-triage` workflows. The
terra tier no longer exists as a target, so Cursor and Copilot cannot tell the old terra and luna tiers
apart (no effort in their ids). Left unchanged on purpose: `src/curiocity/demo/**` and
`M6-RESULTS.md` (a recorded run on older ids), `docs/stories/**`, and the retained superseded map keys.

Further open items from the independent review of this upgrade:

- **Haiku 5.5 and Claude Code auto permission mode.** The curiocity notes (`src/curiocity/src/agents/claude-code/profile.ts`, README) record that Haiku-class models did not support auto mode and hung on permission prompts. The light-profile `engineer`, `reviewer`, `validator` and `researcher` now resolve to `claude-haiku-5-5`. Not verified for Haiku 5.5. The `profile.ts` comment still says "Sonnet 5" because it records an observation, not a choice.
- **Curiocity model SDK.** `@ai-sdk/anthropic` 4.0.7 knows `claude-sonnet-5*` but not `claude-opus-5-5` or `claude-haiku-5-5`; for an unknown model it falls back to forced-tool JSON mode, which Opus 5.5 rejects (`tool_choice` any/tool is a 400). Matters only if a curiocity role is pointed at `opus-5-5`; the e2e config used `sonnet-5-5` then and uses `sonnet-5-6` now.
- **First `gpt-` token in a few workflow lists.** `init-workspace-flow.md` (documentation phase) and `research-flow.md` (`prompt_craft`) list `gpt-6-luna-xhigh` (from `gpt-5.6-terra-high`) before `gpt-6.1-sol-high`, so Codex picks luna there. This is the order the lists already had; reorder if sol should lead.
- **`llms-full.txt`** (root and `docs/web/`) still names `Sonnet 4.6` / `GPT-5.4-medium`. It was already two generations stale before this upgrade.
- **`rosettify-prompts` judge calls on a 5.5 model** keep thinking on at low effort with extra `max_tokens`; not exercised against the live API.

## TODO: models — Gemini 4 Argon identifiers (2026-10-14)

`gemini-4-argon` now takes the Gemini Pro tier (`gemini-3-pro*`, `gemini-3.1-pro*` resolve forward to it) in the generator maps and sits before `gemini-3.8-flash` on every list that also names opus. The Cursor id `gemini-4-argon` was confirmed by the owner from Cursor. The Copilot display name `Gemini 4 Argon` follows Copilot's own display-name format and is not checked against Copilot's published model list. Google had not published a public API id for Argon when this was added (limited rollout; only third-party sources name it), so `gemini -m gemini-4-argon` may be rejected; the `coding-agents-farm` skill already says to drop `-m` and relaunch on an `unknown model` rejection. `configure/cursor.md` and `configure/github-copilot.md` keep their legacy Gemini 3.1 Pro lines on purpose (superseded entries kept).

## TODO: plugin-generator — Cursor and Copilot Gemini maps key effort forms for the Pro tier, Argon and two Flash bases; three superseded Flash keys are bare

`CURSOR_GEMINI_MAP` / `COPILOT_GEMINI_MAP` use `effortForms()` for `gemini-4-argon`, the Pro-tier bases (`gemini-3.1-pro`, `gemini-3.1-pro-preview`, `gemini-3-pro`, `gemini-3-pro-preview`), `gemini-3.8-flash` and `gemini-3.7-flash`. The superseded `gemini-3.5-flash`, `gemini-3-flash` and `gemini-3-flash-preview` keys are bare. An effort-qualified form of those (for example `gemini-3.5-flash-low`, which `FR-ARCH-0057` says authors write on a superseded Flash token) is unmapped and passes through raw on Cursor and Copilot. Nothing in `instructions/r3` authors those tokens today, so no output is wrong yet. Decide whether to key those three bases with `effortForms()` too (adds 12 keys per map; update the key-count test).

## TODO: requirements — `MODEL.md` reference profile still mixes old and new values

The hypothetical `modelOverrides` example in `docs/REQUIREMENTS/plugin-generator/MODEL.md` and several profile-block criteria (`FR-COPY-0020` 2, 3, 5; `FR-COPY-0021` 4; `FR-COPY-0022` 3, 4; `FR-COPY-0083` AC4; `FR-COPY-0084` AC2) keep `gpt-5.4*` replacement values while the Claude and Copilot values moved to 5.5. They are illustrative profile blocks, not built-in behavior, and were left as in the #187 upgrade. Owner decision whether to make them consistent.


## REVIEW: Move speckit-integration-policy into arrange-workspace-flow

**Status:** Proposed

**What:** Owner-requested follow-up from #315. The rule ships in `core/rules/` and each tool's rules mechanism picks it up; Claude plugins have no rules mechanism so it is pseudo-dormant there. Folding it into `arrange-workspace-flow` was the stated intent.

## TODO: init-workspace-flow — Codex documentation quality gap

**Status:** Open (measured on PR #546 eval runs, one composite workspace, frozen 42-task consumer task set)

- Codex runs score 20-21.5/42 against Claude's 35-37.5/42 on the same workspace and task set.
- Cause measured: Codex architects rarely read the source lines the tasks need (task evidence lines reached 0.0-0.3 vs Claude 0.5-1.0) and write names and links instead of behavior; config files were opened 0 of 16 times.
- Tested without a kept gain: structure rule (section count changed, content did not), "read more yourself" wording, config-mapping rule (not followed on one of two runs), Codex-only family-prefixed rule (gain not replicated).
- Not yet run on Codex: the discovery self-definition rule (E24s).

## TODO: rosettify transcript — detection gaps

**Status:** Open

- Interpreter writes (for example python `open().write`) are not detected: not in `file_write`, `stats.file_scopes` or `rewritten_files`.
- Cost candidates of FR-TRNS-0067 are not built.

## TODO: CI — `pull_request_target` blocked on public repos (Validate Prompts, PR triage)

**What:** Since 2026-12-03 every `pull_request_target` run of `validate-prompts.yml` and `repo-triage.yml` ends in `startup_failure`. Run page: "GitHub restricts `pull_request_target` on public repositories by default."
**Fix:** a repo admin enables the trigger in the repository Actions policy, or both workflows move off `pull_request_target`. Decision pending.
**Update 2026-12-23:** `validate-prompts.yml` moved off `pull_request_target`: it starts manually with a PR number. `repo-triage.yml` too: it starts manually with an issue or PR number, so `/rosetta` comment commands no longer start it.

## TODO: harness — hook references still out of sync with `docs/hooks`

**What:** `instructions/r3/core/skills/harness/references/hooks/windsurf.md` and `devin-cli.md` differ from `docs/hooks/`. Claude Code, Codex, Copilot, Cursor and Antigravity were synced 2026-12-21 (dde43f82).
**Also:** a test that diffs `docs/hooks/<ide>.md` against the harness copy after normalizing the deliberate adaptations (`references/hooks/` paths, neutral "the plugin"/"the adapter" wording, GitHub links), so drift fails CI.

## TODO: docs/hooks — Copilot `subagentStart` registration contradicts itself

**What:** `docs/hooks/copilot.md:13` says the marketplace plugin registers camelCase `sessionStart` "only"; `:258` says it registers `subagentStart`. Fix the source, then the harness copy.

## TODO: docs — singular OpenCode folders

**What:** `.opencode/agent/*.md` (singular) in `USAGE_GUIDE.md:463`, `docs/web/docs/usage-guide.md:495`, `docs/web/user-guide/configure.md:86`, `llms-full.txt:329`. V2 still discovers singular folders (legacy, not broken); the shipped plugin uses plural `agents/`, `skills/`.
**Also:** the rest of `harness/references/configure/opencode.md` (opencode.json, permissions, MCP, tools) is V1-era and only flagged; a V2 rewrite needs live checks.

## TODO: hooks — Cursor `preToolUse` context without `permission` not live-verified

**What:** since #519, advise results carry `additional_context` only. On Cursor `preToolUse` that delivery is 📄 (not exercised; `docs/hooks/cursor.md`). Probe with `docs/hooks/tester.js` per `docs/hooks-verify.md` before deterministic hooks ship.

## REVIEW: hooks — dangerous-path rules are case-sensitive on macOS

**What:** Windows paths match case-insensitively since #543; POSIX paths stay case-sensitive. Default APFS is case-insensitive, so `/Users/u/.AWS/credentials` gets no notice. Product decision.

## TODO: requirements — units waiting for re-approval

**What:** Draft after #556, #562 and follow-ups: FR-PROF-0001, FR-SET-0060, FR-CLI-0036, DATA-CFG-0003/0006/0007, FR-COPY-0080..0083, FR-COPY-0090/0091, FR-ARCH-0020/0058, FR-HOOK-0010, FR-VAR-0090..0093, FR-STRUCT-0040 (`docs/REQUIREMENTS/plugin-generator/`). NFR-0013 when #532 merges.

## TODO: explainer skill — after #545 follow-up fixes (153fd28d)

**What:** not live-tested: triggering (run the "Triggering round" in `.claude/skills/explainer/evals/tasks.md`), the one-stop video flow, ElevenLabs `voice_settings.speed` (0.7-1.2 per the ElevenLabs guides; the API reference states no bounds). The description (57 words) is still over the ~25-token budget in `docs/schemas/skill.md`; a shorter variant is in the PR thread.

## TODO: open PRs — follow-ups owed (2026-12-21)

- #524 tutorial: author owes a Codex or Cursor live run; re-bump plugins past 3.1.40 before merge.
- #532 generator speed-up: author to end at compile-once (166b388b), rebase on #562, re-bump past 3.5.10.
- #564 LangSmith evals: author to answer on Harbor and cloud sandboxes; asked for real `plugins_exactly_two`, pinned tracing plugins, least-privilege key, narrower `REPLY_REQUEST`, `codexHomeSeed` docs. Overlap with draft #527 not raised yet.
- #545 explainer: follow-up review fixed in 153fd28d; omaiesh to re-review and run the triggering round.

## TODO: models — not verified in the 2026-12-23 upgrade (Claude Opus 5.6 / Sonnet 5.6)

- **Opus 5.6 data retention.** The model needs 30-day data retention. A zero-data-retention organization without Anthropic's authorization gets a 400 from the agents that pin `claude-opus-5-6`.
- **Live calls.** No live request was made to 5.6: not the `rosettify-prompts` judge, not the curiocity e2e run, not the e2e workflow. Curiocity model SDK, read from the installed `@ai-sdk/anthropic` 4.0.7 `getModelCapabilities`: `claude-sonnet-5-6` matches `claude-sonnet-5` and gets native structured output; `claude-opus-5-6` matches nothing and gets the default without it, the same risk the note above records for `claude-opus-5-5`.
- **Sonnet 5.6 and Claude Code auto permission mode.** The curiocity cost policy says Sonnet at low effort supports auto mode. That was not observed on 5.6.
- **Effort default.** Sonnet 5.6 defaults to `medium` effort (5.5: `high`). Runs that name no effort now run lower.

## TODO: instructions — fold the authoring skills into `harness`

Maintainer decision (2026-12-24): one home for building and improving an AI harness. In this order:

1. **Check, then remove `coding-agents-hooks-authoring`.** Its reusable points are in the hooks part of `harness` already; the rest is only about how Rosetta builds its own hooks. Before removal, keep for contributors (for example in "Hooks Runtime" of `docs/ARCHITECTURE.md`): adapters read `ide-rows/<ide>.ts`, registration also needs `TARGET_HOOK_MODULES`, and tests in the shipped posture do not notice an unregistered hook. Check who still refers to it (catalogs, counts, docs). `docs/ARCHITECTURE.md` still says to add new hooks to a `HOOK_SOURCES` array; they are discovered automatically.
2. **Check, migrate, remove the prompt authoring skill** (`coding-agents-prompt-authoring`) together with its workflow (`coding-agents-prompting-flow`). Its editing rules overlap with `.claude/skills/optimize-harness/SKILL.md` ("Editing rules", "Test-Clean"): keep one home.
3. **Check, migrate, remove `optimize-harness`** as a separate maintainer skill: it becomes part of `harness`, with its own assets (methods); the trial tool moves to `rosettify trial` (see "TODO: rosettify — migrate `trial.py`"). It is used in a different situation than the rest of `harness`, so own assets are right; runs must show that they are read.

## TODO: rosettify — migrate `trial.py` into a separate command `trial`

Maintainer decision (2026-12-29). Problem: too many scripts and things to maintain. Regular users will use the `harness` skill later too.

**What:** move `.claude/skills/optimize-harness/scripts/` (`trial.py`, `triallib/`, `claude-tty`, `test_trial.py`) into `src/rosettify` as the command `rosettify trial`, then delete the scripts, their step in `src/run-tests.sh`, and update the skill text that names `trial.py`.

**Settle in the requirements first** (`docs/REQUIREMENTS/rosettify/`, spec before code):

- **Windows.** NFR-PORT-0001 asks for macOS, Linux and Windows without platform-specific code. The scripts use `fcntl`, `ps`, `/proc`, Unix signals and tmux (`claude-tty` only). Not tried on Linux yet.
- **Long runs.** `ARCH.md` asks for one result per call and no direct I/O in run delegates. `work --detach` and `wait` run for hours and print a line per finished job.
- **Network.** NFR-SEC-0001 forbids network calls of rosettify. `trial` starts agent CLIs and `npx`, which use the network: decide whether that is allowed.
- **MCP.** Decide whether `trial` is CLI only (`mcp` flag of the registry).
- **Prices.** `transcript` reports tokens only; `trial` computes dollars from prices in its settings. Keep that boundary.
- **Users.** `variant build` needs the Rosetta instructions repository and the plugin generator. Decide what a regular user tests instead (`variant add` freezes a ready plugin folder).

Related: FR-TRNS-0201 in `FUTURE.md` (median and spread per group of sessions; Draft, not approved) overlaps with `trial.py table`.

## TODO: docs — remove `docs/schemas/`

Obsolete. Until it is gone: where a schema and a skill disagree, the skill is right (example: the `Rosetta CRITICAL MUST skill` prefix in descriptions). Check first who still reads the schemas.
