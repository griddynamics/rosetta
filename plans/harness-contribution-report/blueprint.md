# Blueprint — harness contribution report (issue #547)

Status: Draft (blueprint step of `coding-agents-prompting-flow`). Input: `prompt-brief.md` (APPROVED, OQ1-OQ10 + user clarifications 1-2), `open-questions.md`, `discovery-notes.md`. Paths relative to repo root. `I/` = `instructions/r3/core/`. `[INF]` = inference.

## Summary

- One new skill `contribution-report` (single `SKILL.md`, no assets) owns everything: trigger rule, disable check, ledger, findings mini-schema demand, judgment rules, render contract. SRP, one source (C4, C5).
- One bootstrap edit: add `` `contribution-report` `` to the orchestrator engagement line `I/rules/bootstrap-alwayson.md:59` (+~5 tokens). This line is "Orchestrator/top-agent (not subagents)", so subagents never render (C5, S10).
- No edits to `orchestration`, `subagent-directives`, agents, or workflows. The findings mini-schema reaches subagents via the orchestrator's dispatch `Output specs*` because the new skill tells the orchestrator what to put there (pa-rosetta:26). Template field names stay unchanged (C7).
- The workflow keyword edits from OQ3 ("optional") are dropped: the skill reaches every workflow through bootstrap + description, and a todo task anchors the run end. See HITL-1.
- User clarification 1: the agent engages the skill itself, and it is `user-invocable: false`. Clarification 2: prep skills alone do not trigger it, and the report is a polished console rendering (see Contracts §C).
- Clarification 3: recording starts at the first Rosetta skill/workflow call in the session (prep excluded). It covers every Rosetta-driven action from then on: workflow phases, skills, subagent dispatches/returns, reviews/validations, HITL gates, findings, and changed-result. Individual tool calls are not recorded (user confirmed: "yes, Rosetta-driven steps only, not every tool call"). Prep-skills-excluded trigger also confirmed. The report keeps the issue table (AC1-AC5) as its core and adds a "What Rosetta did" activity section.
- Maintainer + docs set per OQ10 and C8/C9: README, definitions, counts in 6 files, root README + web mirror, llms-full, IMPLEMENTATION, 5 user docs + mirrors, version bump, plugin regeneration.

## File set

