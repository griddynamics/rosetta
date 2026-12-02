---
layout: docs
title: Coding Flow
permalink: /docs/coding-flow/
---

# Coding Flow

## Availability

OSS. This workflow lives in the core Rosetta instruction set.

## TL;DR

Use Coding Flow for implementation work when coding is the main job, including feature work, changes, and bug fixes.
Rosetta structures that work through a design, specs, a plan, review gates, validation, and tests.
It runs 13 phases: discovery (only when the request is unclear), design, plan, implementation, tests, and the reviews and validations between them.
It produces architecture notes and a plan package first, then code, review findings, validation findings, tests, and final validation evidence.
You must explicitly approve the design, the plan, and the implementation.
The workflow applies at all request sizes. What changes by size is phase scaling, not whether the workflow should be used.
Medium and large tasks add separate reviewer and validator work where the source marks those phases as `MEDIUM,LARGE`.
For small tasks, the source merges two pairs of checkpoints: design review (phase 3) with plan review (phase 6), and implementation review (phase 10) with final validation (phase 13). Approval stays explicit; the source does not define the combined checkpoints in more detail, so this page does not either.

## When To Use This Workflow

- Add, change, or fix application code.
- Implement work that needs an explicit spec and plan before coding.
- Use reviewer and validator gates to catch drift before you approve work.
- Handle code changes of any size when coding is the main job.
- Expect the workflow to scale by request size instead of switching to a different coding workflow.

## When Not To Use This Workflow

- Use [Requirements Documentation Authoring Flow](/rosetta/docs/requirements-authoring-flow/) when expected behavior is still unclear and you need requirements before planning code.
- Use [Code Analysis Flow](/rosetta/docs/code-analysis-flow/) when the goal is to understand existing code, not change it.
- Use [Ad-hoc Flow](/rosetta/docs/adhoc-flow/) when no fixed workflow fits the task and you need a lighter custom sequence.
- Use [Research Flow](/rosetta/docs/research-flow/) when the main deliverable is grounded investigation rather than implementation.
- Use [Coding Light Flow](/rosetta/docs/coding-light-flow/) when the request is clear and you want one approval gate instead of three. In `rosetta-light`, `/coding-flow` runs that light variant.

## Before You Start

- Prepare a concrete change request with scope and acceptance criteria.
- Make sure `docs/CONTEXT.md` and `docs/ARCHITECTURE.md` are current enough to guide implementation.
- Point the agent to existing requirements, API contracts, design notes, or issue links if they define non-negotiable behavior.
- Provide workflow-specific implementation context that materially changes the result, especially business rules, edge cases, auth behavior, schema and DDL constraints, config switches, and internal library references under `refsrc/`.
- For shared setup and general Rosetta customization, use [Usage Guide](/rosetta/docs/usage-guide/) instead of repeating that setup here.

## How To Start

```text
/coding-flow Add password reset support for the customer portal. I want to review the plan before implementation starts.
```

```text
/coding-flow Fix the race condition in payment processing. Stay inside the current service boundary and show me the plan first.
```

```text
/coding-flow Implement notification delivery using the existing queue abstraction. The auth rules in ARCHITECTURE.md are mandatory.
```

```text
/coding-flow Change the billing retry logic to match the approved requirements in docs/REQUIREMENTS. Stop for approval before coding.
```

## How Rosetta Shapes This Workflow

Rosetta changes the user experience before any code is touched. The coding agent must load Rosetta bootstrap rules, then read project context files, then load the coding workflow. That means the session starts with context loading, classification, and planning instead of immediate edits.

Rosetta also forces explicit approvals and role separation. The workflow stays active for all request sizes, but design, planning, implementation, review, and validation run through separate specialized subagents (medium and large tasks use more of them), so the same agent is not trusted to invent, implement, and approve in one pass. Questions are supposed to appear early when requirements, scope, or constraints are unclear.

Rosetta provides instructions. Coding agents act on them. Rosetta itself does not see user requests, code, or project data.

## Workflow At A Glance

