# Core skills

*[← Start here](README.md) · Next: [Workflow cheat sheet →](WORKFLOWS.md)*

**Who is this for?** Anyone who wants to know what the twelve skills Rosetta uses most do, and when to call one yourself.

A **skill** is a piece of know-how for one kind of work. You call it yourself, in the form shown in the [README](README.md#the-idea-in-three-words). You choose the skills and their order, and the result is yours. Use skills when the task is small or medium, or needs only specific steps. A workflow covers all the work and costs more, so keep it for large tasks.

## How skills get used

- **Inside a workflow.** A step names the skills it needs.
- **By you.** You type the skill name as a command, for example the `testing` skill.
- **By the agent's own choice.** The bootstrap rule tells the top agent to use `hitl`, `orchestration` (unless the task is trivial), `questioning`, `risk-assessment` and `load-project-context` when needed. `hitl` and `load-project-context` also run at session start.

## Understand and decide

- **`discovery`**: Finds out what exists before anyone acts. It gives cited findings on the current system, earlier attempts with a verdict, what was left alone, what is unknown, and whether that is enough to act on. It targets misses a capable model still makes on its own, including taking the first matching file as the answer, reporting inference as fact, dropping areas silently, and assuming a wrong earlier solution does not exist. [README](instructions/r3/core/skills/discovery/README.md)
- **`design`**: Decides the architecture. It weighs real alternatives by how hard they are to undo, commits to one with the reason, and defends what it rejected. It targets, among others, taking the first plausible answer, the same effort for one-way and reversible choices, re-deciding what the running system already settled, resolving tradeoffs that belong to the user, and missing the concern the domain makes expensive. [README](instructions/r3/core/skills/design/README.md)
- **`reasoning`**: Breaks a hard problem down and follows every alternative to its conclusion before it commits, then gives the answer with an explicit confidence. It targets, among others, answers that jump to something plausible, state it with unearned confidence, and never check the strongest alternative to the leading hypothesis. [README](instructions/r3/core/skills/reasoning/README.md)
- **`questioning`**: Asks a few high-impact questions before work starts, each one decision, with why it matters and a recommended answer. It answers anything researchable itself. It targets, among others, silent assumptions, long lists of unfocused questions, questions asked once instead of looped, and questions without a recommended default. [README](instructions/r3/core/skills/questioning/README.md)

## Specify and plan

- **`tech-specs`**: Turns approved requirements and discovery into a terse, testable spec of the target state, with interfaces, API contracts and data models. It says what to build, not how, and forces the AI to read the real code, grounding its assumptions. It targets, among others, prose about standard patterns, a spec that mixes what with how, and over-specified implementation. [README](instructions/r3/core/skills/tech-specs/README.md)
- **`planning`**: Builds an ordered set of plan files for a coding agent, each with its own scope, checklist and handoff. It targets, among others, plans that restate the docs, narrate steps the executor already knows, or turn into code instead of what to do plus a checklist. [README](instructions/r3/core/skills/planning/README.md)

## Control and delegate

- **`hitl`**: Makes the AI work together with you. It stops for your explicit approval at the specs, at implementation and at closing, and reviews in small batches. It targets, among others, treating a neutral reply, a review comment or a permissive tool setting as permission to go on, batching too much work before a check-in, and approving its own output. [README](instructions/r3/core/skills/hitl/README.md)
- **`orchestration`**: Turns the main agent into a team lead. It sizes the work, briefs the subagents, and has every result checked by fresh eyes instead of by its author. It targets, among others, doing the work itself instead of delegating, vague subagent prompts whose answers are trusted as they come, requests that are never sized, subagents that review their own work, and a plan state lost over a long session. [README](instructions/r3/core/skills/orchestration/README.md)

## Build and verify

- **`coding`**: The default skill for writing code, including features, fixes, refactors and infrastructure code. It keeps changes simple, minimal and inside the request, and validates in a fixed order. It targets, among others, skipping the impact check on small changes, treating passing tests as done, unrequested refactors, and leaving warnings with the excuse that they were already there. [README](instructions/r3/core/skills/coding/README.md)
- **`debugging`**: Finds the root cause of an error, a failing test or unexpected behavior, with evidence, before any fix. It tests one hypothesis at a time and after three failed fixes questions the design. It targets, among others, patching the visible symptom, reporting success when the failure stops, and stacking speculative fixes. [README](instructions/r3/core/skills/debugging/README.md)
- **`testing`**: Writes tests that are isolated and idempotent, at 80% coverage or more, with only external calls mocked. A complex scenario starts from a sequence diagram. It targets, among others, counting passing tests as enough, mocking everything or nothing, and state left over from earlier runs. [README](instructions/r3/core/skills/testing/README.md)

## Review for security

- **`security`**: Runs an authorized security review covering threat modeling plus code, dependency, infrastructure, container, cloud and API checks. Secrets are gated before any content is read, active testing happens only where authorized, and the output is remediation tasks. It targets, among others, reading whole repositories so secrets reach the model, running whichever scanner it knows, rewriting other tools' severities, and drifting from review into fixing. [README](instructions/r3/core/skills/security/README.md)

## A small task needs two of them

For a small, clear task the useful pair is `hitl` plus `tech-specs`: a short spec as a message, your explicit approval, then code. The light coding workflow does exactly this with one gate.

## Facts, then decision, then spec

`discovery`, `design` and `tech-specs` are separate steps on purpose. Facts first (what exists), then the decision (what to build and what was rejected), then the spec (what the result must satisfy). A spec written before the facts is a guess.

## Next

See which workflow fits other kinds of work, with a command for each and a link to its steps: [Workflow cheat sheet →](WORKFLOWS.md).

## Sources
`instructions/r3/core/skills/<name>/README.md` and `SKILL.md` of each skill. Each line was also compared with one real run per skill on 2026-12-15 (Claude Code 2.1.347, Sonnet 5.5, plugin 3.1.34, a small sample repository), set against the same request without the plugin.
