---
layout: docs
title: Coding Light Flow
permalink: /docs/coding-light-flow/
---

# Coding Light Flow



## TL;DR

Coding Light Flow is the shorter version of [Coding Flow](/rosetta/docs/coding-flow/). One design pass does discovery, design, specs, and plan together. On small and medium tasks, the agent that runs the workflow does this pass itself; on large tasks, an architect subagent does it. One review and one approval gate cover all of it before any code is written (small tasks skip the review). After that, implementation, code review, tests, and final validation run as in Coding Flow. You approve once instead of three times.

For a small change, `/coding-flow` is the shorter way: [one subagent, no approval gate](/rosetta/docs/coding-flow/#small-changes). In Claude Code the same holds for a medium change, with [a plan that a stronger model reviews](/rosetta/docs/coding-flow/#medium-changes-in-claude-code). Use Coding Light Flow for a small or medium change when you want to approve its design first.

## When To Use This Workflow

- Add, change, or fix code when the request is already clear.
- You want reviewer gates and an approval gate, but fewer stops than full Coding Flow.
- Medium features, and small ones with a design approval: fixes, refactors, and unit tests.
- You use the `rosetta-light` plugin. There, `/coding-flow` runs these same light phases for large work, for medium work outside Claude Code, and when you ask for a plan or an approval.

## When Not To Use This Workflow

- The request is vague, risky, or large, and you want to review design, plan, and implementation separately. Use [Coding Flow](/rosetta/docs/coding-flow/).
- You only need research or a decision. Use [Research Flow](/rosetta/docs/research-flow/).
- You need requirements first. Use [Requirements Authoring Flow](/rosetta/docs/requirements-authoring-flow/).
- The task is not coding (docs, build, tracking). Use [Ad-hoc Flow](/rosetta/docs/adhoc-flow/).

## Coding Flow vs Coding Light Flow

| | Coding Flow | Coding Light Flow |
|---|---|---|
| Before implementation | Discovery, design, tech plan as separate phases | One design pass produces architecture notes, specs, and plan |
| Small change | One subagent does all of it, no phases and no approval gate | The 8 phases |
| Medium change in Claude Code | One subagent does all of it from a short plan; an architect subagent reviews the plan before code; no phases and no approval gate | The 8 phases |
| Approval gates (HITL) | Where the phases run: design, plan, implementation (medium: design and plan are one checkpoint) | One: design, specs, and plan together |
| Phases | 13 | 8 |
| After implementation | Code review, tests, test review, final validation | Same |
| Available in | `rosetta` (`/coding-flow`) | `rosetta` and `rosetta-light` (`/coding-light-flow`; in `rosetta-light`, `/coding-flow` too, where it runs phases) |

Both are sized by request: SMALL, MEDIUM, or LARGE. In Coding Light Flow, on small and medium tasks, the agent that runs the workflow does the design, implementation, and tests itself, and subagents do the reviews. On large tasks, an architect designs, engineers implement, and a validator validates.

## Routing By Size

The workflow has a routing table. For each phase and each request size, it names who runs the phase: the current agent (the agent that runs the workflow, by default without a subagent; it can decide to use one), a subagent type, the user (approval gate), "with phase N" (the same agent in the same pass as phase N), or "—" (the phase does not run).

| # | Phase | Small | Medium | Large |
|---|---|---|---|---|
| 1 | Solution design | Current agent | Current agent | `architect` |
| 2 | Architect review (medium) / Review plan (large) | — | `architect`, review only | `reviewer` |
| 3 | User review design | User | User | User |
| 4 | Implementation | Current agent | Current agent ¹ | `engineer` |
| 5 | Review code | `reviewer` | `reviewer` | `reviewer` |
| 6 | Tests | Current agent | Current agent ¹ | `engineer` |
| 7 | Review tests | — | `reviewer`, with 8 | `reviewer` |
| 8 | Final validation | Current agent | With 7 | `validator` |

¹ On medium tasks, the agent can use `engineer` subagents only for clearly separated contexts, for example frontend and backend.

Model tiers: `architect` is Strategist, `engineer` is Tactician, `reviewer` and `validator` are Implementer. In the Rosetta Light plugin, `engineer` is Implementer too.

## Options

You can give options as `key=value` in your request or later in the session. Options take priority over the routing table. The agent records them in `coding-flow-state.md`.

- `size=SMALL|MEDIUM|LARGE`: set the request size.
- `<phase>=<subagent_type>|{current_agent_or_choice}`: set who runs a phase.
- `<subagent_type>=<model_tier>|<model>`: set the model tier or model for a subagent type.

Options never remove phases or approval gates. Phases that must run in a subagent (the review phases) stay in a subagent.

```text
/coding-light-flow Add a retry with backoff to the payment client. solution_design=architect
```

```text
/coding-light-flow Fix the off-by-one error in invoice pagination. size=LARGE engineer=Implementer
```

## How To Start

```text
/coding-light-flow Add a retry with backoff to the payment client
```

```text
/coding-light-flow Fix the off-by-one error in invoice pagination
```

## Workflow At A Glance

| Phase | Applies to | Who | What you get | Review gate |
|---|---|---|---|---|
| 1. Solution design | All | Current agent (small, medium); architect subagent (large) | `architecture-notes.md`, `<FEATURE>-SPECS.md`, `<FEATURE>-PLAN.md` (SMALL: in the message, no files) | No |
| 2. Architect review / Review plan | Medium, large | Architect subagent, review only (medium); reviewer subagent (large) | Review findings across notes, specs, and plan | No |
| 3. User review design | All | You | Approved design, specs, and plan | Yes. The only gate before implementation |
| 4. Implementation | All | Current agent (small, medium); engineer subagent(s) (large) | Working code, build passing, docs updated briefly | No |
| 5. Review code | All | Reviewer subagent | Review findings, plus a local run to confirm it works | No |
| 6. Tests | All | Current agent (small, medium); engineer subagent (large) | Passing, isolated tests | No |
| 7. Review tests | Medium, large | Reviewer subagent; on medium it also does phase 8 | Test review findings | No |
| 8. Final validation | All | Validator subagent (large); phase 7 reviewer (medium); current agent (small) | Final validation report (SMALL: build and tests confirmed) | No |

## Workflow Overview

```mermaid
flowchart TD
  A["User request"] --> B["Phase 1<br/>Discovery, design, specs, plan<br/>large: architect"]
  B --> C["Phase 2<br/>Review notes, specs, plan<br/>medium: architect, large: reviewer"]
  C --> D{"Phase 3<br/>User approves design?"}
  D -- "No, revise" --> B
  D -- "Yes" --> E["Phase 4<br/>Implementation"]
  E --> F["Phase 5<br/>Review code + run locally"]
  F --> G["Phase 6<br/>Tests"]
  G --> H["Phase 7<br/>Review tests"]
  H --> I["Phase 8<br/>Final validation<br/>medium: with 7"]

  style A fill:#dbeafe,stroke:#1d4ed8,color:#0f172a
  style B fill:#fef3c7,stroke:#d97706,color:#78350f
  style C fill:#dcfce7,stroke:#16a34a,color:#14532d
  style D fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
  style E fill:#dbeafe,stroke:#1d4ed8,color:#0f172a
  style F fill:#dcfce7,stroke:#16a34a,color:#14532d
  style G fill:#dbeafe,stroke:#1d4ed8,color:#0f172a
  style H fill:#dcfce7,stroke:#16a34a,color:#14532d
  style I fill:#dcfce7,stroke:#16a34a,color:#14532d
```

## Phases

### Phase 1. Solution design

- The agent discovers context, affected code, dependencies, and requirements.
- It drafts 3 high-level options with pros and cons, then picks one.
- Output: `architecture-notes.md`, then specs (WHAT, `tech-specs` skill), then plan (HOW, `planning` skill).
- Small and medium: the current agent does this phase. Large: an architect subagent does it.

### Phase 2. Architect review / Review plan

- Medium: an architect subagent reviews notes, specs, and plan together against your request. It only reviews; it does not edit or write them.
- Large: a reviewer subagent checks notes, specs, and plan together against your request.
- Small: this phase does not run.
- The review reports gaps, such as a design decision missing from specs or a spec item missing from the plan.

### Phase 3. User review design

- You see the main solution, the alternatives, and the review findings.
- Approve with "Yes, I reviewed the design". Anything else is feedback and the agent iterates.

### Phase 4. Implementation

- The agent implements the approved plan. The build must pass.
- Large: engineer subagents implement, and independent tasks can run in parallel. Small: the current agent implements. Medium: the current agent implements and can use engineer subagents only for clearly separated contexts, for example frontend and backend.

### Phase 5. Review code

- A reviewer checks the diff against specs and plan, then runs the code locally to confirm it works.

### Phase 6. Tests

- The agent writes and runs isolated, idempotent tests. All must pass.
- Small and medium: the current agent. Large: an engineer subagent.

### Phase 7. Review tests

- A reviewer checks coverage, scenarios, edge cases, and mocking.
- Medium: the same reviewer also does phase 8 in the same pass. Small: this phase does not run.

### Phase 8. Final validation

- Large: a validator checks the full delivery end to end and does a manual QA pass.
- Medium: the phase 7 reviewer does this in the same pass.
- Small: the current agent confirms that build and tests pass.

## Artifacts You Will Get

- `agents/TEMP/<FEATURE>/coding-flow-state.md`: workflow progress.
- `plans/<FEATURE>/architecture-notes.md`: discovery, options, chosen design.
- `plans/<FEATURE>/<FEATURE>-SPECS.md`: what to build.
- `plans/<FEATURE>/<FEATURE>-PLAN.md`: how to build it.
- Code, tests, and brief updates to `CONTEXT.md` / `ARCHITECTURE.md` where relevant.

## Source Files

- [coding-light-flow.md](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/workflows/coding-light-flow.md)
- [coding-flow-phases~profile-lightweight-only~overwrite~.md](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/workflows/coding-flow-phases~profile-lightweight-only~overwrite~.md) (replaces the phases of `coding-flow` in `rosetta-light`)
