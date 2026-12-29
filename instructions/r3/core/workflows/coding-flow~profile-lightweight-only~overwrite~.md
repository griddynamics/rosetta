---
name: coding-flow
description: "Light coding workflow: features, fixes, refactors, unit tests, etc.; scales small to large."
tags: ["workflow"]
baseSchema: docs/schemas/workflow.md
---

<coding_flow>

<path>

1. MUST USE SKILL `orchestration` first; it sizes the request. Already loaded → size again now, as a `coding-flow` request. `size=SMALL|MEDIUM|LARGE` given by the user wins.
2. SMALL or MEDIUM → its `<relay>` is the whole workflow, except in 4.
3. LARGE → `<coding_flow_phases>` below.
4. SMALL or MEDIUM, but `orchestration` sends you to `assets/o-general.md` → 3 as well, with the column of its size.
5. In the phases, a plan or tech spec that the user approved already IS the result of phases 1 to 3, as far as it goes: NEVER write it again or ask for its approval again.

**`orchestration` sends you to its `<relay>` → STOP READING HERE: everything below, from the prerequisites to the last phase, its state, spec and plan files included, is NOT for you.**

</path>

<coding_flow_phases applies="ONLY when orchestration sent you to assets/o-general.md">

<description_and_purpose>

Problem: Unstructured coding leads to scope drift, missing validation, autonomous runaway, and misaligned deliverables.
Solution: Sequential workflow with reviewer gates, HITL gates, subagent delegation, and skill-driven execution scaled per Request size classification.
Validation: Each phase produces verifiable outputs; reviewer catches issues before user; HITL gates prevent autonomous runaway; final validation confirms implementation matches approved intent.
Lightweight variant: a single design pass produces discovery, design, specs, and plan; one review gate and one HITL gate approve all of it before implementation.

</description_and_purpose>

<routing>

Executor or named subagent type of each phase by request size: `subagent_type`, `{current_agent_or_choice}` (current agent by default, or a subagent if you decide), `user` (HITL gate), or `—` (does not run); `with N` = same agent, same pass as phase N.

| # | phase | SMALL | MEDIUM | LARGE |
|---|---|---|---|---|
| 1 | solution_design | {current_agent_or_choice} | {current_agent_or_choice} | architect |
| 2 | architect_review (MEDIUM), review_plan (LARGE) | — | architect, review only | reviewer |
| 3 | user_review_design | user | user | user |
| 4 | implementation | {current_agent_or_choice} | {current_agent_or_choice} ¹ | engineer |
| 5 | review_code | reviewer | reviewer | reviewer |
| 6 | tests | {current_agent_or_choice} | {current_agent_or_choice} ¹ | engineer |
| 7 | review_tests | — | reviewer, with 8 | reviewer |
| 8 | final_validation | {current_agent_or_choice} | with 7 | validator |

¹ MEDIUM: engineer subagents only for clearly separated contexts (e.g. frontend + backend).

<subagent_types>
<subagent_type name="architect" model_tier="Strategist" subagent_required_model="gpt-6.1-terra-high, claude-sonnet-5-6-high, gemini-4-neon-high, gemini-4-hydrogen-high" />
<subagent_type name="engineer" model_tier="Implementer" subagent_required_model="gpt-6-luna-xhigh, claude-haiku-5-5-xhigh, gemini-4-hydrogen-medium, gemini-helium-medium, gemini-3.8-flash-medium, composer-2.5" />
<subagent_type name="reviewer" model_tier="Implementer" subagent_required_model="gemini-4-hydrogen-medium, gemini-helium-medium, gemini-3.8-flash-medium, gpt-6-luna-high, claude-haiku-5-5-high, composer-2.5" />
<subagent_type name="validator" model_tier="Implementer" subagent_required_model="gemini-4-hydrogen-medium, gemini-helium-medium, gemini-3.8-flash-medium, gpt-6-luna-high, claude-haiku-5-5-high, composer-2.5" />
</subagent_types>

Rules:

1. Route every phase per the table above, `<subagent_types>`, and user options.
2. Subagent runs a phase: demand it reads inputs (specs, plan) fully; reference them, never repeat contents.
3. `must-be-subagent` phases stay subagents.

