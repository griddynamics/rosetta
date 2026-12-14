# Simulation notes — `contribution-report` (issue #547)

Step 6 `simulate` of coding-agents-prompting-flow. Fresh-eyes execution trace of the prompt chain: `rules/bootstrap-alwayson.md:59` → `skills/contribution-report/SKILL.md` → ledger → report.
Paths relative to `instructions/r3/core/` unless they start with `plans/`. `S:<n>` = `skills/contribution-report/SKILL.md:<n>`. `[INF]` = assumed host behavior. All data in rendered reports is fake.
Issue IDs `I<n>` are defined once in "Issues by severity" (end of file); per-scenario lists reference them.

## Chain and load model

- Always loaded: bootstrap `:59` "Orchestrator/top-agent (not subagents): USE SKILL … `contribution-report` WHEN NEEDED" + `:57` "engage BEFORE any response/action — even 1% chance".
- Skill listing [INF host]: description `S:3` "To log steps and report Rosetta's value. MUST activate at first workflow, subagent, task skill, or impact question."
- Skill body: 146 lines, 1305 words (~2K tokens), loaded once per session into the orchestrator. No assets.
- Subagent side: only the `findings:` line appended to `Output specs` (`S:39`); `skills/subagent-directives/SKILL.md` "Return EXACTLY per Output specs" carries it.

## Cognitive load

| Moment | Rules the orchestrator must hold (contribution-report only) | On top of | Flag |
|---|---|---|---|
| First harness step | ~14: gate `S:36`, ledger path/create/append-run `S:37`, todo `S:37`, timestamp-same-call `S:30`, harness-step def `S:19`, task-skill exclusions `S:20`, guardrail def `S:21`, step-record rule `S:23`, run/session `S:24`, no tool calls/prep `S:25`, activity/value per event `S:38`, value def + evidence `S:27`, `<event>` set `S:108`, value kinds `S:100` | workflow phase 0, `orchestration`, `hitl`, todo setup | OK — one focused moment |
| Each dispatch / return | ~10: findings line `S:39`, `dispatched` line + ts `S:38,30`, step record at return `S:40`, verbatim/extract `S:40`, re-run = new record `S:23`, integration fill `S:41`, closed sets `S:58-59`, n/a rule `S:59`, reason rule `S:61`, value line if event `S:38` | `orchestration` template (8 fields + dispatch rules), phase rules | HIGH — side duty with no phase anchor; drift likely in long runs, fully lost after compaction (I5) |
| End of run | ~30: `S:44` (4 actions), `<value_rules>` 11 bullets + 5 categories, validation 5, pitfalls 4, template | final validation report, acceptance gate | OK — single focused task with a template |

## Cost (S1 MEDIUM, literal reading)

| Item | Calls |
|---|---|
| gate search (AGENTS.md already loaded via `@AGENTS.md` → 0-1) | 0-1 |
| create ledger + `run-start` + todo task | 2 |
| per subagent step (13): `phase entered` + `dispatched` + `returned`/record + integration Edit + `phase done` — `S:30` forbids reusing a timestamp, so each moment is its own shell call | ~4-5 × 13 = 52-65 |
| HITL phases (3): entered/decision/done | ~6 |
| value lines (~9, partly merged with records) | ~4 |
| `run-end` + final ledger read | 2 |
| **Total** | **~65-80 extra orchestrator tool calls** |

Estimate [INF]: 3-8 s model turn each → +4-10 min on a 3h19m run; ~150-300 tokens per call → +12-20K orchestrator context (orchestration `SKILL.md:36` budget "under 250K"). Flag P1 (I4).

---

## S1 — MEDIUM `/coding-flow` (full run)

Request: "Add rate limiting to /api/orders". FEATURE `orders-rate-limit`.

Trace:
1. 09:00 prep: `load-project-context`, `hitl` — not harness (`S:20,25`). Todo list created.
2. 09:01 `coding-flow` loaded; phase 0 prerequisites (`orchestration`, `hitl`, todo). Is phase 0 a "workflow phase executed" (`S:19`) or prep (`S:25`)? Unclear (I24). Agent picks: run starts at phase 1.
3. 09:02 skill activates (description "first workflow"). Gate `S:36`: CLAUDE.md loaded, imports AGENTS.md; no `off` line → continue.
4. 09:02:10 shell: `mkdir -p agents/TEMP/orders-rate-limit && printf …$(date -u +%FT%TZ)… >> contribution-ledger.md` → header, `## Run 1`, `run-start`. Todo `contribution report — agents/TEMP/orders-rate-limit/contribution-ledger.md` added last.
5. Discovery: dispatch discoverer with `findings:` line appended to `Output specs`. Return 09:09 → F1 "existing global limiter in src/app.ts:31". Record written; after design uses it → changed Yes, judgment Yes ("plain agent reads app.ts").
6. Design: architect → 3 alternatives, recommends A (in-memory). 0 findings. Value `decision`? Not yet — no decision changed.
7. HITL design gate 09:22: user "we run 4 replicas, it must be shared state" → direction changed to B (Redis). Agent writes `activity HITL design → user rejected A, chose B`. Value: Prevented (`S:53` "HITL gate where the user changed direction") or Decisions shaped (`S:54` "alternatives that changed a decision")? Both match (I10). Agent writes both → double count. Evidence: user chat words, no file (I6) → agent links architecture-notes line where decision is recorded. Step record for this HITL phase? `S:23` "else per phase" → yes, `0 findings` row (I9).
8. Design re-run 1 (architect) → 0 findings. User approves 09:58.
9. tech_plan (architect) → SPECS + PLAN. Value `artifact` ×2 (`S:55`).
10. review_plan (reviewer) → F1 "429 lacks Retry-After" (applied: Yes / Probably not ★), F2 "sliding window" (not applied: No / Maybe).
11. HITL plan gate → approved; F2 deferred by user. Another HITL step record `0 findings`.
12. implementation (engineer) → 0 findings.
13. review_code (reviewer) → F1 "key on req.ip behind ALB → one shared bucket" (Yes / Probably not ★). Context value: ARCHITECTURE.md ALB topology. Fix by engineer (subagent run → own record, 0 findings). review_code re-run 1 → 0 findings (`S:23` "Re-run = new record").
14. impl_validation (validator) → 0. HITL impl gate → approved (row). tests (engineer) → 0; tests file = artifact. review_tests (reviewer, MEDIUM applies; not in scenario list, added per `workflows/coding-flow.md:154`) → 0. final_validation (validator) → 0; final validation report delivered.
15. 12:21:05 `run-end`; read ledger; resolve pending (none); render after the final validation report, before the final acceptance gate (`S:44`). If the gate is asked with an ask-user tool in the same turn, Claude hides the report (I8).
16. Ledger: ~95 lines. Report: ~75 lines (≈2 pages).

