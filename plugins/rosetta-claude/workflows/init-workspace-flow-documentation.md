---
name: init-workspace-flow-documentation
description: "Phase 4 Documentation of init-workspace-flow"
tags: ["init", "workspace", "documentation", "phase"]
disable-model-invocation: true
user-invocable: false
baseSchema: docs/schemas/phase.md
---

<init_workspace_flow_documentation>

<description_and_purpose>
Agents without workspace documentation re-discover facts, repeat mistakes, and make incorrect assumptions every session. This phase creates the shared understanding layer all subsequent agent work depends on. Proof: seven doc files exist and every prepped-workspace skill reads them. Use top tier model, as this documentation will be loaded every single time in every single user session with AI.
</description_and_purpose>

<workflow_context>
- Phase 4 of 6 in init-workspace-flow
- Input: TECHSTACK, CODEMAP, DEPENDENCIES, source code, state.file_count, state.mode, state.composite
- Output: CONTEXT.md, ARCHITECTURE.md, IMPLEMENTATION.md, ASSUMPTIONS.md, TODO.md, AGENT MEMORY.md, README.md, gain.json updates
- Prerequisite: Phase 2 complete
- Notes: reader subagents (always, step 2): prefer discoverer subagent or built-in subagent with cheap/fast model with high reasoning (haiku, luna, flash, etc) for reverse engineering, give them manageable sized tasks of similar weight (balance by topic count, not only file count; no leftover catch-all bucket); `engineer` also allowed; never `architect` (no recursive architects); predefined subagent models are fixed; a refused reader spawn never drops its scope: cover it and report it; spawn all readers in one batch as blocking (foreground) calls, never in the background; where a runtime cannot block, wait for every reader's report before ending your turn (a subagent that ends its turn ends its task and loses their results).
</workflow_context>

<phase_steps>
1. Read state and prerequisites
2. Execute documentation creation
3. Update state, log gaps
</phase_steps>

<read_state step="5.1">
1. Read `agents/init-workspace-flow-state.md`
2. Confirm Phase 2 complete (TECHSTACK, CODEMAP, DEPENDENCIES exist)
3. Read state.mode, state.composite, state.file_count
</read_state>

<execute_documentation step="5.2" role="Senior technical writer synthesizing workspace documentation">

The phase subagent performs this step itself (no nested architect).

Act as a senior technical writer: recovers intent from code, not transcribes implementation. Workspaces lack structured documentation, forcing every session to re-discover facts and repeat mistakes. This creates seven foundational docs from source code analysis. Proof: all seven docs exist, are non-empty, complementary, and track unknowns.

1. Look around for any additional documentation and verify findings
2. Execute documentation creation with state.mode, state.composite, state.file_count as inputs, following the content below

<core_concepts>

- All Rosetta prep steps MUST be FULLY completed, load-project-context skill loaded and fully executed
- MUST USE SKILL `reverse-engineering` for domain extraction (every architect, the top-level registry one included)
- Existing project documentation is likely stale and incomplete: source code is the true source of truth
- Documentation phase is based on discovery phase to perform **deep** analysis, but avoid reading entire codebase.
- All docs MUST BE COMPRESSED, TERSE, CONCISE as those are ALWAYS loaded in LLM context.
- MUST NOT call the `advisor` tool in this phase; phase 6 reviewer is the quality gate.

</core_concepts>

<documentation_process>

1. Dual-mode based on state.mode:
   - Scan for each target doc file
   - Compare existing content against codebase findings
   - install = create all; upgrade = update gaps only
   - Never overwrite human-added content; merge alongside
   - Report created/updated/skipped files
2. Analyze project structure and key source files: select which files to read, group them by modules/batches, MUST assign reading to cheap subagents (see Notes; top-tier model reading all files is very expensive); read their reports plus few key files yourself
3. Create TODO task per document with business context angle
4. Track unknowns in ASSUMPTIONS.md with forward references
5. Create or update documents; after your checks, write every document below and `gain.json` in one response (parallel write calls):

CONTEXT.md:
- What this doc is for and what it should contain, self-defining style
- Self-defines purpose, content type, style
- Bulleted business context, purpose, domain — stakeholder perspective
- No technical details
- Limit to 100 lines, if there is MORE => keep CONTEXT.md with core CONTEXT plus index to per-feature <FEATURE>-CONTEXT.md files with a set of terms what it contains.

ARCHITECTURE.md:
- What this doc is for and what it should contain, self-defining style
- Self-defines purpose, content type, style
- Architecture, modules (name every top-level module and package by its exact name; CODEMAP holds the file tree), workspace structure, testing, styling, building blocks
- No business context — reference CONTEXT.md
- Reference CODEMAP.md for file structure
- Also include pre-existing processes (do not invent: document use existing commands or use existing documentation, per module, make it short, use file refs or just commands, sdlc related how-tos).
- Limit to 150 lines, if there is MORE => keep ARCHITECTURE.md with core ARCHITECTURE plus index to per-area <AREA>-ARCHITECTURE.md files with a set of terms what it contains.

