---
layout: docs
title: Init Workspace Flow
permalink: /docs/init-workspace-flow/
---

# Init Workspace Flow

## Availability

OSS

## TL;DR

Use this workflow to initialize Rosetta in a repository, upgrade an existing Rosetta workspace, or prepare a composite workspace before feature work starts.

The workflow has 9 phases. The coding agent detects mode, creates shells (skipped in plugin mode), analyzes the repository, offers a code graph or LSP setup, writes the core workspace docs, asks gap-filling questions, and verifies completeness. Pattern extraction is off by default and runs only if you ask for it.

The main artifacts are `agents/init-workspace-flow-state.md`, discovery docs, and the core workspace docs used by later workflows.

Phase 6 asks you to choose a code navigation backend. Phase 8 is the main question-and-correction checkpoint, where you answer reflective questions and correct gaps. Phase 9 then verifies completeness and tells you to start a new chat before normal work.

## When To Use This Workflow

- Initialize a repository that does not yet have Rosetta workspace files
- Upgrade an older Rosetta workspace to R3 (from R2)
- Generate shells for skills, agents, and workflows in non-plugin setups
- Build the first `docs/TECHSTACK.md`, `docs/CODEMAP.md`, `docs/DEPENDENCIES.md`, `docs/CONTEXT.md`, and `docs/ARCHITECTURE.md`
- Extract reusable patterns into `docs/PATTERNS/`, only when you ask for it
- Choose a code navigation backend: built-in `CODEMAP.md`, LSPs, Graphify, or GitNexus
- Initialize a composite workspace that needs top-level registry docs pointing to sub-repositories

## When Not To Use This Workflow

- Do not use it for feature implementation, bug fixes, or refactoring. Use the [Coding Flow](/rosetta/docs/coding-flow/).
- Do not use it to learn what Rosetta can do. Use the [Usage Guide](/rosetta/docs/usage-guide/) or the [Help workflow](/rosetta/docs/help-flow/).
- Do not use it to analyze one feature or one module after the workspace is already initialized. Use the code-analysis workflow instead.
- Do not use it as a replacement for ongoing documentation maintenance. After init, later workflows should update the workspace docs incrementally.

## Before You Start

- Make sure the coding agent can read the target repository.
- Be ready to answer questions about business purpose, architecture boundaries, module ownership, and conventions.
- If this is an upgrade, identify any human-curated docs or rules that must be preserved.
- If this is a composite workspace, know which repositories belong to the workspace and which docs must stay repo-local.
- Do not expect local rules generation from this workflow. The active top-level workflow keeps Phase 4 disabled.
- If you want pattern docs, ask for them in the init request. Phase 5 is skipped otherwise.
- Check your organization's policy on third-party code tools before Phase 6. Graphify and GitNexus get access to your code, and GitNexus needs a paid license for commercial use.

For shared setup and installation details, use the [Usage Guide](/rosetta/docs/usage-guide/) and [Overview](/rosetta/docs/overview/).

## How To Start

**Greenfield (new repository):**

```text
Initialize this repository using the respective Rosetta workflow, this is a new repository, target tech stack: ..., target architecture: ..., business context: ...
```

**Brownfield (existing repository):**

Ask the agent to initialize the repository:

```text
Initialize this repository using the respective Rosetta workflow
```

Optionally, add details to that same request. If your workspace contains multiple repositories:

```text
Initialize this repository using the respective Rosetta workflow, this is a composite workspace
```

To tell the agent where dead code or existing specs live:

```text
Initialize this repository using the respective Rosetta workflow, dead code is in <path>, existing specs are in <path>
```

**Upgrade an existing workspace:**

```text
Upgrade this repository to Rosetta R3
```

**Include pattern extraction:**

```text
Initialize this repository using the respective Rosetta workflow, also extract patterns
```

**Initialize subagents and workflows:**

```text
Initialize subagents and workflows
```

## How Rosetta Shapes This Workflow