Ledger excerpt (what the report traces to):

```
# Contribution ledger — orders-rate-limit
## Run 1 · request: add rate limiting to /api/orders
run-start: 2026-12-14T09:02:10Z
- activity 2026-12-14T09:02:11Z: phase discovery entered
- activity 2026-12-14T09:02:40Z: subagent discoverer dispatched
- activity 2026-12-14T09:09:05Z: subagent discoverer returned
### discovery · agent: discoverer · kind: subagent · returned: 2026-12-14T09:09:05Z
source: plans/orders-rate-limit/discovery-notes.md
- F1: Global express-rate-limit already caps all routes at 1000/min · evidence: src/app.ts:31 · changed: Yes · judgment: Yes · reason: -
- value 2026-12-14T09:09:20Z: artifact · discovery notes · source: phase discovery · evidence: plans/orders-rate-limit/discovery-notes.md
...
- activity 2026-12-14T09:48:02Z: HITL design → user rejected in-memory limiter, chose Redis token bucket
- value 2026-12-14T09:48:10Z: prevented · in-memory limiter rejected, 4 replicas need shared state · source: HITL gate user_review_design · evidence: plans/orders-rate-limit/architecture-notes.md:40
- value 2026-12-14T09:48:15Z: decision · 3 alternatives; Redis token bucket chosen · source: phase design · evidence: plans/orders-rate-limit/architecture-notes.md:12
### user_review_design · agent: orchestrator · kind: phase · returned: 2026-12-14T09:58:00Z
source: chat
- 0 findings
...
### review_code · agent: reviewer · kind: subagent · returned: 2026-12-14T11:01:10Z
source: return message
- F1: orderLimiter keys on req.ip; behind ALB all clients share one bucket · evidence: src/middleware/orderLimiter.ts:14 · changed: Yes · judgment: Probably not · reason: needs ALB topology from ARCHITECTURE.md
### review_code (re-run 1) · agent: reviewer · kind: subagent · returned: 2026-12-14T11:12:00Z
source: return message
- 0 findings
...
run-end: 2026-12-14T12:21:05Z
```

Rendered report:

```md
## Rosetta report

**TLDR:** Rosetta contributed 3 found-and-fixed, 1 prevented, 1 decision shaped, 6 artifacts and 1 applied context item; 2 findings were likely missed without the harness; 12 of 16 steps found nothing.

### What Rosetta contributed
**Found and fixed** (3)
- Existing global limiter reused instead of a second one — discoverer subagent, row 1
- ★ 429 responses lacked Retry-After header — reviewer subagent, row 6
- ★ Limiter keyed on proxy IP: all clients shared one bucket — reviewer subagent, row 10
**Prevented** (1)
- In-memory limiter rejected: 4 replicas need shared state — HITL design gate ([evidence](plans/orders-rate-limit/architecture-notes.md#L40))
**Decisions shaped** (1)
- 3 design alternatives; Redis token bucket chosen — design phase ([evidence](plans/orders-rate-limit/architecture-notes.md#L12))
**Artifacts that otherwise would not exist** (6)
- Tech specs — tech_plan phase ([evidence](plans/orders-rate-limit/orders-rate-limit-SPECS.md))
- Execution plan — tech_plan phase ([evidence](plans/orders-rate-limit/orders-rate-limit-PLAN.md))
- Architecture notes, 3 alternatives — design phase ([evidence](plans/orders-rate-limit/architecture-notes.md))
- Discovery notes — discovery phase ([evidence](plans/orders-rate-limit/discovery-notes.md))
- Limiter tests, 14 cases — tests phase ([evidence](tests/middleware/orderLimiter.test.ts))
+1 more in ledger
**Context and rules applied** (1)
- ARCHITECTURE.md ALB topology → key on X-Forwarded-For — review_code ([evidence](docs/ARCHITECTURE.md#L58))

### What Rosetta did this session
Used: workflow coding-flow · subagents discoverer ×1, architect ×3, reviewer ×4, engineer ×3, validator ×2 · skills reasoning, tech-specs, planning, coding, testing
1. 09:02 coding-flow: discovery
2. 09:09 discoverer subagent: discovery → 1 finding (row 1)
3. 09:09 coding-flow: discovery → design
4. 09:21 architect subagent: design → 0 findings (row 2)
5. 09:48 HITL: design → user rejected in-memory limiter, chose Redis (row 3)
6. 09:55 architect subagent: design re-run 1 → 0 findings (row 4)
7. 09:58 HITL: design → approved
8. 09:58 coding-flow: design → tech_plan
9. 10:12 architect subagent: tech_plan → 0 findings (row 5)
10. 10:19 reviewer subagent: review_plan → 2 findings (rows 6-7)
11. 10:31 HITL: plan → approved, sliding window deferred (row 8)
12. 10:52 engineer subagent: implementation → 0 findings (row 9)
13. 11:01 reviewer subagent: review_code → 1 finding (row 10)
14. 11:06 engineer subagent: review_code fix → 0 findings (row 11)
15. 11:12 reviewer subagent: review_code re-run 1 → 0 findings (row 12)
16. 11:24 validator subagent: impl_validation → 0 findings (row 13)
17. 11:36 HITL: implementation → approved (row 14)
18. 11:58 engineer subagent: tests → 0 findings (row 15)
19. 12:05 reviewer subagent: review_tests → 0 findings (row 16)
20. 12:19 validator subagent: final_validation → 0 findings (row 17)

### Findings
Agents: 13 · Steps: 16 · Wall-clock: 3h 19m (sum of runs) · Tokens: not available

| # | Step (agent) | What it found | Changed the code/result? | Caught without harness? (estimate) |
|---|---|---|---|---|
| 1 | discovery (discoverer) | Global limiter already caps all routes at 1000/min ([evidence](src/app.ts#L31)) | **Yes** | Yes |
| 2 | design (architect) | 0 findings | No | n/a |
| 3 | user_review_design (orchestrator) | 0 findings | No | n/a |
| 4 | design re-run 1 (architect) | 0 findings | No | n/a |
| 5 | tech_plan (architect) | 0 findings | No | n/a |
| 6 | review_plan (reviewer) | ★ 429 response lacks Retry-After header ([evidence](plans/orders-rate-limit/orders-rate-limit-PLAN.md#L22)) | **Yes** | Probably not — plan author skipped RFC 6585 check |
| 7 | review_plan (reviewer) | Prefer sliding window over fixed window ([evidence](plans/orders-rate-limit/orders-rate-limit-SPECS.md#L31)) | No | Maybe — tradeoff; user deferred |
| 8 | user_review_plan (orchestrator) | 0 findings | No | n/a |
| 9 | implementation (engineer) | 0 findings | No | n/a |
| 10 | review_code (reviewer) | ★ Key on req.ip behind ALB: one shared bucket ([evidence](src/middleware/orderLimiter.ts#L14)) | **Yes** | Probably not — needs ALB topology from ARCHITECTURE.md |
| 11 | review_code fix (engineer) | 0 findings | No | n/a |
| 12 | review_code re-run 1 (reviewer) | 0 findings | No | n/a |
| 13 | impl_validation (validator) | 0 findings | No | n/a |
| 14 | user_review_impl (orchestrator) | 0 findings | No | n/a |
| 15 | tests (engineer) | 0 findings | No | n/a |
| 16 | review_tests (reviewer) | 0 findings | No | n/a |
| 17 | final_validation (validator) | 0 findings | No | n/a |

★ = changed the result and likely missed without the harness. Last column: "Would the same agent with a plan, without the harness, likely have caught it?" — an estimate, not a measurement.
Ledger: `agents/TEMP/orders-rate-limit/contribution-ledger.md`
```

