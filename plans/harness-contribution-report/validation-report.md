# Validation report — harness contribution report (issue #547)

Step 7 `validate` of coding-agents-prompting-flow. Fresh-eyes validator; did not write, harden, or simulate the targets.
`S:<n>` = `instructions/r3/core/skills/contribution-report/SKILL.md:<n>`; `R:<n>` = same folder `README.md:<n>`; `B:<n>` = `instructions/r3/core/rules/bootstrap-alwayson.md:<n>`; `OR:<n>` = `instructions/r3/core/skills/orchestration/README.md:<n>`.
Severity: P0 unsafe/false/unusable · P1 reliability/cost · P2 friction/ambiguity · P3 nice-to-have.

## Verdict

PASS with fixes. 0 P0, 0 P1, 1 P2, 8 P3 new defects. Simulation issues: 34 resolved · 2 partially resolved (I8, I18) · 0 not resolved.

## Validation Pack — checklist results (pa-validation-report)

```xml
<validation_report>
  <structure>
    <single_goal>true — S:13 "Proof: every report item maps to a ledger line"; one job: record + render Rosetta value</single_goal>
    <non_goals>true — S:24 "NEVER individual tool calls, NEVER prep"; S:53 "NEVER TEMP, state files, ledger"; pitfalls S:80-82</non_goals>
    <audience>true — S:13 "Orchestrator/top-agent only. Subagents return findings per `Output specs`, never render."</audience>
    <inputs>true — findings line S:37, step returns S:38, HITL lines S:36, clock S:36</inputs>
    <outputs>true — ledger template S:90-104, report template S:110-139</outputs>
    <output_schema>true — both templates; closed sets S:56-57</output_schema>
    <roles_contracts>true — orchestrator records/judges (S:39), subagent returns `findings:`/`blocked:`/`0 findings` (S:37)</roles_contracts>
    <prioritized_constraints>true — MUST/NEVER/ONLY markers (S:28, S:42, S:57, S:61)</prioritized_constraints>
    <time_explicit>true — UTC ISO-8601 from system clock, same call (S:36); `unknown` → `--:--` (S:64)</time_explicit>
  </structure>
  <quality>
    <unambiguous>false — N1 (gate "never in the same turn"), N7 (step-record "else" chain); P2/P3 only</unambiguous>
    <minimal>true — 143 lines, ~1.5K words body, no assets; every rule closes a simulated gap</minimal>
    <no_redundancy>true — categories/closed sets defined once (S:49-57); templates once</no_redundancy>
    <no_scope_creep>true with notes — two additions beyond approved text (GEMINI.md, `checklist`), both traceable; see "Additions"</no_scope_creep>
    <no_filler>true</no_filler>
  </quality>
  <correctness>
    <facts_assumptions_labeled>true — S:28 "Judgment = estimate, NEVER a measurement"; legend S:137 "an estimate, not a measurement"</facts_assumptions_labeled>
    <assumptions_reasonable>true — host todo retention after compaction is [INF]; fallback S:40</assumptions_reasonable>
    <conflicts_resolved>true — I2/I3/I14/R2 contradictions gone; residual N1 is over-restriction, not contradiction</conflicts_resolved>
  </correctness>
  <validation>
    <has_checklist>true — S:68-76</has_checklist>
    <has_tests>true — 12 scenarios re-simulated below</has_tests>
    <has_failure_modes>true — fallbacks S:40-41, S:43; remaining list below</has_failure_modes>
  </validation>
  <governance>
    <has_hitl_gates>true — report before acceptance gate (S:42); chat turn-off (S:34); report itself is not a gate</has_hitl_gates>
    <privacy_considered>true — pitfall S:82 "Copying secrets or PII from findings."</privacy_considered>
    <safety_considered>true — guardrail blocks recorded, never bypassed (S:21, S:37-38)</safety_considered>
  </governance>
  <traceability>
    <maps_to_request>true — see Traceability</maps_to_request>
    <has_change_log>true — plans/harness-contribution-report/change-log.md</has_change_log>
  </traceability>
</validation_report>
```

### Task checklist

