# Core skills

*[← Start here](README.md) · Next: [Workflow cheat sheet →](WORKFLOWS.md)*

**Who is this for?** You have a task and want to know which of the twelve core skills to use for it, and why.

Use skills if the task is small or medium, or needs only specific steps. You choose the skills and their order. Workflows are expensive because they include all the work, so keep them for large tasks. The [README](README.md#the-idea-in-three-words) shows how to type a skill name. In your request, name the target, say what you want back, and say where to stop.

## Understand and decide

### `discovery` · [Learn more](instructions/r3/core/skills/discovery/README.md)

Use it before you change code you do not know, because you need the facts first: the affected areas, the current behavior, the dependencies, and whether someone already tried the same thing. Every finding has its evidence, or is marked as a guess or an unknown. It changes nothing.

### `design` · [Learn more](instructions/r3/core/skills/design/README.md)

Use it when you must choose an approach, such as a new system, a change to a running one, an integration, or a technology, because you get one decision with its reasons and the options it rejected. It leaves the trade-offs that are yours as questions, and it writes no spec and no code.

### `reasoning` · [Learn more](instructions/r3/core/skills/reasoning/README.md)

Use it for one hard problem with many dependencies or trade-offs, because it takes the strongest alternative answers to their end before it picks one, and it tells you how confident it is. The agent is told to use it only on an explicit request, so ask for it by name.

### `questioning` · [Learn more](instructions/r3/core/skills/questioning/README.md)

Use it when important points in scope, security, UX or technical delivery are still open, because the agent then asks you before it assumes. It asks a few questions at a time, the most important first, each with why it matters and a recommended answer.

## Specify and plan

### `tech-specs` · [Learn more](instructions/r3/core/skills/tech-specs/README.md)

Use it to turn requirements into a spec, because the spec states the target (interfaces, API contracts, data models) in a short, testable form, with the aim that an engineer can implement it without more questions. It says what to build, and `planning` says how. Discovery must be complete before it writes the spec.

### `planning` · [Learn more](instructions/r3/core/skills/planning/README.md)

Use it for work that needs a plan before it starts, because it writes a plan that an AI agent can execute in one session or in several: what to do, when it is done, and a checklist, in dependency order, with a handoff file for the next session. For a small request it does nothing, and for a work breakdown for people you use `backlog`.

## Control and delegate

### `hitl` · [Learn more](instructions/r3/core/skills/hitl/README.md)

You do not need to call it. It is on from the start of every session, because assumptions are the main cause of costly mistakes. The agent asks before it assumes and waits for your approval in an explicit sentence such as `Yes, I approve`. `ok` is not approval. To work without it for one session, write exactly `fully autonomous` or `No HITL`. The guardrails for dangerous actions and sensitive data stay on.

### `orchestration` · [Learn more](instructions/r3/core/skills/orchestration/README.md)

Use it for larger tasks, because that is where several agents pay off: separate areas, parallel work, and a review by fresh eyes. The agent sizes the task first, does a small one itself, and gives a large one to a team of subagents.

## Build and verify

### `coding` · [Learn more](instructions/r3/core/skills/coding/README.md)

Use it to change code (a feature, a bug fix, a refactor, a pipeline, infrastructure code), because it keeps the change to what you asked for and requires a clean result: no errors, no warnings, and all tests pass, unless you tell it to skip that.

### `debugging` · [Learn more](instructions/r3/core/skills/debugging/README.md)

Use it for an error, a failing test, unexpected behavior, or a problem that is still there after a fix, because it finds the root cause with evidence before it tries a fix. It tests one hypothesis at a time, and after three failed fixes it stops and questions the design with you.

### `testing` · [Learn more](instructions/r3/core/skills/testing/README.md)

Use it to write or update tests, to check that an implementation is correct, or to set up test infrastructure, because it keeps tests isolated and repeatable and mocks only external calls (HTTP, API, SQL, message queues). Its target is at least 80% coverage, and it adds only the tests you asked for.

## Review for security

### `security` · [Learn more](instructions/r3/core/skills/security/README.md)

Use it for a security review of software, infrastructure, interfaces, hosts or AI systems, because the review has safety gates: a local scan for secrets runs first and gives the agent only file names, work is local and read-only by default, and active tests run only on pre-production targets that you approved, never on production. You get findings and task files for a later coding session. It does not fix the code.

## In what order

For one feature, a usual order is `discovery`, `questioning`, `design`, `tech-specs`, `planning`, then `coding` with `testing`, and `debugging` when something fails.

For a small, clear task, `hitl` plus `tech-specs` is enough: a short spec as a message, your explicit approval, then code.

## Next

For a large task, pick a workflow: [Workflow cheat sheet →](WORKFLOWS.md).

## Sources
`instructions/r3/core/skills/<name>/SKILL.md` of each skill, the mode rules in `instructions/r3/core/rules/`, and the invocation guidance in `instructions/r3/core/workflows/help-flow.md`.
