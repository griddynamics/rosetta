# Core skills

*[← Start here](README.md) · Next: [Workflow cheat sheet →](WORKFLOWS.md)*

**Who is this for?** Anyone who wants to know what the twelve core skills do, and when to call one yourself.

A **skill** is a piece of know-how for one kind of work. You call it yourself, in the form shown in the [README](README.md#the-idea-in-three-words). You choose the skills and their order, and the result is yours. Use skills when the task is small or medium, or needs only specific steps. A workflow covers all the work and costs more, so keep it for large tasks. A workflow calls its own skills, so do not call `coding`, `testing` or `debugging` by hand for work a workflow is already doing.

## How skills get used

- **Inside a workflow.** A step names the skills it needs.
- **By you.** You type the skill name as a command, for example the `testing` skill.
- **By the agent's own choice.** Each skill description says when to use it, and the bootstrap rule tells the agent to engage skills by that description. `hitl` and `load-project-context` also run as prep steps at session start.

## Why these twelve exist

A capable model already knows how to code, design and test. The README of each skill names what it still gets wrong without help, such as taking the first plausible answer, assuming instead of asking, calling work done when tests pass, and reviewing its own output. Each skill targets a set of such failures and carries only what a model does not do on its own.

How big the gap is, we know only in part. In three plain requests with no command, for example "Add per-IP rate limiting to app.py", the agent loaded no skill. In two of them it wrote the code at once, with no questions, no spec and no approval. In the third it found the cause of a bug and asked before changing anything. In a later test we ran each skill once with and once without it. The failures named in the READMEs showed up only for `hitl`. For the other skills the run without the skill also did the job well. That is one run each on a small sample repository, so read it as an example, not a measure. Calling a skill is how you ask for the method on purpose.

Who calls what.
- `discovery` and `design`. No core workflow step names them, so you are the usual caller.
- `reasoning`, `tech-specs`, `planning`, `coding`, `debugging`, `testing` and `security`. Workflows and agents call them. You can call them too for one bounded request.
- `hitl`, `questioning` and `orchestration`. `hitl` runs as a prep step of the top agent. Workflows require or recommend the other two. You call them to force or tune them.

**Jump to a skill**

- Understand and decide: [`discovery`](#discovery-find-out-what-already-exists) · [`design`](#design-decide-the-architecture-defend-the-rejections) · [`reasoning`](#reasoning-think-it-through-state-confidence) · [`questioning`](#questioning-clarify-gaps-before-work-starts)
- Specify and plan: [`tech-specs`](#tech-specs-testable-specs-for-the-target-state) · [`planning`](#planning-session-plans-a-coding-agent-can-run)
- Control and delegate: [`hitl`](#hitl-questions-and-approval-before-action) · [`orchestration`](#orchestration-sizes-work-delegates-reviews-with-fresh-eyes)
- Build and verify: [`coding`](#coding-small-in-scope-changes-validated) · [`debugging`](#debugging-root-cause-first-then-the-fix) · [`testing`](#testing-isolated-tests-that-mock-only-externals)
- Review for security: [`security`](#security-gated-read-only-security-review)

Each entry below says why the skill exists, what you and the AI get from it, and when to call it. The lines that say "for example" are ours. The rest follows the skill README and `SKILL.md`.

## Understand and decide

### `discovery`: Find out what already exists

- **Why it exists.** Without it a model tends to take the first matching file as the answer, report a guess as fact, drop areas without saying so, and assume nobody tried this before. The skill treats a wrong earlier solution as the most expensive thing to miss.
- **What you get.** A report where every finding is cited, with a verdict on earlier attempts (absent, partial, or present but wrong), what it left alone, what is still unknown, and whether that is enough to act on. The AI gets facts to build on. `tech-specs` requires discovery before it writes.
- **Call it when.** What exists is unknown or unclear. That means the affected areas, current behavior, earlier attempts or dependencies, or the request itself has gaps. For example, before you change an area you do not know. It decides and changes nothing, so you can ask for read only.

**More:** [README](instructions/r3/core/skills/discovery/README.md)

### `design`: Decide the architecture, defend the rejections

- **Why it exists.** Without it a model tends to settle on the first plausible answer, spend the same effort on a one-way choice as on a reversible one, re-decide what the running system already settled, resolve tradeoffs that belong to you, and miss the concern the domain makes expensive.
- **What you get.** One committed decision with its premises, the alternatives it rejected and why, what would invalidate it, and the open decisions that are yours, each with options and a default. Effort follows how hard the choice is to undo, and a local reversible choice earns a sentence. Playbooks for areas such as multi-tenancy, payments, regulated data and migrations add what a model does not raise on its own.
- **Call it when.** You face an architecture or approach decision, such as a new system, a change to something running, an integration, a re-architecture, or a technology or pattern choice. It stops at the decision, with no signatures, task breakdown or code. For one hard question that needs a confidence number, use `reasoning` instead.

**More:** [README](instructions/r3/core/skills/design/README.md)

### `reasoning`: Think it through, state confidence

- **Why it exists.** Without it a model jumps to a plausible-sounding answer, states it with unearned confidence, and never checks the strongest alternative to its own leading hypothesis.
- **What you get.** An answer with its confidence and key caveats. The AI follows every competing answer to its conclusion before it commits. If honest confidence is below 0.8, it names the weakest link and runs the steps again.
- **Call it when.** A problem has many dependencies or tradeoffs and you need an explicit confidence, for example a cause among several suspects, or a go or no go on a risky change. Skip simple, low-risk questions. The skill runs on explicit request. Workflows and several agents also call it.

**More:** [README](instructions/r3/core/skills/reasoning/README.md)

### `questioning`: Clarify gaps before work starts

- **Why it exists.** Without it a model tends to assume silently and proceed, dump an unbounded list of questions, ask once and stop instead of looping, ask without a recommended answer, or lose track of which questions are still open.
- **What you get.** A few questions, one decision each, most impactful first, with why it matters and a recommended answer, so you can approve or reject quickly. It answers by itself what it can find in the code or on the web, repeats until no gaps remain, and stops the task if a critical blocker stays open. The AI works from an intent you confirmed, not from its own assumptions.
- **Call it when.** Critical or high unknowns in scope, security, UX or technical delivery block safe progress. The agent engages it by its description when that happens, so you call it to start the interview early. The `hitl` skill carries the same questioning rules plus approvals. Skip low-impact details.

**More:** [README](instructions/r3/core/skills/questioning/README.md)

## Specify and plan

### `tech-specs`: Testable specs for the target state

- **Why it exists.** Without it a model asked for specs tends to write prose that explains standard patterns, skip the TLDR, write the whole document in one pass, blend what to build with how to build it, and over-specify the implementation.
- **What you get.** A terse, testable spec of the target state with a TLDR on top. It covers interfaces, API contracts, data models and security considerations, and it forces the AI to read the real code, grounding its assumptions. Size sets the form, and a small task gets a message, not a file. The spec says what and the plan says how.
- **Call it when.** Requirements need to become specs, architecture needs documenting, or API contracts and data models need defining. Discovery must come first. It pairs with `planning`, which owns the how.

**More:** [README](instructions/r3/core/skills/tech-specs/README.md)

### `planning`: Session plans a coding agent can run

- **Why it exists.** Without it a plan tends to restate the docs, narrate steps the executor already knows, or turn into code. The skill is written for multi-session modernization work that an AI executor runs later.
- **What you get.** One plan file per session with what to do, when it is done and a checklist, ordered by dependency, with only the traps specific to your project. A handoff file keeps status, blockers and the pointer to the next session. File ownership stops parallel sessions from colliding.
- **Call it when.** You need a multi-session modernization plan for an AI executor. A job that fits one session still gets one plan file and one handoff file. For a small or trivial request the skill does nothing. It pairs with `tech-specs`, which owns the what. For a human work breakdown use `backlog`.

**More:** [README](instructions/r3/core/skills/planning/README.md)

## Control and delegate

### `hitl`: Questions and approval before action

- **Why it exists.** Without it a model treats a neutral reply, a review comment or a permissive tool setting as permission to go on. It also batches too much work before it checks in and approves its own output.
- **What you get.** Explicit approval at the specs, before implementation and before closing. A short ok or a thumbs up is never approval. You review in small batches, about two pages at a time, and you write the parts that need your judgment. Auto mode and full access only approve tool prompts, and they do not switch this off.
- **Call it when.** It loads at session start, so you get it without calling it. It is also directly callable, for the rare session where the agent skipped its setup, as it did once in our plain-prompt runs for a one-test change. To turn it off for one session, say exactly `fully autonomous` or `No HITL`. The guardrails for dangerous actions and sensitive data stay on.

**More:** [README](instructions/r3/core/skills/hitl/README.md)

### `orchestration`: Sizes work, delegates, reviews with fresh eyes

- **Why it exists.** Without it a strong model tends to do the work itself instead of delegating, write a vague subagent prompt and trust the answer, skip sizing the request, let subagents review their own work, and lose the plan across a long session.
- **What you get.** The top agent sizes the request first. Small work it does itself, with subagents only for fresh-eyes review. Large work goes to a subagent team briefed with a fixed prompt template, and the agent reports how it will organize it. A separate reviewer checks results, never their author.
- **Call it when.** Workflows require it for all work except small, and its description tells the agent to use it when it spawns subagents, so you rarely need to call it. It matters most for large work, which the skill defines as more than about 2000 lines or more than three areas, roughly 40 files. Small work stays with the main agent.

**More:** [README](instructions/r3/core/skills/orchestration/README.md)

## Build and verify

### `coding`: Small, in-scope changes, validated

- **Why it exists.** Without it a model tends to skip the impact check on a small change, treat passing tests as done, add refactors nobody asked for, leave existing warnings with a pre-existing excuse, validate in no fixed order, and run infrastructure code without a scan, a blast radius check or approval for deletions.
- **What you get.** Simple, minimal changes that apply only what was requested. The code compiles with no errors or warnings, and all tests pass. Validation follows dependency order, from database to API to web to mobile. Infrastructure code gets an extra procedure with direct approval when anything is deleted.
- **Call it when.** You implement a feature, fix a bug or refactor, or change DevOps, infrastructure or pipelines. It is the default skill for implementation, and workflows call it themselves. If you do not yet know why something fails, start with `debugging`. In one test run of a one-line fix, the fix itself was the same as without the skill, and the skill also read the callers and tests first and added a test.

**More:** [README](instructions/r3/core/skills/coding/README.md)

### `debugging`: Root cause first, then the fix

- **Why it exists.** Without it a model under time pressure patches the symptom it can see, reports success when the visible failure stops, stacks several speculative fixes, and treats repeated failure as a reason to try again.
- **What you get.** A root cause confirmed with evidence before any fix. One hypothesis at a time, one fix, and recommendations to prevent a repeat. After three failed fixes it stops and questions the architecture.
- **Call it when.** You have an error, a failing test, unexpected behavior, or a problem that persists after a failed fix. Name a specific artifact and a limit, for example a stack trace file and "find the root cause only, do not propose fixes". A vague "investigate this" gets a vague result.

**More:** [README](instructions/r3/core/skills/debugging/README.md)

### `testing`: Isolated tests that mock only externals

- **Why it exists.** Without it a model treats passing tests as enough. It mocks everything, which hides wiring bugs, or nothing, which lets real external calls make tests slow and flaky. It leaves state between runs, skips the sequence diagram for a complex scenario, and adds changes nobody asked for.
- **What you get.** Isolated, idempotent tests with a minimum of 80% coverage and only external calls mocked. A one second limit on each test acts as a tripwire for an accidental real call. Complex scenarios start from a sequence diagram. Only the requested tests are added.
- **Call it when.** You write or update tests, verify that an implementation is correct, set up test infrastructure, or do browser-based testing.

**More:** [README](instructions/r3/core/skills/testing/README.md)

## Review for security

### `security`: Gated, read-only security review

- **Why it exists.** Without it a model asked to review security improvises. It reads whole repositories, so secrets reach its context. It runs whichever scanner it knows, rewrites other tools' severity ratings, and drifts from review into fixing.
- **What you get.** A filename-only secret scan runs before any content is read. Work is local and read-only by default, active testing happens only on targets you approved, and risky steps need your approval. Findings from tools are kept unchanged. The output is task inputs for a later coding session, and the skill does not fix your code.
- **Call it when.** You need a review of software, infrastructure, platforms, interfaces, hosts or AI systems. Expect to be asked to approve scope and the scan. When the run needs ordered phases, subagents and approval gates, use `security-flow`, which carries the sequence while this skill carries the method.

**More:** [README](instructions/r3/core/skills/security/README.md)

## In what order

For one feature the usual order follows the coding workflow, and `hitl` is active through all of it.

1. Learn what exists with `discovery`.
2. Clear the open points with `questioning`. If the request is vague from the start, do this first.
3. Decide with `design`, or use `reasoning` for one hard question.
4. Write the target with `tech-specs` and the sessions with `planning`. You approve both.
5. Build with `coding`. Use `debugging` when something fails and `testing` for the tests. In large work, `orchestration` splits the work among subagents.
6. Use `security` when you need a security review. It is not a fixed step of the coding workflow.

Facts come first, then the decision, then the spec, because `tech-specs` requires discovery before it writes.

For a small, clear task the useful pair is `hitl` plus `tech-specs`, a short spec as a message, your explicit approval, then code. The light coding workflow does discovery, design, specs and plan in one pass, with one review gate and one approval gate before implementation.

## Next

See which workflow fits other kinds of work, with a command for each and a link to its steps, in the [Workflow cheat sheet →](WORKFLOWS.md).

## Sources
`instructions/r3/core/skills/<name>/README.md` and `SKILL.md` of each skill, the bootstrap rule, and the core workflows. The comparison of 2026-12-15 used Claude Code 2.1.347, Sonnet 5.5, plugin 3.1.34 and a small sample repository, with one run per skill and mode. The plain-prompt runs of 2026-12-10 used one run per request.