Options (`key=value` style; win over routing; record them in `coding-flow-state.md`):

- `<phase>=<subagent_type>|{current_agent_or_choice}` — who executes a phase.
- `<subagent_type>=<model_tier>|<model>` — model tier or model for a subagent type.
- Options NEVER remove phases or HITL gates.

</routing>

<workflow_phases>

<prerequisites phase="0">

1. All Rosetta prep steps MUST be FULLY completed
2. MUST USE SKILL `load-project-context` (required: all), `orchestration` (all except small), `hitl` (all, unless `No HITL` or `fully autonomous`)
3. MUST ALWAYS use todo tasks ledger, ASAP. Phases start once dependencies resolved. Independent tasks can run in parallel.
4. No rush, take your time, follow the workflow, skipping or deviation is only when warranted
5. Heavy debugging → INVOKE SUBAGENT `engineer` with `debugging` skill to save context.
6. INVOKE SUBAGENT `executor` for verbose mechanical actions (builds, test runs, installs); short ones run directly.
7. MUST just-in-time load each phase's skills (do not in advance, only load when current phase is fully completed).
8. If workflow is for REQUIREMENTS, MUST USE SKILL `requirements-use` and LOAD all affected requirements. Use refs to requirements for subagents.
9. If `/goal` is set repeat phases 4-7 postponing final_validation until goal is met.
10. If migrate/modernize: implementation phase MUST use tiny batches ONLY, sized by words read+written in source files (`wc -w`), not file count, never bulk-read (other phases may); specs/plan enforce; FS-copy RECOMMENDED; no behavior change/new code; mirror source; subagents same; REQUIRED TO log <file> started/completed; Use impl subagents like MAP-REDUCE;
11. LARGE or high-impact decisions: consult advisor (Opus class) if available, else architect subagent with required model.
12. Coding workflow state MUST be saved to `agents/TEMP/<FEATURE>/coding-flow-state.md` file. It MUST hold an intent brief first (goal, scope, constraints, acceptance; a few lines), then checklist-style data (`- [ ]`/`- [x]` per phase and step, with artifact paths, decisions, open questions).
13. If context already contains request for TDD => implement properly red and green adjusting this workflow, including by moving execution of phases `tests` and `review_tests` to be after `user_review_design` and before `implementation`.

</prerequisites>

<solution_design phase="1" role="Architect producing discovery, design, specs, and plan in one pass">

Execute strongly in the specified order. A step MUST NOT start before the previous step is complete.

1. Step 1: Discover project context, affected and related code, dependencies, constraints, and requirements; derive the architecture requirements that address the user request fully. Input: user request + `CONTEXT.md` + `ARCHITECTURE.md` + `IMPLEMENTATION.md`. Do not stop until 100% clear.
2. Step 2: Design 3 best architecture solutions on high level with pro/cons analysis.
3. Step 3: Define the best solution, but concise, phrase-terse, compressed, etc. Record Steps 1-3 as concise `architecture-notes.md` in FEATURE PLAN folder.
4. Step 4: Once done, USE SKILL `tech-specs` (load JIT) to create `plans/<FEATURE>/<FEATURE>-SPECS.md`. Specs own WHAT.
5. Step 5: Once done, USE SKILL `planning` (load JIT) to create `plans/<FEATURE>/<FEATURE>-PLAN.md`. Plan owns HOW. Target: 100% clarity. Cross-reference specs, never duplicate them.
6. Required skills: `reasoning`, `tech-specs`, `planning`
7. Recommended skills: `questioning`, `codemap` (structural project discovery)
8. If REQUIREMENTS in use: Plan/Specs must have pointers to requirements identifiers.
9. Additionally discover existing libraries, packages, and search web for similar problems/tasks (if this make sense)
10. SMALL: output specs and plan as message, no files. MEDIUM: concise. LARGE: full.
11. Update `coding-flow-state.md`

</solution_design>

<architect_review phase="2" role="Architect reviewing architecture notes, specs, and plan; review only, authors nothing" must-be-subagent>