Rosetta provides the instructions for this workflow. The coding agent acts on those instructions. Rosetta itself does not see user requests, code, or project data.

In practice, that changes the user experience in four ways:

- The workflow is state-driven. Each phase reads and updates `agents/init-workspace-flow-state.md` instead of improvising phase order.
- The workflow is mode-aware. Plugin sessions skip shell generation. Upgrade sessions preserve existing content. Composite workspaces produce registry-style top-level docs.
- Missing facts are surfaced instead of guessed. Gaps accumulate through earlier phases and are resolved in Phase 8 through targeted questions and file updates.
- The workflow ends with a forced reset. You must start a new chat so the coding agent reloads the newly created shells and workspace docs.

## Workflow At A Glance

| Phase | What you provide | What agents do | What artifacts appear | Review gate |
|---|---|---|---|---|
| 1. Context | Repository access and current session context | Detect install, upgrade, or plugin mode, detect composite status, inventory existing Rosetta files | `agents/init-workspace-flow-state.md` updated with mode, flags, and inventory | No |
| 2. Shells | Nothing extra unless upgrade context matters | Generate or preserve shells, bootstrap rule, and load-project-context shell, or skip in plugin mode | Shell configs, bootstrap rule, load-project-context shell, state update | No |
| 3. Discovery | Codebase access | Analyze tech stack, structure, dependencies, file count, and composite layout | `docs/TECHSTACK.md`, `docs/CODEMAP.md`, `docs/DEPENDENCIES.md`, state update | No |
| 4. Rules | Nothing. This phase is disabled in the active workflow. | Record disabled or skipped status and continue | Explicit disabled or skipped status in state | No. Disabled in the active workflow |
| 5. Patterns | A direct request for patterns. Skipped otherwise. | When requested, extract recurring coding and architecture patterns, often with module-scoped subagents | When requested: `docs/PATTERNS/INDEX.md`, pattern files, `docs/PATTERNS/CHANGES.md`; otherwise skipped status in state | No |
| 6. Code graph | Your choice of code navigation backend | Show options (built-in `CODEMAP.md`, LSPs, Graphify, GitNexus), warn about licenses and IP, give install steps for your choice; never install anything | Your selection, `docs/CONTEXT.md` note, state update | Yes. You choose |
| 7. Documentation | Source code plus outputs from Phase 3 (and Phase 5 if it ran) | Build the core workspace docs and agent memory files | `docs/CONTEXT.md`, `docs/ARCHITECTURE.md`, `agents/IMPLEMENTATION.md`, `docs/ASSUMPTIONS.md`, `agents/MEMORY.md`, state update | No |
| 8. Questions | Answers to reflective questions | Review docs for gaps, ask targeted questions, update affected files through subagents | Updated docs, resolved or deferred gaps in state | Yes |
| 9. Verification | Review attention and approval to move on | Run completeness checks, catch up failed checkpoints, suggest next steps, mark state complete | Verification results, remediation actions, final state | Yes. Review results, then start a new chat |

## Workflow Overview

```mermaid
flowchart TD
    A["Start init request"] --> B["P1 Context: Detect mode and inventory files"]
    B --> C{"Plugin mode?"}
    C -- "Yes" --> D["P2 Shells skipped"]
    C -- "No" --> E["P2 Create or preserve shells"]
    D --> F["P3 Discovery: Create TECHSTACK, CODEMAP, DEPENDENCIES"]
    E --> F
    F --> H["P4 Rules skipped: Phase disabled in active workflow"]
    H --> P{"Patterns requested?"}
    P -- "Yes" --> J["P5 Extract patterns"]
    P -- "No" --> Q["P5 Patterns skipped"]
    J --> G["P6 Code graph: User chooses CODEMAP, LSPs, Graphify, or GitNexus"]
    Q --> G
    G --> K["P7 Create core workspace docs"]
    K --> L["P8 Ask reflective questions: Update affected files"]
    L --> M["P9 Verify completeness: Mark COMPLETE"]
    M --> N["User reviews results"]
    N --> O["Start a new chat"]

```