| Phase | Size scaling from source | What you provide | What agents do | Artifacts | Review gate |
|---|---|---|---|---|---|
| 1. Discovery | Only if the request is non-specific, unclear, or ambiguous; small stays inline with the orchestrating agent | Request, project context, existing constraints | Gather affected areas, dependencies, constraints, requirements | `discovery-notes.md`; state update | None |
| 2. Design | `ALL` | Request, project context | Find affected code, design 3 high-level options with pros and cons, pick one | `architecture-notes.md`; state update | None |
| 3. User review design | `ALL`; small combines this checkpoint with phase 6 | Architecture notes | Present the chosen solution first, then alternatives, and collect approval or revision feedback | Approved design or revised draft | User approval required |
| 4. Tech plan | `ALL`; small may keep output in chat instead of files | Request, discovery and architecture notes, architecture context | Write specs and execution plan | `<FEATURE>-SPECS.md`, `<FEATURE>-PLAN.md` for medium and large tasks; small tasks get this in chat; state update | None |
| 5. Review plan | `MEDIUM,LARGE` | Specs, plan, request, discovery notes | Inspect plan and spec quality against intent | Review findings and recommendations; state update | Reviewer for medium and large tasks |
| 6. User review plan | `ALL` | Specs, plan, review findings | Present the plan package and collect approval or revision feedback | Approved plan or revised draft | User approval required |
| 7. Implementation | `ALL` | Approved specs and plan | Implement approved scope, make build pass, update affected docs briefly | Code changes, passing build, brief doc updates, state update | None |
| 8. Review code | `ALL`; small also runs the change locally after review | Diff, specs, plan | Inspect implementation and required doc updates | Review findings and recommendations; state update | Reviewer |
| 9. Implementation validation | `MEDIUM,LARGE`; small uses a lighter inline check | Diff, specs, plan, review findings | Verify spec coverage and gaps, fact-check, run locally | Validation findings; state update | Validator for medium and large tasks |
| 10. User review implementation | `ALL`; small combines this checkpoint with phase 13 | Implementation summary, review findings, validation findings | Present implementation package and collect approval or revision feedback | Approved implementation or revision request | User approval required |
| 11. Tests | `ALL` | Approved implementation, specs | Write and run isolated, idempotent tests | Passing tests with coverage evidence; state update | None |
| 12. Review tests | `MEDIUM,LARGE` | Tests, specs, implementation | Inspect scenario coverage, edge cases, and mocking correctness | Review findings and recommendations; state update | Reviewer for medium and large tasks |
| 13. Final validation | `MEDIUM,LARGE`; small confirms build and tests passed | Full delivery set | Perform final by-dependency verification, manual QA, and cleanup checks | Final validation report; state update | Validator for medium and large tasks |

## Best Practices

- **Switch sessions at 65% context.** Monitor context usage. If it goes above 65%, queue the message or wait for the earliest ability to switch over to a new session:

  `Please save execution state, workflow state, findings, original intent with clarifications, and tasks left to do as concise "agents/TEMP/execution-state.md" so that I can start a fresh new session and continue execution where you left it off.`

  Once file saved, start the new session with the same original slash command:

  `/coding-flow Please resume execution saved in "agents/TEMP/execution-state.md" according to flow instructions`

- **If AI gets stuck.** Monitor AI if it tries to solve the same problem but gets stuck, going in loops, or diverges. You should provide inputs on how to exactly solve it or ways to tackle the problem. You can also ask AI to spawn a smarter, focused subagent to solve that problem only by filling in this template:

  `Spawn subagent using <Claude Opus 5.5 | GPT-6.1-sol> with high reasoning model to figure out the <problem/issue/task/bug> itself. Do not provide your thinking, only provide context, the problem definition, expected behavior and allowed tradeoffs/alternatives (the ultimate end goal), do not limit its decisions or reasoning.`

## Compaction

It is **NOT** recommended to perform compaction, but if there is reason and you cannot leave session, use `/compact` with a prompt like this:

```text
/compact
Compact context by high fidelity lossless token compression using:
- terms, patterns, unicode characters, and terse phrases
- remove non-essential formatting, duplicates, wrong decisions, wrong thinking,
  incorrect information, and non-relevant information you are sure 100%
- keep regulation, policies, HITL, and catalogs compressed
- keep user intent and Q&A mostly verbatim
- keep reasoning, decisions, key points, tasks, and workflows mostly verbatim
- keep still-relevant files as-is and tool calls compressed

Main goal:
- fully continue execution without noise
- keep it factual, exact, specific, and actionable
- avoid general summarization that loses value
```

## Workflow Overview

```mermaid
flowchart TD

  A["1 Discovery
only if request is unclear
small: inline"] --> B["2 Design
architect, 3 options"]
  B --> C[3 User review design]
  C -->|Approved| D["4 Tech plan
all sizes"]
  C -->|Revise| B
  D --> E["5 Review plan
medium/large"]
  E --> F[6 User review plan]
  F -->|Approved| G[7 Implementation]
  F -->|Revise| D
  G --> H[8 Review code]
  H --> I["9 Implementation validation
medium/large
small: inline check"]
  I --> J[10 User review implementation]
  J -->|Approved| K[11 Tests]
  J -->|Revise| G
  K --> L["12 Review tests
medium/large"]
  L --> M["13 Final validation
medium/large
small: build and tests confirmed"]

```

