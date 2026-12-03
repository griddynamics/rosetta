---
layout: docs
title: Coding Light Flow
permalink: /docs/coding-light-flow/
---

# Coding Light Flow



## TL;DR

Coding Light Flow is the shorter version of [Coding Flow](/rosetta/docs/coding-flow/). One architect pass does discovery, design, specs, and plan together. One reviewer gate and one approval gate cover all of it before any code is written. After that, implementation, code review, tests, and final validation run as in Coding Flow. You approve once instead of three times.

## When To Use This Workflow

- Add, change, or fix code when the request is already clear.
- You want reviewer gates and an approval gate, but fewer stops than full Coding Flow.
- Small and medium features, fixes, refactors, and unit tests.
- You use the `rosetta-light` plugin. There, `/coding-flow` runs this same light variant.

## When Not To Use This Workflow

- The request is vague, risky, or large, and you want to review design, plan, and implementation separately. Use [Coding Flow](/rosetta/docs/coding-flow/).
- You only need research or a decision. Use [Research Flow](/rosetta/docs/research-flow/).
- You need requirements first. Use [Requirements Authoring Flow](/rosetta/docs/requirements-authoring-flow/).
- The task is not coding (docs, build, tracking). Use [Ad-hoc Flow](/rosetta/docs/adhoc-flow/).

## Coding Flow vs Coding Light Flow

| | Coding Flow | Coding Light Flow |
|---|---|---|
| Before implementation | Discovery, design, tech plan as separate phases | One architect pass produces architecture notes, specs, and plan |
| Approval gates (HITL) | Design, plan, implementation | One: design, specs, and plan together |
| Phases | 13 | 8 |
| After implementation | Code review, tests, test review, final validation | Same |
| Available in | `rosetta` (`/coding-flow`) | `rosetta` and `rosetta-light` (`/coding-light-flow`; in `rosetta-light`, `/coding-flow` too) |

Both are sized by request: SMALL, MEDIUM, or LARGE. On a SMALL task the agent does the work itself and starts a subagent only for the code review.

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
| 1. Solution design | All | Architect subagent | `architecture-notes.md`, `<FEATURE>-SPECS.md`, `<FEATURE>-PLAN.md` (SMALL: in the message, no files) | No |
| 2. Review plan | Medium, large | Reviewer subagent | Review findings across notes, specs, and plan | No |
| 3. User review design | All | You | Approved design, specs, and plan | Yes. The only gate before implementation |
| 4. Implementation | All | Engineer subagent(s) | Working code, build passing, docs updated briefly | No |
| 5. Review code | All | Reviewer subagent | Review findings, plus a local run to confirm it works | No |
| 6. Tests | All | Engineer subagent | Passing, isolated tests | No |
| 7. Review tests | Medium, large | Reviewer subagent | Test review findings | No |
| 8. Final validation | Medium, large | Validator subagent | Final validation report (SMALL: build and tests confirmed) | No |

## Workflow Overview

```mermaid
flowchart TD
  A["User request"] --> B["Phase 1<br/>Architect: discovery, design, specs, plan"]
  B --> C["Phase 2<br/>Review notes, specs, plan"]
  C --> D{"Phase 3<br/>User approves design?"}
  D -- "No, revise" --> B
  D -- "Yes" --> E["Phase 4<br/>Implementation"]
  E --> F["Phase 5<br/>Review code + run locally"]
  F --> G["Phase 6<br/>Tests"]
  G --> H["Phase 7<br/>Review tests"]
  H --> I["Phase 8<br/>Final validation"]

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

- The architect discovers context, affected code, dependencies, and requirements.
- It drafts 3 high-level options with pros and cons, then picks one.
- Output: `architecture-notes.md`, then specs (WHAT, `tech-specs` skill), then plan (HOW, `planning` skill).

### Phase 2. Review plan

- A reviewer checks notes, specs, and plan together against your request.
- It reports gaps, such as a design decision missing from specs or a spec item missing from the plan.

### Phase 3. User review design

- You see the main solution, the alternatives, and the review findings.
- Approve with "Yes, I reviewed the design". Anything else is feedback and the agent iterates.

### Phase 4. Implementation

- Engineers implement the approved plan. The build must pass.
- Independent tasks can run in parallel subagents.

### Phase 5. Review code

- A reviewer checks the diff against specs and plan, then runs the code locally to confirm it works.

### Phase 6. Tests

- An engineer writes and runs isolated, idempotent tests. All must pass.

### Phase 7. Review tests

- A reviewer checks coverage, scenarios, edge cases, and mocking.

### Phase 8. Final validation

- A validator checks the full delivery end to end and does a manual QA pass.

## Artifacts You Will Get

- `agents/TEMP/<FEATURE>/coding-flow-state.md`: workflow progress.
- `plans/<FEATURE>/architecture-notes.md`: discovery, options, chosen design.
- `plans/<FEATURE>/<FEATURE>-SPECS.md`: what to build.
- `plans/<FEATURE>/<FEATURE>-PLAN.md`: how to build it.
- Code, tests, and brief updates to `CONTEXT.md` / `ARCHITECTURE.md` where relevant.

## Source Files

- [coding-light-flow.md](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/workflows/coding-light-flow.md)
- [coding-flow~profile-lightweight-only~overwrite~.md](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/workflows/coding-flow~profile-lightweight-only~overwrite~.md) (replaces `coding-flow` in `rosetta-light`)