## Interaction Flow

```mermaid
sequenceDiagram
    participant U as User
    participant A as Coding agent
    participant R as Rosetta instructions
    participant S as Phase subagents
    participant F as Workspace files

    U->>A: Initialize this repository using the respective Rosetta workflow
    R-->>A: Load bootstrap and init workflow instructions
    A->>F: Create init state file
    A->>S: Run Phase 1 mode detection
    S->>F: Save mode, composite flag, inventory
    A->>S: Run Phases 2 to 5 (Patterns only if requested)
    S->>F: Create or update shells and discovery docs while preserving human content
    A->>U: Phase 6: offer code graph or LSP options
    U->>A: Choose a backend
    A->>S: Run Phase 7 documentation
    S->>F: Create or update core docs while preserving human content
    A->>U: Ask reflective questions from Phase 8
    U->>A: Clarifications and corrections
    A->>S: Update affected files only
    S->>F: Save corrected docs and gap status
    A->>S: Run Phase 9 verification
    S->>F: Mark COMPLETE and record remediation if needed
    A->>U: Review outputs and start a new chat
```

## Phases

### Phase 1. Context

**Goal:** detect install, upgrade, or plugin mode before any content changes.

**Required user input:** repository access and the existing session mode. No extra approval gate here.

**Agent actions:**
- Read `agents/init-workspace-flow-state.md`
- Run workspace mode detection
- Set `state.mode`, `state.plugin_active`, `state.composite`, and `state.existing_files`
- Report detected mode and inventory summary

**Produced artifacts:** updated `agents/init-workspace-flow-state.md`

**Review expectation:** verify that the detected mode is correct if the agent reports something unexpected.

**Watch for:** plugin mode is a context marker, not a filesystem guess. A fresh state file does not prove a fresh install.

### Phase 2. Shells

**Goal:** create local shells so later sessions can load context and invoke Rosetta-native capabilities.

**Required user input:** nothing in normal install mode. In upgrade mode, existing local customizations matter because the phase must preserve them.

**Agent actions:**
- Read state
- Skip the phase if `state.plugin_active == true`
- Generate shells, bootstrap rule, and load-project-context shell in install mode
- Create only missing shells in upgrade mode
- Record created, updated, or skipped status in state

**Produced artifacts:** shell configs, bootstrap rule, load-project-context shell, updated state

**Review expectation:** if you are upgrading, verify that existing shells were preserved instead of overwritten.

**Watch for:** shell changes do not affect the current session. They only matter after a new chat starts.

### Phase 3. Discovery

**Goal:** create the technical baseline that later phases depend on.

**Required user input:** repository access. Composite workspaces may need you to confirm which repositories belong in the registry view.

**Agent actions:**
- Analyze workspace tech stack, structure, dependencies, and file count
- Create registry-style top-level docs for composite workspaces
- Set `state.file_count` for later large-workspace handling
- Record per-file status in state

**Produced artifacts:** `docs/TECHSTACK.md`, `docs/CODEMAP.md`, `docs/DEPENDENCIES.md`, updated state

**Review expectation:** confirm that the module map and dependency view reflect the real workspace shape.

**Watch for:** composite top-level docs should reference sub-repo docs, not duplicate their detail.

### Phase 4. Rules

**Goal:** carry the disabled phase forward transparently instead of implying local rules generation is available here.

**Required user input:** none.

**Agent actions:**
- Carry the phase as disabled without generating local rules
- Preserve state continuity and continue to Phase 5

**Produced artifacts:** explicit disabled or skipped status in state

**Review expectation:** confirm the workflow did not generate unexpected local rules files and that Phase 4 was reported as disabled.

**Watch for:** requests to initialize rules should not make this page promise active rules generation when the active workflow source disables that phase.

### Phase 5. Patterns

