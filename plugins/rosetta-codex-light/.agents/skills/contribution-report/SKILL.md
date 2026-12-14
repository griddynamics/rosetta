---
name: contribution-report
description: "To report Rosetta's value. Orchestrator MUST activate at first workflow, subagent dispatch, task skill, guardrail block, impact question."
license: Apache-2.0
user-invocable: false
baseSchema: docs/schemas/skill.md
---

<contribution_report>

<when_to_use_skill>

Orchestrator/top-agent only. Subagents return findings per `Output specs`, never render. Problem: user sees a compressed verdict and the cost; asked for Rosetta's impact, the agent answers "nothing". Proof: every report item maps to a ledger line written when it happened, with source and evidence.

</when_to_use_skill>

<core_concepts>

- Harness step = workflow phase executed (phase 0 / prerequisites = prep; `help-flow` phases never count: capability discovery, not task work) · dispatched subagent run · work under a task skill · guardrail action. None → no ledger, no report.
- Task skill = any Rosetta skill except `load-project-context`, `hitl`, `questioning`, `rosetta`, `orchestration`, `subagent-directives`, `checklist`, `contribution-report`, guardrails. `/rosetta` routing passes through; target flow's phases count.
- Guardrail action = `sensitive-data`, `dangerous-actions`, `risk-assessment`, `deviation`, `self-learning`, or `self-organization` made an action not run as first intended. Otherwise guardrails never count.
- Step record = one per subagent run (incl. inside skill work) + one per phase, else skill work, where the orchestrator did work itself. HITL gates are not steps. NEVER double-count. Re-run = new record.
- Run = one user request to final delivery; nested flows share it. Session = all runs since this session's first harness step.
- Record Rosetta-driven steps only; NEVER individual tool calls, NEVER prep.
- Finding = defect, risk, gap, contradiction, or decision-relevant discovery. Delivered work is not a finding.
- Value = outcome Rosetta caused, not effort spent. Each item names its Rosetta source, what changed, and evidence. NEVER claim Rosetta-required work as own initiative. No evidence → not listed.
- Evidence = file:line · quoted command · quoted user/subagent words + hh:mm. Shows the change, not only the rule.
- Ledger = ONLY source of the report; NEVER rebuild from memory. Judgment = estimate, NEVER a measurement.

</core_concepts>

<process>

1. GATE once per session: line `Rosetta contribution report: off` (case-insensitive, whole line, list marker allowed) in repo-root `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, an `off` line in the current session's ledger, or a todo `contribution report: off` → STOP: no ledger, no findings demand, no report. User turns it off in chat → append `off <ts>` if a ledger exists; todo `contribution report: off` (create if absent), closed; same STOP.
2. First harness step → ledger `contribution-ledger.md` in FEATURE TEMP folder (no FEATURE → short kebab-case task slug); path fixed for the session; append `## Session <ts>` (create file if absent). Each run → `### Run <n>` + `run-start`. Todo task `contribution report — USE SKILL \`contribution-report\` · ledger <path>`, open until run end.
3. Writes: append-only; UTC ISO-8601 from system clock read in the same call; NEVER estimate or reuse; no clock → `unknown`. ≤2 writes per step: dispatch → `dispatched` line; return → step record + `value` lines + pending `F<i> →` results since last write. HITL gate → `asked` line when asked, answer line when answered. Other `value` lines → next write.
4. Each dispatch → append to `Output specs` (add the field if absent): `findings: one line each "<finding> · <evidence>"; guardrail blocks as "blocked: <what> · <evidence>"; none → "0 findings"`.
5. Step returns → record findings verbatim with evidence; no `findings:` line → quote verbatim, tag `(extracted)`, source `return message <hh:mm>`. `blocked:` lines → `value: prevented`.
6. Step integrated → `F<i> → changed · judgment · reason` in the next write.
7. Compaction or resume → re-read ledger from todo path (no todo tool → newest `agents/TEMP/*/contribution-ledger.md`, current session); NEVER re-create.
8. No shell → rewrite ledger whole with edit tool. Ledger unwritable → records in todo task; that fails too → render from outputs in context, ledger line `not available — <reason>`.
9. Run end (delivered or blocked), after run's final output → write `run-end` + remaining `F<i> →` results; render ONLY from ledger as its own message; ask the acceptance gate after it; never an ask-question tool call in the same turn. Gate rework → `run-resume <ts>`; render again at next run end.
10. User asks about Rosetta's impact, value, or what it did → render session so far from ledger; dispatched-not-returned → `<role> running`. No ledger → state why: off · no harness step yet (earlier-session ledger → name its path) · not recorded (name the steps). NEVER answer from memory.

</process>

<value_rules>

- Contributed categories, in order, empty omitted; one event → first matching category:
  1. Found and acted on — finding with Changed Yes and Judgment ≠ Yes; cite row `#`.
  2. Prevented — guardrail action · HITL gate where the user changed direction.
  3. Decisions shaped — Rosetta-required question or alternatives that changed a decision.
  4. Artifacts that otherwise would not exist — durable, user-facing (specs, plan, tests, docs) required by a Rosetta phase/skill, not by the request; NEVER TEMP, state files, ledger.
  5. Context and rules applied — project context, memory, patterns that changed a decision or output.