## Interaction Flow

```mermaid
sequenceDiagram
  participant U as User
  participant R as Rosetta
  participant O as Coding agent
  participant S as Subagents
  participant A as Artifacts

  R->>O: Load bootstrap and coding-flow instructions
  O->>O: Read CONTEXT.md, ARCHITECTURE.md, IMPLEMENTATION.md
  O->>S: Run discovery if the request is unclear
  S-->>A: discovery-notes.md
  O->>S: Design options and pick a solution
  S-->>A: architecture-notes.md
  O-->>U: Present design for approval
  U-->>O: Approve or request revision
  O->>S: Create specs and plan
  S-->>A: Specs and plan artifacts
  O->>S: Review plan for medium and large tasks
  S-->>A: Review findings
  O-->>U: Present plan package for approval
  U-->>O: Approve or request revision
  Note over O,U: For small tasks, design and plan approval are one checkpoint.
  O->>S: Implement approved scope
  S-->>A: Code changes and passing build
  O->>S: Review and validate implementation
  S-->>A: Review findings and validation findings
  O-->>U: Present implementation package for approval
  U-->>O: Approve or request revision
  O->>S: Write tests and run final checks
  S-->>A: Passing tests and final validation report
  Note over O,U: For small tasks, implementation approval is combined with final validation.
  O-->>U: Deliver final status with evidence
```

## Phases

### 1. Discovery

**Goal**  
Ground an unclear request in the real repository before design.

**Required user input**  
The request itself plus any constraints or source requirements the agent must not miss.

**Agent actions**  
Runs only when the request is non-specific, unclear, ambiguous, or has gaps. A `discoverer` subagent gathers project context, affected areas, dependencies, constraints, and requirements from the request, `CONTEXT.md`, `ARCHITECTURE.md`, and `IMPLEMENTATION.md`, and checks for existing libraries or similar solved problems. Small tasks keep this inline with the orchestrating agent. Discovery does not stop until the request is fully clear.

**Produced artifacts**  
`discovery-notes.md` in the feature plan folder. The workflow also updates `coding-flow-state.md`.

**Review and approval expectations**  
No user gate here, but bad discovery leaks into every later phase. Watch for missing constraints, missing affected systems, or a request that still sounds ambiguous.

### 2. Design

**Goal**  
Choose the architecture before writing specs.

**Required user input**  
The request and project context. Answer design questions if the architect asks.

**Agent actions**  
An `architect` subagent finds the affected and related code, designs 3 high-level solutions with pros and cons, and picks the best one. It uses the `reasoning` skill.

**Produced artifacts**  
A concise `architecture-notes.md` in the feature plan folder. The workflow also updates `coding-flow-state.md`.

**Review and approval expectations**  
No user gate inside this phase. Phase 3 is where you approve or reject the design.

### 3. User review design

**Goal**  
Agree on the solution before planning starts.

**Required user input**  
An explicit approval or revision decision on the design.

**Agent actions**  
The coding agent presents the chosen solution first, then the alternatives, with a TL;DR. It assumes you are not in context and gives you the full picture.

**Produced artifacts**  
Approved design or a revised draft after feedback.

**Review and approval expectations**  
This is the first mandatory HITL gate on all task sizes. The workflow requires approval text such as `Yes, I reviewed the design` or `Approve, the design was reviewed`. Anything else counts as feedback.

For small tasks, the source combines this checkpoint with phase 6 into a single checkpoint. Treat that as one explicit approval, not as permission to skip approval.

### 4. Tech plan

**Goal**  
Turn the approved design into an explicit target state and an execution path.

**Required user input**  
The request, discovery and architecture notes, and architecture constraints that define what is allowed.

**Agent actions**  
An `architect` subagent uses the `tech-specs` and `planning` skills together. The specs own what must be built. The plan owns how the work will be executed. Medium and large tasks also use the `reasoning` skill.

**Produced artifacts**  
`<FEATURE>-SPECS.md` and `<FEATURE>-PLAN.md` in `plans/<FEATURE>/` for medium and large tasks. For small tasks, the result stays in chat instead of files. The workflow also updates `coding-flow-state.md`.

**Review and approval expectations**  
No user approval yet, but this phase defines the package you will approve in phase 6. If the spec does not state boundaries, acceptance logic, and constraints clearly, do not approve it.

### 5. Review plan

