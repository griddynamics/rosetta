# Hardening report — harness contribution report (issue #547)

Step: `for_each_prompt_loop` step 5 (hardening → edit). Reviewer: fresh-eyes prompt engineer. Line numbers refer to the files after the edit unless marked "was".
Severity: P0 unsafe/false/unusable · P1 reliability/cost · P2 friction · P3 nice-to-have.

## Binding user decision

- TLDR placement, user verbatim "Top, under title": `**TLDR:**` moved from `### Findings` to directly under `## Rosetta report` (`SKILL.md` report template). Checklist (`SKILL.md:68` "title → TLDR → What Rosetta did → Findings") and README (`README.md:3`, `:50`) now state the same order.

## Findings

| # | Sev | File:line | Defect (quote) | Fix applied / kept-with-reason |
|---|---|---|---|---|
| 1 | P1 | SKILL.md:19 (was) | Task skill = "any Rosetta skill except `load-project-context`, `hitl`, `orchestration`, `subagent-directives`, `contribution-report`": `rosetta` and `questioning` counted as task skills, so `/rosetta` alone or one clarification question opened a report. This also contradicted "routing via `/rosetta` passes through". | Exclusion list adds `questioning`, `rosetta` (`SKILL.md:20`); separate line "`/rosetta` routing passes through; target flow's phases count" (`:22`). README rationale `:63`. `questioning` exclusion = reviewer inference; see open item 1. |
| 2 | P1 | SKILL.md:19-20 (was) | Guardrails "count ONLY when …", but the harness-step definition listed no guardrail kind, so it was unclear what they count as. | Harness step adds "guardrail action" (`:19`); "Guardrail action = … blocked, masked, stopped, or changed an action. Otherwise guardrails never count." (`:21`). |
| 3 | P1 | SKILL.md:19 (was) | No rule for a phase run by a subagent, which could count as a phase step and a subagent step at the same time. This inflates Steps and adds duplicate rows. | "Step record = one per subagent run, else per phase, else per task skill use or guardrail action. NEVER double-count. Re-run = new record." (`:24`). |
| 4 | P1 | SKILL.md:37,88 vs :53 (was) | Contradiction: process "findings verbatim, short" + ledger "`<finding ≤ ~15 words>`" vs render "ledger holds full text". | Ledger keeps `<finding verbatim>`; the ≤ ~15-word limit applies to report cells only ("Cells ≤ ~15 words; ledger keeps full text", `:57`). |
| 5 | P1 | SKILL.md:34 (was) | "create `contribution-ledger.md`" with no rule for an existing ledger (second request in the session, or a FEATURE TEMP that persists across sessions). The agent could overwrite or re-create the ledger. | "exists → append `## Run <n>`, else create" (`:37`). |
| 6 | P1 | SKILL.md (was) | No failure path for an unwritable ledger. A host without a todo tool also had no anchor. | Process 8: "Ledger unwritable → keep records in todo task …; that fails too → render from outputs still in context, ledger line `not available — <reason>`" (`:43`). |
| 7 | P1 | SKILL.md:27 (was) | "from system clock via shell" for every activity line costs one extra tool call per line, and there was no rule for a host with no clock. | "read in the same call that appends … No clock → `unknown`" (`:30`). Wall-clock: "any `unknown` → `not available`" (`:55`). |
| 8 | P1 | SKILL.md:110 (was) | Report template had no re-run row, although AC/OQ8 require "each re-run its own row". | Added row `<step> re-run <k> (<agent>) \| 0 findings \| No \| n/a`, plus one plain finding row (Changed No, Judgment Yes). Three rows cover the three row patterns. |
| 9 | P2 | SKILL.md:22,40 (was) | A user with several requests in one session: no rule for which runs the report covers. | "render current run ONLY from ledger" (`:44`). Heading "What Rosetta did this session" kept as the user worded it; see open item 2. |
| 10 | P2 | SKILL.md:33 (was) | No rule for a user who turns the report off mid-session in chat. | "User turns it off in chat, any time → same STOP." (`:36`). |
| 11 | P2 | SKILL.md:33 (was) | "whole line" missed a disable line written as a list item (`- Rosetta contribution report: off`). | "(case-insensitive, whole line, list marker allowed)" (`:36`). |
| 12 | P2 | SKILL.md:40 (was) | "End of work" did not say whether a blocked or failed run gets a report (AC1 "each run"). | "End of work (delivered or blocked)" (`:44`). |
| 13 | P2 | SKILL.md:37 (was) | A subagent that ignores the findings line left the step record without a defined source. | "no `findings:` line → extract from output, cite source" (`:40`). |
| 14 | P2 | SKILL.md:85 (was) | The ledger activity template mixed `·` as an alternative separator and as a field separator: "`<phase <name> entered\|done · skill <name> · …>`". It was hard to parse, and guardrail events were missing. | `- activity <UTC ts>: <event>[ · <≤10 words>]` + one `<event>` ∈ line (adds `guardrail <name> → <effect>`). Core concept refers to the set instead of repeating it (`:26`), which removes the duplicate list (DRY). |
| 15 | P2 | SKILL.md:52 (was) | "Used: guardrail skills only per their count rule." was unclear. | "Used line: task skills + guardrails with an action." (`:56`). |
| 16 | P2 | SKILL.md:3 | Description was ~30 tokens, over the ≤ ~25 budget (`docs/schemas/skill.md`). | "To log steps and end runs with a Rosetta report. MUST activate at first workflow, subagent, task skill." ≈ 24 tokens. Method: no tokenizer in the environment (`tiktoken` missing); manual cl100k-style BPE count, with "Rosetta" and "subagent" counted as 2 tokens each and each punctuation mark as 1. Error ±2. |
| 17 | P3 | SKILL.md:53 | `★` (U+2605) has East Asian Width "A" (ambiguous). | Kept. No emoji presentation, single width under default wcwidth; IDE panes render tables as HTML; raw pipe tables are not padded anyway. The worst case is a one-cell drift in CJK-wide terminals. Render rule adds "★ is the only marker" (`:57`) so the agent does not swap it for an emoji. Rationale in README `:62`. |
| 18 | P3 | SKILL.md:58 | Activity list used `<hh:mm>` with no time zone, but the ledger is UTC. | "hh:mm UTC" (`:58`). |
| 19 | P2 | README.md:53 (was) | "Safe: wording inside `<core_concepts>`" contradicted "Handle with care: trigger and exclusion list", which live in `<core_concepts>`. | `<core_concepts>` definitions moved to handle-with-care (`README.md:54-55`). |
| 20 | P2 | README.md:14, :20-28, :43 | Trigger exclusions, process map, and description quote were out of date after edits 1-16. | Updated: trigger `:14`, process map `:22-28`, description quote `:44`, section order `:50`. |

