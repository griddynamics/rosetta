# Core skills

*[← Start here](README.md) · Next: [Workflow cheat sheet →](WORKFLOWS.md)*

**Who is this for?** Anyone who wants to know what the twelve core skills do, and when to call one yourself.

A **skill** is know-how for one kind of work. You call it yourself, in the form shown in the [README](README.md#the-idea-in-three-words), and you choose the skills and their order. Use skills for small or medium tasks. A workflow covers all the work and costs more, so keep it for large tasks. A workflow calls its own skills, so do not call `coding`, `testing` or `debugging` by hand for work a workflow is already doing. The agent also picks a skill by its description, and `hitl` and `load-project-context` run at session start.

## Understand and decide

### `discovery` · [Learn more](instructions/r3/core/skills/discovery/README.md)

Use it to find out what already exists before you change anything. Left alone, a model takes the first matching file as the answer and misses that someone already tried this. You get a report where every finding is cited, whether an earlier attempt exists and works, and what is still unknown. It changes nothing. No core workflow step names it, so you are the one who calls it.

### `design` · [Learn more](instructions/r3/core/skills/design/README.md)

Use it when you have to choose an approach, such as a new system, a change to something running, an integration, or a technology. A model on its own settles on the first plausible answer. You get one decision with the alternatives it rejected and why, and a list of the open choices that are yours. It stops at the decision, with no task breakdown or code. No core workflow step names it, so you are the one who calls it. For one hard question that needs a confidence number, use `reasoning`.

### `reasoning` · [Learn more](instructions/r3/core/skills/reasoning/README.md)

Use it for a hard question with many tradeoffs, such as which of several suspects causes a bug, or whether a risky change is worth it. A model otherwise jumps to a plausible answer and never tests the strongest alternative. You get the answer, a confidence number and the main caveats. Skip it for simple, low-risk questions.

### `questioning` · [Learn more](instructions/r3/core/skills/questioning/README.md)

Use it when unknowns in scope, security, UX or delivery block safe progress. A model otherwise assumes silently and goes ahead. You get a few questions, most important first, each with why it matters and a recommended answer, so you can approve quickly. It repeats until no gaps remain. The agent also asks on its own when it needs to; call the skill to start the interview early.

## Specify and plan

### `tech-specs` · [Learn more](instructions/r3/core/skills/tech-specs/README.md)

Use it to turn requirements into a spec of the target state. It covers interfaces, API contracts, data models and security. A model asked for a spec tends to explain standard patterns and over-specify the implementation. You get a short, testable spec with a TLDR on top, grounded in the real code. The spec says what to build and the plan says how. Run `discovery` first, because the skill requires it. A small task gets the spec as a message, not a file.

### `planning` · [Learn more](instructions/r3/core/skills/planning/README.md)

Use it for a multi-session modernization plan that an AI executor will run. A model's plan tends to restate the docs or turn into code. You get one plan file per session, with what to do, when it is done and a checklist, ordered by dependency, plus a handoff file with status and blockers. For a small request it does nothing. For a human work breakdown use `backlog`. It pairs with `tech-specs`.

## Control and delegate

### `hitl` · [Learn more](instructions/r3/core/skills/hitl/README.md)

You get it without calling it, because it loads at session start. A model treats a neutral reply or a review comment as permission to go on, so this skill asks for your explicit approval at the specs, before implementation and before closing. A short "ok" or a thumbs up does not count. To turn it off for one session, say exactly `fully autonomous` or `No HITL`. The guardrails for dangerous actions and sensitive data stay on.

### `orchestration` · [Learn more](instructions/r3/core/skills/orchestration/README.md)

Use it for large work, which the skill defines as more than about 2000 lines or more than three areas. A strong model tends to do everything itself and let subagents check their own work. The top agent sizes the request first. Small work stays with the main agent. Large work goes to a team of subagents with a fixed brief, and a separate reviewer checks the results. Workflows require it for all work except small, so you rarely call it.

## Build and verify

### `coding` · [Learn more](instructions/r3/core/skills/coding/README.md)

Use it to implement a feature, fix a bug, refactor, or change DevOps and infrastructure. A model skips the impact check on small changes, adds refactors nobody asked for, and treats passing tests as done. You get minimal changes that apply only what was requested, with no compile errors or warnings and all tests passing, checked in dependency order. Infrastructure changes get extra checks, and deletions need your approval. If you do not yet know why something fails, start with `debugging`. Workflows call it themselves.

### `debugging` · [Learn more](instructions/r3/core/skills/debugging/README.md)

Use it for an error, a failing test, or a problem that survives a fix. A model under time pressure patches the symptom and stacks speculative fixes. This skill confirms a root cause with evidence before any fix, tests one hypothesis at a time, and after three failed fixes stops and questions the design. Name a specific artifact and a limit, for example a stack trace file and "find the root cause only, do not propose fixes". A vague "investigate this" gets a vague result.

### `testing` · [Learn more](instructions/r3/core/skills/testing/README.md)

Use it to write or update tests, check that an implementation is correct, or set up test infrastructure. A model treats passing tests as enough, mocks everything or nothing, and leaves state between runs. You get isolated, repeatable tests with at least 80% coverage that mock only external calls. Each test has a one-second limit, which catches an accidental real call. A complex scenario starts from a sequence diagram. Only the tests you asked for are added.

## Review for security

### `security` · [Learn more](instructions/r3/core/skills/security/README.md)

Use it to review software, infrastructure, hosts or AI systems for security. A model asked to do this improvises. It reads whole repositories, so secrets reach its context, and it drifts from review into fixing. Here a scan of filenames only runs before any file is read. Work is local and read-only by default, active testing happens only on targets you approved, and you approve the scope. You get findings and task inputs for a later coding session. It does not fix code. For a run with ordered phases and approval gates, use `security-flow`.

## In what order

For one feature the usual order follows the coding workflow, and `hitl` is active through all of it. Start with `discovery`, then `questioning`, then `design` (or `reasoning` for one hard question), then `tech-specs` and `planning`, then `coding` with `debugging` and `testing`. In large work, `orchestration` splits the work among subagents. Use `security` when you need a review; it is not a fixed step of that workflow. Facts come first, because `tech-specs` requires discovery before it writes.

For a small, clear task, `hitl` plus `tech-specs` is enough. You get a short spec as a message, you approve it explicitly, and then the code follows. The light coding workflow does the same in one pass, with one review gate and one approval gate before implementation.

## Next

See which workflow fits other kinds of work, with a command for each and a link to its steps, in the [Workflow cheat sheet →](WORKFLOWS.md).

## Sources
`instructions/r3/core/skills/<name>/README.md` and `SKILL.md` of each skill, the bootstrap rule, and the core workflows.