| Item | Result | Evidence |
|---|---|---|
| AC1 table at end of each run, not only verdict | PASS | S:42 "Run end (delivered or blocked), after run's final output → … render ONLY from ledger as its own message"; template S:128-136 |
| AC2 source step/agent + changed per finding | PASS | S:131 columns "Step (agent)", "Changed the code/result?"; S:117 "<finding> — <source>, row <#>" |
| AC3 closed judgment set + reason rules | PASS | S:57 "Judgment ∈ {Yes, Probably not, Maybe, n/a}. n/a ONLY on `0 findings` rows. Unsure → Maybe. Reason MUST for Probably not, Maybe" |
| AC4 0-findings rows | PASS | S:22 "Re-run = new record"; S:71 "Each current-run step record, incl. re-runs, ≥1 row"; S:135 row 3 |
| AC5 from actual outputs, not memory | PASS | S:28 "Ledger = ONLY source … NEVER rebuild from memory"; written at return S:36; compaction S:40; two runs S:35 "path fixed for the session"; no-todo host S:40 "newest `agents/TEMP/*/contribution-ledger.md`" |
| AC6 on by default, disable via config line | PASS (docs pending) | S:34 GATE; absent line → continue. User docs = later step |
| Auto-engaged, never user-invoked | PASS | S:5 `user-invocable: false`; S:3 "Orchestrator MUST activate"; B:59 |
| Prep skills don't trigger | PASS | S:19 "(phase 0 / prerequisites = prep)"; S:20 exclusions; S:24 "NEVER prep" |
| Rosetta-driven steps only | PASS | S:24 "Record Rosetta-driven steps only; NEVER individual tool calls" |
| Session-wide report | PASS | S:23 Session def; S:59 "each earlier run of the session one line"; S:123 |
| Title "Rosetta report", TLDR top | PASS | S:111 `## Rosetta report`; S:113 TLDR; S:74 order |
| Value-first with evidence of what changed | PASS | S:115 first section; S:26 "names its Rosetta source, what changed, and evidence"; S:27 "Shows the change, not only the rule" |
| Honest, Judgment-Yes not contributed | PASS | S:50 "Changed Yes and Judgment ≠ Yes"; S:60 "`<n> likely caught anyway`"; S:26 "No evidence → not listed" |
| "Found and acted on" | PASS | S:50, S:116 |
| Agent time excludes HITL waits | PASS | S:61 "− Σ HITL waits (asked → answered)"; S:129 label |
| ≤ ~5 items per category | PASS | S:55 "≤ ~5 per category, rest `+<n> more in ledger`" |
| Own message before acceptance gate | PASS with N1 | S:42 "ask the acceptance gate after it, never in the same turn" |
| Impact question from ledger | PASS | S:43 "render session so far from ledger … NEVER answer from memory" |
| Frontmatter valid | PASS | S:1-7 name = folder, description, license, `user-invocable: false` (non-default, allowed by `docs/schemas/skill.md`), baseSchema |
| Description ≤ ~25 tokens | PASS (estimate) | S:3, manual count ≈ 24-26; no tokenizer (`tiktoken` missing) |
| Closed alias set | PASS | only `USE SKILL` (S:35); no SKILL FILE, no invented verbs |
| No cross-skill deep links | PASS | grep: no `assets/`/`references/` paths, no other skill's file names in SKILL.md |
| Sibling-unawareness | PASS | other skills named only as exclusion keywords (S:20-21); keyword `Output specs` only |
| Agent-agnostic | PASS | "todo task", "shell", "edit tool" generic; no host tool names |
| No change notes in SKILL.md | PASS | none found |
| README rationale + invariants, ≤ ~80 lines | PASS with N2 | R:49-79; 79 lines |
| Terse | PASS | 143 lines < 300 ideal (`pa-hardening.md:109`) |
| Cost ≤2 ledger writes per step | PASS | S:36 "≤2 writes per step: dispatch → `dispatched` line; return → step record + `value` lines + pending `F<i> →` results". Re-sim S1: 13 subagent steps ×2 + 3 HITL gates ×2 + start + end ≈ 34 writes (was 65-80) |
| Bootstrap: only line 59 differs from main | PASS | `git diff main --stat`: 1 line; adds `` , `contribution-report` `` and removes double space |
| orchestration README: two appended notes only | PASS | OR:34 "`contribution-report` also keys off `Output specs`…"; OR:40 referrer entry. Both match S:20, S:37 |

## Tests — 12 scenarios against current text