## Drafter deviations — verdict

- Description reworded to "Rosetta report": kept (user-approved title); shortened further (finding 16).
- Layout reordered: kept and corrected to the user's decision (TLDR first).
- Custom `<value_rules>` section: kept. Sibling skills use custom sections (`orchestration` `<context>`, `<request_sizing>`), and it keeps closed sets out of `<process>` (SRP).
- SKILL.md 127 lines (95 non-blank) vs ~70 target: kept. The 41-line template block is defined only once, and the extra lines are trigger, failure, and scope rules that closed P1 gaps. It is below the 300-500 line ceiling in `pa-hardening.md`.
- No "prep steps" line in `<core_concepts>`: kept. A subagent never engages the skill, and the top-agent has already run prep. "NEVER prep" (`:26`) covers recording.

## Other targets

- `rules/bootstrap-alwayson.md`: `git diff` shows only line 59 changed (name appended + duplicate space removed). Pass; no edit.
- `skills/orchestration/README.md`: `git diff` shows only the two appended notes (`:34` coupling sentence, `:40` referrer entry). Both statements match `SKILL.md` (exclusion `:20`, `Output specs` demand `:39`). Pass; no edit.

## Checks

- Boundaries: no `SKILL FILE`, `assets/` or `references/` paths, no other skill's file names in SKILL.md (grep). Only keywords are used: `Output specs`, FEATURE TEMP folder.
- Agent-agnostic: no host tool names. "shell" removed; "todo task" is the generic term from bootstrap.
- ACs: AC1 `:44` + template · AC2 Step (agent) + Changed columns · AC3 `:51-52` · AC4 `:50`, row 3 · AC5 `:28`, `:40`, checklist `:64` · AC6 `:36`.
- User clarifications: auto-engaged (`user-invocable: false`); prep skills alone do not trigger (`:20`); Rosetta-driven steps only (`:26`); title, TLDR under title, then what Rosetta did; guardrails only with an action (`:21`); no workflow edits; short header + full label in the legend.

