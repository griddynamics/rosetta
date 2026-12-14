# Change log — harness contribution report (issue #547)

## Draft (for_each_prompt_loop step 4)

- Created `instructions/r3/core/skills/contribution-report/SKILL.md` (blueprint §1, §0, §A-§D; approved HITL decisions).
- Created `instructions/r3/core/skills/contribution-report/README.md` (blueprint §2).
- `instructions/r3/core/rules/bootstrap-alwayson.md`: added `` `contribution-report` `` to the orchestrator engagement line; removed the duplicate space before `WHEN NEEDED` (blueprint §3).
- `instructions/r3/core/skills/orchestration/README.md`: `## Invariants` field-names bullet records the `Output specs` coupling; `## Editing guide` referrers list adds `skills/contribution-report/SKILL.md` (blueprint §4).
- Deviations from blueprint:
  - Description reworded to the approved title "Rosetta report" and cut to ~26 tokens.
  - Report layout per approved HITL: title `## Rosetta report`; `### What Rosetta did this session` first; `### Findings` with TLDR, metrics, table, legend, ledger path.
  - Value rules in their own `<value_rules>` section (not in `<templates>`).
  - SKILL.md 119 lines (89 non-blank) vs ~70 target: ledger + report templates inline (32 lines), per blueprint "defined ONCE here".
- Not done (later steps): registry, counts, user docs, web mirrors, IMPLEMENTATION.md, version bump, plugin regeneration.

## Hardening → edit (for_each_prompt_loop step 5)

- User decision "Top, under title": `**TLDR:**` moved directly under `## Rosetta report`; checklist and README state the order.
- `SKILL.md`: description shortened to ~24 tokens. Task-skill exclusions add `questioning`, `rosetta`. Guardrail action defined as a harness step. Step-record rule (one per subagent run, else phase, else skill; no double-count). Ledger holds verbatim findings; report cells ≤ ~15 words. Existing ledger → new `## Run <n>`. Failure path: ledger unwritable / no clock. Chat disable at any time; disable line may be a list item. Report covers the current run; blocked runs render too. `<event>` set defined once. Re-run row added to the report template. `★` kept as the only marker. Activity times in UTC.
- `README.md`: trigger, process map, description quote, and section-order invariant updated; safe/handle-with-care contradiction fixed; rationale for `★` and for the `questioning`/`rosetta` exclusion.
- `rules/bootstrap-alwayson.md`, `skills/orchestration/README.md`: verified, no change.
- Details: `hardening-report.md`.

## Approved rework: value report (user clarification 4; blueprint "Approved rework" V1-V5, D1-D3)

- `SKILL.md`:
  - Description: "To log steps and report Rosetta's value. MUST activate at first workflow, subagent, task skill, or impact question." (~25 tokens, manual estimate).
  - Value rule: outcome, not effort; source + evidence; no own-initiative claims; no evidence → not listed (V2, V3).
  - Five contributed categories in `<value_rules>`, empty omitted, ≤ ~5 items each (V1).
  - `value` ledger line with kinds `prevented|decision|artifact|context` (V5). The guardrail event moved from `<event>` to `value prevented`. A guardrail action is no longer a step record.
  - Process 10: an impact ask renders the session so far from the ledger, never from memory (V4).
  - Session-wide report: the current run in full, earlier runs one line each. TLDR and metrics are session-wide (D1). Chat turn-off kept (D2). `questioning` stays excluded (D3).
  - TLDR rewritten to summarise contributed value from ledger counts.
  - Report layout: TLDR → What Rosetta contributed → What Rosetta did this session → Findings → Ledger.
  - Cut: two pitfalls that duplicated core rules; the `/rosetta` line merged into the task-skill line.
- `README.md`: purpose reframed as evidence of value; trigger adds the impact question; process map, hooks, invariants (categories, line kinds, order), and rationale for V1-V5 and D1-D3.
- 2026-12-14T17:33:32Z orchestrator: wall-clock rule → sum of run durations (user 'Accept both').

## Simulation fixes (I1-I36; user decisions I1, I19, I35)

- `SKILL.md`:
  - Session-fixed ledger with `## Session`/`### Run`/`####` step headers.
  - Append-only, ≤2 writes per step, integration as `F<i> →` lines; `activity`/`<event>` set replaced by dispatched/HITL/run lines.
  - Evidence forms; `changed:` on value lines.
  - "Found and acted on" (Changed Yes, Judgment ≠ Yes); one event → one category; durable artifacts only.
  - Current-run scope for TLDR, contributed block, metrics, and table; earlier runs one line each.
  - Agent time minus HITL waits.
  - Report as its own message before the gate; `run-resume` on gate rework.
  - Chat off persisted as an `off` line; disable check limited to repo-root files.
  - Failure paths: no todo, no shell, ledger unwritable.
  - `checklist` excluded; phase 0 = prep.
  - Description: "To report Rosetta's value. Orchestrator MUST activate at first workflow, subagent dispatch, task skill, impact question."
  - 143 lines.
- `README.md` (79 lines): rewritten for the above; rationale for each decision. Details: `hardening-report.md` "Simulation fixes".

## Validation fixes (validation-report.md N1-N5, N7-N9; N6 held for user)

- `SKILL.md`:
  - N1: gate may follow the report in the same turn, just not as an ask-question tool call.
  - N3: chat off also creates a closed todo `contribution report: off`.
  - N4: "Times UTC." in the legend.
  - N5: "Other `value` lines → next write"; open HITL wait counts to now.
  - N7: a phase record is added where the orchestrator did work itself.
  - N8: evidence render allows `"<quote>" <hh:mm>`.
  - N9: an impact ask with an earlier-session ledger names its path.
- `README.md`: N2 (description claim corrected), N1 hook wording, chat-off persistence line synced with N3.

## N6 (user-approved)

- `SKILL.md`: Metrics bullet adds "Session agent time = Σ agent time of all session runs, ONLY when >1 run"; Findings metrics line in the report template adds `[ · Session agent time: <duration>]`.
- `README.md`: agent-time rationale adds the session total and when it appears.
