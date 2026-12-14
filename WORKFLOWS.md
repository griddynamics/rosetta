# Workflow cheat sheet

*[← Start here](README.md)*

**Who is this for?** People already using Rosetta who need the right workflow fast.

**How workflows get used.**

- **By you.** You type the workflow name as a command, in the form shown in the [README](README.md#the-idea-in-three-words). A name that ends in `-flow` is a workflow. Workflows cover all the work and cost more, so use them for large tasks.
- **Through the router.** `/rosetta:rosetta <request>` sorts your request and picks the matching workflow.
- **With your approvals.** The workflow runs its phases in order and stops at the gates. You reply with an explicit approval sentence. "ok" is never approval.

**Not sure which workflow?** Ask which skills or workflows fit your task: `I need to do XYZ. Advise which Rosetta skills or workflows I should use to work more efficiently.`

## Set up

### `init-workspace-flow`
A repository is new to Rosetta, or you upgrade it. Run once, then start a new session.

```text
/rosetta:init-workspace-flow
```

[Workflow Overview](docs/web/docs/init-workspace-flow.md#workflow-overview)

### `arrange-workspace-flow`
You need the workspace layout, reference source code, business and technical context, or the ecosystem set up.

```text
/rosetta:arrange-workspace-flow Set up the workspace layout and reference sources for this project
```

[Workflow Overview](docs/web/docs/arrange-workspace-flow.md#workflow-overview)

## Change code

### `coding-light-flow`
The request is clear. One gate before code. Features, fixes, refactors, unit tests.

```text
/rosetta:coding-light-flow Rename the --out flag to --output and update the README
```

Approval must be exact ("Yes, I reviewed the design" or "Approve, the design was reviewed"); anything else counts as review feedback and the design is iterated. If a `/goal` is set, phases 4 to 7 repeat and final validation waits until the goal is met.

#### A small task, step by step

A real run on a nine-line sample HTTP service, shortened. Yours will differ in wording and detail.

```text
/rosetta:coding-light-flow Add per-client-IP rate limiting to this HTTP service
```

The agent reads the project, rates the task (this one it rated **SMALL**), and stops at your gate. This is what the gate looked like:

> **TLDR** I recommend a fixed-window counter per client IP. It uses the stdlib only, adds about 25 lines to `app.py`, and returns `429` with `Retry-After` when a client goes over the limit.
>
> **Options considered.** A: fixed-window counter per IP, the simplest, but a client can burst up to twice the limit across a window boundary. B: sliding-window log, exact but more memory. C: token bucket, smooth but more parameters.
>
> **Specs.** S1: count requests per client IP. S2: at most 60 requests per 60 s per IP, configurable by `RATE_LIMIT` and `RATE_WINDOW`. S3: over the limit, return `429` with `Retry-After`. S4: bound memory, delete expired entries. S6: never trust `X-Forwarded-For` unless asked.
>
> **Plan.** 1. Add a `RateLimiter` class. 2. Call it first in `do_GET`. 3. Read the two settings at startup. 4. Add a README section. 5. Write `test_app.py`. 6. A reviewer subagent reviews the diff, then I run the server and send more than 60 requests to see the `429`.
>
> **Questions.** 1. Is 60 per 60 s right? 2. Does it run behind a proxy? 3. Is a fixed window enough? 4. Keep the single-threaded server? 5. May I add `test_app.py` and a README section?
>
> **Approval.** To approve, write exactly: "Yes, I reviewed the design" or "Approve, the design was reviewed". Any other reply, including "ok", counts as review feedback and I will revise the design.

**Your reply:** answer the questions, then type one of the two approval sentences. Only then does an engineer implement; a reviewer checks the code, tests are written, and a final validation runs (the last three for medium and large tasks).

That is the `hitl` plus `tech-specs` minimum: a short spec, your approval, then code.

[Workflow Overview](docs/web/docs/coding-light-flow.md#workflow-overview)

### `coding-flow`
The change is large, risky or unclear. Three gates. Same kinds of work.

```text
/rosetta:coding-flow Improve unit test coverage to 85% for the billing module
```

Approval must be exact (for example "Yes, I reviewed the plan"); anything else counts as review feedback and the phase is iterated. If a `/goal` is set, phases 7 to 12 repeat and the implementation approval (10) and final validation (13) wait until the goal is met.

#### A big task, step by step

```text
/rosetta:coding-flow Add rate limiting to the checkout API
```

You are asked three times, in these words:

1. After the design: `Yes, I reviewed the design` or `Approve, the design was reviewed`.
2. After the plan and specs: `Yes, I reviewed the plan` or `Approve, the plan and specs were reviewed`.
3. After the implementation, review and validation: `Yes, I approve the implementation`.

Between the gates the agent writes `discovery-notes.md` (if the request is unclear), `architecture-notes.md` after weighing three architecture options, `<FEATURE>-SPECS.md` (what) and `<FEATURE>-PLAN.md` (how), then builds, reviews, tests and validates. Medium and large tasks add extra reviewer and validator phases. Expect a few targeted questions along the way, each with a recommended answer; the agent stops while critical ones are open.

[Workflow Overview](docs/web/docs/coding-flow.md#workflow-overview)

### `modernization-flow`
Converting, upgrading or re-architecting code: for example C++ to Java, monolith to microservices.

```text
/rosetta:modernization-flow Perform modernization phase 1 to reuse the library in refsrc/... using subagents.
```

Before every phase the flow waits for your confirmation. Before it starts, you approve which phases apply to your target. For a small or in-place scope (for example Java 8 to 17), only phases 2 and 6 are used. Every phase is run by a separate subagent and checked by another subagent.

[Workflow Overview](docs/web/docs/modernization-flow.md#workflow-overview)

### `external-lib-flow`
Onboarding an external private library so the AI can use it without source access.

```text
/rosetta:external-lib-flow Onboard the internal payments SDK so the agent can use it without its source
```

Name, version and tech stack are detected from the project files, so the project path is the only question the workflow itself asks. If you give the path in the request, it does not ask. If Repomix is not installed or the agent cannot write files, it may ask how to proceed.

[Workflow Overview](docs/web/docs/external-lib-flow.md#workflow-overview)

### `adhoc-flow`
Everything else: lightweight documentation, build, track, synchronize.

```text
/rosetta:adhoc-flow Sync the changelog with this week's merged changes
```

[Workflow Overview](docs/web/docs/adhoc-flow.md#workflow-overview)

## Understand and specify

### `code-analysis-flow`
You want a codebase reverse-engineered into grounded architecture documents, with requirements captured when you ask for them.

```text
/rosetta:code-analysis-flow Reverse-engineer the billing module into architecture docs
```

Phase 4 runs only when you asked for requirements; phase 5 runs for a small codebase, phases 6 and 7 for a large one (100+ files or 4+ modules). The "goal not met" loop (phases 4 to 8) applies when a `/goal` is set. If you give feedback at phase 9, the phase that owns the affected artifact is repeated.

[Workflow Overview](docs/web/docs/code-analysis-flow.md#workflow-overview)

### `requirements-authoring-flow`
You are drafting, reviewing and validating requirements and specifications.

```text
/rosetta:requirements-authoring-flow Extract business and technical requirements from docs/spec.pdf using subagents.
```

This workflow needs an Opus-class model (Fable, Opus or GPT-6.1-Sol or newer). On a smaller model it stops before any work and asks you to switch. Phases 5 and 6 repeat while a `/goal` is not met. In phase 5 the agent writes drafts to `docs/REQUIREMENTS/`, shows a walk-through, and waits for your explicit approval before the next batch. Every unit stays `Draft` until you approve it. The findings walk-through in phase 6 is a confirmation inside that phase.

[Workflow Overview](docs/web/docs/requirements-authoring-flow.md#workflow-overview)

### `research-flow`
You need deep research on the project with grounded references and parallel exploration.

```text
/rosetta:research-flow Investigate OAuth 2.0 implementation options for our stack
```

Phases 3 and 4 repeat only when a `/goal` is set, until the goal is met.

[Workflow Overview](docs/web/docs/research-flow.md#workflow-overview)

## Test and quality

### `testgen-flow`
Generating test cases from requirements (issue tracker or wiki) and exporting them to a test management system.

```text
/rosetta:testgen-flow Generate test cases for the checkout requirements and export them to the TMS
```

Phases 0, 1, 2, 4 and 5 are intentional pauses for your confirmation. Phases 3 and 6 are marked as approval gates.

[Workflow Overview](docs/web/docs/testgen-flow.md#workflow-overview)

### `api-aqa-flow`
Turning test cases into automated backend API tests.

```text
/rosetta:api-aqa-flow Automate backend API tests for TC-1234 with Swagger: https://api.example.com/swagger.json
```

[Workflow Overview](docs/web/docs/api-aqa-flow.md#workflow-overview)

### `ui-aqa-flow`
Integration and end-to-end UI test automation, page objects.

```text
/rosetta:ui-aqa-flow Create UI test automation for the checkout flow
```

With 0 failures in phase 7, phase 8 is recorded as not applicable and the flow returns for your final acceptance.

[Workflow Overview](docs/web/docs/ui-aqa-flow.md#workflow-overview)

### `aqa-flow`
Router to the three above; kept for backward compatibility.

```text
/rosetta:aqa-flow Automate the test cases for the checkout flow
```

The router routes exactly once; the target flow owns its phases and gates.

[How it routes](docs/web/docs/aqa-flow.md#how-it-routes)

### `security-flow`
An authorized, evidence-preserving security review and remediation-task preparation.

```text
/rosetta:security-flow Review the authentication module for vulnerabilities
```

[Workflow Overview](docs/web/docs/security-flow.md#workflow-overview)

## Rosetta itself

### `coding-agents-prompting-flow`
Writing or adapting AI-agent prompts: skills, agents, workflows, rules.

```text
/rosetta:coding-agents-prompting-flow Write a skill that reviews database migrations
```

[Workflow Overview](docs/web/docs/coding-agents-prompting-flow.md#workflow-overview)

### `help-flow`
You want to know what Rosetta can do.

```text
/rosetta:help-flow What can you do?
```

The question at the end of phase 3 (is a deeper drill-down needed?) is a check-in, not a gate.

[Workflow Overview](docs/web/docs/help-flow.md#workflow-overview)

## Next

See what each skill does, with examples: [Skills guide →](SKILLS.md).

## Sources
The workflow list, commands and examples come from `instructions/r3/core/workflows/<flow>.md` and its phase files (17 workflows), extracted on 2026-12-08 and checked against the sources again on 2026-12-14. Examples for six workflows are adapted from a real `help-flow` run of `rosetta@rosetta` 3.1.34, with the `rosetta:` prefix added to the command; the others are illustrative requests written for this page. The small-task example under `coding-light-flow` comes from a real run on a sample HTTP service (2026-12-08). The big-task description under `coding-flow` follows the workflow files, not a recorded run. The approval sentences come from `instructions/r3/core/workflows/{coding-light-flow,coding-flow}.md`.