| # | Path | Op | Purpose | Serves |
|---|---|---|---|---|
| 1 | `I/skills/contribution-report/SKILL.md` | create | Runtime behavior: trigger, disable check, ledger, Output specs demand, judgment, render | R1-R8, C3, C4, C11, C12, OQ1-OQ9, S1-S6, S8 |
| 2 | `I/skills/contribution-report/README.md` | create | Maintainer doc per `pa-schemas.md:50-59` | C8 |
| 3 | `I/rules/bootstrap-alwayson.md` | modify `:59` | Engagement: orchestrator-only, every session | OQ2, OQ3, C5, S8, S10 |
| 4 | `I/skills/orchestration/README.md` | modify `## Invariants` + `## Editing guide` referrers | Record inbound keyword coupling: `contribution-report` keys off the `Output specs` field name | C7, C8 |
| 5 | `docs/definitions/skills.md` | modify (append `- contribution-report`) | Canonical name (approved in brief OQ3) | C2 |
| 6 | `docs/ARCHITECTURE.md` | modify `:210-211`, `:317` | Counts 43→44 (sites C1-core, C1-total, C2 in `docs/definitions/live_counts.json`) | C9, S9 |
| 7 | `docs/web/docs/architecture.md` | modify `:186-187`, `:284` | Counts mirror (C1-web-*, C3) | C9, S9 |
| 8 | `docs/CODEMAP.md` | modify `:106` (+ folder list below it), `:150` | Counts (CODEMAP-1) + folder list | C9, S9 |
| 9 | `docs/web/roadmap.md` | modify `:40` | Count site C8 | C9, S9 |
| 10 | `llms-full.txt` | modify `:134`, `:248` + "Keep the session on track" line | Counts (C10-core, C11) + skill one-liner | C9, S9 |
| 11 | `README.md` | modify `## Skills` → `**Keep the session on track**` (`:94`) | User-facing one-liner + README link | C9, OQ10 |
| 12 | `docs/web/docs/introduction.md` | modify `:80` block | Web mirror of README `## Skills` | OQ10, S7 |
| 13 | `FAQ.md` | modify `## Behavior & Modes` (`:92`), new Q after the HITL opt-out Q | "On by default, what it shows, how to turn off" | R6, OQ10, S7 |
| 14 | `docs/web/docs/faq.md` | modify `:98` section | Mirror of 13 | S7 |
| 15 | `USAGE_GUIDE.md` | modify `### Always Active` (`:430`) — one bullet | On by default + disable line | R6, OQ10, S7 |
| 16 | `docs/web/docs/usage-guide.md` | modify `:462` | Mirror of 15 | S7 |
| 17 | `OVERVIEW.md` | modify `## Session Lifecycle` (`:76`) diagram | Add `Report` step before `Evolve` | OQ10 |
| 18 | `docs/web/docs/overview.md` | modify `:84-99` | Mirror of 17 | S7 |
| 19 | `user-guide/05-tips-and-troubleshooting.md` | modify `## Common questions` (`:56`) | Q: turn off the contribution report | R6, OQ10 |
| 20 | `user-guide/workflow-map.md` | modify note under §2 diagram (`:84`) | One sentence: report shown before you approve the result | OQ9, OQ10 |
| 21 | `docs/web/user-guide/{tips,workflow-map}.md` | regenerate via `scripts/sync_user_guide_web.py` (never hand-edit) | Mirrors of 19-20 | S7 |
| 22 | `agents/IMPLEMENTATION.md` | modify `### Instructions and Skills` (`:141`) — one bullet | Implementation state | AGENTS.md convention |
| 23 | plugins version files | `scripts/bump_versions.sh` (plugins patch) | `docs/ARCHITECTURE.md:141` | A4, C1 |
| 24 | `plugins/**` | regenerate only: `venv/bin/python scripts/pre_commit.py` | Never hand-edit | C1, S9 |

Not touched (with reason):
- `I/skills/orchestration/SKILL.md`, `I/skills/subagent-directives/*`: the mini-schema lives in the new skill. Field names stay unchanged, so C7 holds.
- Workflows (17 + 2 lightweight duplicates), agents (+ `~profile-lightweight-only~overwrite~` twins): no edit. So no lightweight twin is touched (C6 holds).
- `CHANGELOG.md`: written weekly from git by `.claude/skills/update-change-log/SKILL.md:9-10` ("Update CHANGELOG.md based on last week changes ... in git in the main branch") [INF: not a per-PR edit].
- `docs/CONTEXT.md`, `CONFIGURATION.md`: OQ10 B does not list them. The setting is a line in `AGENTS.md`/`CLAUDE.md`, not a workspace config key.
- `docs/web/docs/<flow>.md` (16 pages): OQ10 C was not chosen.

## Per-file structure

### 1. `I/skills/contribution-report/SKILL.md` (target ≤ ~70 lines; schema `docs/schemas/skill.md`)

Frontmatter: follow sibling form `I/skills/orchestration/SKILL.md:1-6` / `I/skills/subagent-directives/SKILL.md:1-7`:
- `name: contribution-report` (= folder; `docs/schemas/skill.md:3`)
- `description:` exact wording in §Proposed wording
- `license: Apache-2.0`
- `user-invocable: false`. Justification: `docs/schemas/skill.md:19-20` "false = hidden from the / menu (background knowledge users shouldn't call directly)". User clarification 1: "I don't wanna to call in directly". `disable-model-invocation` stays at its default `false` (omitted, per `:16-18`), so the model engages it automatically. Same pattern as `orchestration` and `subagent-directives`.
- `baseSchema: docs/schemas/skill.md`

Body root `<contribution_report>`; sections:

- `<when_to_use_skill>` (2-3 lines)
  - Actor: orchestrator/top-agent only. A subagent never runs this skill. It returns findings per `Output specs` and nothing more.
  - Trigger rule (reconciles OQ2 C + clarification 2), see Contracts §0.
  - Problem → proof line: the user sees each step's findings and cost, rendered from records written when each step returns.