## Not checked

- `pa-patterns.md` not read in full (header grep returned nothing; skimmed by name only).
- No formal `pa-simulation.md` trace; only a mental walk-through (MEDIUM `coding-flow`, disabled repo, plain request with a task skill).
- No tokenizer run (finding 16 is an estimate).
- No `scripts/pre_commit.py` run, plugin regeneration, registry, counts, or docs (out of scope for this step).

## Open items for the user

1. `questioning` excluded from task skills (reviewer inference: it produces HITL questions, not work). Confirm, or count it.
2. Heading "What Rosetta did this session" (user wording), but each report covers only the current run when one session has several requests. Keep the heading, or rename it to "… this run".

## Rework pass (value report, V1-V5, D1-D3) — self hardening → edit

| # | Sev | File:line | Defect | Fix applied / kept-with-reason |
|---|---|---|---|---|
| R1 | P1 | SKILL.md:3 | The impact ask (V4) had no activation cue, so the skill would not load and the agent would answer from memory. | The description now adds "or impact question". This needed a change to the description wording. |
| R2 | P1 | SKILL.md value_rules | `pending` was allowed mid-session (process 10), but the closed sets forbade it. This was a contradiction. | One rule: "`pending` (Changed, Judgment) ONLY in a mid-session render." Process 10 no longer restates it. |
| R3 | P2 | SKILL.md template | It was unclear whether the `Run <k>:` line applied to the current run too. | Renamed `Earlier run <k>:`. The scope rule uses the same name. |
| R4 | P2 | SKILL.md pitfalls | "Answering … from memory" and "Rebuilding rows from memory" duplicated the core rule and process 7/10. | Removed. Added "Listing effort … as value", the failure named in clarification 4. |
| R5 | P2 | SKILL.md core | Guardrail actions could be counted twice, as a step record and as a value item. | Guardrail action = `value prevented` line only; the step-record rule no longer lists it. |
| R6 | P3 | README.md | Plan-only labels (V1, D2, "clarification 4") pointed to files that are not shipped. | Removed. The rationale text stays. |

Kept: the five category names are verbatim from the blueprint. Found-and-fixed cites row `#` instead of repeating finding text, to avoid a duplicated report cell. The table, ★, and estimate column are unchanged (V3).
Not checked: no formal simulation. I did a mental walk-through of a delivered MEDIUM run, a mid-session impact ask with no ledger, and a disabled repo. No tokenizer was available.

## Simulation fixes (simulation-notes.md I1-I36; blueprint "Approved after simulation")

Totals: fixed 33 · fixed-differently 3 · rejected 0. `S:` = SKILL.md after this pass.