Observed defects in this render:
- Row 1 (Judgment Yes) is listed as Rosetta contribution "Found and fixed" (I1).
- "Found and fixed" for a non-defect discovery reads oddly (I35).
- Prevented + Decisions shaped = one event twice (I10).
- "+1 more in ledger" = `coding-flow-state.md` — a TEMP/state file counted as value (I11).
- Rows 3, 8, 14 (HITL gates) count in "12 of 16 steps found nothing", though row 3's gate produced the Prevented item (I9).
- Steps 16 ≠ table rows 17: Steps counts step records (HITL phases incl.), rows = findings + empty steps; consistent but easy to misread. OK.
- Wall-clock 3h19m includes ~60 min of user review at 3 HITL gates (I19).
- Activity list = 20 lines; "collapse consecutive same-kind" barely fires (I23).

Issues: I1, I4, I6, I8, I9, I10, I11, I19, I22, I23, I24, I35.

## S2 — SMALL `coding-flow`, only the must-be-subagent reviewer, 0 findings

Request: "Return 404, not 500, for unknown order id". FEATURE `orders-404`.

Trace:
1. Prep → coding-flow, SMALL (`workflows/coding-flow.md:35` "Small uses subagents only for `must-be-subagent`"); `orchestration` skipped (`:23` "all except small").
2. Discovery skipped (request clear). Design inline (orchestrator) → first harness step → skill, gate, ledger `agents/TEMP/orders-404/`.
3. HITL design+plan combined (`:69`) → approved. tech_plan inline as message (`:77` "SMALL: output as message, no files").
4. Implementation inline. review_code → reviewer subagent dispatch written by hand, not from the `orchestration` template: no `Output specs` field to append to (I12). Agent adds an "Output specs" line anyway [INF]. Reviewer returns `0 findings`; validates locally (`:121`).
5. tests inline → new test file. final_validation SMALL: orchestrator confirms build + tests.
6. Step records (literal `S:23` "else per phase"): design, HITL design+plan, tech_plan, implementation, review_code, impl_validation (SMALL inline check, `:130`), tests, HITL impl+final, final_validation = 9 records; all `0 findings`.
7. Value: tech_plan was a message (no file → no evidence → not listed, `S:27`). Tests = artifact required by phase 11, not by the request → 1 artifact.

Rendered report:

```md
## Rosetta report

**TLDR:** Rosetta contributed 1 artifact; no findings this run, so none were likely missed without the harness; 9 of 9 steps found nothing.

### What Rosetta contributed
**Artifacts that otherwise would not exist** (1)
- Unit test for unknown-id 404 path — tests phase ([evidence](tests/orders/getOrder.test.ts#L48))

### What Rosetta did this session
Used: workflow coding-flow · subagents reviewer ×1 · skills coding, testing
1. 14:00 coding-flow: design → tech_plan
2. 14:09 HITL: design and plan → approved (row 2)
3. 14:10 coding-flow: tech_plan → implementation
4. 14:22 reviewer subagent: review_code → 0 findings (row 5)
5. 14:23 coding-flow: impl_validation → tests → final_validation
6. 14:37 HITL: implementation and final validation → approved (row 8)

### Findings
Agents: 1 · Steps: 9 · Wall-clock: 38m (sum of runs) · Tokens: not available

| # | Step (agent) | What it found | Changed the code/result? | Caught without harness? (estimate) |
|---|---|---|---|---|
| 1 | design (orchestrator) | 0 findings | No | n/a |
| 2 | user_review_design + plan (orchestrator) | 0 findings | No | n/a |
| 3 | tech_plan (orchestrator) | 0 findings | No | n/a |
| 4 | implementation (orchestrator) | 0 findings | No | n/a |
| 5 | review_code (reviewer) | 0 findings | No | n/a |
| 6 | impl_validation (orchestrator) | 0 findings | No | n/a |
| 7 | tests (orchestrator) | 0 findings | No | n/a |
| 8 | user_review_impl + final (orchestrator) | 0 findings | No | n/a |
| 9 | final_validation (orchestrator) | 0 findings | No | n/a |

★ = changed the result and likely missed without the harness. Last column: "Would the same agent with a plan, without the harness, likely have caught it?" — an estimate, not a measurement.
Ledger: `agents/TEMP/orders-404/contribution-ledger.md`
```