**Goal**  
Catch weak specs or plan drift before implementation starts.

**Required user input**  
None beyond the existing request and artifacts.

**Agent actions**  
For medium and large tasks, a `reviewer` subagent checks the specs and plan against the request and discovery notes.

**Produced artifacts**  
Review findings and recommendations. The workflow also updates `coding-flow-state.md`.

**Review and approval expectations**  
This is a reviewer gate, not a user gate. You should expect findings that call out missing constraints, unclear sequencing, or scope drift before the package reaches you.

### 6. User review plan

**Goal**  
Freeze the approved plan before implementation.

**Required user input**  
An explicit approval or revision decision on the plan package.

**Agent actions**  
The coding agent presents the specs, plan, and any review findings. It must not treat comments or questions as approval.

**Produced artifacts**  
Approved plan or a revised draft after feedback.

**Review and approval expectations**  
This is the second mandatory HITL gate. The workflow requires approval text such as `Yes, I reviewed the plan` or `Approve, the plan and specs were reviewed`. For small tasks, this checkpoint also covers the design from phase 3.

### 7. Implementation

**Goal**  
Execute the approved scope without drifting.

**Required user input**  
Approved specs and plan.

**Agent actions**  
An `engineer` subagent implements the plan. Build must succeed in this phase. Tests are excluded here. The workflow says the agent must update relevant documentation briefly when the change affects those docs. Independent tasks with no shared files may run on parallel `engineer` subagents.

**Produced artifacts**  
Working code, successful build, brief updates to relevant documentation, and an update to `coding-flow-state.md`.

**Review and approval expectations**  
No user gate yet. If the work hits a blocker or needs extra scope, the agent is supposed to stop and escalate instead of improvising.

### 8. Review code

**Goal**  
Inspect implementation against the approved plan before it reaches you.

**Required user input**  
None beyond the approved artifacts.

**Agent actions**  
A `reviewer` subagent checks the implementation diff against the approved specs and plan. The workflow also tells the reviewer to check whether documentation updates are present, brief, and aligned with each file's purpose. For small tasks, once review finds no major issues, the change is also run locally to confirm it works.

**Produced artifacts**  
Review findings and recommendations. The workflow also updates `coding-flow-state.md`.

**Review and approval expectations**  
This is a reviewer gate. If findings show hidden scope growth, unresolved mismatches, or missing doc updates, phase 10 should not be approved unchanged.

### 9. Implementation validation

**Goal**  
Verify that the implementation really covers the approved spec and works.

**Required user input**  
None beyond the approved artifacts and current diff.

**Agent actions**  
For medium and large tasks, a `validator` subagent checks git changes, spec coverage, gaps, and performs search and MCP fact-checking, then runs the change locally if there are no major issues. Small tasks use a lighter inline check by the orchestrating agent.

**Produced artifacts**  
Validation findings and an update to `coding-flow-state.md`.

**Review and approval expectations**  
This is a validator gate. Watch for uncovered spec items, implementation gaps, or claims that have no supporting evidence.

### 10. User review implementation

**Goal**  
Approve the implementation before tests continue (medium and large tasks).

**Required user input**  
An explicit approval or revision decision on the implementation package.

**Agent actions**  
The coding agent presents the implementation, review findings, and validation findings. For medium and large tasks, it must not continue to testing without explicit approval.

**Produced artifacts**  
Approved implementation or a revision request.

**Review and approval expectations**  
This is the third mandatory HITL gate. The workflow requires approval text such as `Yes, I approve the implementation`. For small tasks, the source combines this checkpoint with phase 13 final validation; the source does not define the combined flow in more detail.

### 11. Tests

**Goal**  
Add execution evidence after implementation is approved.

**Required user input**  
Approved implementation and the specs that define expected behavior.

**Agent actions**  
An `engineer` subagent writes and runs tests. The workflow requires them to be isolated, idempotent, and passing.

**Produced artifacts**  
Passing tests with coverage evidence and an update to `coding-flow-state.md`.

**Review and approval expectations**  
No direct user gate here. If tests are broad but weak, phase 12 should expose that before final validation.

### 12. Review tests

**Goal**  
Check that the tests prove the approved behavior.

**Required user input**  
None beyond the approved artifacts.

**Agent actions**  
For medium and large tasks, a `reviewer` subagent checks coverage, scenarios, edge cases, and mocking correctness against the specs.

**Produced artifacts**  
Review findings and recommendations. The workflow also updates `coding-flow-state.md`.

**Review and approval expectations**  
This is a reviewer gate. Watch for missing edge cases, shallow assertions, or mocks that bypass the real behavior the workflow was meant to prove.

