---
name: init-workspace-flow
description: "Workflow for initializing or upgrading a workspace: context, discovery, documentation, etc."
tags: ["workflow"]
baseSchema: docs/schemas/workflow.md
---

<init_workspace_flow>

<description_and_purpose>

Problem: Workspace initialization is multi-phase, order-dependent, and must handle install/upgrade/plugin modes without overwriting human content.
Validation: State file tracks every phase with file inventory; verification confirms all files exist.

</description_and_purpose>

<workflow_phases>

<prerequisites phase="0", applies="ALL">

1. All Rosetta prep steps MUST be FULLY completed
2. MUST ALWAYS use todo tasks ledger, ASAP; if task tooling is not available, post the ledger in context once, then post only its updates. Load phases only when needed, not in advance, once dependencies resolved: read a phase file only when that phase starts. Independent tasks can run in parallel. Phases 3 → 5 → 7 are dependent: start each only after the previous phase subagent reported complete.
3. MUST FOLLOW THIS WORKFLOW EXACTLY AND FULLY.
4. MUST use subagents as this is a large workflow.
5. Each phase updates `agents/init-workspace-flow-state.md`. Optional phases marked as skipped. Keep state file very brief. It MUST hold an intent brief first (goal, scope, constraints, acceptance; a few lines), then checklist-style data (`- [ ]`/`- [x]` per phase and step, with artifact paths, decisions, open questions).
6. No rush, Take your time, Be thorough, ACCURACY > SPEED
7. Dual-mode: every phase reads `state.mode` → check-exists → identify-gaps → create/update → preserve-human-content → report-changes.
8. Composite workspace: documentation phases to create top-level index referencing sub-repository docs.
9. IF state.file_count >= 100 (set by Phase 3): pass "USE SKILL `large-workspace-handling`" to Phase 5, 6 subagents.
10. Create `agents/init-workspace-flow-state.md`.
11. Conditional phases:
  - If you have already in context "RUNNING AS A PLUGIN": MUST NOT EXECUTE "shells" phase 2
  - Else MUST EXECUTE "shells" phase 2
  - If explicitly requested with `No HITL` or `fully autonomous`: MUST NOT EXECUTE "questions" phase 6; mark skipped
  - `No HITL` or `fully autonomous` does NOT skip "code-graph" phase 4: MUST EXECUTE it with its `engineer` subagent per its phase file (no questions, default selection); with the selection fixed, run it in parallel with phase 5
12. Note: `rosetta@rosetta` is an MCP connector, not a plugin — it follows the normal path (shells phase 2 executes)
13. If user says to initialize rules, subagents, agents, workflows, commands it ONLY means to execute "shells" phase 2.
14. Upgrade from R2 to R3 is exactly the same process as define here, but you already have some files available, which you can reuse.
15. MUST additionally tell every subagent you spawn, in every phase: "If you want to use shell commands, prefer to combine individual shell commands into single **simple** shell script and execute it, but already available tools ALWAYS take precedence."
16. When subagents already available, you are orchestrator and senior team lead and effective manager. Orchestrator makes process poka-yoke and reliable itself, provides clear context and instructions, uses subagents as his team, tells WHAT to do and HOW to think, does not work on tasks for subagents itself nor provides mechanical tasks nor paraphrases instructions, but appends context, ensures subagents provide grounded information, provides already known references to files, instructions, phases, steps, skills, keep agents focused. Prompt subagents to report honestly, concise, terse, and we exact links to files it created/modified.
17. Remember: subagents always start with fresh context on every run. User can not see orchestrator and subagent communication.
18. Subagent prompt must be concise, terse, factual, specific, DRY, grounded, etc.
19. Predefined subagents have fixed models; ENFORCE listed models/efforts only where the runtime allows.
20. Complete every phase fully; final report per phase per task.
21. MUST wait for subagent completion notification: one long wait; if impossible, wait with the longest period the runtime allows; where notifications arrive by themselves, call no tool to wait; no polling (`sleep` commands of any length, sleep loops, short wait timeouts, repeated status listing), no progress pings to subagents. A subagent that returns without its phase outputs (for example "waiting on readers") has not completed: resume or re-spawn it; never finish the workflow while a phase is incomplete.
22. MUST NOT call the `advisor` tool in this workflow (main thread and every phase).

</prerequisites>

<context phase="1" role="Workspace mode detector">

1. Post the todo ledger first (prerequisite 2). Detect mode: install, upgrade, or plugin. Set state.mode, state.plugin_active, state.composite, state.existing_files. Creates/reads gain.json. GAIN.json questions keep for questions phase.
2. APPLY PHASE `init-workspace-flow-context.md`
3. Update state

</context>

<shells phase="2" default="true" subagent="engineer" conditional role="Shell file generator" subagent_required_model="claude-sonnet-5-6, gpt-6.1-terra, gpt-6-luna-high, grok-4.7">

1. Generate shell files for skills, agents, workflows. Skip if state.plugin_active.
2. Input: IDEs, Output: shell configs, bootstrap rule, load-project-context skill shell.
3. APPLY PHASE `init-workspace-flow-shells.md`
4. Update state

</shells>

<discovery phase="3" subagent="discoverer" role="Tech stack analyst" subagent_required_model="claude-haiku-5-5, gpt-6-luna-medium, gemini-4-hydrogen-low, gemini-helium-low, gemini-3.8-flash-low, composer-2.5">

1. Analyze workspace tech stack, structure, source code file count.
2. Output: TECHSTACK.md, CODEMAP.md, DEPENDENCIES.md, state.file_count.
3. APPLY PHASE `init-workspace-flow-discovery.md`
4. Update state
5. Composite: spawn one discoverer per repository and one for the top-level registry docs in ONE parallel batch; sub-repo doc paths are fixed (`<repo>/docs/<DOC>.md`), so the registry discoverer links them and summarises each repository's stack from its manifests, without waiting for peers.