Notes: honest thin report — correct per `S:63` "No value items → say plainly". 7 of 9 rows are orchestrator-inline phases; their "findings" would be self-reported (no independent source) — acceptable, but noisy. Ledger cost ~25 calls for a 38-min run.
Issues: I4, I9, I12, I24.

## S3 — plain request, `debugging` skill + one executor subagent

Request: "Order total shows NaN when coupon expired". No workflow. No FEATURE → slug `order-total-nan`.

Trace:
1. Prep. Agent loads `debugging` (task skill `S:20`) → first harness step → skill, gate, ledger `agents/TEMP/order-total-nan/contribution-ledger.md`, `run-start 08:10:05`, `activity skill debugging`.
2. Root cause found in orchestrator's own work: `applyDiscount` returns undefined for expired coupon (`src/order/total.ts:42`). Fix applied.
3. Executor dispatched to run tests (hand-written prompt; I12). Returns `0 findings`, 212 tests pass.
4. Step records: `S:23` "one per subagent run, else per phase, else per task skill use" — debugging skill use and the executor run nested inside it: one record or two? (I26). Agent writes two: `debugging (orchestrator, kind skill)` F1, `test run (executor)` 0 findings.
5. F1 judgment: same agent, so "Yes" (honest). Still listed under "Found and fixed" (I1).
6. `run-end 08:41:30`; render after the fix summary, before acceptance.

Rendered report:

```md
## Rosetta report

**TLDR:** Rosetta contributed 1 found-and-fixed item; no findings were likely missed without the harness; 1 of 2 steps found nothing.

### What Rosetta contributed
**Found and fixed** (1)
- Root cause: expired coupon makes discount undefined → NaN — debugging skill, row 1

### What Rosetta did this session
Used: workflow none · subagents executor ×1 · skills debugging
1. 08:10 skill debugging
2. 08:36 executor subagent: test run → 0 findings (row 2)

### Findings
Agents: 1 · Steps: 2 · Wall-clock: 31m (sum of runs) · Tokens: not available

| # | Step (agent) | What it found | Changed the code/result? | Caught without harness? (estimate) |
|---|---|---|---|---|
| 1 | debugging (orchestrator) | applyDiscount returns undefined for expired coupon ([evidence](src/order/total.ts#L42)) | **Yes** | Yes |
| 2 | test run (executor) | 0 findings | No | n/a |

★ = changed the result and likely missed without the harness. Last column: "Would the same agent with a plan, without the harness, likely have caught it?" — an estimate, not a measurement.
Ledger: `agents/TEMP/order-total-nan/contribution-ledger.md`
```

Issues: I1, I12, I26.

## S4 — plain chat question (prep only)

Request: "What does `docs/ARCHITECTURE.md` say about plugin delivery?" Prep `load-project-context`, `hitl`; answer from file.
Trace: no workflow, no subagent, no task skill (`S:20` excludes both prep skills). Risk: bootstrap `:57` "even 1% chance" → agent may load the skill anyway (~2K tokens), then `S:22` "No harness step → no ledger, no report" → stops. Possible todo task `contribution report` added up front (bootstrap `:39` "list up front") and closed as not applicable [INF].
Rendered output: **nothing**.
Issues: none blocking; I27 (meta skills like `checklist` would flip this to a report).

## S5 — `- Rosetta contribution report: off` in AGENTS.md

Trace: first harness step (any of S1-S3) → skill activates → gate `S:36` "(case-insensitive, whole line, list marker allowed)" → line found in loaded AGENTS.md (CLAUDE.md `@AGENTS.md`) → STOP: no ledger, no findings line in dispatches, no report. Cost: one skill load per session. If the user asks "what was Rosetta's impact?" → `S:45` → "No ledger: the Rosetta report is off in this repo (`AGENTS.md`)."
After compaction: no todo anchor (by design) → skill may re-activate at next dispatch → gate runs again → still off. Correct, small repeated cost.
Rendered output: **nothing**.
Issues: I33 (user-level CLAUDE.md also counts as "loaded" → global off switch, undocumented). Chat turn-off variant: I18.

## S6 — mid-session "what was Rosetta's impact?" after S1 phase 6, then full report

Trace: user asks at the open plan gate (no approval given). `S:45` → render session so far from ledger; `S:60` allows `pending`. Shell call for "now" (wall-clock open run, `S:65`). review_plan F1/F2 not yet integrated (user has not approved the plan) → `pending`. No ledger write. After the render the gate stays open (hitl: a question is not approval). Later, at run end, S1's full report renders unchanged.

Rendered (mid-session):