### 13. Final validation

**Goal**  
Do the last systematic check before the workflow closes.

**Required user input**  
None beyond the full delivery set.

**Agent actions**  
For medium and large tasks, a `validator` subagent performs by-dependency validation across relevant surfaces such as databases, APIs, web, or mobile, checks logs and cleanup, and does its own manual QA pass. Small tasks use a lighter final confirmation that build and tests passed.

**Produced artifacts**  
Final validation report and an update to `coding-flow-state.md`.

**Review and approval expectations**  
This is the last validator gate. If the report does not match the real dependency surface of the change, the workflow is not done.

## How To Review Results

- Review the design before approving phase 3: `architecture-notes.md`, the chosen solution, and the alternatives it was compared against.
- Review the plan package before approving phase 6: `<FEATURE>-SPECS.md`, `<FEATURE>-PLAN.md`, and review findings when phase 5 exists.
- Check that the plan names the actual scope, constraints, affected systems, dependencies, and non-goals. Reject it if those are implied but not written.
- Review the implementation package before approving phase 10: code changes, review findings from phase 8, and validation findings from phase 9 when that phase exists.
- Check that implementation matches the approved spec, does not expand scope silently, and includes brief doc updates when business or architecture truth changed.
- Review the test and final validation package before treating the workflow as complete: passing tests and their coverage evidence, review findings from phase 12 when that phase exists, and the final validation report from phase 13 when that phase exists.
- Watch for these failure modes: the design picked an option without real alternatives, discovery missed an affected dependency, the plan left acceptance logic vague, implementation solved a nearby problem that was never approved, tests prove the happy path only, or final validation claims coverage that the artifacts do not support.

## Workflow-Specific Customization

- Keep `CONTEXT.md` and `ARCHITECTURE.md` current. This workflow reads them before it plans, so stale context directly degrades plan quality.
- Provide exact service boundaries when a task could spread across repos, services, or layers. That reduces plan drift and review churn.
- Document auth, permission, and identity rules before starting. They change both implementation and validation.
- For data-touching work, provide schema, DDL, migrations, and invariants up front. That improves the spec, validation, and test phases.
- For configuration-sensitive work, point the workflow at the real config files and runtime switches that change behavior.
- For internal libraries outside the repo, add grounded reference material under `refsrc/`. The workflow explicitly allows MCP fact-checking and dependency validation, so better references improve later phases.
- If the change needs debugging rather than straight implementation, the workflow explicitly says to invoke the `engineer` subagent separately for debugging to isolate that context from implementation work.
- If the task needs builds, test runs, or package installation during execution, the workflow explicitly calls out the `executor` subagent for those mechanical actions.

## Artifacts You Will Get

- `discovery-notes.md` when discovery runs.
- `architecture-notes.md`.
- `<FEATURE>-SPECS.md`.
- `<FEATURE>-PLAN.md`.
- `coding-flow-state.md`.
- Review findings and recommendations from plan, code, and test review phases when those phases run.
- Validation findings from implementation validation when that phase runs.
- Passing tests with coverage evidence.
- Final validation report when that phase runs.
- Brief updates to relevant project docs when the approved change modifies business or architectural truth.

## Common Mistakes

- Starting Coding Flow before behavior is clear enough to design and write a spec.
- Approving the design in phase 3 without checking the alternatives it rejected.
- Approving phase 6 without checking that the plan really freezes scope.
- Treating comments or questions as approval when the workflow requires explicit approval text.
- Letting implementation expand beyond the approved plan instead of reopening review.
- Ignoring required doc updates after changing business or architecture truth.
- Treating tests as part of implementation even though this workflow gates them after implementation approval.

## Related Docs

- [Coding Light Flow](/rosetta/docs/coding-light-flow/): one architect pass, one approval gate, 8 phases
- [Modernization Guide](/rosetta/docs/modernization/): principles, red flags, process, and start prompt templates for migration work

## Source Files

- [coding-flow.md](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/workflows/coding-flow.md)
- [usage-guide.md](https://github.com/griddynamics/rosetta/blob/main/docs/web/docs/usage-guide.md)
- [overview.md](https://github.com/griddynamics/rosetta/blob/main/docs/web/docs/overview.md)
- [review.md](https://github.com/griddynamics/rosetta/blob/main/docs/web/docs/review.md)
- [developer-guide.md](https://github.com/griddynamics/rosetta/blob/main/docs/web/docs/developer-guide.md)
- No separate `coding-flow` phase files exist under `instructions/r3/core/workflows/` in this repo.