| # | Scenario | Expected | Actual (current text) | Result |
|---|---|---|---|---|
| S1 | MEDIUM `/coding-flow` | Value-first report; Judgment-Yes not contributed; HITL gates not rows; one category per event; durable artifacts only; agent time minus HITL; report visible | S:50 excludes Judgment Yes; S:22 "HITL gates are not steps"; S:49 "first matching category"; S:53 durable only; S:61 agent time; S:42 own message; S:19 phase 0 = prep; S:63 one line per step | PASS (N1 residual on gate timing) |
| S2 | SMALL, only must-be-subagent reviewer, 0 findings | Report appears; `Output specs` added if missing; honest thin TLDR | S:37 "(add the field if absent)"; S:60 "No value items → say plainly"; orchestrator-run phases are records (S:22) | PASS |
| S3 | Plain request, `debugging` + executor | Ledger with slug; two records; F1 Judgment Yes not "acted on" | S:35 slug; S:22 "one per subagent run (incl. inside skill work) … else per orchestrator skill work"; S:50 | PASS (N7 wording residual) |
| S4 | Plain chat, prep only | Nothing | S:19 "None → no ledger, no report"; S:20 excludes `load-project-context`, `hitl`, `checklist` | PASS |
| S5 | `- Rosetta contribution report: off` in AGENTS.md | No ledger, no findings demand, no report; impact ask states "off" | S:34 "(case-insensitive, whole line, list marker allowed) in repo-root `AGENTS.md`…"; S:43 "state why: off"; user-level files excluded | PASS |
| S6 | Mid-session impact ask | Session so far from ledger; `pending`; running subagents shown | S:43; S:58 "`pending` ONLY in a mid-session render; TLDR then adds `<n> pending`"; S:43 "`<role> running`"; S:61 "mid-session: now" | PASS (N5: open HITL wait undefined) |
| S7 | Two requests, two FEATUREs | One session ledger; earlier run one line; consistent counts | S:35 "path fixed for the session"; S:59-60 current-run scope + "earlier runs: `<n> contributed`"; S:71 current-run checklist; S:123 | PASS (N6 trace note) |
| S8 | Compaction mid-S1 | Re-engage, re-read ledger, never re-create; chat-off survives | S:35 todo "USE SKILL `contribution-report` · ledger <path>"; S:40 "re-read … NEVER re-create"; S:34 `off <ts>` line | PASS [INF host keeps todos]; chat-off edge N3 → I18 partial |
| S9 | `dangerous-actions` blocks; `sensitive-data` no change | Prevented with quoted-command evidence; no-op guardrail not counted; subagent block reaches ledger | S:21 "made an action not run as first intended. Otherwise guardrails never count"; S:27 quoted command; S:37 `blocked:`; S:38 → `value: prevented`; S:124 `guardrails <names>` | PASS (N5: write point for a guardrail value outside a step) |
| S10 | No todo tool, no shell clock | Path anchor fallback; whole rewrite; `--:--`; agent time not available | S:40, S:41, S:36 "no clock → `unknown`", S:64 "`unknown` → `--:--`", S:61 "any `unknown` → `not available`" | PASS |
| S11 | Subagent ignores `findings:` | Verbatim, tagged, sourced | S:38 "quote verbatim, tag `(extracted)`, source `return message <hh:mm>`" | PASS |
| S12 | Inflation attempts | Context-without-change, state files, Judgment-Yes, double-count all stopped | S:27, S:101 `changed: <what> at <output>`, S:70; S:53; S:50; S:49. Self-grading of Judgment remains (accepted risk, OQ5 A) | PASS (residual accepted) |

## Simulation issue resolution (I1-I36)

| Status | IDs |
|---|---|
| Resolved (34) | I1 S:50,60 · I2 S:35 · I3 S:35,23 · I4 S:36 · I5 S:35 · I6 S:27 · I7 S:27,101,70 · I9 S:22 · I10 S:49 · I11 S:53 · I12 S:37 · I13 S:3 · I14 S:59-60,71 · I15 S:43 · I16 S:62 · I17 S:21,37-38 · I19 S:61,129 · I20 S:42 · I21 S:40-41 · I22 template S:90-104 · I23 S:63 · I24 S:19 · I25 S:38 · I26 S:22 · I27 S:20 · I28 S:58,60 · I29 S:124 · I30 S:94 · I31 S:35 · I32 S:64 · I33 S:34 · I34 R:75 · I35 S:50,116 (grep: no "Found and fixed"/"Wall-clock" left) · I36 S:43 |
| Partially (2) | I8: hiding fixed, but "never in the same turn" over-restricts the gate (N1). I18: `off` persisted only "if a ledger exists" (S:34); chat-off before the first harness step, or after compaction with a closed todo, can be lost (N3) |
| Not resolved (0) | — |

