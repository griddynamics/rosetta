# SubagentStart bootstrap payload: execution plan (HOW)

## Read first
- `plans/subagent-bootstrap-hook/subagent-bootstrap-hook-SPECS.md`: contracts (WHAT). This plan does not restate them.
- `plans/subagent-bootstrap-hook/architecture-notes.md` (design, rejected options). User decisions of 2026-12-07 supersede it where they differ: decision 10 (keep `once`, no `buildClaudeSubagentEntry`), decision 12 (single PR), decision 11 (stale lock claims fixed).
- Decision numbers 1–13 below refer to `agents/TEMP/subagent-bootstrap-hook/coding-flow-state.md` § User decisions.
- `plans/subagent-bootstrap-hook/discovery-notes.md` (file:line map).
- `docs/REQUIREMENTS/plugin-generator/` units FR-HOOK-0010 (new); FR-HOOK-0005, FR-HOOK-0007, FR-VAR-0070, FR-GEN-0010, FR-GEN-0011, FR-ARCH-0055, FR-SET-0070, DATA-CFG-0007 (Draft, 2026-12-07; `CHANGES.md` top entry). "The 9 units" below means these.
- `docs/hooks/subagent-bootstrap.md`, `docs/ARCHITECTURE.md` § Plugins, § Hooks Runtime.

## Governing rules
- Requirements are authoritative; spec before code: `docs/ARCHITECTURE.md` § Plugins ("Requirements-first").
- No identity or event branching: FR-ARCH-0005.
- Strict render; seed every key: FR-GEN-0011, `src/rosettify-plugins/src/generate.ts` comment above `baseTemplateContext`.
- Session-start output byte-identical: architect brief constraint (untraceable to a unit; FR-HOOK-0010 AC2 pins only the event name).
- Local generator, checks run individually, CI publishes on merge: `scripts/pre_commit.py:104-108` (owner rule; decision 12). Do NOT run `pre_commit.py` plugin sync: it uses the published `@latest` and throws on the new placeholder.
- Version bump: `AGENTS.md` (patch, `scripts/bump_versions.sh`).
- Do not touch the user's uncommitted `.claude/skills/optimize-harness/SKILL.md`.

## Records
- Status, evidence and decisions: `agents/TEMP/subagent-bootstrap-hook/coding-flow-state.md` (ledger).
- Regen scratch: `agents/TEMP/subagent-bootstrap-hook/regen-{before,after}/`.
- Probe evidence: `agents/TEMP/subagent-bootstrap-hook/probe/`.

## File ownership
| Owner step | Files |
|---|---|
| S2 | `src/rosettify-plugins/src/**`, the 3 templates (SPECS §3.6), `src/rosettify-plugins/README.md`, mechanical edits to existing tests needed to keep them green |
| S8 | new/extended tests (SPECS §7), `src/rosettify-plugins/tests/hook-schema/validator.ts`, `scripts/verify/ac_hooks_content.py` |
| S3 | `src/rosettify-plugins/package.json`, `src/rosettify-plugins/package-lock.json` (version lines only) |
| S14 | PR #546 body (GitHub); `.claude/skills/optimize-harness/SKILL.md` only with explicit user permission |
| S4, S12b | `plugins/**` (generated; only these steps write it) |
| G1, S10 | `docs/REQUIREMENTS/plugin-generator/**` (G1 write-back: requirements-engineer) |
| S11 | `docs/hooks/*.md`, `docs/ARCHITECTURE.md`, `docs/web/**` |
| S12a | `instructions/r3/core/skills/orchestration/SKILL.md` |