- `<core_concepts>`
  - `harness step` definition (Contracts §0).
  - Ledger = the only source for the report (AC5). Never rebuild a row from memory.
  - The judgment column is an estimate, never a measurement (OQ5).
  - The report is part of the final delivery message. It is not a HITL gate and never replaces existing final reports (OQ9, A5).
- `<process>` (ACTION/GATE lines only)
  1. Disable GATE (Contracts §D) → disabled: stop. No ledger, no Output specs demand, no report.
  2. First Rosetta call (first harness step, §0): create the ledger (Contracts §A) with `run-start` from the system clock. Add a todo task `contribution report` as the last open task, carrying the ledger path. This keeps the run end anchored through compaction.
  3. From then on, log every Rosetta-driven action as one activity line (§A `activity`): phase entered/completed, skill engaged, subagent dispatched/returned, review/validation run, HITL gate + user decision. Do not log individual tool calls.
  4. Every dispatch: append the findings mini-schema (Contracts §B) to `Output specs*`.
  5. Step returns: append its step record at once. Copy the findings verbatim and short, with evidence links. Each re-run is a new record.
  6. After you integrate a step's output: fill `changed` + `judgment` + `reason` per finding (§C rules).
  7. End of work, after the run's final output: write `run-end`, resolve every `pending`, render ONLY from the ledger (§C), and place the report before the final acceptance gate / "done".
  8. Compaction or resume: re-read the ledger from the todo task path. Never re-create it.
- `<validation_checklist>` (proof-oriented)
  - Each row maps to one ledger record. Each executed step, including each re-run, has ≥1 row. 0-findings steps are present.
  - Every value is in its closed set. A reason is present wherever the rules require one.
  - Metrics come from ledger timestamps and counts. Unavailable values say `not available`.
  - The net-value sentence counts match the table.
- `<pitfalls>`
  - Summarizing from memory after compaction.
  - Dropping 0-findings or re-run rows.
  - Presenting an estimate as a measurement. Estimating tokens.
  - Merging into or rewriting an existing final report. Emitting two copies.
  - Copying secrets or PII from findings into the report.
  - Counting prep skills as work.
- `<templates>`: ledger record + report layout inline (short, defined ONCE here).

Boundaries: names no other skill's files. Keywords used: `Output specs` (dispatch field; exact-name, read-only coupling) and `FEATURE TEMP folder` (pa-rosetta:52). Workflows are not named; the skill speaks of "workflow phase" generically. Aliases are from the closed set only.

### 2. `I/skills/contribution-report/README.md` (≤ ~80 lines; `pa-schemas.md:50-59`, plugin-relative paths `:59`)