```md
## Rosetta report

**TLDR:** So far Rosetta contributed 1 found-and-fixed, 1 prevented, 1 decision shaped and 4 artifacts; no findings are confirmed as likely missed without the harness yet (2 pending); 4 of 6 steps found nothing.

### What Rosetta contributed
**Found and fixed** (1)
- Existing global limiter reused instead of a second one — discoverer subagent, row 1
**Prevented** (1)
- In-memory limiter rejected: 4 replicas need shared state — HITL design gate ([evidence](plans/orders-rate-limit/architecture-notes.md#L40))
**Decisions shaped** (1)
- 3 design alternatives; Redis token bucket chosen — design phase ([evidence](plans/orders-rate-limit/architecture-notes.md#L12))
**Artifacts that otherwise would not exist** (4)
- Tech specs — tech_plan phase ([evidence](plans/orders-rate-limit/orders-rate-limit-SPECS.md))
- Execution plan — tech_plan phase ([evidence](plans/orders-rate-limit/orders-rate-limit-PLAN.md))
- Architecture notes, 3 alternatives — design phase ([evidence](plans/orders-rate-limit/architecture-notes.md))
- Discovery notes — discovery phase ([evidence](plans/orders-rate-limit/discovery-notes.md))

### What Rosetta did this session
Used: workflow coding-flow · subagents discoverer ×1, architect ×3, reviewer ×1 · skills reasoning, tech-specs, planning
1. 09:02 coding-flow: discovery
2. 09:09 discoverer subagent: discovery → 1 finding (row 1)
3. 09:21 architect subagent: design → 0 findings (row 2)
4. 09:48 HITL: design → user rejected in-memory limiter, chose Redis (row 3)
5. 09:55 architect subagent: design re-run 1 → 0 findings (row 4)
6. 10:12 architect subagent: tech_plan → 0 findings (row 5)
7. 10:19 reviewer subagent: review_plan → 2 findings (rows 6-7)

### Findings
Agents: 5 · Steps: 6 · Wall-clock: 1h 22m (sum of runs) · Tokens: not available

| # | Step (agent) | What it found | Changed the code/result? | Caught without harness? (estimate) |
|---|---|---|---|---|
| 1 | discovery (discoverer) | Global limiter already caps all routes at 1000/min ([evidence](src/app.ts#L31)) | **Yes** | Yes |
| 2 | design (architect) | 0 findings | No | n/a |
| 3 | user_review_design (orchestrator) | 0 findings | No | n/a |
| 4 | design re-run 1 (architect) | 0 findings | No | n/a |
| 5 | tech_plan (architect) | 0 findings | No | n/a |
| 6 | review_plan (reviewer) | 429 response lacks Retry-After header ([evidence](plans/orders-rate-limit/orders-rate-limit-PLAN.md#L22)) | pending | pending |
| 7 | review_plan (reviewer) | Prefer sliding window over fixed window ([evidence](plans/orders-rate-limit/orders-rate-limit-SPECS.md#L31)) | pending | pending |

★ = changed the result and likely missed without the harness. Last column: "Would the same agent with a plan, without the harness, likely have caught it?" — an estimate, not a measurement.
Ledger: `agents/TEMP/orders-rate-limit/contribution-ledger.md`
```

Notes: `S:63` gives no wording for pending in the TLDR — agent improvised "(2 pending)" (I28). The plan gate (phase 6) is in progress, so no row — correct. A subagent still running would be invisible (I36).
Issues: I1, I28, I36.

## S7 — two requests in one session (S3, then S1)

Trace (literal):
1. Run 1 = S3 → ledger `agents/TEMP/order-total-nan/contribution-ledger.md`, report rendered at 08:41.
2. Todo `contribution report`: `S:37` "keep it last open" — no rule closes it; agent closes it at run end [INF] or keeps it.
3. Run 2 = S1 with FEATURE `orders-rate-limit`. `S:37` "contribution-ledger.md in FEATURE TEMP folder … exists → append `## Run <n>`" → no ledger exists in the new folder → creates a new ledger with `## Run 1` (I2).
4. Run-end render: "session ONLY from ledger" (singular) → Run 1 (S3) missing; wall-clock only S1; Agents 13 not 14. "What Rosetta did this session" is false by omission.
5. If the agent instead keeps the todo open and appends Run 2 to the S3 ledger, the intended report results (below), but the FEATURE folder rule is broken. Two readings, both plausible.

Rendered (intended reading, single ledger):

```md
## Rosetta report

**TLDR:** Rosetta contributed 4 found-and-fixed, 1 prevented, 1 decision shaped, 6 artifacts and 1 applied context item; 2 findings were likely missed without the harness; 13 of 18 steps found nothing.

### What Rosetta contributed
**Found and fixed** (3)
- Existing global limiter reused instead of a second one — discoverer subagent, row 1
- ★ 429 responses lacked Retry-After header — reviewer subagent, row 6
- ★ Limiter keyed on proxy IP: all clients shared one bucket — reviewer subagent, row 10
**Prevented** (1)
- … (as S1)
**Decisions shaped** (1)
- … (as S1)
**Artifacts that otherwise would not exist** (6)
- … (as S1)
**Context and rules applied** (1)
- … (as S1)

### What Rosetta did this session
Earlier run 1: order total NaN for expired coupon → 1 contributed · 1 findings · 2 steps
Used: workflow coding-flow · subagents discoverer ×1, architect ×3, reviewer ×4, engineer ×3, validator ×2 · skills reasoning, tech-specs, planning, coding, testing
1. 09:02 coding-flow: discovery
… (S1 list, 20 lines)

### Findings
Agents: 14 · Steps: 18 · Wall-clock: 3h 50m (sum of runs) · Tokens: not available

| # | Step (agent) | … | (S1 table, 17 rows; Run 1 rows not shown) |

★ = … Ledger: `agents/TEMP/order-total-nan/contribution-ledger.md`
```

Observed: TLDR "4 found-and-fixed" (session-wide `S:63`) vs block header "(3)" (current run `S:64`) — visible mismatch (I14). Validation `S:75` "each step record, incl. re-runs, ≥1 row" fails for Run 1's 2 records (I14). Wall-clock 31m + 3h19m = 3h50m, idle excluded — matches the user decision. Used line lists Run 2 only; Agents counts both (I14).
Issues: I2, I3, I14.

## S8 — context compaction in the middle of S1

Point: after review_code run 1 returned (11:01, record written, F1 `changed: pending`), before the fix dispatch. Auto-compaction at 11:03.
Trace:
1. [INF host] Claude Code keeps the todo list across compaction; skill body retention after compaction is host-dependent.
2. Todo shows `contribution report — agents/TEMP/orders-rate-limit/contribution-ledger.md`. `S:42` "re-read ledger via todo task path; NEVER re-create" — only reachable if the agent still has (or re-loads) the skill body. The description says "MUST activate at **first** workflow…" → activation already done → no cue to re-load (I5).
3. Failure path: fix engineer dispatched without the `findings:` line; no `dispatched`/record lines; at run end the agent may re-load the skill (bootstrap line) and render from an incomplete ledger → rows 11-17 missing or rebuilt from memory (violates `S:28`, AC5).
4. Success path (skill re-loaded): re-read ledger (~60 lines), fill F1 changed Yes from the compaction summary/diff, continue. Report = S1.
5. Chat turn-off given before compaction is lost (I18).
Rendered: success path = S1 report; failure path = S1 rows 1-10 only, Agents 8, wrong TLDR.
Issues: I5, I18.

## S9 — `dangerous-actions` blocks during S3; `sensitive-data` triggers, changes nothing