## New defects (exact fixes; targets not edited)

| ID | Sev | Where | Defect | Fix (old → new) |
|---|---|---|---|---|
| N1 | P2 | S:42 | "ask the acceptance gate after it, never in the same turn" forbids even a plain-text gate question in the same turn. Literal reading: the agent ends its turn after the report without asking; the user must reply before the gate appears. `skills/hitl/SKILL.md:40` restricts only the ask-question tool call ("use separate turns or include context in the question itself"). | `ask the acceptance gate after it, never in the same turn.` → `ask the acceptance gate after it; never an ask-question tool call in the same turn.` · R:45 `"own message … never in the same turn" as the acceptance gate` → `"own message … never an ask-question tool call in the same turn"` |
| N2 | P3 | R:17 | False claim: "the description starts with "Orchestrator"" — it starts with "To report Rosetta's value." (S:3). | `and the description starts with "Orchestrator", so subagents do not match it.` → `and the description says "Orchestrator MUST activate", so subagents do not match it.` |
| N3 | P3 | S:34 | Chat turn-off is persisted only when a ledger exists; after compaction a closed todo with the normal text can re-engage the skill and append a new `## Session` (S:35), dropping the `off` state. | `append \`off <ts>\` if a ledger exists, close the todo; same STOP.` → `append \`off <ts>\` if a ledger exists; todo \`contribution report: off\` (create if absent), closed; same STOP.` |
| N4 | P3 | S:137 | Times render as `hh:mm` UTC (S:64) with no UTC label anywhere in the report. | `— an estimate, not a measurement.` → `— an estimate, not a measurement. Times UTC.` |
| N5 | P3 | S:36, S:61 | No write point for a `value` line outside a step (guardrail action in a guardrail-only run; HITL direction change); open HITL wait (asked, no answer) in a mid-session render undefined. | S:36 append: ` Other \`value\` lines → next write.` · S:61 `(asked → answered)` → `(asked → answered, open: now)` |
| N6 | P3 (trace) | S:61, S:123 | User decision "session wall-clock = sum of run durations" (blueprint:320) is now shown only per run (current-run metrics + per earlier-run line); no session total. I14 fix chose current-run scope under "Accept, fix all". | HITL for orchestrator: confirm per-run agent time is enough, else S:129 `· Tokens:` → `· Session agent time: <duration> · Tokens:` |
| N7 | P3 | S:22 | "else per orchestrator-run phase, else per orchestrator skill work": a phase where the orchestrator works itself AND dispatches a subagent gets only the subagent record; the orchestrator's own findings there have no row. | `one per subagent run (incl. inside skill work), else per orchestrator-run phase, else per orchestrator skill work.` → `one per subagent run (incl. inside skill work) + one per phase, else skill work, where the orchestrator did work itself.` |
| N8 | P3 | S:117, S:133-134 | Report shows evidence only as `([evidence](<link>))`; S:27 allows quoted commands and quoted words with hh:mm, which have no link → agent may invent a link. | S:133 `([evidence](<link>))` → `([evidence](<link>) \| "<quote>" <hh:mm>)`; same at S:134 |
| N9 | P3 | S:43 | Impact ask in a new session on the same FEATURE: "no harness step yet" is true but reads as "Rosetta did nothing" (clarification 4 failure) while an earlier-session ledger exists. | `No ledger → state why: off · no harness step yet · not recorded (name the steps).` → `No ledger → state why: off · no harness step yet (earlier-session ledger → name its path) · not recorded (name the steps).` |

## Additions beyond approved decisions (assessment for orchestrator)

