# contribution-report

Records Rosetta-driven steps and value events in a session ledger file and shows a `## Rosetta report` as evidence of Rosetta's value. The report has a TLDR, what Rosetta contributed, what it did, and then one table row per finding or empty step. Every item comes from the ledger only.

The report appears at the end of a run that used a Rosetta workflow, subagent dispatch, task skill, or guardrail action, and whenever the user asks about Rosetta's impact. The user then sees what Rosetta caused, with source, what changed, and evidence, plus what each step found and what the run cost in agent time.

## Why it exists

Subagent findings reach the user only as the orchestrator's compressed verdict, and the user cannot see the orchestrator-subagent channel. The user sees the cost (agents, waiting time) but not the value of each step.

An agent asked "give me Rosetta's impact" answers that Rosetta did nothing. It credits Rosetta-required work to itself and remembers no per-step outcomes. A plain summary at the end also drops steps that found nothing and states guesses as facts.

This skill forces a ledger written when each event happens, value items with source, change, and evidence, a fixed row per step (including `0 findings` and re-runs), closed value sets, and an estimate label on the counterfactual column.

## When to engage

- Actor: orchestrator/top-agent only. `instructions/bootstrap-alwayson.instructions.md` lists it on the "Orchestrator/top-agent (not subagents)" engagement line, and the description says "Orchestrator MUST activate", so subagents do not match it. Subagents only return the findings line the orchestrator puts into their dispatch `Output specs`.
- Trigger: the first harness step of a run (workflow phase, dispatched subagent, task-skill work, guardrail action). Not triggers: phase 0 / prerequisites (prep); `help-flow` phases; `load-project-context`, `hitl`, `questioning`, `rosetta`, `orchestration`, `subagent-directives`, `checklist`, itself. `/rosetta` counts only through its routed flow's phases. A guardrail counts only when an action did not run as first intended.
- Also engages when the user asks about Rosetta's impact, value, or what it did. It then renders from the ledger for the session so far.
- `user-invocable: false`: the agent engages it automatically; the user never calls it. Model invocation stays at its default, so the description drives auto-activation.

## How it works

Single `SKILL.md`, no assets or references. Flow in `<process>`:

1. Disable check once per session (exact line below, repo-root `AGENTS.md`/`CLAUDE.md`/`GEMINI.md`). A chat request also turns it off; it is recorded as an `off` ledger line and a closed todo `contribution report: off`, so it survives compaction.
2. The first harness step fixes the ledger path for the session. The ledger is `contribution-ledger.md` in the FEATURE TEMP folder, under a `## Session <ts>` header with one `### Run <n>` per request.
3. A todo task `contribution report — USE SKILL \`contribution-report\` · ledger <path>` re-engages the skill after compaction.
4. Writes are append-only, at most two per step: one at dispatch, and one at return (step record, `value` lines, and integration results `F<i> →`). HITL gates log asked and answered times.
5. Each dispatch gets the findings line in `Output specs` (the field is added if absent). Guardrail blocks inside subagents come back as `blocked:` lines.
6. Run end (delivered or blocked) → render from the ledger as its own message, then ask the acceptance gate. Gate rework → `run-resume`, then render again.
7. Impact question mid-session → render the session so far. `pending` values are allowed only here.
8. Failure paths: no todo tool → newest ledger; no shell → rewrite the ledger whole; ledger unwritable → todo task; both fail → `not available — <reason>`.

`<value_rules>` holds the five contributed categories, closed sets, TLDR, metrics, and render rules. `<templates>` defines the ledger and the report layout once.

## Mental hooks & unexpected rules

- "Value = outcome Rosetta caused, not effort spent." Phases run and minutes spent are cost, not value.
- "NEVER claim Rosetta-required work as own initiative." This is the root cause of the agent answering "Rosetta did nothing".
- "No evidence → not listed." / "Shows the change, not only the rule." Value items are never inflated; reading `CONTEXT.md` alone is not value.
- "Found and acted on — finding with Changed Yes and Judgment ≠ Yes." Findings the same agent would likely have caught stay in the table and are counted in the TLDR as "likely caught anyway", not as Rosetta value.
- "Ledger = ONLY source of the report" / "NEVER answer from memory." The report and impact answers can be checked against a file written while the session happened.
- "≤2 writes per step." Keeps recording cheap.
- "own message … never an ask-question tool call in the same turn", so an ask-tool call cannot hide the report.
- "n/a ONLY on `0 findings` rows. Unsure → Maybe." / "NEVER estimate." No inflated claims.
- "NEVER drop table rows to fit." ~2 pages via short cells and ~5 contributed items per category.

## Invariants — do not change