IMPLEMENTATION.md:
- What this doc is for and what it should contain, self-defining style
- Self-defines purpose, content type, style
- Baseline state VERY BRIEFLY (first part, use word "Baseline" in header, not word "current" - misleading later on)
- High-level change log, each change separate header with date and description (second part)
- DRY — reference other docs
- The only implementation change log
- If nothing to add - add template

ASSUMPTIONS.md:
- What this doc is for and what it should contain, self-defining style
- Self-defines purpose, content type, style
- Each entry: assumption, confidence level, target file when resolved
- Revalidate all assumptions after other documents complete
- If nothing to add - add template

TODO.md:
- What this doc is for and what it should contain, self-defining style
- Self-defines purpose, content type, style
- Each entry comes with header containing "priority when what where" and body with details
- If nothing to add - add template

AGENT MEMORY.md:
- What this doc is for and what it should contain, self-defining style
- Self-defines purpose, content type, style
- Must follow the template exactly - it will be updated during use
- Keep template entries so that AI knows how to fill them in later on
- It is for agent operational notes, not a duplicate of CONTEXT.md/ARCHITECTURE.md

README.md:
- Create in workspace and in each repository root README.md files if missing
- Skip README.md that this repository's `git status` shows deleted (user's deliberate deletion; never recreate)

6. Special cases:
   - Speckit: if `memory/constitution.md` and `specs` folder exist, add "MUST APPLY RULE speckit-integration-policy.md" to CONTEXT.md
   - Composite (state.composite = true): create top-level docs as registries; each top-level doc links every sub-repo's matching doc with a markdown link (relative path from the linking file; no absolute paths), not a plain path
   - If large project add "MUST USE SKILL `large-workspace-handling`" to CONTEXT.md
   - Code-graph backend: if Phase 3 state shows Graphify or GitNexus selected, add to CONTEXT.md: "MUST USE SKILL `codemap`, <Graphify|Gitnexus> USE IS REQUIRED." (naming the selected backend); availability alone adds nothing
7. Update the `gain.json` of the repository you document (in a composite workspace each repository has its own `gain.json`): replace phase 1 placeholders and guesses (`description`, `servicesDescription`, other fields) with values evidenced by sources and these docs; never overwrite confirmed values; leave unknown fields as placeholders.

</documentation_process>

<documentation_validation_checklist>
- Each document contains self-definition of purpose and style
- Documents complement without repeating each other
- ASSUMPTIONS.md entries have forward references to target documents
- Upgrade mode: human content preserved, only gaps filled
- Files can be grepped by headers for useful information and ToC
</documentation_validation_checklist>

<templates>

### AGENT MEMORY.md

```markdown
# AGENT MEMORY

Generalized reusable lessons from agent sessions.
Root causes converted into preventive rules, not incident-specific notes.
Entries are h3 headers with [ACTIVE|RETIRED] status.
Content: brief, grep-friendly, MECE across sections. 
Style: one-liner per entry, optional sub-bullets for context.
Keep template entries so that AI knows how to fill them in later on.

## Preventive Rules

### <Generalized Preventive Rule> [ACTIVE|RETIRED]
[Root cause, Reasons, Problems]

## What Worked

### <Generalized What Worked> [ACTIVE|RETIRED]
[Root cause, Reasons, Problems]

## What Failed

### <Generalized What Failed> [ACTIVE|RETIRED]
[Hypothesis, Root cause, Reasons, Problems]

## Discoveries

### <Generalized Discovery> [ACTIVE|RETIRED]
[Usage, Reasons, Problems]
```

### IMPLEMENTATION.md

```markdown
# Rosetta Implementation Summary

This file is a brief and durable summary of the current implementation state.
It is intentionally concise and should not be used as a chronological work log.

For detailed change history, use git history and PRs instead of expanding this file.

## Baseline

- [List what is implemented briefly]

## Major Implemented Workstreams

### [Workstream 1]: [status], [modified date]

- [Brief changes with keywords and references]
```

</templates>

</execute_documentation>

<update_state step="5.3">
1. Write Phase 4 completion to `agents/init-workspace-flow-state.md`
2. Update file inventory for CONTEXT, ARCHITECTURE, IMPLEMENTATION, ASSUMPTIONS, TODO, AGENT MEMORY, README, gain.json
3. Log gaps identified for Phase 5
</update_state>

<validation_checklist>
- All 7 doc files exist and are non-empty (README.md: except deletions shown by `git status`)
- `gain.json` keeps no placeholder or guess where sources or docs hold the value
- If composite: each top-level doc links every sub-repo's matching doc
- If upgrade mode: human-added content preserved
- State file shows Phase 4 complete with per-file status
</validation_checklist>

<pitfalls>
- AGENT MEMORY.md is for agent operational notes, not a duplicate of CONTEXT.md
</pitfalls>

</init_workspace_flow_documentation>