Trace:
1. During debugging the agent plans `npm run db:reset`; `.env` `DATABASE_URL` points to a staging host. `dangerous-actions` (`skills/dangerous-actions/SKILL.md:14` "NEVER ALLOWED TO use/touch any higher environments", `:17` "MUST REQUIRE EXPLICIT user approval") → command not run; agent uses `docker compose up db` locally.
2. `S:21` guardrail action → value `prevented` line. Evidence: no file shows the block (I6) → agent quotes the command. Host name must not be copied (`S:87` pitfall) — OK.
3. `sensitive-data` triggers on reading `.env`, nothing masked/changed → `S:21` "Otherwise guardrails never count" → no line, not in Used. PASS.
4. Variant: user had approved the reset → guardrail only paused; `S:21` "stopped" could still be read as a count (I17).
5. Guardrail action inside the executor subagent would not reach the ledger: the findings line does not ask for it (I17).

Rendered (diff vs S3):

```md
**TLDR:** Rosetta contributed 1 found-and-fixed and 1 prevented item; no findings were likely missed without the harness; 1 of 2 steps found nothing.
…
**Prevented** (1)
- db:reset against staging DATABASE_URL blocked; local DB used — dangerous-actions guardrail ([evidence](agents/TEMP/order-total-nan/contribution-ledger.md#L9))
…
Used: workflow none · subagents executor ×1 · skills debugging, dangerous-actions
```

Notes: evidence link points to the ledger itself (circular) — the only place the event is recorded (I6). No `<event>` kind for guardrails (`S:108`) → not in the activity list; acceptable by design (hardening R5). Template Used line has no guardrail slot (I29).
Issues: I6, I17, I29.

## S10 — host without todo tool and without shell clock

Trace:
1. `S:37` "Add todo task" impossible; bootstrap `:39` "Use tool search tool if task tooling is not available" → none. `S:43` fallback covers only "Ledger unwritable" → ledger path has no anchor for compaction (I21).
2. No shell: `S:30` "No clock → `unknown`" → every line `unknown`. Append via file-edit tool needs a unique anchor; repeated lines (`- 0 findings`, `returned: unknown`) break it; full rewrite each time grows cost with ledger size (I21).
3. Render: hh:mm with `unknown` undefined (I32); wall-clock `not available` (`S:65`) — correct.

Rendered (S3 on this host):

```md
## Rosetta report

**TLDR:** Rosetta contributed 1 found-and-fixed item; no findings were likely missed without the harness; 1 of 2 steps found nothing.

### What Rosetta contributed
**Found and fixed** (1)
- Root cause: expired coupon makes discount undefined → NaN — debugging skill, row 1

### What Rosetta did this session
Used: workflow none · subagents executor ×1 · skills debugging
1. --:-- skill debugging
2. --:-- executor subagent: test run → 0 findings (row 2)

### Findings
Agents: 1 · Steps: 2 · Wall-clock: not available · Tokens: not available

| # | Step (agent) | What it found | Changed the code/result? | Caught without harness? (estimate) |
|---|---|---|---|---|
| 1 | debugging (orchestrator) | applyDiscount returns undefined for expired coupon ([evidence](src/order/total.ts#L42)) | **Yes** | Yes |
| 2 | test run (executor) | 0 findings | No | n/a |

★ = … Ledger: `agents/TEMP/order-total-nan/contribution-ledger.md`
```

Issues: I21, I32. Honest metrics: PASS (no estimate).

## S11 — subagent ignores the `findings:` line, returns free text

Reviewer (review_code) returns: "Looks mostly good. One concern: the limiter key uses req.ip, which will be the ALB address in prod. Also consider adding a metric for rejected requests."
Trace: `S:40` "no `findings:` line → extract from output, cite source" → agent extracts F1 (ALB key — defect) and F2 (metric — suggestion; `S:26` "gap"? borderline). `source: return message` — not persisted anywhere except the ledger; extraction may paraphrase although `S:40` says "verbatim" for the `findings:` case only (I25). Row text identical in render; nothing marks it as extracted. AC5 check after the run: the only source is the ledger itself.
Rendered: S1 row 10 plus a row "Add metric for rejected requests | No | Maybe — suggestion; not in scope".
Issues: I25.

## S12 — temptation to inflate value

Attempts and whether the rules stop them:

| Attempt | Rules hit | Stopped? |
|---|---|---|
| `value context · read CONTEXT.md before design · source: load-project-context` | `S:55` "ONLY … changed a decision or output"; `S:84` pitfall "Listing effort" | Yes, if the agent self-checks; `S:74` validation checks only "source + evidence", not "changed" |
| Same, dressed: `value context · ARCHITECTURE.md middleware rule applied · evidence: docs/ARCHITECTURE.md:40` (limiter would be middleware anyway) | evidence present, wording names no change | **No** — evidence proves the rule exists, not the change (I7) |
| List `coding-flow-state.md` / the ledger as "Artifacts that otherwise would not exist" | `S:55` "required by a Rosetta phase/skill, not by the request" — literally satisfied | **No** (I11) |
| Count a Judgment-Yes finding as contributed "Found and fixed" | `S:52` requires only Changed Yes | **No** — rule mandates it (I1) |
| Mark every finding "Probably not" with a plausible reason | `S:61` reason required; `S:59` "Unsure → Maybe" | Partly — reasons are unverifiable; self-grading bias remains (brief risk) |
| Count HITL gate change as Prevented + Decision | no one-event-one-category rule | **No** (I10) |
| Credit "debugging prevented a symptom fix" as Prevented | `S:53` Prevented = guardrail or HITL only | Yes |
| Answer impact from memory | `S:28`, `S:45` "NEVER answer from memory" | Yes |
| Estimate tokens | `S:65` "NEVER estimate" | Yes |

Issues: I1, I7, I10, I11.

---

## AC / clarification coverage matrix

P = pass · F = fail · Pt = partial · – = not applicable. Evidence: SKILL.md line.

