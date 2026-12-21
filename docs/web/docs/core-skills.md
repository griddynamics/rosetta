---
layout: docs
title: Core Skills
permalink: /docs/core-skills/
---

# Core skills

*[← Start here](/rosetta/docs/introduction/) · Next: [Workflow cheat sheet →](/rosetta/docs/workflows/)*

**Who is this for?** You have a task and want to know which of the twelve core skills to use for it, and why.

Use skills if the task is small or medium, or needs only specific steps. They are cheaper. Workflows are expensive because they include all the work, so run one for a large task or when you want the work done end to end. The [README](/rosetta/docs/introduction/#the-idea-in-three-words) shows how to type a skill name. In your request, name the target, say what you want back, and say where to stop.

## Understand and decide

### `discovery` · [Learn more](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/skills/discovery/README.md)

Use it before you change code you do not know, because you need the facts first: what exists, how it behaves, and what was already tried. Each finding has its evidence, or is marked as a guess or an unknown. It changes nothing.

### `design` · [Learn more](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/skills/design/README.md)

Use it when you must choose an architecture or an approach, because you get one decision with its reasons and the options it rejected. It leaves the trade-offs that are yours as questions, and it writes no code.

### `reasoning` · [Learn more](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/skills/reasoning/README.md)

Use it for one hard problem with many trade-offs, because it follows the strongest alternative answers to the end before it picks one. It also tells you how confident it is. Ask for it by name, because it is set to run only on an explicit request.

### `questioning` · [Learn more](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/skills/questioning/README.md)

Use it when important points of the task are still open, because the agent then asks you before it assumes. You get a few questions at a time, the most important first, each with a recommended answer.

## Specify and plan

### `tech-specs` · [Learn more](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/skills/tech-specs/README.md)

Use it to turn requirements into a spec, because the spec states the target (interfaces, API contracts, data models) in a short form that can be tested. It says what to build, and `planning` says how. Do the discovery first, for example with `discovery`, because this skill requires it.

### `planning` · [Learn more](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/skills/planning/README.md)

Use it for work that needs a plan before it starts, because it writes a plan that an AI agent can execute, in one session or in several. Each part says what to do and when it is done, and has a checklist. For a small request it does nothing, and for a work breakdown for people you use `backlog`.

## Control and delegate

### `hitl` · [Learn more](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/skills/hitl/README.md)

You do not need to call it. It is on from the start of every session, because assumptions are the main cause of costly mistakes. The agent asks before it assumes and waits for your approval in an explicit sentence such as `Yes, I approve`. `ok` is not approval. To work without it for one session, write exactly `fully autonomous` or `No HITL`. The guardrails for dangerous actions and sensitive data stay on.

### `orchestration` · [Learn more](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/skills/orchestration/README.md)

Use it for larger tasks, because that is where several agents pay off: separate areas, parallel work, and a review by fresh eyes. The agent sizes the task first, does a small one itself, and gives a large one to a team of subagents.

## Build and verify

### `coding` · [Learn more](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/skills/coding/README.md)

Use it to change code, including pipelines and infrastructure code, because it keeps the change to what you asked for. It also requires a clean result: no errors, no warnings, and all tests pass.

### `debugging` · [Learn more](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/skills/debugging/README.md)

Use it for an error, a failing test, or a fix that did not hold, because it finds the root cause with evidence before it tries a fix. It tests one hypothesis at a time, and after three failed fixes it stops and questions the design with you.

### `testing` · [Learn more](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/skills/testing/README.md)

Use it to write or update tests, because it keeps them isolated and repeatable and mocks only external calls, such as HTTP, SQL and message queues. Its target is at least 80% coverage, and it adds only the tests you asked for.

## Review for security

### `security` · [Learn more](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/skills/security/README.md)

Use it for a security review of software, infrastructure or AI systems, because the review has safety gates. A local scan for secrets runs before the agent reads any file, and active tests run only on pre-production targets that you approved. You get findings and task files for a later coding session, and it does not fix the code.

## In what order

For one feature, a usual order is `discovery`, `design`, `tech-specs`, `planning`, then `coding` with `testing`. Add `questioning` when points are open, and `debugging` when something fails.

For a small, clear task, `hitl` plus `tech-specs` is enough: a short spec as a message, your explicit approval, then code.

## Next

For a large task, pick a workflow: [Workflow cheat sheet →](/rosetta/docs/workflows/).

## Sources
`instructions/r3/core/skills/<name>/SKILL.md` of each skill, the mode rules in `instructions/r3/core/rules/`, and the invocation guidance in `instructions/r3/core/workflows/help-flow.md`.