| ID | Status | Where | Note |
|---|---|---|---|
| I1 | fixed (user decision) | S value_rules cat 1, TLDR | "Found and acted on" = Changed Yes and Judgment ≠ Yes. TLDR adds `<n> likely caught anyway`. |
| I2 | fixed | S process 2 | Ledger path fixed for the session; later runs append there. |
| I3 | fixed | S process 2, template | `## Session <ts>` header; GATE and render use the current session only. |
| I4 | fixed-differently | S process 3, template | Append-only, ≤2 writes per step (dispatch; return = record + value + `F<i> →` lines). All `phase entered/done` lines dropped, not only those for subagent-run phases: step records carry the same facts. |
| I5 | fixed | S process 2 | Todo text `contribution report — USE SKILL \`contribution-report\` · ledger <path>`. The description is unchanged (no "after compaction"), to stay within the token budget. |
| I6 | fixed | S core "Evidence =" | file:line · quoted command · quoted user/subagent words + hh:mm. |
| I7 | fixed | S core, template `changed: <what> at <output>`, checklist | Evidence must show the change; the checklist checks for the changed output. |
| I8 | fixed | S process 9, checklist | Report goes in its own message; the acceptance gate is asked after it, never in the same turn. |
| I9 | fixed | S core step record | "HITL gates are not steps"; gates are logged as asked/answer lines and `value` lines. |
| I10 | fixed | S value_rules | "one event → first matching category". |
| I11 | fixed | S cat 4 | Durable, user-facing artifacts only; NEVER TEMP, state files, ledger. |
| I12 | fixed | S process 4 | "(add the field if absent)". |
| I13 | fixed | S:3 | "To report Rosetta's value. Orchestrator MUST activate at first workflow, subagent dispatch, task skill, impact question." ≈ 24 tokens (manual count). |
| I14 | fixed | S value_rules Scope/TLDR/Metrics, checklist | Contributed block, Did list, table, TLDR, and metrics = current run. Earlier runs: one line each with counts and agent time, and TLDR `earlier runs: <n> contributed`. The checklist is scoped to the current run. |
| I15 | fixed | S process 10 | Adds "not recorded (name the steps)". |
| I16 | fixed | S value_rules | "No step records → Findings: metrics line + `No steps recorded`". |
| I17 | fixed | S core guardrail, process 4-5 | "made an action not run as first intended". Subagent guardrail blocks come back as `blocked:` lines and become `value: prevented`. |
| I18 | fixed | S process 1 | Chat off → `off <ts>` ledger line + todo closed; GATE reads the `off` line. |
| I19 | fixed (user decision) | S metrics, template | Agent time = Σ segments − Σ HITL waits (asked → answered), labelled "Agent time (HITL waits excluded)". |
| I20 | fixed | S process 9 | Gate rework → `run-resume <ts>`; render again at the next run end; segments summed. |
| I21 | fixed | S process 7-8 | No todo tool → newest `agents/TEMP/*/contribution-ledger.md`; no shell → rewrite the ledger whole. |
| I22 | fixed | template | `review`/`validation` events removed. |
| I23 | fixed | S value_rules "Did list" | One line per step record and HITL answer. |
| I24 | fixed | S core harness step | "phase 0 / prerequisites = prep". |
| I25 | fixed | S process 5 | Extracted text is quoted verbatim, tagged `(extracted)`, with source `return message <hh:mm>`. |
| I26 | fixed | S core step record | "one per subagent run (incl. inside skill work) … else per orchestrator skill work". |
| I27 | fixed-differently | S core task skill | Only `checklist` added to the exclusions. Other meta skills are already guardrails or excluded. Open for user: any further exclusions. |
| I28 | fixed | S TLDR, pending rule | likely missed = ★ count; mid-session `<n> pending`. |
| I29 | fixed | template Used line | `· guardrails <names>`. |
| I30 | fixed-differently | template `run-start <ts> · workflow <name\|none>` | Workflow name goes on the run-start line instead of a separate event (one write fewer). |
| I31 | fixed | S process 2 | "open until run end". |
| I32 | fixed | S render | `unknown` → `--:--`. |
| I33 | fixed | S process 1, README | Limited to repo-root `AGENTS.md`/`CLAUDE.md`/`GEMINI.md`. |
| I34 | fixed | README rationale | Composite reading of "prefer built-in tools over shell": one shell append instead of two calls. |
| I35 | fixed (user decision) | SKILL + README | "Found and acted on" everywhere. |
| I36 | fixed | S process 10 | Dispatched-not-returned → `<role> running`. |

Final consistency pass:
- Category names, closed sets, ★ rule, and section order agree across value_rules, checklist, template, and README.
- The old `activity` line kind and its `<event>` set are removed from both files.
- No "Wall-clock" or "Found and fixed" remains.
- Not checked: no new simulation run after these fixes; no tokenizer.