## Steps
| # | Step | Role / model | Requirement ids | Depends on | Parallel with |
|---|---|---|---|---|---|
| G1 | HITL: approve SPECS, PLAN and the 9 Draft units (phase 6); then write `status` Approved, `approved_by`, `changed` into each unit + CHANGES line. Open question at G1: bootstrap-flag gap (SPECS §10 A3) | orchestrator ↔ user; write-back by requirements-engineer | the 9 units | — | — |
| S1 | Baseline regen with the local generator, before any code | executor | ASR-2 | G1 | — |
| S2 | Implement SPECS §3 | engineer / sonnet | the 9 units | S1 | — |
| S3 | Version bump `rosettify-plugins` 3.5.6 → 3.5.7 | executor | untraceable: `AGENTS.md` rule | S2 | S5 |
| S4 | Regen after, parity proof, regen into `plugins/`, individual checks | executor | FR-HOOK-0010 AC1–AC3, AC5; FR-VAR-0070 AC4–AC6 | S2, S3 | — |
| S5 | Code review against SPECS and the 9 units | reviewer | the 9 units | S2 | S3 |
| S6 | Live probe: Claude Code, Codex (both fork modes), Copilot CLI best effort | validator | FR-HOOK-0010 AC1; FR-VAR-0070 AC4, AC5 | S4, S5 | — |
| G2 | HITL: implementation and validation evidence (phase 10) | orchestrator ↔ user | — | S6 | — |
| S8 | Tests T1–T11 (SPECS §7) + validator + verify script | engineer / sonnet | per SPECS §7 | G2 | S11, S12a |
| S9 | Test review | reviewer | per SPECS §7 | S8 | S11, S12a |
| S10 | Requirement implementation status → `Implemented` with `implementationNotes` by symbol; CHANGES line | requirements-engineer | the 9 units | S9 | S11 |
| S11 | Docs + web sync | engineer / sonnet (`documentation`, then `sync-web-site` skill) | FR-VAR-0070 notes (4), (5) | G2 | S8, S9, S10, S12a |
| S12a | Orchestration skill wording (prompt-authoring path) | prompt-engineer | untraceable: decision 2 (instruction content, not a generator requirement) | G2 | S8, S9, S11 |
| S12b | Regen `plugins/` after S12a; diff = orchestration SKILL copies only | executor | — | S12a, S8 | — |
| S13 | Final validation: full tests, types, verify scripts, diff scope | validator | the 9 units | S10, S11, S12b | — |
| S14 | Draft PR #546 body update; publish only after user approves the text. Optimize-harness note only with explicit user permission | orchestrator (drafts) ↔ user | untraceable: PR hygiene (`AGENTS.md` PR rule) | S13 | — |
| G3 | HITL: final coverage approval | orchestrator ↔ user | — | S14 | — |

Unlisted pairs are sequential. The listed parallel pairs share no files (see File ownership). `plugins/**` is written only by S1/S4/S12b and they run alone. S4 and S12b must not overlap.

## Step details

### S1 Baseline regen
```
npm --prefix src/rosettify-plugins start -- --release r3 --deterministic-hooks false --publish rosetta,rosetta-light --source "$PWD" --output "$PWD/agents/TEMP/subagent-bootstrap-hook/regen-before"
```
- Trap: `--output` owns its folder and sweeps undeclared subfolders (`docs/ARCHITECTURE.md` § Plugins). Use the dedicated scratch folder only.
- Done when: exit code recorded, and the folder holds the 14 `rosetta*` plugins.
- Also record `diff -rq regen-before plugins` (baseline drift between the committed tree and the local generator). Drift is reported, not fixed.

### S2 Implement
- Do: SPECS §3.0–§3.7, exactly. Update existing tests only where the change forces it. Rule: every test render context gains `subagent_bootstrap_hooks`. Full list in SPECS §7:
  - `tests/hook-schema/claude-codex.schema.test.ts`
  - `tests/hook-schema/copilot.schema.test.ts`
  - `tests/unit/spec/targets-codex-output.test.ts:110`
  - `tests/unit/spec/targets-antigravity-output.test.ts:106`
  - the 2nd-argument call sites in `copilot.schema.test.ts` and `tests/unit/escaping/json-string.test.ts`
- Traps:
  - Claude subagent entries reuse `buildClaudeBootstrapEntry` (keeps `once`). There is no new builder.
  - Cursor and Antigravity reuse the session string.
  - `SessionStart` stays the first key.
  - The comma after the `SessionStart` block becomes literal, and `{{#if deterministic_hooks}},{{/if}}` moves after the new block.
  - Copilot standalone `hooks/hooks.json.tmpl` is NOT touched (its golden compare is `scripts/verify/ac_hooks_content.py` § golden).
- Done when:
  - `npm --prefix src/rosettify-plugins run typecheck` passes.
  - `npm --prefix src/rosettify-plugins test` passes.
  - `grep -rn "SessionStart\|SubagentStart" src/rosettify-plugins/src` hits only `src/spec/hook-events.ts` (SPECS §3.0 literal bar).

### S3 Version bump
- `scripts/bump_versions.sh` is interactive.
- The plugin manifests are already bumped on this branch (main `3.1.34` → branch `3.1.35`, `.claude-plugin/marketplace.json`), so only `rosettify-plugins` needs a patch bump. It equals main (`3.5.6`).
- Bump `package.json` and `package-lock.json` together (decision by the orchestrator, phase-5 review). The script edits `package.json` only.
- Non-interactive:
  - `sed -i '' 's/"version": "3.5.6"/"version": "3.5.7"/' src/rosettify-plugins/package.json`
  - `sed -i '' '3s/"version": "3.5.6"/"version": "3.5.7"/;9s/"version": "3.5.6"/"version": "3.5.7"/' src/rosettify-plugins/package-lock.json` (lines 3 and 9 only; leaves dependency entries alone)