**Goal:** extract recurring coding and architecture conventions into reusable patterns, only when you ask for it.

**Required user input:** a direct request for patterns. Without it, the phase is marked skipped and nothing below runs.

**Agent actions (when requested):**
- Read `docs/CODEMAP.md` and source code
- Partition work by module boundaries
- Use subagents for pattern extraction
- Merge and deduplicate results
- Record gaps and completion in state

**Produced artifacts:** when requested, `docs/PATTERNS/INDEX.md`, one or more pattern files, `docs/PATTERNS/CHANGES.md`; otherwise a skipped status in state

**Review expectation:** check that patterns describe real recurring structures and conventions.

**Watch for:** one-off implementation details should not be promoted into patterns.

### Phase 6. Code graph

**Goal:** pick how agents navigate the code in later sessions.

**Required user input:** your choice of backend.

**Agent actions:**
- Read state and check whether LSPs, Graphify, or GitNexus are already installed; in upgrade mode, confirm or switch
- Show all options, default first: built-in `CODEMAP.md` (no install, no cost, works well under about 300 source files), then LSPs, then Graphify (MIT), then GitNexus (free for non-commercial use, paid for commercial use)
- Treat LSPs, Graphify, and GitNexus as mutually exclusive; several LSPs can be combined, and LSPs pair well with the default
- Warn that a third-party tool gets access to your code and that you should review its license and policy with your manager
- Give short install steps for your coding agent and languages; tools must be on the `PATH`
- Record the selection and any follow-up in state

**Produced artifacts:** your selection, updated state; if you choose a non-default backend, a note in `docs/CONTEXT.md` telling agents to use the `codemap` skill with it

**Review expectation:** confirm the selection fits your license and IP policy.

**Watch for:** the agent never installs tools itself. You install them and run any setup command (for example `graphify .`). Codex does not support LSPs.

### Phase 7. Documentation

**Goal:** create the shared workspace docs that later workflows read on every task.

**Required user input:** no new approval gate here, but earlier discovery quality directly affects this phase.

**Agent actions:**
- Read discovery outputs, patterns (if Phase 5 ran), source code, mode, composite flag, and file count
- Create or update the core workspace docs
- Preserve human-added content in upgrade mode
- Record gaps and per-file status in state

**Produced artifacts:** `docs/CONTEXT.md`, `docs/ARCHITECTURE.md`, `agents/IMPLEMENTATION.md`, `docs/ASSUMPTIONS.md`, `agents/MEMORY.md`, updated state

**Review expectation:** read these files carefully because later workflows will trust them as project context.

**Watch for:** `agents/MEMORY.md` is operational memory for agent behavior, not a second business-context document.

### Phase 8. Questions

**Goal:** resolve the gaps that automated analysis could not safely fill.

**Required user input:** answers to reflective questions about domain logic, architecture rationale, conventions, and missing facts.

**Agent actions:**
- Review all created docs and accumulated gaps
- Ask targeted questions
- Map each answer to the files that need updates
- Spawn one subagent per affected file
- Update those files while preserving human content
- Clear resolved gaps and keep unresolved ones explicit in state

**Produced artifacts:** updated docs, updated state with resolved and deferred gaps

**Review expectation:** this is the main HITL gate. Answer precisely and correct wrong assumptions directly.

**Watch for:** unanswered questions should stay explicit as deferred gaps. The workflow should not guess to make the docs look complete.

### Phase 9. Verification

**Goal:** confirm the workspace is actually ready for normal Rosetta work.

**Required user input:** review attention to the final outputs and remediation list.

**Agent actions:**
- Confirm Phases 1 through 8 are complete
- Run the verification checklist
- Run catch-up for failed checkpoints
- Revalidate `docs/ASSUMPTIONS.md`
- Suggest next steps
- Mark `agents/init-workspace-flow-state.md` as COMPLETE
- Tell you to start a new chat

**Produced artifacts:** verification results, remediation actions if needed, final state