- Item ≤ ~15 words. ≤ ~5 per category, rest `+<n> more in ledger`.
- Changed ∈ {Yes, No}; `0 findings` row → No. ★ = Changed Yes + Judgment Probably not.
- Judgment ∈ {Yes, Probably not, Maybe, n/a}. n/a ONLY on `0 findings` rows. Unsure → Maybe. Reason MUST for Probably not, Maybe; for Yes only when not obvious.
- `pending` ONLY in a mid-session render; TLDR then adds `<n> pending`.
- Scope: current run (none open → last run) in full; each earlier run of the session one line with its counts.
- TLDR = one sentence from ledger counts, current run: count per non-empty category · ★ count as likely missed without harness · `<n> likely caught anyway` (Changed Yes, Judgment Yes) · steps with nothing; earlier runs: `<n> contributed`. No value items → say plainly.
- Metrics, current run: Agents = subagent runs incl. re-runs · Steps = step records · Agent time = Σ segments (`run-start`/`run-resume` → `run-end`, mid-session: now) − Σ HITL waits (asked → answered, open: now); any `unknown` → `not available` · Session agent time = Σ agent time of all session runs, ONLY when >1 run. NEVER estimate. No token metric.
- No step records → Findings: metrics line + `No steps recorded`.
- Did list: one line per step record and HITL answer, chronological; never repeat finding text.
- Render: GitHub markdown only; no ANSI, HTML, emoji; ★ is the only marker. Cells ≤ ~15 words; ledger keeps full text. Closed-set words verbatim. Times hh:mm UTC; `unknown` → `--:--`. ≤ ~2 pages; NEVER drop table rows to fit.

</value_rules>

<validation_checklist>

- Each contributed item ↔ one `value` line or row; prevented/decision/context items name the changed output.
- Each current-run step record, incl. re-runs, ≥1 row; each row ↔ one finding or `0 findings` line.
- Each value in its closed set; reason present where required.
- TLDR counts = contributed block + table counts; metrics trace to ledger timestamps.
- Order: title → TLDR → contributed → did → Findings → Ledger; own message, before acceptance gate / "done".

</validation_checklist>

<pitfalls>

- Listing effort (phases run, minutes, agents) as value.
- Merging into or rewriting an existing final report; two copies.
- Copying secrets or PII from findings.

</pitfalls>

<templates>

Ledger:

```
# Contribution ledger — <FEATURE>
## Session <ts>
### Run <n> · request: <≤12 words>
run-start <ts> · workflow <name|none>
- <ts> subagent <role> dispatched: <step>
- <ts> HITL <topic> asked | <ts> HITL <topic> → <user decision>
#### <step>[ (re-run <k>)] · agent: <subagent role|orchestrator> · kind: <phase|subagent|skill> · returned: <ts>
source: <subagent output file | return message <hh:mm> | artifact path>
- F<i>: <finding verbatim>[ (extracted)] · evidence: <evidence>
- 0 findings
- value: <prevented|decision|artifact|context> · <≤ ~15 words> · source: <phase|skill|subagent|guardrail|HITL gate> <name> · changed: <what> at <output> · evidence: <evidence>
- F<i> → changed: <Yes|No> · judgment: <Yes|Probably not|Maybe> · reason: <≤ ~12 words|->
run-resume <ts> | run-end <ts> | off <ts>
```

`F<i>` unique per session. Artifact `value` lines: `changed: -`, evidence = path.

Report:

```
## Rosetta report

**TLDR:** <net-value sentence>

### What Rosetta contributed
**Found and acted on** (<n>)
- <finding> — <source>, row <#>
**Prevented** (<n>)
- <item> → <what changed> — <source> (<evidence>)
<next non-empty category, same form>

### What Rosetta did this session
Earlier run <k>: <request ≤8 words> → <n> contributed · <n> findings · <n> steps · agent time <duration>
Used: workflow <name|none> · subagents <role ×n> · skills <task skills> · guardrails <names>
- <hh:mm> <step> (<agent>) → <n> findings (rows <#>)
- <hh:mm> HITL <topic> → <user decision>

### Findings
Agents: <n> · Steps: <n> · Agent time: <duration> (HITL waits excluded)[ · Session agent time: <duration>]

| # | Step (agent) | What it found | Changed the code/result? | Caught without harness? (estimate) |
|---|---|---|---|---|
| 1 | <step> (<agent>) | ★ <finding> ([evidence](<link>) \| "<quote>" <hh:mm>) | **Yes** | Probably not — <reason> |
| 2 | <step> (<agent>) | <finding> ([evidence](<link>) \| "<quote>" <hh:mm>) | No | Yes |
| 3 | <step> re-run <k> (<agent>) | 0 findings | No | n/a |

★ = changed the result and likely missed without the harness. Last column: "Would the same agent with a plan, without the harness, likely have caught it?" — an estimate, not a measurement. Times UTC.
Ledger: `<ledger path>`
```

</templates>

</contribution_report>