- If the orchestrator prefers the script, the answer order is choice, plugin group, cli, mcp, ims, chart, rosettify, rosettify-plugins, prompts, curiocity: `printf '1\nn\nn\nn\nn\nn\nn\ny\nn\nn\n' | scripts/bump_versions.sh`. Check the order against the script before use.
- Done when: `git diff --numstat -- src/rosettify-plugins/package.json src/rosettify-plugins/package-lock.json` shows 3 changed lines across the 2 files (1 + 2).

### S4 Parity proof and checks
1. Regen into `regen-after` (S1 command, output folder swapped).
2. `diff -rq regen-before regen-after` lists exactly these 10 files:
   - `rosetta{,-light}-claude/hooks/hooks.json`
   - `rosetta{,-light}-codex/.codex-plugin/hooks.json`
   - `rosetta{,-light}-codex/.codex/hooks.json`
   - `rosetta{,-light}-copilot/hooks.json`
   - `rosetta{,-light}-copilot/.github/plugin/hooks.json`
3. For each of the 10: `cmp <(jq -c '.hooks.SessionStart // .hooks.sessionStart' before) <(jq -c '…' after)` is identical.
4. `jq '.hooks | keys'` shows the subagent key after the session key. `jq -c '.hooks.SubagentStart // .hooks.subagentStart | length'` matches SPECS §5.
5. Regen into `plugins/` (S1 command without `--output`).
   - `git diff --stat -- plugins/` must equal the 10 files, plus any S1 baseline drift.
   - Anything else: STOP and report.
6. Run individually and record the exit codes:
   - `bash scripts/verify/ac_structure.sh`
   - `python3 scripts/verify/ac_crossrefs.py`
   - `python3 scripts/verify/ac_hooks_content.py`
   - `python3 scripts/verify/ac_counts.py`
   - `bash scripts/verify/ac_links.sh`
   - `bash src/validate-types.sh`
   - `bash src/run-tests.sh`
- Done when: all of the above are recorded in the ledger with outputs.

### S6 Live probe (regenerated local plugins from S4)
- Primary marker: the bootstrap-alwayson opening tag `<rosetta:bootstrap_alwayson` (first doc entry). Secondary: `Rosetta Plugin Path:`. The Codex root entry prints only when `.agents/rules/plugin-files-mode.md` is found above `$PWD`.
- Trap: this machine has the marketplace Rosetta plugin installed (plugin cache `rosetta/3.1.29`). Disable or uninstall it for the probe, or the parent holds two SessionStart copies and the counts are wrong.
- Evidence per child: the transcript or rollout lines that hold the marker and the bootstrap-alwayson first heading, the copy count, and the runtime version.
- How earlier probes loaded hooks: `docs/hooks/subagent-bootstrap.md`, `docs/hooks/claude-code.md` § SubagentStart, `docs/hooks/codex.md` § SubagentStart.
- Claude Code (load `plugins/rosetta-claude`):
  - (a) A named subagent, e.g. `rosetta:discoverer`, and `general-purpose` each hold 1 copy.
  - (b) A SECOND subagent in the same session also holds it. This proves `once` has no effect. If it fails: STOP, `deviation` skill, report to the user (decision 10 depends on it).
  - (c) No `Hook returned incorrect event name` in the debug output.
  - (d) Parent session still holds exactly 1 SessionStart copy.
  - (d2) A `fork` subagent (`subagent_type: "fork"`): record the copy count. 1 or 2 are both accepted (decision 9). `docs/hooks/claude-code.md` § SubagentStart says Claude injects the hook context only if the subagent's context does not already hold that copy; this records whether that holds for an inherited session copy.
- Codex (generated `rosetta-codex`, `.codex/hooks.json` + `.agents/`):
  - Default-forked child: 2 copies (history + hook; accepted).
  - `fork_turns=none` child: 1 copy.
  - Parent: 1.
- Copilot CLI: best effort. Record fire / no-fire and the cause if visible. Not a gate (decision 13).
- Done when: the evidence files are in `agents/TEMP/subagent-bootstrap-hook/probe/` and the ledger rows are filled.

### S8 Tests
- Do: SPECS §7 T1–T11 and the validator changes listed there.
- Trap: the T11 mutation is run, its failure output captured, and then reverted. It is not committed.
- Done when:
  - The full `rosettify-plugins` suite passes.
  - Each new test fails under T11 mutation (evidence in ledger).
  - `ac_hooks_content.py` passes on the S4 `plugins/` tree.

### S10 Requirements status
- Flip `implementation` to `Implemented` for the 9 units. `implementationNotes` name artifacts by symbol, never line ranges.
- Units stay `Approved` from G1. Add one CHANGES bullet under the 2026-12-07 entry or a new dated entry.
- Done when: `grep -c 'ToBeModified\|NotStarted'` over the 9 units = 0.