**Review expectation:** confirm the generated files exist, are non-empty, and are safe to trust as baseline project context.

**Watch for:** the new-chat requirement is mandatory because the current session still carries init-specific context.

## How To Review Results

Review the outputs in two passes.

**After Phase 8**

- Check `docs/CONTEXT.md` for business purpose, domain terms, and scope boundaries
- Check `docs/ARCHITECTURE.md` for component boundaries, integrations, and major technical constraints
- Check `docs/ASSUMPTIONS.md` for gaps that should be resolved now versus deferred explicitly
- Confirm wrong assumptions were corrected in the actual files, not only in chat

**After Phase 9**

- Confirm `docs/TECHSTACK.md`, `docs/CODEMAP.md`, and `docs/DEPENDENCIES.md` are specific enough to guide future discovery
- If you requested patterns, confirm `docs/PATTERNS/` covers major modules or gives explicit skip reasons
- In upgrade mode, confirm human-written content was preserved
- In composite workspaces, confirm top-level docs act as registries and sub-repo docs remain the detailed source
- Read `agents/init-workspace-flow-state.md` and verify the final status matches the files on disk
- Start a new chat only after you trust the generated baseline

## Workflow-Specific Customization

- Give precise domain corrections in Phase 8. This workflow is only as good as the facts that end up in `docs/CONTEXT.md` and `docs/ARCHITECTURE.md`.
- For composite workspaces, initialize each repository first, then initialize the top-level workspace so registry docs can point to real sub-repo docs.
- Call out human-curated files before upgrades. The workflow is designed to preserve them, but only if the agent can identify what must be treated conservatively.
- If the workspace is large and discovery sets `state.file_count >= 100`, expect later phases to partition work more aggressively.
- Do not plan around local rules generation in this workflow. The current active source keeps that phase disabled.

## Artifacts You Will Get

- `agents/init-workspace-flow-state.md`
- Shell configs, bootstrap rule, and load-project-context shell when not in plugin mode
- `docs/TECHSTACK.md`
- `docs/CODEMAP.md`
- `docs/DEPENDENCIES.md`
- `docs/PATTERNS/INDEX.md`, `docs/PATTERNS/CHANGES.md`, and pattern files, only if you requested patterns
- A code navigation note in `docs/CONTEXT.md` when you choose a non-default backend in Phase 6
- `docs/CONTEXT.md`
- `docs/ARCHITECTURE.md`
- `agents/IMPLEMENTATION.md`
- `docs/ASSUMPTIONS.md`
- `agents/MEMORY.md`
- Verification results and remediation actions from Phase 9

## Common Mistakes

- Starting feature work before Phase 9 finishes and before the new chat starts
- Treating plugin mode as a filesystem condition instead of a session condition
- Assuming a fresh state file means a fresh install
- Letting the agent guess missing domain facts instead of answering Phase 8 questions
- Expecting `docs/PATTERNS/` without asking for pattern extraction
- Expecting local rules to appear from a workflow whose active source keeps the Rules phase disabled
- Duplicating sub-repository detail in composite top-level docs instead of using registry-style references

## Source Files

- [init-workspace-flow.md](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/workflows/init-workspace-flow.md)
- [init-workspace-flow-context.md](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/workflows/init-workspace-flow-context.md)
- [init-workspace-flow-shells.md](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/workflows/init-workspace-flow-shells.md)
- [init-workspace-flow-discovery.md](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/workflows/init-workspace-flow-discovery.md)
- [init-workspace-flow-patterns.md](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/workflows/init-workspace-flow-patterns.md)
- [init-workspace-flow-codegraph.md](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/workflows/init-workspace-flow-codegraph.md)
- [init-workspace-flow-documentation.md](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/workflows/init-workspace-flow-documentation.md)
- [init-workspace-flow-questions.md](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/workflows/init-workspace-flow-questions.md)
- [init-workspace-flow-verification.md](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/workflows/init-workspace-flow-verification.md)
