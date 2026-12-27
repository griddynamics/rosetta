---
layout: docs
title: Workflow Cheat Sheet
permalink: /docs/workflows/
---

# Workflow cheat sheet

*[← Start here](/rosetta/docs/introduction/)*

**Who is this for?** People already using Rosetta who need the right workflow fast.

**How workflows get used.**

- **By you.** You type the workflow name as a command, in the form shown in the [README](/rosetta/docs/introduction/#the-idea-in-three-words). A name that ends in `-flow` is a workflow. Workflows are expensive because they include all the work, so use one for a large task or when you want the work done end to end. For smaller or specific work, skills are cheaper.
- **Through the router.** `/rosetta:rosetta <request>` sorts your request and picks the matching workflow.
- **With your approvals.** The workflow runs its phases in order and stops at the gates. A small change in `coding-flow` has no gates, and a medium one has none either. You reply with an explicit approval sentence. "ok" is never approval.
- **Without extra skill calls.** A workflow calls the skills it needs. Do not call `coding`, `testing` or `debugging` yourself for work that the workflow does.

**Not sure which workflow?** Ask which skills or workflows fit your task: `I need to do XYZ. Advise which Rosetta skills or workflows I should use to work more efficiently.`

## Set up

### `init-workspace-flow`
Use it once in every repository before other work, because it writes the project files that the agent reads at the start of every session. Use it again to upgrade a repository from an earlier Rosetta release. Then start a new session.

```text
/rosetta:init-workspace-flow
```

[Workflow Overview](/rosetta/docs/init-workspace-flow/#workflow-overview)

### `arrange-workspace-flow`
Use it to arrange a workspace, because it guides you through each choice: the layout, read-only reference code, the business and technical context, and the ecosystem tools. It also closes the gaps in `CONTEXT.md` and `ARCHITECTURE.md`.

```text
/rosetta:arrange-workspace-flow Set up the workspace layout and reference sources for this project
```

[Workflow Overview](/rosetta/docs/arrange-workspace-flow/#workflow-overview)

## Change code

### `coding-light-flow`
Use it for a clear coding request (a feature, a fix, a refactor, unit tests), because you approve only once before any code. One pass gives you the design, the specs and the plan together.

```text
/rosetta:coding-light-flow Rename the --out flag to --output and update the README
```

Approval must be exact: "Yes, I reviewed the design" or "Approve, the design was reviewed". Any other reply counts as review feedback, and the agent revises the design. If you set a goal with the built-in `/goal` command of your coding agent, implementation, review and tests repeat until the goal is met. The final validation runs after that.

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

[Workflow Overview](/rosetta/docs/coding-light-flow/#workflow-overview)

### `coding-flow`
Use it for the same kinds of work. It sizes the request first. A small change goes to one subagent that makes, tests, runs and checks it, and you get a report without an approval gate. A medium change goes the same way: the subagent first writes a short plan, and an architect subagent on a stronger model tries to find its mistakes before any code. With OpenAI models the architect subagent writes the plan, and the first subagent builds it. A large change runs the phases: you approve the design and the plan with the specs before any code, and the implementation after it. To get these gates for any change, ask for a plan or an approval.

```text
/rosetta:coding-flow Improve unit test coverage to 85% for the billing module
```

At a gate approval must be exact, for example "Yes, I reviewed the plan". Any other reply counts as review feedback, and the agent revises that phase. If you set a goal with the built-in `/goal` command, implementation, review and tests repeat until the goal is met. Your approval of the implementation and the final validation come after that.

#### A big task, step by step

```text
/rosetta:coding-flow Add rate limiting to the checkout API
```

You are asked three times, in these words:

1. After the design: `Yes, I reviewed the design` or `Approve, the design was reviewed`.
2. After the plan and specs: `Yes, I reviewed the plan` or `Approve, the plan and specs were reviewed`.
3. After the implementation, review and validation: `Yes, I approve the implementation`.

Between the gates the agent writes `discovery-notes.md` (if the request is unclear), `architecture-notes.md` after weighing three architecture options, `<FEATURE>-SPECS.md` (what) and `<FEATURE>-PLAN.md` (how), then builds, reviews, tests and validates. Reviewer and validator phases check the plan, the code and the tests. Expect a few targeted questions along the way, each with a recommended answer; the agent stops while critical ones are open.

[Workflow Overview](/rosetta/docs/coding-flow/#workflow-overview)

### `modernization-flow`
Use it to convert, upgrade or re-architect code, because it analyzes the old code in full before it decides anything. Examples are C++ to Java, or a monolith to microservices. It waits for your confirmation before every phase.

```text
/rosetta:modernization-flow Perform modernization phase 1 to reuse the library in refsrc/... using subagents.
```

Before it starts, you approve which phases apply to your target. A small or in-place upgrade (for example Java 8 to 17) uses only two: the analysis of the old code and the mapping to the target. A separate subagent runs each phase, and another one checks the result.

[Workflow Overview](/rosetta/docs/modernization-flow/#workflow-overview)

### `external-lib-flow`
Use it to onboard a private library, because the agent can then use the library in projects that do not have its source. It packs the library code into one compressed XML file and a short guide in `refsrc/`.

```text
/rosetta:external-lib-flow Onboard the internal payments SDK so the agent can use it without its source
```

Name, version and tech stack are detected from the project files, so the project path is the only question the workflow itself asks. If you give the path in the request, it does not ask. If Repomix is not installed or the agent cannot write files, it may ask how to proceed.

[Workflow Overview](/rosetta/docs/external-lib-flow/#workflow-overview)

### `adhoc-flow`
Use it for work that fits no other workflow, because it builds a plan for your request from standard building blocks and executes it with tracking. Examples are light documentation, a build, tracking or a sync. A medium or large plan is reviewed first.

```text
/rosetta:adhoc-flow Sync the changelog with this week's merged changes
```

[Workflow Overview](/rosetta/docs/adhoc-flow/#workflow-overview)

## Understand and specify

### `code-analysis-flow`
Use it to turn an existing codebase into architecture documents, because it links its claims to the code or the docs. It asks you about the critical unknowns first and records what stays open as an assumption. It writes requirements only when you ask for them, and it suggests no code changes.

```text
/rosetta:code-analysis-flow Reverse-engineer the billing module into architecture docs
```

A large codebase (100 files or more, or 4 modules or more) is analyzed module by module, then summarized. You review the result at the end. Any reply that is not an approval counts as feedback, and the agent reworks the affected document. If you set a goal with the built-in `/goal` command, analysis and review repeat until the goal is met.

[Workflow Overview](/rosetta/docs/code-analysis-flow/#workflow-overview)

### `requirements-authoring-flow`
Use it to draft, review or validate requirements and specifications, because every requirement stays `Draft` until you approve it, and the final set comes with a traceability matrix.

```text
/rosetta:requirements-authoring-flow Extract business and technical requirements from docs/spec.pdf using subagents.
```

This workflow needs a model of the Fable, Opus or GPT-6.2-Sol class, or newer. On a smaller model it stops before any work and asks you to switch. The agent drafts in small batches, walks you through the drafts, and waits for your explicit approval of each requirement. If you set a goal with the built-in `/goal` command, drafting and validation repeat until the goal is met.

[Workflow Overview](/rosetta/docs/requirements-authoring-flow/#workflow-overview)

### `research-flow`
Use it for a question that needs deep research, because it first writes a research prompt for your question and asks you to approve it. A separate subagent then runs it and gives you findings with references.

```text
/rosetta:research-flow Investigate OAuth 2.0 implementation options for our stack
```

If you set a goal with the built-in `/goal` command, the research repeats until the goal is met.

[Workflow Overview](/rosetta/docs/research-flow/#workflow-overview)

## Test and quality

### `testgen-flow`
Use it to turn requirements from an issue tracker or a wiki into test cases, because it finds the gaps and contradictions first and asks you about them. Only then does it write the requirements document and the test cases. It can export the test cases to your test management system.

```text
/rosetta:testgen-flow Generate test cases for the checkout requirements and export them to the TMS
```

It pauses for your confirmation after every phase. Two steps always need you: your answers to its questions and, if you export, the export target with your confirmation.

[Workflow Overview](/rosetta/docs/testgen-flow/#workflow-overview)

### `api-aqa-flow`
Use it to turn test cases into automated backend API tests, because it works toward passing tests in your repository. You approve the test specification, you run the tests, and it corrects them from your results.

```text
/rosetta:api-aqa-flow Automate backend API tests for TC-1234 with Swagger: https://api.example.com/swagger.json
```

[Workflow Overview](/rosetta/docs/api-aqa-flow/#workflow-overview)

### `ui-aqa-flow`
Use it to automate integration and end-to-end UI tests, with page objects, because it writes the tests in the architecture and coding standards that your test project already has.

```text
/rosetta:ui-aqa-flow Create UI test automation for the checkout flow
```

You run the tests yourself and give the agent the real results. It then analyzes the failures and corrects the tests. If no test fails, it skips the correction and returns for your final acceptance.

[Workflow Overview](/rosetta/docs/ui-aqa-flow/#workflow-overview)

### `aqa-flow`
It sends a test-automation request to one of the three workflows above and does no work itself. It is kept for backward compatibility.

```text
/rosetta:aqa-flow Automate the test cases for the checkout flow
```

It routes exactly once. The workflow it picks owns the phases and the gates.

[How it routes](/rosetta/docs/aqa-flow/#how-it-routes)

### `security-flow`
Use it for a security review that needs ordered phases, because an independent reviewer challenges the coverage, the evidence and the conclusions of the subagents that did the work. You approve the scope before any security work starts. You get sanitized findings and task files for a later coding session.

```text
/rosetta:security-flow Review the authentication module for vulnerabilities
```

[Workflow Overview](/rosetta/docs/security-flow/#workflow-overview)

## Rosetta itself

### `coding-agents-prompting-flow`
Use it to write or adapt prompts for AI agents (skills, agents, workflows, rules), because it works from a brief that you approve. It then drafts, hardens, simulates and validates each prompt, so the result traces back to your request.

```text
/rosetta:coding-agents-prompting-flow Write a skill that reviews database migrations
```

[Workflow Overview](/rosetta/docs/coding-agents-prompting-flow/#workflow-overview)

### `help-flow`
Use it when you want to know what Rosetta can do or how to use a part of it, because it lists the skills, workflows and agents in your installation. It then explains the ones that match your question.

```text
/rosetta:help-flow What can you do?
```

At the end it asks if you want more detail. That is a question, not an approval gate.

[Workflow Overview](/rosetta/docs/help-flow/#workflow-overview)

## Next

See every skill, with when and why to use it: [Skills guide →](/rosetta/docs/skills/).

## Sources
The workflow list, commands and examples come from `instructions/r3/core/workflows/<flow>.md` and its phase files (17 workflows), extracted on 2026-12-08 and checked against the sources again on 2026-12-14. The "Use it ..., because ..." lines follow the description and purpose text of each workflow file (2026-12-21). Examples for six workflows are adapted from a real `help-flow` run of `rosetta@rosetta` 3.1.34, with the `rosetta:` prefix added to the command; the others are illustrative requests written for this page. The small-task example under `coding-light-flow` comes from a real run on a sample HTTP service (2026-12-08). The big-task description under `coding-flow` follows the workflow files, not a recorded run. The approval sentences come from `instructions/r3/core/workflows/{coding-light-flow,coding-flow}.md`.