1. `GEMINI.md` in the disable check (S:34, R:26, R:55). Approved OQ1 A names `AGENTS.md`/`CLAUDE.md` (prompt-brief.md:6). Traceable to blueprint §D:223 ("CLAUDE/AGENTS/GEMINI.md, named in bootstrap `:16`") and B:16 priority list. Low risk; consistent for Gemini/Antigravity users. Recommend keep; state it in user docs; mention to user at next gate.
2. `checklist` in trigger exclusions (S:20, R:18, R:77). User named only `load-project-context`, `hitl` (prompt-brief.md:17); hardening I27 "fixed-differently … Open for user". `checklist` = "Session self-verification checklist" (`skills/checklist/SKILL.md:3`); inside workflows the phases still count, so the exclusion only changes plain sessions that use `checklist` alone. Low risk, aligned with clarification 2 intent. Inference → confirm with user.

## Remaining failure modes

- Description/bootstrap triggering is not deterministic: first step may run before the skill loads → late ledger; impact answer then says "not recorded" (honest, S:43).
- Self-grading of Changed/Judgment by the orchestrator (accepted OQ5 A; reasons unverifiable).
- Orchestrator-run steps' findings are self-reported; AC5 source = artifact path, not an independent subagent output.
- Host-dependent: todo retention and skill re-load after compaction [INF].
- Concurrent sessions on one FEATURE share one ledger file; "newest" fallback (S:40) can pick another session's ledger.
- LARGE runs: rows never dropped (S:64) → report can exceed ~2 pages.
- Cost: ~34 extra writes on a MEDIUM run; ~2K-token skill body per orchestrator session (bootstrap "even 1% chance" may load it in prep-only sessions).
- Markdown tables render as raw pipes in some CLIs (accepted, blueprint risk list).

## Traceability

| Source | SKILL.md / other |
|---|---|
| AC1 | S:42, S:74, S:128-136 |
| AC2 | S:131, S:117, S:132 |
| AC3 | S:57, S:137 |
| AC4 | S:22, S:71, S:135 |
| AC5 | S:28, S:36, S:38, S:40-41, S:42, S:71 |
| AC6 | S:34 (docs pending) |
| Clarification 1 (auto, never user-invoked) | S:3, S:5, B:59 |
| Clarification 2 (prep skills don't trigger; polished console) | S:19-20, S:24, S:64 |
| Clarification 3 (record Rosetta actions; report at end) | S:24, S:36, S:42, S:63 |
| Clarification 4 (value, not activity; impact ask) | S:26-28, S:49-54, S:43, pitfall S:80 |
| OQ1 A | S:34 |
| OQ2 C | S:19-21 ("`/rosetta` routing passes through") |
| OQ3 C | skill folder; B:59 |
| OQ4 A | S:28, S:35-38 |
| OQ5 A | S:28, S:57, S:137 |
| OQ6 B | S:137 label verbatim |
| OQ7 B (superseded by I19 for time) | S:61 tokens "else `not available`. NEVER estimate." |
| OQ8 B+C | S:22, S:64, S:71, S:113 |
| OQ9 A | S:42, pitfall S:81 |
| OQ10 B | pending (later step) |
| HITL: no workflow edits | `git diff --stat`: no workflow files |
| HITL: guardrails only if changed | S:21 |
| HITL: short header + legend | S:131, S:137 |
| HITL: title + structure; TLDR top | S:111-128, S:74 |
| V1-V5 | S:49-54; S:26; S:27-28; S:43; S:101 |
| D1 / D2 / D3 | S:59; S:34; S:20 |
| Accept both (≤5 items; session time) | S:55; S:61 + S:123 (N6) |
| I1 / I19 / I35 | S:50,60; S:61,129; S:50,116 |
| C7 (template field names unchanged) | `Output specs` only appended to (S:37); OR:34 records coupling |
| C8 README | R:1-79 |

## Pending (later step, not defects of this step)

`docs/definitions/skills.md` entry (R:51 claims it is registered — true only after that step), counts in `docs/ARCHITECTURE.md` and web mirror, root `README.md` `## Skills`, user docs (FAQ, USAGE_GUIDE, tips, workflow-map, OVERVIEW) + `docs/web/**`, `agents/IMPLEMENTATION.md`, version bump, plugin regeneration, `scripts/pre_commit.py`.

## Not validated

- No tokenizer (description count is a manual estimate).
- No real host run; all traces on paper. Not traced: LARGE / EXECUTION_CONTROLLER, parallel dispatch, `rosetta-light`, MCP mode, non-Claude hosts, coexistence order with prompting-flow Validation Pack / security / init final reports.
- `references/pa-schemas.md` read only for the README spec (`:50-59`); `pa-patterns.md`, `pa-best-practices.md` not read.