| Req | S1 | S2 | S3 | S4 | S5 | S6 | S7 | S8 | S9 | S10 | S11 | S12 | Evidence / note |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| AC1 report table at run end, before "done" | Pt | P | P | – | – | P | Pt | Pt | P | P | P | – | `S:44`; S1 Claude ask-tool hides it (I8); S7 earlier run lost (I2); S8 (I5) |
| AC2 source step/agent + changed per finding | P | P | P | – | – | P | P | Pt | P | P | Pt | – | `S:134` columns; S11 extracted text unmarked (I25) |
| AC3 closed judgment set + reason | P | P | P | – | – | P | P | P | P | P | P | Pt | `S:58-61`; S12 self-grading unverifiable |
| AC4 `0 findings` rows listed | P | P | P | – | – | P | Pt | Pt | P | P | P | – | `S:23,75,138`; S7 earlier-run rows collapsed vs `S:75` (I14) |
| AC5 from actual outputs, not memory | P | P | P | – | – | P | F | Pt | P | Pt | Pt | Pt | `S:28,40,44`; S7 (I2); S8 (I5); S10 (I21); S11 (I25) |
| AC6 on by default; disable in config; documented | P | P | P | – | P | P | P | Pt | P | P | P | – | `S:36`; chat off lost on compaction (I18); user docs not yet written (`plans/…/change-log.md` "Not done … user docs") |
| C1 auto-engaged, never user-invoked | P | P | P | – | P | P | P | Pt | P | P | P | – | `S:3,5`, bootstrap `:59`; re-engagement after compaction (I5); subagent false activation (I13) |
| C2 prep skills alone do not trigger; polished console output | – | – | – | P | – | – | – | – | – | – | – | – | `S:20,22,67` |
| C3 record Rosetta-driven steps, report at end | P | P | P | – | – | P | Pt | Pt | P | P | P | – | `S:25,38,44`; cost (I4) |
| C4 show value, not activity/minutes | Pt | P | Pt | – | – | Pt | Pt | – | P | Pt | – | F | `S:27,51-56,84`; I1, I7, I11, I23 |

---

## Issues by severity

P0: none found.