### S11 Docs
- Touch-points:
  - `docs/hooks/subagent-bootstrap.md` § What Rosetta Registers Today: subagent-start column per runtime.
  - `docs/hooks/claude-code.md`, `codex.md`, `copilot.md` § SubagentStart: "Rosetta registers it (matcher `""`; Copilot: camelCase `subagentStart`, no matcher)".
  - `docs/hooks/cursor.md`: "assembled, not registered".
  - `docs/ARCHITECTURE.md`:
    - § Plugins "SessionStart bootstrap only" (pre_commit sentence) → SessionStart + SubagentStart.
    - "Bootstrap payloads are embedded…" sentence names both events.
    - "Copilot session locking" bullet: drop the file-based lock claim (`src/rosettify-plugins/src/plugin-processors/plugin-assemble-copilot-bootstrap.ts` header: no per-entry session lock); the `once` sentence covers both events.
    - § Hooks Runtime "Available hooks…" sentence.
  - `docs/REQUIREMENTS/plugin-generator/STRUCTURES.md` Copilot lock: already fixed in requirements (2026-12-07). Verify only.
  - `src/rosettify-plugins/README.md` (S2 owns it; verify only).
- Then USE SKILL `sync-web-site` (covers `docs/web/docs/architecture.md`, `docs/web/llms-full.txt`).
- Done when: `grep -rn "SessionStart bootstrap only\|file-based lock" docs/ARCHITECTURE.md docs/web/docs docs/web/llms-full.txt` returns nothing stale.

### S12a Orchestration wording
- `instructions/r3/core/skills/orchestration/SKILL.md:109`: "subagents are always auto-given ONLY `bootstrap-alwayson.md` + this prompt" → wording matching decision 2: subagents get the Rosetta bootstrap entries (plugin-files-mode, bootstrap-alwayson, plugin path) + this prompt.
- Via `coding-agents-prompt-authoring` with HITL on the exact text.
- Trap: the claim holds for hook-delivering runtimes (Claude, Codex, Copilot CLI). Wording must not overclaim Cursor or Antigravity.

### S13 Final validation
- Rerun the S4 step-6 checks.
- `git diff --stat main...HEAD` limited to: SPECS §11 files, docs (S11), the S12a instruction, requirements, `plugins/**`.
- Ledger complete.

### S14 PR #546 body and optimize-harness note
- Draft the body edits per `.github/PULL_REQUEST_TEMPLATE.md` (Summary, Type of change, Behavior impact, Validation, Environments tested, Risk and rollback, Checklist):
  - Open decision 2: resolved; name the decisions taken.
  - "What changes" bullets: add the SubagentStart registration (Claude, Codex, Copilot plugin form) and the requirement units.
  - "Hook facts" bullets: Rosetta now registers SubagentStart; add the probe results from S6.
- Outward-facing action: show the exact text to the user and publish (`gh pr edit 546 --body-file …`) ONLY after explicit approval.
- `.claude/skills/optimize-harness/SKILL.md` lines ~68 and ~82 state Rosetta registers no SubagentStart hook. The file holds uncommitted USER changes, so do not edit or stage it without explicit user permission. If permission is given, change only those lines.
- Done when: the user has approved the text and the PR body is updated; the optimize-harness note is either edited with permission or recorded as declined.

## Checklist
- [ ] G1 approval written back into the 9 units (`Approved`, `approved_by`, date) + CHANGES
- [ ] Baseline regen recorded (S1), drift noted
- [ ] SPECS §3 implemented; no event or identity branch (FR-ARCH-0005)
- [ ] `subagent_bootstrap_hooks` seeded in `generate.ts`
- [ ] Session arrays byte-identical (jq `cmp` ×10)
- [ ] `plugins/` diff = expected 10 files (+ declared drift)
- [ ] Copilot standalone, Cursor ×2, Antigravity hooks.json unchanged
- [ ] One NFR-0004 report per oversize document per target
- [ ] Verify scripts, types and tests run individually; exit codes recorded
- [ ] Claude probe: 2 subagents both bootstrapped; no event-name error
- [ ] Codex probe: default fork 2 copies, `fork_turns=none` 1 copy
- [ ] Copilot CLI probe attempted, outcome recorded
- [ ] G2 approval recorded
- [ ] T1–T11 in place; mutation proof captured
- [ ] Requirement `implementation` flipped with symbol-based notes; CHANGES updated
- [ ] Docs touch-points done; stale lock claims removed; web synced
- [ ] Orchestration SKILL.md wording approved and regenerated into `plugins/`
- [ ] `rosettify-plugins` version bumped (patch): package.json + package-lock.json, 3 lines
- [ ] Optimize-harness SKILL.md untouched unless the user gave explicit permission (S14)
- [ ] PR #546 body updated after user approval of the text (S14)
- [ ] G3 final coverage approval recorded
