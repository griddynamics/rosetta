# Core skills

*[← Start here](README.md) · Next: [Workflow cheat sheet →](WORKFLOWS.md)*

**Who is this for?** Anyone who wants to know what the twelve skills Rosetta uses most do, and when to call one yourself.

A **skill** is a piece of know-how for one kind of work. You call it yourself, in the form shown in the [README](README.md#the-idea-in-three-words). You choose the skills and their order, and the result is yours. Use skills when the task is small or medium, or needs only specific steps. A workflow covers all the work and costs more, so keep it for large tasks.

## How skills get used

- **Inside a workflow.** A step names the skills it needs.
- **By you.** You type the skill name as a command, for example the `testing` skill.
- **By the agent's own choice.** The bootstrap rule tells the top agent to use `hitl`, `orchestration` (unless the task is trivial), `questioning`, `risk-assessment` and `load-project-context` when needed. `hitl` and `load-project-context` also run at session start.

## Understand and decide

- **`discovery`**: Finds out what exists before anyone acts. It gives cited findings on the current system, earlier attempts with a verdict, what was left alone, what is unknown, and whether that is enough to act on. [README](instructions/r3/core/skills/discovery/README.md)
- **`design`**: Decides the architecture. It weighs real alternatives by how hard they are to undo, commits to one with the reason, and defends what it rejected. It also carries playbooks for areas such as distributed systems, multi-tenancy, payments, regulated data and migrations. [README](instructions/r3/core/skills/design/README.md)
- **`reasoning`**: Breaks a hard problem down and follows every alternative to its conclusion before it commits. The answer comes with an explicit confidence. [README](instructions/r3/core/skills/reasoning/README.md)
- **`questioning`**: Asks a few high-impact questions before work starts, each one decision, with why it matters and a recommended answer. It answers anything researchable itself. [README](instructions/r3/core/skills/questioning/README.md)

## Specify and plan

- **`tech-specs`**: Turns approved requirements and discovery into a short, testable spec of the target state, with interfaces, API contracts and data models. It says what to build, not how, and reads the real code first. [README](instructions/r3/core/skills/tech-specs/README.md)
- **`planning`**: Builds an ordered set of plan files for automated execution by a coding agent, each with its own scope, checklist and handoff. [README](instructions/r3/core/skills/planning/README.md)

## Control and delegate

- **`hitl`**: Makes the AI work together with you. It stops for your explicit approval at the specs, at implementation and at closing, and reviews in small batches. [README](instructions/r3/core/skills/hitl/README.md)
- **`orchestration`**: Turns the main agent into a team lead. It sizes the work, briefs the subagents, and has every result checked by fresh eyes instead of by its author. [README](instructions/r3/core/skills/orchestration/README.md)

## Build and verify

- **`coding`**: The default skill for writing code, including features, fixes, refactors and infrastructure code. It keeps changes simple, minimal and inside the request, and validates in a fixed order. [README](instructions/r3/core/skills/coding/README.md)
- **`debugging`**: Finds the root cause of an error, a failing test or unexpected behavior, with evidence, before any fix. It tests one hypothesis at a time, recommends how to prevent a repeat, and after three failed fixes questions the design. [README](instructions/r3/core/skills/debugging/README.md)
- **`testing`**: Writes tests that are isolated and repeatable, at 80% coverage or more, with only external calls mocked. A complex scenario starts from a sequence diagram. [README](instructions/r3/core/skills/testing/README.md)

## Review for security

- **`security`**: Runs an authorized security review. It covers threat modeling plus code, dependency, infrastructure, container, cloud and API checks. Secrets are gated before any content is read, active testing happens only where authorized, and the output is remediation tasks. [README](instructions/r3/core/skills/security/README.md)

## A small task needs two of them

For a small, clear task the useful pair is `hitl` plus `tech-specs`: a short spec as a message, your explicit approval, then code. The light coding workflow does exactly this with one gate.

## Facts, then decision, then spec

`discovery`, `design` and `tech-specs` are separate steps on purpose. Facts first (what exists), then the decision (what to build and what was rejected), then the spec (what the result must satisfy). A spec written before the facts is a guess.

## Next

See which workflow fits other kinds of work, with a command for each and a link to its steps: [Workflow cheat sheet →](WORKFLOWS.md).

## Sources
`instructions/r3/core/skills/<name>/README.md` and `SKILL.md` of each skill. Each line was also compared with one real run per skill on 2026-12-15 (Claude Code 2.1.347, Sonnet 5.5, plugin 3.1.34, a small sample repository), set against the same request without the plugin.