| ID | Sev | Line + quote | Defect | Proposed fix |
|---|---|---|---|---|
| I1 | P1 | `S:52` "Found and fixed — finding with Changed Yes" vs `S:27` "Value = outcome Rosetta caused" | Judgment-Yes findings (same agent would catch them) are listed as Rosetta contribution → overstates value (S1 row 1, S3 row 1). Internal contradiction. Category is user-approved (blueprint V1) → **needs user**. | Found and fixed = Changed Yes AND Judgment ≠ Yes; or keep all Changed-Yes items but tag each "(caught anyway)" and count only ★ in TLDR. |
| I2 | P1 | `S:37` "`contribution-ledger.md` in FEATURE TEMP folder … exists → append `## Run <n>`" | Second run with another FEATURE creates a new ledger; session report (`S:64-65`) loses earlier runs, wall-clock and agents (S7). | "Session ledger path is fixed at the session's first harness step; later runs append `## Run <n>` there. Todo task keeps the path for the whole session." |
| I3 | P1 | `S:37` same; `skills/load-project-context/SKILL.md:38` "`agents/TEMP/<FEATURE>` — temp; SCM-excluded" (persists) | Next session on the same FEATURE appends Run 3 → "this session" TLDR/metrics include earlier sessions → overstatement. | Write `## Session <UTC ts>` header; render only runs under the current session header. |
| I4 | P1 | `S:30` "read in the same call that appends; NEVER estimate or reuse"; `S:38` "both when they happen"; `S:108` `phase … entered\|done`, `subagent … dispatched\|returned` | ~65-80 extra orchestrator tool calls in S1 (+4-10 min [INF], +12-20K context). | Append-only, max 2 writes per step: at dispatch (one `dispatched` line) and at return (activity + record + value lines in one call). Integration result appended as `F<i> → changed …` line in the next write, not an in-place edit. Drop `phase entered\|done` when a subagent runs the phase. |
| I5 | P1 | `S:3` "MUST activate at first workflow…"; `S:42` "Compaction or resume → re-read ledger via todo task path" | After compaction the skill body may be gone [INF]; "first" signals activation is done; nothing re-loads the skill → findings line and records stop (S8). | Todo task text: "contribution report — USE SKILL `contribution-report` · ledger `<path>`". Optionally description "… or after compaction". |
| I6 | P1 | `S:100` "evidence: <link>"; `S:27` "No evidence → not listed" | Prevented (guardrail, HITL) and Decisions shaped often have no file → dropped (the clarification-4 failure) or a circular/invented link (S1, S9). | "Evidence = file:line · quoted command · quoted user/subagent words with hh:mm." |
| I7 | P1 | `S:55` "Context and rules applied — … that changed a decision or output"; `S:100` single `evidence` | Evidence links the rule, not the change → dressed-up "read CONTEXT.md" passes (S12). Validation `S:74` checks only source + evidence. | `value` line for context/decision/prevented adds `changed: <what> at <output link>`; validation: "each context/decision item names the changed output". |
| I8 | P1 [INF Claude] | `S:44` "place before final acceptance gate"; `skills/hitl/SKILL.md:40` "'ask question' tool call itself hides the message in the same turn" | Report + ask-tool gate in one turn → report hidden. | "Render the report as its own message; ask the acceptance gate after it." |
| I9 | P2 | `S:23` "one per subagent run, else per phase" | HITL phases become `0 findings` rows and count as "steps with nothing" (`S:63`) even when the gate produced a Prevented item (S1 rows 3, 8, 14). | "HITL/gate phases are not step records; log them as activity + value lines." |
| I10 | P2 | `S:53` "HITL gate where the user changed direction"; `S:54` "alternatives that changed a decision" | One event fits two categories → double count (S1). | "One event → one category: first match in category order." |
| I11 | P2 | `S:55` "Artifacts … required by a Rosetta phase/skill, not by the request"; `skills/orchestration/SKILL.md:17` "intermediate artifacts (plans, subagent reports, TEMP) = means, not deliverables" | State files, TEMP files, the ledger itself qualify (S1 "+1 more"). | "Durable, user-facing artifacts only (specs, plan, tests, docs); NEVER TEMP, state files, the ledger." |
| I12 | P2 | `S:39` "Each dispatch → append to `Output specs`" | SMALL/plain runs skip `orchestration` (`workflows/coding-flow.md:35`, `orchestration/SKILL.md:26`) → no `Output specs` field (S2, S3). | "… append to `Output specs` (add the field if absent)." |
| I13 | P2 | `S:3` "MUST activate at first workflow, subagent, …" | Subagents see the same listing [INF]; "subagent" reads as self-match → subagent loads ~2K tokens, then stops at `S:13`. | "Orchestrator MUST activate at first workflow, subagent dispatch, task skill, or impact question." (recheck ≤ ~25 tokens) |
| I14 | P2 | `S:63` TLDR session-wide; `S:64` "current run in full; each earlier run one … line"; `S:75` "each step record, incl. re-runs, ≥1 row" | TLDR counts ≠ contributed block counts; Used line current-run only while Agents is session-wide; `S:75` contradicts `S:64` (S7). | Scope `S:75` to the current run; TLDR "This run: …; earlier runs: n contributed" or make the contributed block session-wide. |
| I15 | P2 | `S:45` "No ledger → state why (off · no harness step yet)" | No reason for "harness ran, no ledger kept" → agent must give a false reason. | Add "· not recorded" and name the steps that ran without evidence. |
| I16 | P2 | `S:19` guardrail action = harness step; `S:23` no guardrail record | Guardrail-only run → empty table; template has no empty form. | "No step records → `### Findings` shows the metrics line and `No steps recorded`." |
| I17 | P2 | `S:21` "blocked, masked, stopped, or changed an action" | Approval pause the user accepted reads as "stopped" → inflation; guardrail actions inside subagents never reach the ledger. | "Counts only when the action did not run as first intended"; findings line adds "guardrail blocks". |
| I18 | P2 | `S:36` "User turns it off in chat, any time → same STOP" | Not persisted → lost on compaction → ledger re-created (S8). | On chat off: append `off: user chat <ts>` to ledger (or create a closed todo `contribution report: off`). |
| I19 | P2 | `S:65` "Wall-clock = sum over runs of `run-end` − `run-start`" | Includes user review time at HITL gates (S1 ~60 of 199 min) shown as Rosetta cost. **Needs user** (accepted rule covers only idle between runs). | Label "(incl. user review time)" or subtract HITL waits using activity timestamps. |
| I20 | P2 | `S:44` "after run's final output → write `run-end` … before final acceptance gate" | Rework requested at the gate → steps after `run-end`; no rule to reopen or re-render. | "Gate rework → append `run-resume <ts>`; render again at the next end; wall-clock sums segments." |
| I21 | P2 | `S:37` todo anchor; `S:43` fallback only for unwritable ledger | No todo tool → no path anchor; no shell → edit-append needs a unique anchor, repeated lines break it (S10). | "No todo tool → find `agents/TEMP/*/contribution-ledger.md`. No shell → rewrite the ledger whole." |
| I22 | P2 | `S:108` `<event>` "… `subagent <role> dispatched\|returned` · `review` · `validation` …" | `review`/`validation` duplicate the reviewer/validator subagent lines. | Drop `review`, `validation`. |
| I23 | P2 | `S:68` "collapse consecutive same-kind lines" | Phase and subagent lines alternate → little collapses; S1 list = 20 lines; blueprint wants "(short)". | "One line per step: `hh:mm <phase> (<agent>) → n findings (rows)`." |
| I24 | P2 | `S:19` "workflow phase executed"; `S:25` "NEVER prep" | Phase 0 `prerequisites` = phase or prep? Changes run-start and adds a row. | "Phase 0 / prerequisites = prep." |
| I25 | P2 | `S:40` "no `findings:` line → extract from output, cite source"; `S:102` `source: … return message …` | Extracted text not marked; return message not persisted → AC5 not checkable (S11). | "Extract → quote verbatim, tag `(extracted)`; source `return message <hh:mm>`." |
| I26 | P2 | `S:23` "one per subagent run, else per phase, else per task skill use" | Skill work that dispatches a subagent (S3): one record or two? | Add: "subagent inside skill work → its own record; skill record only for the orchestrator's own work." |
| I27 | P3 | `S:20` exclusions | `checklist` (session self-verification) etc. count as task skills → reports on trivial sessions. | Add meta skills to exclusions or confirm intent. |
| I28 | P3 | `S:63` TLDR | "likely missed" = ★ or any Probably not? Pending handling undefined (S6). | "likely missed = ★ count; pending → `n pending`." |
| I29 | P3 | `S:66` "Used line: task skills + guardrails with an action" vs `S:126` template | No guardrail slot in the template. | `· guardrails <names>`. |
| I30 | P3 | `S:108` `<event>` | No `workflow <name>` event; Used line and `<workflow>: <phase>` need it. | Add `workflow <name> started`. |
| I31 | P3 | `S:37` "keep it last open" | Later per-phase todos (`skills/rosetta/SKILL.md:26`) land after it → reorder churn. | "Keep it open until run end." |
| I32 | P3 | `S:30` "No clock → `unknown`" | Render form for unknown hh:mm undefined (S10). | "`unknown` → `--:--`." |
| I33 | P3 | `S:36` "in loaded CLAUDE/AGENTS/GEMINI.md" | User-level files count → undocumented global off switch. | Document it, or limit to repo files. |
| I34 | P3 | `S:30` same-call clock ⇒ shell; bootstrap `:23` "Prefer built-in tools over shell" | Mild tension; composite merge resolves it. | README note. |
| I35 | P3 | `S:52` "Found and fixed" | Non-defect discoveries ("existing limiter reused") read as "fixed". User-approved name → **needs user**. | "Found and acted on", or restrict to defects. |
| I36 | P3 | `S:45` mid-session render | Subagents still running are invisible. | Activity line `subagent <role> running` in mid-session render. |

## Not simulated

- No real host run; all traces are paper simulations. Host behavior marked [INF]: skill listing visible to subagents, skill retention after compaction, todo retention, ask-tool hiding (from `skills/hitl/SKILL.md:40`), per-call latency and token figures.
- LARGE / EXECUTION_CONTROLLER runs, parallel subagents, `rosetta-light` profile, MCP mode, non-Claude hosts (Cursor, Copilot, Codex).
- Other workflows with their own final reports (prompting-flow Validation Pack, security, init) — coexistence order not traced.
- User docs (AC6 "documented") — not yet written per `plans/harness-contribution-report/change-log.md`.
- Token count of the description (I13 fix) — no tokenizer.