- `name: contribution-report` = folder name; registered in `docs/definitions/skills.md`.
- `description` (≤ ~25 tokens, "Orchestrator MUST activate at first workflow, subagent dispatch, task skill, guardrail block, impact question"): drives auto-activation together with the bootstrap line.
- `user-invocable: false`: user decision. The agent calls it, the user does not.
- Bootstrap engagement: the backticked name on the orchestrator line of `instructions/bootstrap-alwayson.instructions.md`. Removing it drops the always-loaded cue.
- Disable line `Rosetta contribution report: off` in repo-root `AGENTS.md`/`CLAUDE.md`/`GEMINI.md`: documented for users. Changing it silently re-enables the report in repos that set it.
- `Output specs`: exact field name of the dispatch prompt template in `skills/orchestration/SKILL.md`, which `skills/subagent-directives/SKILL.md` returns against ("Return EXACTLY per Output specs"). Renaming that field breaks the findings demand.
- Findings line keys `findings:`, `blocked:`, `0 findings`; ledger filename `contribution-ledger.md`; todo text `USE SKILL \`contribution-report\``.
- User-approved wording and order: title `## Rosetta report`; TLDR directly under it → `### What Rosetta contributed` → `### What Rosetta did this session` → `### Findings` → ledger path; the five category names ("Found and acted on" first); closed sets `Yes / No` and `Yes / Probably not / Maybe / n/a`; "Agent time"; legend label "Would the same agent with a plan, without the harness, likely have caught it?"

## Editing guide

- Safe: wording inside `<pitfalls>`, `<validation_checklist>`.
- Handle with care: `<core_concepts>` definitions (trigger, exclusion list, step record rule, value and evidence rules), categories, closed sets, report section order, disable line, findings line. All of these appear in user docs or user decisions.
- Rationale stays here, never in `SKILL.md`.
- Rationale for decisions:
  - **New skill + bootstrap name, no workflow edits.** One source reaches every workflow and plain requests; no drift across workflow files and lightweight copies. The findings line lives here, not in the template: disabled → zero overhead; SMALL runs that skip `orchestration` get the `Output specs` field added.
  - **Disable check inside the skill, not bootstrap.** A project instructions line ranks below bootstrap, so bootstrap carries only the name under "WHEN NEEDED". The check covers repo-root files only, so no undocumented user-level switch exists. Chat turn-off is a second switch by user decision.
  - **Contributed block first, under the TLDR.** The report leads with outcomes; activity and cost follow. Empty categories are omitted. One event goes to one category, the first match, so nothing is counted twice.
  - **"Found and acted on" excludes Judgment-Yes findings.** A user decision, so the report does not claim value the same agent would likely have delivered. The name covers non-defect discoveries that changed the result.
  - **Evidence forms include quoted commands and quoted words with a time.** Prevented actions and decisions often leave no file. Without these forms they would be dropped, or their evidence would be invented.
  - **Durable artifacts only.** TEMP files, state files, and the ledger are means, not deliverables.
  - **Session ledger path, `## Session` header.** A second request with another FEATURE keeps one ledger. A FEATURE TEMP that persists across sessions does not leak earlier sessions into "this session".
  - **Append-only, ≤2 writes per step; no phase entered/done or review/validation lines.** Step records already carry those facts, and per-event writes cost dozens of tool calls per run.
  - **Agent time = run segments minus HITL waits.** A user decision: user review time is not Rosetta's cost. Session agent time (sum over runs) appears only when the session has more than one run.
  - **No token metric.** A user decision: the host does not expose the orchestrator's token count, so the field would always read `not available`, and a subagent-only count would understate the run's cost.
  - **Timestamps in the same call as the append.** This usually means a shell append. It is the composite reading of the bootstrap rule "prefer built-in tools over shell": one call instead of two. With no shell, the agent rewrites the ledger with the edit tool.
  - **Report as its own message.** An ask-tool call in the same turn can hide the message text.
  - **`help-flow` excluded.** Its phases are run by a `discoverer` subagent, so a capability question would end with a report of `0 findings` rows. Capability discovery is not task work.
  - **Gate also checks the todo.** A chat turn-off before the first harness step has no ledger to hold an `off` line, so the closed todo `contribution report: off` is part of the gate; otherwise the report returns after compaction.
  - **`questioning`, `rosetta`, `checklist` excluded from task skills.** `questioning` produces HITL questions, recorded as gate and `decision` lines once a run is active. `rosetta` only routes. `checklist` is session self-verification, not task work.
  - **Short column header + full label in the legend** keeps console width. **No emoji, ANSI, or HTML.** The report renders the same in terminals, IDE chat panes, and logs. `★` (U+2605) stays as the single marker: it has no emoji presentation, and in default terminal settings it is single width. It can shift a column by one cell only where East Asian ambiguous-width characters render wide.
- Referrers (`grep -rn "contribution-report" . --include="*.md"`): `instructions/bootstrap-alwayson.instructions.md` (engagement line), `skills/orchestration/README.md` (records the `Output specs` coupling).