</discovery>

<code-graph phase="4" subagent="engineer" type="HITL" role="Code-graph setup gate" subagent_required_model="claude-sonnet-5-6, gpt-6.1-terra, gpt-6-luna-high, gemini-4-neon-high, gemini-4-hydrogen-high, gemini-3.8-flash-high, grok-4.7">

1. Suggest user to install LSPs xor code graphs if relevant
2. Output: user selection, updates to CONTEXT.md
3. APPLY PHASE `init-workspace-flow-codegraph.md`
4. Update state. Log gaps for Phase 6.

</code-graph>

<documentation phase="5" subagent="architect" role="Architect and documentation analyst" subagent_required_model="claude-opus-5-6, gpt-6-luna-xhigh, gpt-6.2-sol-high, gemini-4-carbon-high, gemini-4-neon-high, gemini-4-hydrogen-high, gemini-3.8-flash-high">

1. Create project documentation from workspace analysis.
2. Output: CONTEXT.md, ARCHITECTURE.md, IMPLEMENTATION.md, ASSUMPTIONS.md, TODO.md, AGENT MEMORY.md, README.md, gain.json updates.
3. APPLY PHASE `init-workspace-flow-documentation.md`
4. Update state. Log gaps for Phase 6.
5. Composite: spawn the per-repository architects and the top-level registry architect in ONE parallel batch. Sub-repo doc paths are fixed (`<repo>/docs/<DOC>.md`, `<repo>/agents/<DOC>.md`), so the registry architect links them without waiting; it documents workspace-level and cross-repo context from phase 3 docs and sources, never from sibling docs still being written.
6. Runtimes cap concurrent subagents, nested ones included (Claude Code: 20); when several architects run in parallel, MUST split the cap minus one free slot across the architects running in parallel as their reader-subagent budgets (architects included in the count); never a lower budget.

</documentation>

<questions phase="6" type="HITL" role="Reflective gap-filler">

1. Review all docs, identify gaps, ask user reflective questions, update affected files via subagents.
2. APPLY PHASE `init-workspace-flow-questions.md`
3. Update state
4. Required: USE SKILL `questioning`

</questions>

<verification phase="7" subagent="reviewer" role="Completeness validator" subagent_required_model="claude-sonnet-5-6, gpt-6.1-terra, gpt-6-luna-high, grok-4.7">

1. Verify all files exist, run validation checklist, suggest next steps.
2. APPLY PHASE `init-workspace-flow-verification.md`; MUST tell the reviewer to run and report every checkpoint 1-22 of the phase file by number; checks you add are extra, never a replacement; pass facts (mode, skipped phases), never a verdict or judging hint for any checkpoint.
3. WHEN the reviewer reports failed checkpoints, MUST run catch-up: send ALL of them with the reviewer's findings to ONE fresh `engineer` subagent; NEVER resume subagents of earlier phases for catch-up. THEN MUST have the reviewer re-verify those checkpoints. While a re-verify still fails, send the remaining failures back to that same catch-up `engineer`, then have the reviewer re-verify again. Catch-up ends ONLY when the re-verify passes or reports only hard blockers (no fix can change them now); record each hard blocker in the state file, then continue with step 4.
4. Mark state as COMPLETE.

</verification>

</workflow_phases>

<next_steps>
1. DEMAND user as MUST to start new chat session (highly visible message, red icon, bold, ASCII art, it must standout).
2. DEMAND user to study (USAGE GUIDE)[https://griddynamics.github.io/rosetta/docs/usage-guide/]
3. DEMAND user to review examples for the next steps for user and EMPHASIS on "/slash-commands":
   
   ```md
   # Coding Workflow

   **WHAT**: Majority of tasks are actually coding tasks, including unit tests. Just ask exactly what is required.

   "/coding-flow Implement left navigation sidebar on the home page, ..."

   "/coding-flow Identify and implement fix, ..."

   "/coding-flow Improve unit tests coverage to 85% for ..."

   # Business and Technical Requirements

   **WHY**: Requirements - is the source of truth for code and tests. Going requirements first is the most effective. In brownfield start with extracting.

   "/requirements-authoring-flow extract detailed business and technical requirements from community of ... using subagents. Additionally, ... . Once done spawn subagent to validate and repeat an entire loop until there are no issues detected."

   "/requirements-authoring-flow extract high-level business and technical requirements at end-point level for controllers according to glob ... using subagents. Additionally, ... . Once done spawn subagent to validate and repeat an entire loop until there are no issues detected."

   # Modernization

   **FIRST**: Document modernization goals in CONTEXT.md, document target services technical aspects in ARCHITECTURE.md, document where source code should be created, keep refsrc populated with reference code source (old code, new code, reusable libraries, configuration and documentation files, and similar).

   **NOTE**: All phases are must. All phases to be implemented one-by-one with proper review. Phase 3: Pre-Modernization Test Coverage is a must (and must include both unit and integration/e2e tests).

   "/modernization-flow Perform modernization phase 1 to reuse library refsrc/... using subagents." 

   "/modernization-flow Perform modernization phase 2 to analyze service module ... using subagents. Target microservice name is ... ."

   "/modernization-flow Perform modernization phase 8 for target service to analyze service module ... using subagents. Must USE FLOW `coding-flow.md` to actually implement and as the main flow. Once done spawn subagent to validate and repeat an entire loop until there are no issues detected."
   ```
</next_steps>

<pitfalls>

- Phase 6 must update files, not just collect answers.
- Shells and rules take effect only after new chat session.

</pitfalls>

</init_workspace_flow>
