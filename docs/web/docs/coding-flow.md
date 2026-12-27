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
Rosetta sizes the request first. A small change goes to one subagent that makes, tests, runs, and checks it, without a design, a plan, or approval gates: see [Small Changes](#small-changes).
A medium change goes to one subagent too. It writes a short plan first, and a stronger model reviews that plan before any code (with OpenAI models the stronger model writes the plan): see [Medium Changes](#medium-changes).
Rosetta structures all other work (large, and any change for which you ask for a plan or an approval) through a design, specs, a plan, review gates, validation, and tests.
That work runs 13 phases: discovery (only when the request is unclear), design, plan, implementation, tests, and the reviews and validations between them.
It produces architecture notes and a plan package first, then code, review findings, validation findings, tests, and final validation evidence.
Where the phases run you must explicitly approve the design, the plan, and the implementation.
The workflow applies at all request sizes.
On medium tasks in the phases, the agent that runs the workflow does discovery, design, specs, plan, implementation, and tests itself. Subagents do the reviews. On large tasks, an architect designs, engineers implement, and a validator validates.
There, design approval (phase 3) and plan approval (phase 6) are one checkpoint. Approval stays explicit.
You can override size, the executor of a phase, or the model tier of a subagent with [options](#options).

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
- Use [Coding Light Flow](/rosetta/docs/coding-light-flow/) when the request is clear and you want one approval gate instead of three. In `rosetta-light`, `/coding-flow` runs that light variant where it runs phases.

## Small Changes

About 5 files in one area count as small, and so does a bug whose cause is not known yet. Tests and documentation are not counted, unless they are what you ask for. Work with a high impact or a high risk is never small, whatever its size: infrastructure, access rights, payments, data migration, deleting data. A repair that also cleans up the bad data it is about stays small if the old rows can be recovered.

- The agent you talk to does not open the code. It passes your request on word for word to one `implementer` subagent, and that subagent does the whole change.
- You are asked before the start only when something has a high impact, a high risk, or a costly wrong guess. There is no design, spec, plan, or state file, and no approval gate.
- The subagent reads `docs/ARCHITECTURE.md`, `docs/CONTEXT.md` and the code, makes the change with tests, runs the product to prove it (when stored data changed, also what already worked on that data), tries to refute its own result once, and runs the checks of your repository. There is no separate reviewer.
- The subagent finds that the work is bigger or riskier than it sounded? It goes on by the rules for [medium changes](#medium-changes): plan and review first, then code. It comes back without a change only when the work needs a team (large) or an answer that only you can give.
- You get a report: what was built, how it was proven, which decisions were made, and what is not done or not proven.
- The guardrails for sensitive data, dangerous actions, and risk stay active. An action that needs your approval is left out until you give it.

You want to see a plan or approve before code is written? Say so in the request. When you say so, or when another workflow such as `/modernization-flow` hands over a specification, a small change runs the phases below, with the column "Small" of the [routing table](#routing-by-size).

## Medium Changes

About 20 files in up to 3 areas or repositories count as medium, and so does work with a high impact or a high risk that would be small by its size. Such a change goes the same short way as a [small one](#small-changes), with these differences:

- Before it writes code, the `implementer` writes a short plan to a temporary file: every rule of your request and where it will live, every place to change, a fixed list of design concerns (data, concurrency, stale state, failures, compatibility, input and time, security and privacy, performance, user feedback, operability, testability), and the test for each rule.
- It starts one `architect` subagent on a stronger model. That subagent only reads, and tries to find what goes wrong when the plan is followed to the letter. The `implementer` corrects the plan once, then builds all of it.
- With OpenAI models, for example in Codex, the order is different: `architect` writes the plan as one numbered list and refutes it once itself. The `implementer` gets the whole list and builds every number; when some are still open, the agent you talk to sends the same `implementer` on.
- Every rule of the plan gets a test on its exact limit.
- The report also names the design concerns and what became of each finding of the plan review. If `architect` did not review the plan (the subagent could not start one, or the review failed twice), the report says so first.

There is no approval of a design, a plan, or the result, no separate review of the finished code, and no state file to resume from. You are asked before the start when something has a high impact, a high risk, or a costly wrong guess. When you are there to answer, a question that is expensive to guess, or a high risk that your request does not name, also comes back to you before any edit instead of being decided. Live data is not changed without your approval.

The phases below run instead, in every tool, when you ask for a plan or an approval, work in plan mode, name an approved plan or tech spec to follow, set an [option](#options) for a phase or a subagent type, or continue work that has a `coding-flow-state.md`.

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

Where the phases run, Rosetta also forces explicit approvals and role separation. There, reviews always run in separate subagents, so the agent that writes the code does not also approve it. On large tasks, design, implementation, and validation also run in separate specialized subagents. Questions are supposed to appear early when requirements, scope, or constraints are unclear.

Rosetta provides instructions. Coding agents act on them. Rosetta itself does not see user requests, code, or project data.

## Routing By Size

The phases have a routing table. The column "Small" applies only to a small change that does not take the [short way](#small-changes), and the column "Medium" only to a medium one that does not take [its short way](#medium-changes). For each phase and each request size, the table names who runs the phase:

- **Current agent**: the agent that runs the workflow does the phase itself by default, or decides to use a subagent.
- **A subagent type**: `discoverer`, `architect`, `engineer`, `reviewer`, or `validator`.
- **User**: a human approval gate.
- **With phase N**: the same agent does this phase in the same pass as phase N.
- **—**: the phase does not run.

| # | Phase | Small | Medium | Large |
|---|---|---|---|---|
| 1 | Discovery (only if the request is unclear) | Current agent | Current agent | `discoverer` |
| 2 | Design | Current agent | Current agent | `architect` |
| 3 | User review design | User, with 6 | User, with 6 | User |
| 4 | Tech plan | Current agent | Current agent | `architect` |
| 5 | Architect review (medium) / Review plan (large) | — | `architect`, review only | `reviewer` |
| 6 | User review plan | User, with 3 | User, with 3 | User |
| 7 | Implementation | Current agent | Current agent ¹ | `engineer` |
| 8 | Review code | `reviewer`, with 9 | `reviewer`, with 9 | `reviewer` |
| 9 | Implementation validation | With 8 | With 8 | `validator` |
| 10 | User review implementation | User, with 13 | User | User |
| 11 | Tests | Current agent | Current agent ¹ | `engineer` |
| 12 | Review tests | — | `reviewer`, with 13 | `reviewer` |
| 13 | Final validation | Current agent | With 12 | `validator` |

¹ On medium tasks, the agent can use `engineer` subagents only for clearly separated contexts, for example frontend and backend.

Each subagent type has a model tier:

| Subagent type | Model tier |
|---|---|
| `discoverer` | Implementer |
| `architect` | Strategist |
| `engineer`, `reviewer`, `validator` | Tactician |

## Options

You can give options as `key=value` in your request or later in the session. Options take priority over the routing table. The agent records them in `coding-flow-state.md`.

- `size=SMALL|MEDIUM|LARGE`: set the request size. It does not bring approval gates by itself: `size=MEDIUM` means a reviewed plan without gates. For the gates, ask for a plan or an approval.
- `<phase>=<subagent_type>|{current_agent_or_choice}`: set who runs a phase.
- `<subagent_type>=<model_tier>|<model>`: set the model tier or model for a subagent type.

The other options need phases, so they have no effect on a [small change](#small-changes), and they make a medium change run the phases. Options never remove phases or approval gates from work that runs the phases. Phases that must run in a subagent (the review phases) stay in a subagent.

```text
/coding-flow Add CSV export to the reports page. size=MEDIUM implementation=engineer
```

```text
/coding-flow Refactor the order service. engineer=Strategist
```

## Workflow At A Glance

This table and the sections below describe the phases. "Small" and "medium" in them mean a change of that size that runs the phases.

| Phase | Size scaling from source | What you provide | What agents do | Artifacts | Review gate |
|---|---|---|---|---|---|
| 1. Discovery | Only if the request is non-specific, unclear, or ambiguous; small and medium: current agent; large: `discoverer` | Request, project context, existing constraints | Gather affected areas, dependencies, constraints, requirements | `discovery-notes.md`; state update | None |
| 2. Design | All; small and medium: current agent; large: `architect` | Request, project context | Find affected code, design 3 high-level options with pros and cons, pick one | `architecture-notes.md`; state update | None |
| 3. User review design | All; small and medium combine this checkpoint with phase 6 | Architecture notes | Present the chosen solution first, then alternatives, and collect approval or revision feedback | Approved design or revised draft | User approval required |
| 4. Tech plan | All; small and medium: current agent; large: `architect`; small keeps output in chat instead of files | Request, discovery and architecture notes, architecture context | Write specs and execution plan | `<FEATURE>-SPECS.md`, `<FEATURE>-PLAN.md` for medium and large tasks; small tasks get this in chat; state update | None |
| 5. Architect review / Review plan | Medium: `architect`, review only; large: `reviewer`; small: does not run | Architecture notes, specs, plan, request, discovery notes | Inspect design, specs, and plan against intent | Review findings and recommendations; state update | Architect (medium) or reviewer (large) |
| 6. User review plan | All; small and medium combine this checkpoint with phase 3 | Specs, plan, review findings | Present the plan package and collect approval or revision feedback | Approved plan or revised draft | User approval required |
| 7. Implementation | All; small and medium: current agent; large: `engineer` | Approved specs and plan | Implement approved scope, make build pass, update affected docs briefly | Code changes, passing build, brief doc updates, state update | None |
| 8. Review code | All; `reviewer`; small and medium also do phase 9 in the same pass | Diff, specs, plan | Inspect implementation and required doc updates | Review findings and recommendations; state update | Reviewer |
| 9. Implementation validation | All; large: `validator`; small and medium: the phase 8 reviewer | Diff, specs, plan, review findings | Verify spec coverage and gaps, fact-check, run locally | Validation findings; state update | Validator (large) or reviewer (small, medium) |
| 10. User review implementation | All; small combines this checkpoint with phase 13 | Implementation summary, review findings, validation findings | Present implementation package and collect approval or revision feedback | Approved implementation or revision request | User approval required |
| 11. Tests | All; small and medium: current agent; large: `engineer` | Approved implementation, specs | Write and run isolated, idempotent tests | Passing tests with coverage evidence; state update | None |
| 12. Review tests | Medium: `reviewer`, also does phase 13 in the same pass; large: `reviewer`; small: does not run | Tests, specs, implementation | Inspect scenario coverage, edge cases, and mocking correctness | Review findings and recommendations; state update | Reviewer for medium and large tasks |
| 13. Final validation | All; large: `validator`; medium: the phase 12 reviewer; small: current agent confirms build and tests pass | Full delivery set | Perform final by-dependency verification, manual QA, and cleanup checks | Final validation report; state update | Validator (large) or reviewer (medium) |

## Best Practices

- **Switch sessions at 65% context.** Monitor context usage. If it goes above 65%, queue the message or wait for the earliest ability to switch over to a new session:

  `Please save execution state, workflow state, findings, original intent with clarifications, and tasks left to do as concise "agents/TEMP/execution-state.md" so that I can start a fresh new session and continue execution where you left it off.`

  Once file saved, start the new session with the same original slash command:

  `/coding-flow Please resume execution saved in "agents/TEMP/execution-state.md" according to flow instructions`

- **If AI gets stuck.** Monitor AI if it tries to solve the same problem but gets stuck, going in loops, or diverges. You should provide inputs on how to exactly solve it or ways to tackle the problem. You can also ask AI to spawn a smarter, focused subagent to solve that problem only by filling in this template:

  `Spawn subagent using <Claude Opus 5.6 | GPT-6.2-sol> with high reasoning model to figure out the <problem/issue/task/bug> itself. Do not provide your thinking, only provide context, the problem definition, expected behavior and allowed tradeoffs/alternatives (the ultimate end goal), do not limit its decisions or reasoning.`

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
large: discoverer"] --> B["2 Design
3 options
large: architect"]
  B --> C[3 User review design]
  C -->|Approved| D["4 Tech plan
large: architect"]
  C -->|Revise| B
  D --> E["5 Architect review / Review plan
medium: architect, large: reviewer"]
  E --> F[6 User review plan]
  F -->|Approved| G[7 Implementation]
  F -->|Revise| D
  G --> H[8 Review code]
  H --> I["9 Implementation validation
large: validator
small/medium: with 8"]
  I --> J[10 User review implementation]
  J -->|Approved| K[11 Tests]
  J -->|Revise| G
  K --> L["12 Review tests
medium/large"]
  L --> M["13 Final validation
large: validator
medium: with 12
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
  Note over O,S: Small and medium: the coding agent does discovery, design, plan, implementation, and tests itself. Large: subagents do them.
  O->>S: Run discovery if the request is unclear
  S-->>A: discovery-notes.md
  O->>S: Design options and pick a solution
  S-->>A: architecture-notes.md
  O-->>U: Present design for approval
  U-->>O: Approve or request revision
  O->>S: Create specs and plan
  S-->>A: Specs and plan artifacts
  O->>S: Review design, specs, and plan (medium: architect, large: reviewer)
  S-->>A: Review findings
  O-->>U: Present plan package for approval
  U-->>O: Approve or request revision
  Note over O,U: For small and medium tasks, design and plan approval are one checkpoint.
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
Runs only when the request is non-specific, unclear, ambiguous, or has gaps. On large tasks, a `discoverer` subagent gathers project context, affected areas, dependencies, constraints, and requirements from the request, `CONTEXT.md`, `ARCHITECTURE.md`, and `IMPLEMENTATION.md`, and checks for existing libraries or similar solved problems. On small and medium tasks, the current agent does this itself. Discovery does not stop until the request is fully clear.

**Produced artifacts**  
`discovery-notes.md` in the feature plan folder. The workflow also updates `coding-flow-state.md`.

**Review and approval expectations**  
No user gate here, but bad discovery leaks into every later phase. Watch for missing constraints, missing affected systems, or a request that still sounds ambiguous.

### 2. Design

**Goal**  
Choose the architecture before writing specs.

**Required user input**  
The request and project context. Answer design questions if the agent asks.

**Agent actions**  
The agent finds the affected and related code, designs 3 high-level solutions with pros and cons, and picks the best one. It uses the `reasoning` skill. On large tasks, an `architect` subagent does this phase. On small and medium tasks, the current agent does it.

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

For small and medium tasks, this checkpoint and phase 6 are one checkpoint. Treat that as one explicit approval, not as permission to skip approval.

### 4. Tech plan

**Goal**  
Turn the approved design into an explicit target state and an execution path.

**Required user input**  
The request, discovery and architecture notes, and architecture constraints that define what is allowed.

**Agent actions**  
The agent uses the `tech-specs` and `planning` skills together. On large tasks, an `architect` subagent does this phase. On small and medium tasks, the current agent does it. The specs own what must be built. The plan owns how the work will be executed. Medium and large tasks also use the `reasoning` skill.

**Produced artifacts**  
`<FEATURE>-SPECS.md` and `<FEATURE>-PLAN.md` in `plans/<FEATURE>/` for medium and large tasks. For small tasks, the result stays in chat instead of files. The workflow also updates `coding-flow-state.md`.

**Review and approval expectations**  
No user approval yet, but this phase defines the package you will approve in phase 6. If the spec does not state boundaries, acceptance logic, and constraints clearly, do not approve it.

### 5. Architect review / Review plan

**Goal**  
Catch weak design, specs, or plan drift before implementation starts.

**Required user input**  
None beyond the existing request and artifacts.

**Agent actions**  
On medium tasks, an `architect` subagent reviews `architecture-notes.md`, the specs, and the plan together against the request and discovery notes. It only reviews; it does not edit or write these artifacts. It reports gaps between them, such as a design decision missing from the specs or a spec item missing from the plan. On large tasks, a `reviewer` subagent checks the specs and plan against the request and discovery notes. On small tasks, this phase does not run.

**Produced artifacts**  
Review findings and recommendations. The workflow also updates `coding-flow-state.md`.

**Review and approval expectations**  
This is a reviewer gate, not a user gate. It always runs in a subagent. You should expect findings that call out missing constraints, unclear sequencing, or scope drift before the package reaches you.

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
This is the second mandatory HITL gate. The workflow requires approval text such as `Yes, I reviewed the plan` or `Approve, the plan and specs were reviewed`. For small and medium tasks, this checkpoint also covers the design from phase 3.

### 7. Implementation

**Goal**  
Execute the approved scope without drifting.

**Required user input**  
Approved specs and plan.

**Agent actions**  
The agent implements the plan. Build must succeed in this phase. Tests are excluded here. The workflow says the agent must update relevant documentation briefly when the change affects those docs. On large tasks, `engineer` subagents implement, and independent tasks with no shared files may run in parallel. On small tasks, the current agent implements. On medium tasks, the current agent implements and can use `engineer` subagents only for clearly separated contexts, for example frontend and backend.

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
A `reviewer` subagent checks the implementation diff against the approved specs and plan. The workflow also tells the reviewer to check whether documentation updates are present, brief, and aligned with each file's purpose. On small and medium tasks, the same reviewer also does phase 9 in the same pass.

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
The agent checks git changes, spec coverage, gaps, and performs search and MCP fact-checking, then runs the change locally if there are no major issues. On large tasks, a `validator` subagent does this. On small and medium tasks, the phase 8 reviewer does it in the same pass as the code review.

**Produced artifacts**  
Validation findings and an update to `coding-flow-state.md`.

**Review and approval expectations**  
This is a validation gate. Watch for uncovered spec items, implementation gaps, or claims that have no supporting evidence.

### 10. User review implementation

**Goal**  
Approve the implementation before tests continue.

**Required user input**  
An explicit approval or revision decision on the implementation package.

**Agent actions**  
The coding agent presents the implementation, review findings, and validation findings. For medium and large tasks, it must not continue to testing without explicit approval.

**Produced artifacts**  
Approved implementation or a revision request.

**Review and approval expectations**  
This is the third mandatory HITL gate. The workflow requires approval text such as `Yes, I approve the implementation`. For small tasks, this checkpoint is combined with phase 13 final validation; the source does not define the combined flow in more detail.

### 11. Tests

**Goal**  
Add execution evidence after implementation is approved.

**Required user input**  
Approved implementation and the specs that define expected behavior.

**Agent actions**  
The agent writes and runs tests. The workflow requires them to be isolated, idempotent, and passing. On large tasks, an `engineer` subagent does this. On small and medium tasks, the current agent does it (medium can use `engineer` subagents only for clearly separated contexts).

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
For medium and large tasks, a `reviewer` subagent checks coverage, scenarios, edge cases, and mocking correctness against the specs. On medium tasks, the same reviewer also does phase 13 in the same pass. On small tasks, this phase does not run.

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
On large tasks, a `validator` subagent performs by-dependency validation across relevant surfaces such as databases, APIs, web, or mobile, checks logs and cleanup, and does its own manual QA pass. On medium tasks, the phase 12 reviewer does this in the same pass. On small tasks, the current agent confirms that build and tests pass.

**Produced artifacts**  
Final validation report and an update to `coding-flow-state.md`.

**Review and approval expectations**  
This is the last validation gate. If the report does not match the real dependency surface of the change, the workflow is not done.

## How To Review Results

- Review the design before approving phase 3: `architecture-notes.md`, the chosen solution, and the alternatives it was compared against.
- Review the plan package before approving phase 6: `<FEATURE>-SPECS.md`, `<FEATURE>-PLAN.md`, and review findings when phase 5 exists.
- Check that the plan names the actual scope, constraints, affected systems, dependencies, and non-goals. Reject it if those are implied but not written.
- Review the implementation package before approving phase 10: code changes, review findings from phase 8, and validation findings from phase 9.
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

Where the phases run:

- `discovery-notes.md` when discovery runs.
- `architecture-notes.md`.
- `<FEATURE>-SPECS.md`.
- `<FEATURE>-PLAN.md`.
- `coding-flow-state.md`.
- Review findings and recommendations from plan, code, and test review phases when those phases run.
- Validation findings from implementation validation.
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

- [Coding Light Flow](/rosetta/docs/coding-light-flow/): one design pass, one approval gate, 8 phases
- [Modernization Guide](/rosetta/docs/modernization/): principles, red flags, process, and start prompt templates for migration work

## Source Files

- [coding-flow.md](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/workflows/coding-flow.md)
- [usage-guide.md](https://github.com/griddynamics/rosetta/blob/main/docs/web/docs/usage-guide.md)
- [overview.md](https://github.com/griddynamics/rosetta/blob/main/docs/web/docs/overview.md)
- [review.md](https://github.com/griddynamics/rosetta/blob/main/docs/web/docs/review.md)
- [developer-guide.md](https://github.com/griddynamics/rosetta/blob/main/docs/web/docs/developer-guide.md)
- [coding-flow-phases.md](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/workflows/coding-flow-phases.md)
- [orchestration/SKILL.md](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/skills/orchestration/SKILL.md)
- [implementer.md](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/agents/implementer.md)
- [architect.md](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/agents/architect.md)