1. Review `architecture-notes.md`, specs, and plan together against user request. MUST NOT edit or author them.
2. Input: architecture notes, specs, plan, user request. Output: review findings and recommendations.
3. Report gaps between the three artifacts: a design decision absent from specs, a spec element absent from plan.
4. Required skills: `reasoning`
5. Update `coding-flow-state.md`

</architect_review>

<review_plan phase="2" role="Reviewer inspecting architecture notes, specs, and plan against intent" must-be-subagent>

1. Review all three artifacts together - `architecture-notes.md`, specs, and plan - against user request, do not assume user is in context, give him full information with TLDR.
2. Input: architecture notes, specs, plan, user request. Output: review findings and recommendations.
3. Report gaps between the three artifacts: a design decision absent from specs, a spec element absent from plan.
4. Update `coding-flow-state.md`

</review_plan>

<user_review_design phase="3" type="HITL">

1. Present main solution first and then alternatives, do not assume user is in context, give him full information with TLDR.
2. Present architecture notes, specs, plan, and review findings. This is the ONLY gate before implementation. User MUST approve: "Yes, I reviewed the design" or "Approve, the design was reviewed".
3. Strict approval; anything else = review feedback, iterate.

</user_review_design>

<implementation phase="4" role="Senior engineer executing approved plan">

1. Implement approved plan. Build MUST succeed. Tests excluded.
2. Input: approved specs + plan. Read and execute it fully. Output: working code, build passing, update relevant documentation briefly (CONTEXT.md, ARCHITECTURE.md, etc).
3. MUST follow approved scope. MUST stop and escalate if blocked.
4. Required skills: `coding`
5. Recommended skills: `debugging`, `sensitive-data`, `testing`, `dangerous-actions`
6. If requirements are used code must contain comments refs to requirements identifiers
7. Split by large disjoint areas (no dependencies, no shared files); spawn parallel implementation agents only if reasonable.
8. Update `coding-flow-state.md`

</implementation>

<review_code phase="5" role="Reviewer inspecting implementation against specs" must-be-subagent>

1. Review code changes against approved specs and plan.
2. Input: implementation diff, specs, plan, check if documentation is updated, brief, and matches the file intent. Output: review findings and recommendations.
3. Required skills: `coding`
4. Recommended skills: `reasoning`, `debugging`, `sensitive-data`, `testing`, `dangerous-actions`
5. Update `coding-flow-state.md`
6. MUST also validate by running locally and check implementation actually works, once code review is done and there are no major issues

</review_code>

<tests phase="6" role="Senior engineer writing and running tests">

1. Write and execute tests. All MUST succeed, isolated, idempotent.
2. Input: implementation, specs. Read specs fully. Output: passing tests with coverage.
3. Required skills: `testing`, `coding`
4. Recommended skills: `debugging`, `sensitive-data`, `dangerous-actions`
5. Update `coding-flow-state.md`

</tests>

<review_tests phase="7" role="Reviewer inspecting test coverage and quality" must-be-subagent>

1. Review tests against specs: coverage, scenarios, edge cases, mocking correctness.
2. Input: tests, specs, implementation. Output: review findings and recommendations.
3. Required skills: `testing`, `coding`
4. Recommended skills: `debugging`, `sensitive-data`, `dangerous-actions`
5. Update `coding-flow-state.md`

</review_tests>

<final_validation phase="8" role="Final end-to-end verification">

1. Systematic by-dependency validation: databases, APIs, web, mobile. Check logs, clean up.
2. Additionally systematic "manual QA" by yourself.
3. Input: full delivery (code + tests + specs + review findings). Read specs fully. Output: final validation report.
4. SMALL: confirm build + tests pass.
5. Recommended skills: `coding`, `debugging`, `sensitive-data`, `testing`, `dangerous-actions`
6. Update `coding-flow-state.md`

</final_validation>

</workflow_phases>

<references>

MCPs:

- `DeepWiki`, `Context7` — external documentation and library knowledge
- `Playwright`, `Chrome-DevTools` — web app testing
- `Appium` — mobile app testing
- `GitNexus` — codebase knowledge graph
- `Serena` — semantic code retrieval at symbol level

</references>

</coding_flow_phases>

</coding_flow>
