# Core skills

*[← Start here](README.md) · Next: [Workflow cheat sheet →](WORKFLOWS.md)*

**Who is this for?** Anyone who wants to know what the twelve skills Rosetta uses most do, and when to call one yourself.

A **skill** is a piece of know-how for one kind of work. You call it yourself, in the form shown in the [README](README.md#the-idea-in-three-words). You choose the skills and their order, and the result is yours. Use skills when the task is small or medium, or needs only specific steps. A workflow covers all the work and costs more, so keep it for large tasks.

## How skills get used

- **Inside a workflow.** A step names the skills it needs.
- **By you.** You type the skill name as a command, for example the `testing` skill.
- **By the agent's own choice.** The bootstrap rule tells the top agent to use `hitl`, `orchestration` (unless the task is trivial), `questioning`, `risk-assessment` and `load-project-context` when needed. `hitl` and `load-project-context` also run at session start.

## Understand and decide

- **`discovery`**: Finds out what already exists before anything changes, including whether it was tried before, and says what is still unknown. [README](instructions/r3/core/skills/discovery/README.md)
- **`design`**: Picks an approach and defends it. It lists the premises, the alternatives it rejected and why, and the decisions left to you. [README](instructions/r3/core/skills/design/README.md)
- **`reasoning`**: Works through a hard choice and ends with an answer, a confidence number and the main caveats, after following the competing answers to their end. [README](instructions/r3/core/skills/reasoning/README.md)
- **`questioning`**: Asks a few high-impact questions before work starts, each with why it matters and a recommended answer. [README](instructions/r3/core/skills/questioning/README.md)

## Specify and plan

- **`tech-specs`**: Writes a short, testable spec of the target state with a TLDR and contracts. It says what to build, not how. [README](instructions/r3/core/skills/tech-specs/README.md)
- **`planning`**: Writes plan files a coding agent can run, each with what to do, when it is done and a checklist. [README](instructions/r3/core/skills/planning/README.md)

## Control and delegate

- **`hitl`**: Makes the agent stop and ask before it builds, and wait for your explicit approval. [README](instructions/r3/core/skills/hitl/README.md)
- **`orchestration`**: Sizes the task, decides what goes to subagents, and sends the result to a separate reviewer. [README](instructions/r3/core/skills/orchestration/README.md)

## Build and verify

- **`coding`**: Makes the change you asked for and nothing else, and does not call it done until the tests pass. [README](instructions/r3/core/skills/coding/README.md)
- **`debugging`**: Finds the root cause with evidence before it changes code, then fixes it and lists ways to prevent it. [README](instructions/r3/core/skills/debugging/README.md)
- **`testing`**: Writes isolated tests that mock only external calls, with a time limit on each test. [README](instructions/r3/core/skills/testing/README.md)

## Review for security

- **`security`**: Runs a read-only security review behind a secret-scan gate, and prepares inputs for fixing what it finds. [README](instructions/r3/core/skills/security/README.md)

## A small task needs two of them

For a small, clear task the useful pair is `hitl` plus `tech-specs`: a short spec as a message, your explicit approval, then code. The light coding workflow does exactly this with one gate.

## Facts, then decision, then spec

`discovery`, `design` and `tech-specs` are separate steps on purpose. Facts first (what exists), then the decision (what to build and what was rejected), then the spec (what the result must satisfy). A spec written before the facts is a guess.

## Next

See which workflow fits other kinds of work, with a command for each and a link to its steps: [Workflow cheat sheet →](WORKFLOWS.md).

## Sources
`instructions/r3/core/skills/<name>/README.md` and `SKILL.md` of each skill. The descriptions were checked against one real run per skill on 2026-12-15 (Claude Code 2.1.347, Sonnet 5.5, plugin 3.1.34, a small sample repository), each set against the same request without the plugin.