- `# contribution-report` + essence line.
- `## Why it exists`: the orchestrator compresses findings into a verdict, so the user cannot see per-step value or cost (issue #547).
- `## When to engage`: bootstrap orchestrator line (`rules/bootstrap-alwayson.md`), description trigger, trigger rule, not for subagents, `user-invocable: false`.
- `## How it works`: process map. Ledger in FEATURE TEMP. Output specs demand. Render at run end.
- `## Mental hooks & unexpected rules`: "never rebuild from memory"; 0-findings rows; estimate label; a re-run is its own row; disable line.
- `## Invariants — do not change`: frontmatter name + `docs/definitions/skills.md` entry; description; disable line text `Rosetta contribution report: off` (documented in FAQ, USAGE_GUIDE, tips, README); closed value sets and the approved column label (OQ5/OQ6); `Output specs` field-name coupling with `skills/orchestration/SKILL.md` template; findings key `findings:` and `0 findings`; ledger filename.
- `## Editing guide`: safe vs handle-with-care; referrers: `rules/bootstrap-alwayson.md`, `skills/orchestration/README.md` (informational), user docs listed above.
- Rationale lives here, never in SKILL.md (C8).

### 3. `I/rules/bootstrap-alwayson.md:59`

Add the skill name to the existing orchestrator engagement line only. No new line, no behavior text (C5). The double space before `WHEN NEEDED` is normalized (typo fix, meaning unchanged). Exact before/after: §Proposed wording.

### 4. `I/skills/orchestration/README.md`

- `## Invariants`, template field-names bullet: append "`contribution-report` also keys off `Output specs` (adds a findings mini-schema at dispatch time)".
- `## Editing guide` "Known referrers": add `skills/contribution-report/SKILL.md`.
- No SKILL.md change.

### 5-12. Registry + counts + skill lists

- `docs/definitions/skills.md`: append `- contribution-report` after `- checklist` (`:55`).
- Counts 43→44 at every `live_counts.json` site holding `{skills}` / `{set:core:skills}`: `docs/ARCHITECTURE.md:210,211,317`; `docs/web/docs/architecture.md:186,187,284`; `docs/CODEMAP.md:106,150` (+ insert `contribution-report/` in the alphabetical folder list under `:106`); `docs/web/roadmap.md:40`; `llms-full.txt:134,248`. `scripts/verify/ac_counts.py` checks these; it does not rewrite them.
- `README.md` `**Keep the session on track**` (`:94`): item 4. Purpose-first one-liner: what the user sees at the end of a run, plus the disable line. Same sentence in `docs/web/docs/introduction.md:80` block (GitHub blob link form), and in `llms-full.txt` "Keep the session on track:" line (compressed form).

### 13-21. User docs (C10: facts + target state; "the agent" is the actor)

- FAQ new Q "What is the contribution report, and how do I turn it off?" Answer: on by default; shown at the end of any run where a Rosetta workflow, subagent, or task skill did work; one row per step incl. 0-findings; the estimate column; disable by adding the exact line to `AGENTS.md` or `CLAUDE.md`; delete the line to turn it back on.
- USAGE_GUIDE `### Always Active`: bullet **Contribution report** (same facts, ≤ 2 sentences, disable line).
- OVERVIEW `## Session Lifecycle`: insert `6. Report  Contribution report: what each step found and whether it changed the result`; renumber `Evolve` → 7.
- tips `## Common questions`: Q "How do I turn off the contribution report?" → the line.
- workflow-map §2 note (`:84`): append one sentence: before you approve the result, the agent shows a contribution report.
- Mirrors: `docs/web/docs/{faq,usage-guide,overview}.md` by hand (`sync-web-site`); `docs/web/user-guide/*` by `scripts/sync_user_guide_web.py` (its header: "Rerunnable: wipes and regenerates the output tree").

### 22-24. Maintainer + release

- `agents/IMPLEMENTATION.md:141`: one bullet. `contribution-report` skill: orchestrator-only, ledger in FEATURE TEMP, engaged via the bootstrap orchestrator line, disable line.
- `scripts/bump_versions.sh` patch (plugins) → `venv/bin/python scripts/pre_commit.py` (regenerates `plugins/`, runs verify structure/crossrefs/counts/links, `scripts/pre_commit.py:110-114`).

## Contracts

### §0 Trigger rule (OQ2 C + user clarification 2, one rule)

A run gets a report iff the run executed ≥1 **harness step** and the report is not disabled. A harness step is one of:
1. a Rosetta workflow phase executed (entered via `/<workflow>`, `/rosetta` routing, or `USE FLOW`). A router passes through: only the target flow's phases count;
2. a dispatched subagent run;
3. work done under a **task skill** = any Rosetta skill except the session-setup set `load-project-context`, `hitl` and the coordination set `orchestration`, `subagent-directives`, `contribution-report`. Coordination skills produce no work of their own; their dispatches count under 2.

Recording scope (clarification 3): from the first harness step to the end of work, the ledger records every Rosetta-driven action (activity lines) plus a step record for each harness step. Before the first harness step nothing is recorded, and prep (`load-project-context`, `hitl` loading) is never recorded. HITL gates are activity lines (gate + user decision), not table rows.
No harness step → no ledger, no report (plain chat, help answered from context, prep only). One user request = one run = one ledger section. A nested flow (e.g. a flow that loads another flow) shares the run. A new request after final delivery appends a new run section to the ledger.
Guardrail skills (`sensitive-data`, `dangerous-actions`, `risk-assessment`, `deviation`, `self-learning`, `self-organization`): count as a step only when they changed an action (blocked, masked, stopped, escalated). See HITL-2.

### §A Ledger (OQ4 A, OQ7 B)

- Path: `agents/TEMP/<FEATURE>/contribution-ledger.md` (FEATURE TEMP folder, pa-rosetta:52; SCM-excluded, `I/skills/load-project-context/SKILL.md:38`). No FEATURE (plain request): derive a short kebab-case task slug as FEATURE.
- Created lazily at the first harness step. Append-only, except filling `pending` fields.
- Timestamps: system clock, UTC ISO-8601, via shell. Never estimate or reuse earlier values.
- Schema:
```
# Contribution ledger — <FEATURE>
## Run <n> · request: <≤12 words>
run-start: <UTC ts>
- activity <UTC ts>: <phase entered|phase done|skill <name>|subagent <role> dispatched|subagent <role> returned|review|validation|HITL gate <topic> → <user decision>> [· <≤10 words>]
### <step name>[ (re-run <k>)] · <agent: subagent role | orchestrator> · <kind: phase|subagent|skill> · returned: <UTC ts>
source: <subagent output file path | return message | artifact/command path>
- F<i>: <finding, verbatim, ≤ ~15 words> · evidence: <link> · changed: <Yes|No|pending> · judgment: <Yes|Probably not|Maybe|pending> · reason: <≤ ~12 words | ->
- 0 findings
run-end: <UTC ts>
```
- Write points: activity line when the action happens (process 3). Step record at step return (process 5). `changed`/`judgment`/`reason` after integration (process 6). `run-end` at render (process 7). Activity and step lines interleave in time order.
- Compaction resilience: the ledger file + the todo task `contribution report` (path in the task text) + the always-loaded bootstrap line. On resume: re-read, never recreate (bootstrap `:39` "Tasks = execution ledger, survives dropped steps & compaction").

### §B Findings mini-schema (demanded in dispatch `Output specs*`)

Text the orchestrator appends to each dispatch `Output specs*`:
`findings: one line each "<finding> · <evidence link>"; none → "0 findings"`.
- Finding = defect, risk, gap, contradiction, or decision-relevant discovery the step surfaced. Delivered work itself is not a finding.
- Placement decision: the new skill instructs the orchestrator; `orchestration`'s template line `:107` stays unchanged. Justification:
  - (a) SMALL runs may skip `orchestration` (`I/workflows/coding-flow.md:23,35`; `I/skills/orchestration/SKILL.md:26`), so a template edit would miss them. The new skill is engaged by bootstrap in every orchestrator session.
  - (b) Disabled → no demand, so there is zero overhead (SRP).
  - (c) Template field NAMES stay unchanged; `subagent-directives` "Return EXACTLY per Output specs" (`I/skills/subagent-directives/SKILL.md:19`) delivers it without edits (C7).
  - (d) Subagents learn it only through the dispatch prompt (pa-rosetta:26).

### §C Report output (R1-R8, OQ5-OQ9, clarification 2 "beautiful report in console")

Rendering rules: GitHub-flavored markdown only. It renders in CLI agents and IDE chat panes. No ANSI escape codes (shown raw in IDE chat panes and logs). No HTML. No emoji (double-width glyphs break column alignment in monospace terminals [INF]). Cells ≤ ~15 words. Closed-set words stay verbatim. TLDR first. ≤ ~2 pages; never drop rows to fit (`I/skills/hitl/SKILL.md:51` "NEVER shrink the result itself"); the ledger path holds full text.

Layout:
```
## Rosetta contribution report

**TLDR:** <net-value sentence>

Used: workflow <name|none> · subagents <roles ×n> · skills <task skills>
Agents: <subagent runs> · Steps: <ledger records> · Wall-clock: <run-end − run-start> · Tokens: <host value | not available>

| # | Step (agent) | What it found | Changed the code/result? | Caught without harness? (estimate) |
|---|---|---|---|---|
| 1 | review_code (reviewer) | ★ <finding> ([evidence](link)) | **Yes** | Probably not — <reason> |
| 2 | review_plan (reviewer) | 0 findings | No | n/a |
| 3 | review_code re-run 1 (reviewer) | 0 findings | No | n/a |

★ = changed the result and likely missed without the harness. Column 5 = "Would the same agent with a plan, without the harness, likely have caught it?" — an estimate, not a measurement.

### What Rosetta did
1. <hh:mm> coding-flow: discovery → specs → plan
2. <hh:mm> HITL: plan approved by you
3. <hh:mm> engineer subagent: implementation (3 files)
4. <hh:mm> reviewer subagent: review_code → 1 finding (row 1)
...
Ledger: `agents/TEMP/<FEATURE>/contribution-ledger.md`
```
- The activity section is a compact chronological list from the ledger's activity lines. Consecutive same-kind lines collapse into one line (e.g. phases in a row). It links to table rows by `#` and never repeats finding text. The issue table stays first (AC1-AC5 core), and the activity section follows it.
Value rules:
- Changed ∈ {Yes, No}. `pending` is resolved against the final result before rendering. A 0-findings row is `No`.
- Judgment ∈ {Yes, Probably not, Maybe, n/a}. `n/a` only on 0-findings rows. Unsure → `Maybe`. Reason mandatory for `Probably not` and `Maybe`; for `Yes` only when not obvious (AC3). Never state the judgment as measured.
- Net-value sentence: one sentence derived only from table counts. Example: "<k> finding(s) changed the result and likely would have been missed without the harness (<areas>); <m> would likely have been caught anyway; <z> steps found nothing." If k = 0, say so plainly.
- Metrics: Agents = subagent runs incl. re-runs. Steps = ledger records. Wall-clock is measured from the first harness step to the report, labeled as such. Tokens only when the host exposes them to the agent, else `not available`; never estimated (OQ7, bootstrap `:37`).
- Placement: after the run's existing final output, in the same final message, before the final acceptance gate / "done". Existing reports stay unchanged (OQ9).

### §D Disable check (OQ1 A, R6)

- Exact line (documented): `Rosetta contribution report: off`
- Detection, agent-agnostic: (1) the line is in host-loaded project instructions already in context (CLAUDE/AGENTS/GEMINI.md, named in bootstrap `:16`); (2) else, if repo-root `AGENTS.md` / `CLAUDE.md` exist and are not in context, search them once for the line. Match is case-insensitive and whole-line. Present → disabled for the session.
- Re-enable: delete the line. No `on` value is needed (absent = on).
- Priority: the check lives in the skill, not in bootstrap. Bootstrap only lists the name under "WHEN NEEDED", so an `AGENTS.md`/`CLAUDE.md` line (which ranks below bootstrap, `:16`) is not overridden. An explicit user request to skip the report in chat already outranks bootstrap (`:16`); no extra mechanism is added.

## Proposed exact wording

Skill description (purpose first, generic form `docs/schemas/skill.md:4`; ≈27 tokens [INF: tokenizer-dependent]):
```
To end Rosetta runs with a contribution report of steps' findings, impact, cost. MUST activate at first workflow phase, subagent, or task skill.
```
Fallback if the budget must be ≤ ~20 tokens:
```
To end Rosetta runs with a contribution report. MUST activate at first workflow phase, subagent, or task skill.
```

Bootstrap `I/rules/bootstrap-alwayson.md:59`:
- Before: ``Orchestrator/top-agent (not subagents): USE SKILL `hitl`, `orchestration` (unless trivial), `questioning`, `risk-assessment`, `load-project-context`  WHEN NEEDED.``
- After: ``Orchestrator/top-agent (not subagents): USE SKILL `hitl`, `orchestration` (unless trivial), `questioning`, `risk-assessment`, `load-project-context`, `contribution-report` WHEN NEEDED.``
- Delta: `` , `contribution-report` `` ≈ +5 tokens, minus 1 duplicate space ≈ +5 net. Within ≤ ~10 (S10).

## Traceability

| Item | Element |
|---|---|
| OQ1 A / R6 / S6 | §D; SKILL process 1; docs 13-21 |
| OQ2 C + clarification 2 | §0 trigger rule; description; bootstrap line |
| OQ3 C | files 1-3; workflow keyword dropped (HITL-1) |
| OQ4 A / R5 / S4 | §A ledger; §B mini-schema; process 2-5, 8; checklist "row maps to record" |
| OQ5 A / R3 / S3 | §C value rules; pitfalls "estimate as measurement" |
| OQ6 B | §C footnote carries the label verbatim; short header (HITL-3) |
| OQ7 B / R8 / S5 | §A timestamps; §C metrics |
| OQ8 B+C / R4 | §C one row per finding, 0-findings rows, re-run rows, TLDR, ≤ ~2 pages |
| OQ9 A / R1 / S1 | §C placement; process 7; todo task anchor |
| OQ10 B / S7 | files 11-21 |
| Clarification 1 | `user-invocable: false`, model invocation default; bootstrap auto-engagement |
| Clarification 2 ("beautiful report in console") | §C rendering rules + layout (header, TLDR, Used/metrics lines, aligned table, ★ marker, legend) |
| Clarification 3 (record all Rosetta actions; show what Rosetta did at end) | §0 recording scope; §A activity lines; process 2-3, 7; §C "What Rosetta did" section; granularity = Rosetta-driven steps only (user-confirmed) |
| R2 / S2 | Step (agent) column; Changed column per finding |
| R7 / S5 | net-value sentence rule |
| C1 / S9 | files 23-24 |
| C2 | file 5 (name approved in brief) |
| C3 | closed aliases only; no cross-skill file paths |
| C4 | skill names no workflow or skill internals; keyword `Output specs` only |
| C5 / S10 | +5 tokens, no behavior text in bootstrap |
| C6 | no workflow or agent edits → no twins |
| C7 | template field names unchanged; file 4 records the coupling |
| C8 | files 2, 4 |
| C9 | files 5-12 |
| C10 | docs wording rules in 13-21 |
| C11 | SKILL.md: directive lines, no change notes |
| C12 | §C/§D host-neutral; label OQ6 B |
| S8 | §0 item 2 (SMALL `must-be-subagent` reviewer) + item 3 (plain request with task skill) |

## Risks + mitigations

- Description triggering is not deterministic at the first step → the run starts with no ledger. Mitigation: bootstrap line (always loaded, `compact="NEVER"` `:11`) + "MUST activate" wording. If the ledger starts late, the report states the wall-clock basis (first recorded step) [INF].
- Self-assessment bias in the judgment column → estimate label, `Maybe` default, mandatory reasons, net-value counts derived from the table (OQ5 A; no fresh-eye judge by decision).
- Noise on small runs (each SMALL coding phase is a step) → short cells, TLDR first. Accepted by OQ2 C / OQ8.
- Skill body loaded in sessions that turn out trivial → body ≤ ~70 lines, no assets.
- Findings leak sensitive data into the user message → pitfall line. The `sensitive-data` all-agents engagement already applies (bootstrap `:58`).
- Ledger lost on TEMP cleanup → accepted. Persisting the report for aggregation is a "could" and out of scope (YAGNI).
- Two final blocks (existing report + contribution report) → OQ9 A accepted. The report never repeats the existing report's content.
- Host CLI may not render markdown tables → the table stays readable as raw pipes. No ANSI codes.

## HITL items (genuine only)

1. Workflow keyword (OQ3 "optional"): recommended to drop all workflow edits (bootstrap + description + todo-task anchor reach every flow; 0 extra files, no drift across 17 + 2 duplicates). Alternative: add one line "Then contribution report." to the final phase of `coding-flow`, `coding-light-flow`, `coding-flow~profile-lightweight-only~overwrite~`, `coding-agents-prompting-flow`, `security-flow`, `init-workspace-flow` (6 files). This adds a deterministic cue but needs parallel edits. The literal request said "step to Rosetta workflows"; confirm that zero workflow edits meets it.
2. Guardrail and recovery skills in the trigger: recommended to count them only when they changed an action (blocked, masked, stopped). Alternatives: never count them; always count them. Clarification 2 excluded only `load-project-context` and `hitl`.
3. Column header: recommended short header "Caught without harness? (estimate)" + the approved OQ6 label verbatim in the legend line under the table, so the table fits console width. Alternative: the full OQ6 label as the header.

## Approved HITL decisions (user, after blueprint)

- Workflow edits: "No workflow edits (Recommended)" — no workflow/phase file changes.
- Guardrail skills: "Only if they changed something (Recommended)" — listed only when they blocked or changed an action.
- Report header / structure — user verbatim: "Rosetta report as a header, then what Rosetta harses did (what the input from rosetta for this session)".
  - Applied: report title `## Rosetta report` (replaces `## Rosetta contribution report`); the first section under the title states what the Rosetta harness did in this session (Rosetta's input to the session), before the findings table.
  - [INF, not answered] Findings-table column header: keep short header "Caught without harness? (estimate)" + approved full label verbatim in the legend line.
- TLDR placement — user verbatim answer: "Top, under title" → the TLDR net-value sentence goes directly under `## Rosetta report`, before `### What Rosetta did this session`.

## Approved rework (user "Yes, rework it", after hardening) — overrides earlier text

Driver: user clarification 4 (prompt-brief.md) — the report shows Rosetta's VALUE with evidence, not an activity log; an agent asked "give me Rosetta's impact" must not answer "Rosetta did nothing".

- V1 New block `### What Rosetta contributed` directly under TLDR. Categories, each item from ledger with evidence link, empty categories omitted:
  1. Found and fixed — findings with changed = Yes.
  2. Prevented — guardrail blocked/changed an action; HITL gate where the user changed direction.
  3. Decisions shaped — Rosetta-required questions/design alternatives that changed a decision.
  4. Artifacts that otherwise would not exist — specs, plan, tests, docs updates, attributed to the workflow phase/skill that required them.
  5. Context and rules applied — project context / memory / patterns, ONLY when they changed a decision or output.
- V2 Attribution rule: each value item names its Rosetta source (workflow phase / skill / subagent / guardrail / HITL gate) and evidence; the agent does not claim Rosetta-required work as its own initiative.
- V3 Honesty kept: every value item has evidence; no inflation; the "Caught without harness? (estimate)" column stays; nothing invented.
- V4 Mid-session ask: when the user asks about Rosetta's impact/value/what Rosetta did, render the report from the ledger (session so far), never from memory.
- V5 Ledger must capture value events: add event kinds for prevented actions, decisions shaped, artifacts required, context applied (with evidence).
- Layout: `## Rosetta report` → TLDR → What Rosetta contributed → What Rosetta did this session (short) → Findings (metrics + table + legend) → Ledger path.
- Decision D1 scope (recommended, accepted): report covers the whole session so far; earlier requests collapse to one summary line each.
- Decision D2 (recommended, accepted): keep chat turn-off as an extra switch alongside the AGENTS.md/CLAUDE.md line.
- Decision D3 (recommended, accepted): `questioning` stays excluded as a trigger.
- User "Accept both" (after rework): ≤ ~5 items per contributed category with `+<n> more in ledger` — accepted; session wall-clock = sum of run durations, idle time between runs excluded — accepted and applied (SKILL.md metrics rule + template).

## Approved after simulation (user "Accept, fix all")

- I1: "Found and acted on" lists only findings with Changed Yes AND Judgment ≠ Yes; Judgment-Yes findings stay in the table; TLDR states "<n> likely caught anyway".
- I19: wall-clock = agent time: sum of run durations minus HITL waits (gate asked → user answered), labelled "agent time".
- I35: category renamed "Found and fixed" → "Found and acted on".
- All other simulation issues (36 total) fixed per simulation-notes.md proposed fixes, orchestrator-gated.

## Final approval (user "Approve, continue")

- Final version approved with the 3 recommendations:
  - N6: add `· Session agent time: <duration>` to the metrics line only when the session has >1 run.
  - Keep repo-root `GEMINI.md` as a disable location.
  - Keep `checklist` excluded from triggers.

## Approved after demo run (user "Yes, remove it")

- Tokens removed from the report metrics and template; supersedes OQ7 "tokens only if host exposes". Reason: in the demo run the host exposed subagent token counts only, never the orchestrator's, so the field always read `not available`; a subagent-only count would understate cost. Issue R8 asks for tokens "(if available)".
