# Workflow cheat sheet

*[← Start here](README.md)*

**Who is this for?** People already using Rosetta who need the right workflow fast, and people who want to see what is inside one.

**How workflows get used.**

- **By you.** `/rosetta:<name>-flow <request>`, for example `/rosetta:init-workspace-flow`. A name that ends in `-flow` is a workflow.
- **Through the router.** `/rosetta:rosetta <request>` sorts your request and picks the matching workflow.
- **With your approvals.** The workflow runs its phases in order and stops at the gates. You reply with an explicit approval sentence. "ok" is never approval.

**Not sure which workflow?** Ask which skills or workflows fit your task: `I need to do XYZ. Advise which skills or workflows I should use to work more efficiently.`

**How to read the diagrams.** Each box is a phase, in order, from left to right. Look at the orange boxes first: they show where you are asked.

- A solid orange box is a gate. The agent stops until you act, and the label says what it waits for: `You approve`, `You answer questions` or `You run the tests and report back`.
- A dashed orange box is a conditional gate. It stops only if the condition in its label is true.
- `skills:` are the skills the phase names. `also:` are the ones it recommends. `(if ...)` and `only:` mark conditions.
- A dotted arrow is a repeat or an optional branch.
- Questions the agent asks inside a phase are lines in its box, not orange.

## Set up

### `init-workspace-flow`
A repository is new to Rosetta, or you upgrade it. Run once, then start a new session.

```text
/rosetta:init-workspace-flow
```

```mermaid
%%{init: {"flowchart": {"useMaxWidth": false}}}%%
flowchart LR
  P0["<b>0. Prerequisites</b>"]
  P1["<b>1. Gather context</b><br/>Asks which IDEs you use and for your project details<br/>skills: large-workspace-handling (if the workspace has several projects)"]
  P2["<b>2. Create the IDE entry files</b><br/><i>Skipped when running as a plugin</i><br/>skills: harness, load-project-context<br/>Asks you to confirm the IDE choice and the check results"]
  P3["<b>3. Explore the project</b><br/>skills: codemap"]
  P4["<b>4. Set up rules</b><br/><i>Disabled</i>"]
  P5["<b>5. Find code patterns</b><br/><i>Skipped unless you ask for it</i><br/>skills: reverse-engineering, large-workspace-handling (if 100+ source files)"]
  P6["<b>6. Offer code search tools</b><br/>You choose which tool to install, if any"]
  P7["<b>7. Write documentation</b><br/>skills: reverse-engineering, large-workspace-handling (if 100+ source files)"]
  P8["<b>8. Ask open questions</b><br/>You answer questions<br/>skills: questioning, large-workspace-handling (if 100+ source files)"]
  P9["<b>9. Check the results</b>"]
  P0 --> P1
  P1 --> P2
  P2 --> P3
  P3 --> P4
  P4 --> P5
  P5 --> P6
  P6 --> P7
  P7 --> P8
  P8 --> P9
  classDef gate fill:#3a2d1a,stroke:#FF9F1C,color:#fff;
  class P6,P8 gate;
```

[Details](docs/web/docs/init-workspace-flow.md)

### `arrange-workspace-flow`
You need the workspace layout, reference source code, business and technical context, or the ecosystem set up.

```text
/rosetta:arrange-workspace-flow Set up the workspace layout and reference sources for this project
```

<details>
<summary>Phases and skills</summary>

```mermaid
%%{init: {"flowchart": {"useMaxWidth": false}}}%%
flowchart LR
  P0["<b>0. Prerequisites</b><br/>skills: load-project-context, hitl"]
  P1["<b>1. Choose workspace layout</b><br/>You answer, asked again until you pick<br/>skills: large-workspace-handling (if you pick option 2 or 3)"]
  P2["<b>2. Add reference code</b><br/><i>Only for a single repo workspace</i><br/>Asks if there is reference code to add"]
  P3["<b>3. Business context</b><br/>Interviews you<br/>skills: hitl"]
  P4["<b>4. Technical context</b><br/>Interviews you<br/>skills: hitl"]
  P5["<b>5. Modernization context</b><br/><i>Only if the goal is modernization</i><br/>Interviews you<br/>skills: hitl"]
  P6["<b>6. Show recommended tools</b>"]
  P0 --> P1
  P1 --> P2
  P2 --> P3
  P3 --> P4
  P4 --> P5
  P5 --> P6
  classDef gate fill:#3a2d1a,stroke:#FF9F1C,color:#fff;
  class P1 gate;
```

</details>

[Details](docs/web/docs/arrange-workspace-flow.md)

## Change code

### `coding-light-flow`
The request is clear. One gate before code. Features, fixes, refactors, unit tests.

```text
/rosetta:coding-light-flow Rename the --out flag to --output and update the README
```

```mermaid
%%{init: {"flowchart": {"useMaxWidth": false}}}%%
flowchart LR
  P0["<b>0. Prerequisites</b><br/>skills: load-project-context, orchestration (if the task is not small), hitl (unless you turned approvals off), requirements-use (if there are requirements)"]
  P1["<b>1. Design the solution</b><br/>skills: reasoning, tech-specs, planning, requirements-use (if there are requirements)<br/>also: questioning, codemap"]
  P2["<b>2. Review the plan</b><br/><i>Only if the task is medium or larger</i>"]
  P3["<b>3. Approve before coding</b><br/>You approve the design, specs and plan"]
  P4["<b>4. Write the code</b><br/>skills: coding<br/>also: debugging, sensitive-data, testing, dangerous-actions"]
  P5["<b>5. Review the code</b><br/>Also runs the code locally<br/>skills: coding<br/>also: reasoning, debugging, sensitive-data, testing, dangerous-actions"]
  P6["<b>6. Write and run tests</b><br/>skills: testing, coding<br/>also: debugging, sensitive-data, dangerous-actions"]
  P7["<b>7. Review the tests</b><br/><i>Only if the task is medium or larger</i><br/>skills: testing, coding<br/>also: debugging, sensitive-data, dangerous-actions"]
  P8["<b>8. Final check</b><br/><i>Only if the task is medium or larger</i><br/>also: coding, debugging, sensitive-data, testing, dangerous-actions"]
  P0 --> P1
  P1 --> P2
  P2 --> P3
  P3 --> P4
  P4 --> P5
  P5 --> P6
  P6 --> P7
  P7 --> P8
  P7 -. goal not met .-> P4
  classDef gate fill:#3a2d1a,stroke:#FF9F1C,color:#fff;
  class P3 gate;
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

[Details](docs/web/docs/coding-light-flow.md)

### `coding-flow`
The change is large, risky or unclear. Three gates. Same kinds of work.

```text
/rosetta:coding-flow Improve unit test coverage to 85% for the billing module
```

```mermaid
%%{init: {"flowchart": {"useMaxWidth": false}}}%%
flowchart LR
  P0["<b>0. Prerequisites</b><br/>skills: load-project-context, orchestration (if the task is not small), hitl (unless you turned approvals off), requirements-use (if there are requirements)"]
  P1["<b>1. Explore the project</b><br/><i>Only if the request is vague, unclear or has gaps</i><br/>skills: load-project-context, requirements-use (if there are requirements)<br/>also: codemap"]
  P2["<b>2. Design the solution</b><br/>skills: reasoning<br/>also: questioning"]
  P3["<b>3. Approve the design</b><br/>You approve the design and specs<br/><i>For small tasks, done together with step 6</i>"]
  P4["<b>4. Write the plan</b><br/>skills: tech-specs, planning, reasoning (if the task is medium or larger), requirements-use (if there are requirements)<br/>also: questioning"]
  P5["<b>5. Check the plan</b><br/><i>Only if the task is medium or larger</i>"]
  P6["<b>6. Approve the plan</b><br/>You approve the plan"]
  P7["<b>7. Write the code</b><br/>skills: coding<br/>also: debugging, sensitive-data, testing, dangerous-actions"]
  P8["<b>8. Review the code</b><br/><i>For small tasks, also runs the code locally</i><br/>skills: coding<br/>also: reasoning, debugging, sensitive-data, testing, dangerous-actions"]
  P9["<b>9. Test the whole change</b><br/><i>Only if the task is medium or larger</i><br/>also: reverse-engineering, debugging, sensitive-data, testing, dangerous-actions"]
  P10["<b>10. Approve the code</b><br/>You approve the code<br/><i>For small tasks, done together with step 13</i>"]
  P11["<b>11. Write and run tests</b><br/>skills: testing, coding<br/>also: debugging, sensitive-data, dangerous-actions"]
  P12["<b>12. Review the tests</b><br/><i>Only if the task is medium or larger</i><br/>skills: testing, coding<br/>also: debugging, sensitive-data, dangerous-actions"]
  P13["<b>13. Final check</b><br/><i>Only if the task is medium or larger</i><br/>also: coding, debugging, sensitive-data, testing, dangerous-actions"]
  P0 --> P1
  P1 --> P2
  P2 --> P3
  P3 --> P4
  P4 --> P5
  P5 --> P6
  P6 --> P7
  P7 --> P8
  P8 --> P9
  P9 --> P10
  P10 --> P11
  P11 --> P12
  P12 --> P13
  P12 -. goal not met .-> P7
  classDef gate fill:#3a2d1a,stroke:#FF9F1C,color:#fff;
  class P3,P6,P10 gate;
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

[Details](docs/web/docs/coding-flow.md)

### `modernization-flow`
Converting, upgrading or re-architecting code: for example C++ to Java, monolith to microservices.

```text
/rosetta:modernization-flow Perform modernization phase 1 to reuse the library in refsrc/... using subagents.
```

<details>
<summary>Phases and skills</summary>

```mermaid
%%{init: {"flowchart": {"useMaxWidth": false}}}%%
flowchart LR
  P0["<b>0. Get ready</b><br/>skills: load-project-context, orchestration, hitl"]
  P1["<b>1. Find libraries to reuse</b>"]
  P2["<b>2. Analyze old code into specs</b>"]
  P3["<b>3. Add tests first (optional)</b><br/>You approve, only if you explicitly agree to run this phase"]
  P4["<b>4. Group related classes</b>"]
  P5["<b>5. Compare across projects</b>"]
  P6["<b>6. Write target specs</b>"]
  P7["<b>7. Final review</b><br/>It asks you for clarifications"]
  P8["<b>8. Build the new code</b><br/>You approve the target specs<br/>Then runs coding-flow"]
  P0 --> P1
  P1 --> P2
  P2 --> P3
  P3 --> P4
  P4 --> P5
  P5 --> P6
  P6 --> P7
  P7 --> P8
  classDef gate fill:#3a2d1a,stroke:#FF9F1C,color:#fff;
  classDef gateIf fill:#3a2d1a,stroke:#FF9F1C,color:#fff,stroke-dasharray:4 3;
  class P8 gate;
  class P3 gateIf;
```

</details>

Before every phase the flow waits for your confirmation. Before it starts, you approve which phases apply to your target. For a small or in-place scope (for example Java 8 to 17), only phases 2 and 6 are used. Every phase is run by a separate subagent and checked by another subagent.

[Details](docs/web/docs/modernization-flow.md)

### `external-lib-flow`
Onboarding an external private library so the AI can use it without source access.

```text
/rosetta:external-lib-flow Onboard the internal payments SDK so the agent can use it without its source
```

<details>
<summary>Phases and skills</summary>

```mermaid
%%{init: {"flowchart": {"useMaxWidth": false}}}%%
flowchart LR
  P0["<b>0. Get ready</b><br/>skills: load-project-context, orchestration, hitl"]
  P1["<b>1. Find the project</b><br/>You answer questions, only if the request has no project path"]
  P2["<b>2. Package and study the library</b>"]
  P3["<b>3. Publish the documents</b>"]
  P4["<b>4. Check it worked</b>"]
  P0 --> P1
  P1 --> P2
  P2 --> P3
  P3 --> P4
  classDef gateIf fill:#3a2d1a,stroke:#FF9F1C,color:#fff,stroke-dasharray:4 3;
  class P1 gateIf;
```

</details>

Name, version and tech stack are detected from the project files, so the project path is the only question the workflow itself asks. If you give the path in the request, it does not ask. If Repomix is not installed or the agent cannot write files, it may ask how to proceed.

[Details](docs/web/docs/external-lib-flow.md)

### `adhoc-flow`
Everything else: lightweight documentation, build, track, synchronize.

```text
/rosetta:adhoc-flow Sync the changelog with this week's merged changes
```

<details>
<summary>Phases and skills</summary>

```mermaid
%%{init: {"flowchart": {"useMaxWidth": false}}}%%
flowchart LR
  P0["<b>1. Get ready</b><br/>skills: load-project-context, orchestration, hitl"]
  P1["<b>2. Build the plan</b><br/>skills: reasoning (if needed or the task is large)"]
  P2["<b>3. Review the plan</b><br/>You approve the plan, only if the task is medium or large"]
  P3["<b>4. Carry out the plan</b>"]
  P4["<b>5. Review and summarize</b>"]
  P0 --> P1
  P1 --> P2
  P2 --> P3
  P3 -. more steps .-> P3
  P3 --> P4
  P4 -. intent not met .-> P3
  classDef gateIf fill:#3a2d1a,stroke:#FF9F1C,color:#fff,stroke-dasharray:4 3;
  class P2 gateIf;
```

</details>

This workflow numbers its phases from 1; the node ids here start at P0.

[Details](docs/web/docs/adhoc-flow.md)

## Understand and specify

### `code-analysis-flow`
You want a codebase reverse-engineered into grounded architecture documents, with requirements captured when you ask for them.

```text
/rosetta:code-analysis-flow Reverse-engineer the billing module into architecture docs
```

<details>
<summary>Phases and skills</summary>

```mermaid
%%{init: {"flowchart": {"useMaxWidth": false}}}%%
flowchart LR
  P0["<b>0. Get ready</b><br/>skills: load-project-context, orchestration, hitl, large-workspace-handling (if the codebase is large), requirements-authoring (if you asked for requirements)"]
  P1["<b>1. Load project context</b><br/>also: load-project-context"]
  P2["<b>2. Scope and size the work</b><br/>skills: reasoning"]
  P3["<b>3. Answer open questions</b><br/>You answer questions<br/>skills: questioning"]
  P4["<b>4. Capture requirements</b><br/>You approve each requirement, only if you asked for requirements<br/>skills: reverse-engineering, requirements-authoring, large-workspace-handling"]
  P5["<b>5. Analyze a small codebase</b><br/><i>Only for small codebases</i><br/>skills: reverse-engineering"]
  P6["<b>6. Analyze a large codebase in parallel</b><br/><i>Only for large codebases</i><br/>skills: large-workspace-handling, reverse-engineering"]
  P7["<b>7. Summarize the findings</b><br/><i>Only for large codebases</i><br/>skills: reverse-engineering"]
  P8["<b>8. Check the results</b><br/>also: reasoning"]
  P9["<b>9. Approve the results</b><br/>You approve the results"]
  P10["<b>10. Finish the documents</b>"]
  P0 --> P1
  P1 --> P2
  P2 --> P3
  P3 --> P4
  P4 --> P5
  P5 --> P6
  P6 --> P7
  P7 --> P8
  P8 --> P9
  P9 --> P10
  P8 -. goal not met .-> P4
  classDef gate fill:#3a2d1a,stroke:#FF9F1C,color:#fff;
  classDef gateIf fill:#3a2d1a,stroke:#FF9F1C,color:#fff,stroke-dasharray:4 3;
  class P3,P9 gate;
  class P4 gateIf;
```

</details>

Phase 4 runs only when you asked for requirements; phase 5 runs for a small codebase, phases 6 and 7 for a large one (100+ files or 4+ modules). The "goal not met" loop (phases 4 to 8) applies when a `/goal` is set. If you give feedback at phase 9, the phase that owns the affected artifact is repeated.

[Details](docs/web/docs/code-analysis-flow.md)

### `requirements-authoring-flow`
You are drafting, reviewing and validating requirements and specifications.

```text
/rosetta:requirements-authoring-flow Extract business and technical requirements from docs/spec.pdf using subagents.
```

<details>
<summary>Phases and skills</summary>

```mermaid
%%{init: {"flowchart": {"useMaxWidth": false}}}%%
flowchart LR
  P0["<b>0. Get ready</b><br/>skills: load-project-context, hitl, requirements-authoring, reverse-engineering (if you reverse engineer existing code)"]
  P1["<b>1. Find what exists</b><br/>skills: requirements-authoring<br/>also: reverse-engineering"]
  P2["<b>2. Research the topic</b><br/><i>Skipped when local context is complete</i><br/>skills: requirements-authoring"]
  P3["<b>3. Capture your intent</b><br/>You approve the intent<br/>skills: requirements-authoring"]
  P4["<b>4. Outline the requirements</b><br/>You approve the outline<br/>skills: requirements-authoring"]
  P5["<b>5. Draft the requirements</b><br/>You approve each batch of drafts<br/>skills: requirements-authoring"]
  P6["<b>6. Check the drafts</b><br/>You review the findings in a walkthrough<br/>skills: requirements-authoring<br/>also: reverse-engineering"]
  P7["<b>7. Approve the stories</b><br/>You approve, story by story"]
  P8["<b>8. Finish the requirements</b><br/>skills: requirements-authoring"]
  P0 --> P1
  P1 --> P2
  P2 --> P3
  P3 --> P4
  P4 --> P5
  P5 --> P6
  P6 --> P7
  P7 --> P8
  P6 -. goal not met .-> P5
  classDef gate fill:#3a2d1a,stroke:#FF9F1C,color:#fff;
  class P3,P4,P5,P7 gate;
```

</details>

This workflow needs an Opus-class model (Fable, Opus or GPT-6.1-Sol or newer). On a smaller model it stops before any work and asks you to switch. Phases 5 and 6 repeat while a `/goal` is not met. In phase 5 the agent writes drafts to `docs/REQUIREMENTS/`, shows a walk-through, and waits for your explicit approval before the next batch. Every unit stays `Draft` until you approve it. The findings walk-through in phase 6 is a confirmation inside that phase.

[Details](docs/web/docs/requirements-authoring-flow.md)

### `research-flow`
You need deep research on the project with grounded references and parallel exploration.

```text
/rosetta:research-flow Investigate OAuth 2.0 implementation options for our stack
```

<details>
<summary>Phases and skills</summary>

```mermaid
%%{init: {"flowchart": {"useMaxWidth": false}}}%%
flowchart LR
  P0["<b>0. Prerequisites</b><br/>skills: load-project-context, orchestration, hitl"]
  P1["<b>1. Load context</b>"]
  P2["<b>2. Write research prompt</b><br/>You approve the research prompt<br/>skills: reasoning"]
  P3["<b>3. Run the research</b><br/>skills: research"]
  P4["<b>4. Wrap up</b>"]
  P0 --> P1
  P1 --> P2
  P2 --> P3
  P3 --> P4
  P4 -. goal set and not met .-> P3
  classDef gate fill:#3a2d1a,stroke:#FF9F1C,color:#fff;
  class P2 gate;
```

Phases 3 and 4 repeat only when a `/goal` is set, until the goal is met.

</details>

[Details](docs/web/docs/research-flow.md)

## Test and quality

### `testgen-flow`
Generating test cases from requirements (issue tracker or wiki) and exporting them to a test management system.

```text
/rosetta:testgen-flow Generate test cases for the checkout requirements and export them to the TMS
```

<details>
<summary>Phases and skills</summary>

```mermaid
%%{init: {"flowchart": {"useMaxWidth": false}}}%%
flowchart LR
  P0["<b>0. Load project settings</b><br/>skills: sensitive-data<br/>also: questioning"]
  P1["<b>1. Collect sources</b><br/>skills: data-collection"]
  P2["<b>2. Find gaps and conflicts</b><br/>skills: qa-knowledge"]
  P3["<b>3. Get answers to open questions</b><br/>You answer questions<br/>also: questioning"]
  P4["<b>4. Write requirements</b><br/>You approve the requirements summary<br/>skills: qa-knowledge"]
  P5["<b>5. Write test cases</b><br/>You approve the test scenarios<br/>skills: qa-knowledge<br/>also: coding (if it writes outside the test plan folder)"]
  P6["<b>6. Export test cases</b><br/>You approve the export and name the target<br/>skills: qa-knowledge<br/>also: coding (if it writes outside the test plan folder), hitl"]
  P0 --> P1
  P1 --> P2
  P2 --> P3
  P3 --> P4
  P4 --> P5
  P5 --> P6
  classDef gate fill:#3a2d1a,stroke:#FF9F1C,color:#fff;
  class P3,P4,P5,P6 gate;
```

Phases 0, 1 and 2 are per-phase confirmations, not always-stop gates, so they are not orange. Phases 4 and 5 also need your explicit confirmation, so they are orange.

</details>

[Details](docs/web/docs/testgen-flow.md)

### `api-aqa-flow`
Turning test cases into automated backend API tests.

```text
/rosetta:api-aqa-flow Automate backend API tests for TC-1234 with Swagger: https://api.example.com/swagger.json
```

<details>
<summary>Phases and skills</summary>

```mermaid
%%{init: {"flowchart": {"useMaxWidth": false}}}%%
flowchart LR
  P0["<b>0. Load project settings</b><br/>You answer questions, only if the project has no config yet<br/>skills: qa-structure, sensitive-data<br/>also: questioning"]
  P1["<b>1. Collect sources</b><br/>skills: data-collection, qa-knowledge, reverse-engineering, qa-structure"]
  P2["<b>2. Analyze the API spec</b><br/>skills: qa-knowledge, reverse-engineering, sensitive-data, qa-structure"]
  P3["<b>3. Clarify gaps</b><br/>You answer questions<br/>skills: qa-knowledge, qa-structure<br/>also: questioning"]
  P4["<b>4. Specify test cases</b><br/>You approve the test specs<br/>skills: qa-knowledge, sensitive-data, qa-structure<br/>also: hitl"]
  P5["<b>5. Write the tests</b><br/>You run the tests and report back<br/>skills: qa-knowledge, qa-structure<br/>also: testing, coding"]
  P6["<b>6. Review test results</b><br/>You give the test report, only if it is not already provided<br/>skills: qa-knowledge, sensitive-data, qa-structure"]
  P7["<b>7. Fix the tests</b><br/>You approve the fixes<br/>skills: qa-knowledge, qa-structure<br/>also: coding, debugging, hitl"]
  P0 --> P1
  P1 --> P2
  P2 --> P3
  P3 --> P4
  P4 --> P5
  P5 --> P6
  P6 --> P7
  P7 -. tests still fail .-> P6
  classDef gate fill:#3a2d1a,stroke:#FF9F1C,color:#fff;
  classDef gateIf fill:#3a2d1a,stroke:#FF9F1C,color:#fff,stroke-dasharray:4 3;
  class P3,P4,P5,P7 gate;
  class P0,P6 gateIf;
```

</details>

[Details](docs/web/docs/api-aqa-flow.md)

### `ui-aqa-flow`
Integration and end-to-end UI test automation, page objects.

```text
/rosetta:ui-aqa-flow Create UI test automation for the checkout flow
```

<details>
<summary>Phases and skills</summary>

```mermaid
%%{init: {"flowchart": {"useMaxWidth": false}}}%%
flowchart LR
  P0["<b>1. Collect sources</b><br/>skills: data-collection, sensitive-data, qa-structure, qa-knowledge"]
  P1["<b>2. Clarify requirements</b><br/>You answer questions<br/>skills: qa-knowledge, qa-structure<br/>also: questioning"]
  P2["<b>3. Analyze the code</b><br/>skills: qa-knowledge, reverse-engineering, sensitive-data, qa-structure"]
  P3["<b>4. Find page elements</b><br/>You give the page source, only if frontend code is missing or the page elements cannot be located<br/>skills: qa-knowledge, qa-structure, sensitive-data<br/>also: testing"]
  P4["<b>5. Update the page objects</b><br/>skills: qa-knowledge, qa-structure<br/>also: testing, coding"]
  P5["<b>6. Write the tests</b><br/>You run the tests and report back<br/>skills: qa-knowledge, qa-structure<br/>also: testing, coding"]
  P6["<b>7. Review test results</b><br/>You give the test report, only if it is not already provided<br/>skills: qa-knowledge, sensitive-data, qa-structure"]
  P7["<b>8. Fix the tests</b><br/>You approve the fixes<br/>skills: qa-knowledge, qa-structure<br/>also: debugging, coding, hitl"]
  P0 --> P1
  P1 --> P2
  P2 --> P3
  P3 --> P4
  P4 --> P5
  P5 --> P6
  P6 --> P7
  P7 -. tests still fail .-> P6
  P5 -. a page element or page method is missing .-> P4
  classDef gate fill:#3a2d1a,stroke:#FF9F1C,color:#fff;
  classDef gateIf fill:#3a2d1a,stroke:#FF9F1C,color:#fff,stroke-dasharray:4 3;
  class P1,P5,P7 gate;
  class P3,P6 gateIf;
```

With 0 failures in phase 7, phase 8 is recorded as not applicable and the flow returns for your final acceptance.

</details>

[Details](docs/web/docs/ui-aqa-flow.md)

### `aqa-flow`
Router to the three above; kept for backward compatibility.

```text
/rosetta:aqa-flow Automate the test cases for the checkout flow
```

<details>
<summary>Phases and skills</summary>

```mermaid
%%{init: {"flowchart": {"useMaxWidth": false}}}%%
flowchart LR
  R["<b>aqa-flow</b><br/>Sends you to the right test flow"]
  G["<b>Unclear or mixed request</b><br/>You pick the flow, or the order of runs, only if the request is unclear or mixed"]
  T0["<b>ui-aqa-flow</b><br/>UI test automation"]
  T1["<b>api-aqa-flow</b><br/>API test automation"]
  T2["<b>testgen-flow</b><br/>Test case generation"]
  R --> T0
  R --> T1
  R --> T2
  R -.-> G
  G -.-> T0
  G -.-> T1
  G -.-> T2
  classDef gateIf fill:#3a2d1a,stroke:#FF9F1C,color:#fff,stroke-dasharray:4 3;
  class G gateIf;
```

The router routes exactly once; the target flow owns its phases and gates.

</details>

[Details](docs/web/docs/aqa-flow.md)

### `security-flow`
An authorized, evidence-preserving security review and remediation-task preparation.

```text
/rosetta:security-flow Review the authentication module for vulnerabilities
```

<details>
<summary>Phases and skills</summary>

```mermaid
%%{init: {"flowchart": {"useMaxWidth": false}}}%%
flowchart LR
  P0["<b>0. Load context</b><br/>skills: load-project-context, hitl, orchestration (if the task is medium or larger)"]
  P1["<b>1. Check readiness</b><br/>You approve, only if the file name check flags possible secret files in DEV or QA environments<br/>Anything above QA stops the review<br/>skills: subagent-directives, security, sensitive-data"]
  P2["<b>2. Get authorization</b><br/>You approve the scope and limits of the review<br/>skills: subagent-directives, security, risk-assessment"]
  P3["<b>3. Run automated checks</b><br/><i>Only for development, change, PR or pipeline reviews</i><br/>skills: subagent-directives, security"]
  P4["<b>4. Map threats and plan coverage</b><br/>skills: subagent-directives, security"]
  P5["<b>5. Inspect and test</b><br/>skills: subagent-directives, security, sensitive-data, dangerous-actions (if active testing), risk-assessment (if active testing)"]
  P6["<b>6. Sort the findings</b><br/>skills: subagent-directives, security"]
  P7["<b>7. Independent review</b><br/>skills: subagent-directives, security"]
  P8["<b>8. Report and prepare fix tasks</b><br/>You approve the fix task list<br/>skills: subagent-directives, security, sensitive-data"]
  P0 --> P1
  P1 --> P2
  P2 --> P3
  P3 --> P4
  P4 --> P5
  P5 --> P6
  P6 --> P7
  P7 --> P8
  classDef gate fill:#3a2d1a,stroke:#FF9F1C,color:#fff;
  classDef gateIf fill:#3a2d1a,stroke:#FF9F1C,color:#fff,stroke-dasharray:4 3;
  class P2,P8 gate;
  class P1 gateIf;
```

</details>

[Details](docs/web/docs/security-flow.md)

## Rosetta itself

### `coding-agents-prompting-flow`
Writing or adapting AI-agent prompts: skills, agents, workflows, rules.

```text
/rosetta:coding-agents-prompting-flow Write a skill that reviews database migrations
```

<details>
<summary>Phases and skills</summary>

```mermaid
%%{init: {"flowchart": {"useMaxWidth": false}}}%%
flowchart LR
  P0["<b>0. Load context</b><br/>skills: load-project-context, orchestration, hitl, coding-agents-prompt-authoring"]
  P1["<b>1. Gather references</b><br/>You answer questions, only if context conflicts with your intent or key references are missing"]
  P2["<b>2. Capture your intent</b><br/>You approve the brief of what you want"]
  P3["<b>3. Design the structure</b><br/>You approve, only if the design or tradeoffs are unclear"]
  P4["<b>4. Draft each prompt</b><br/>One file at a time<br/>You decide, only if work stalls, conflicts appear or intent is unclear"]
  P5["<b>5. Review and tighten each prompt</b><br/>You decide, only if work stalls, conflicts appear or intent is unclear"]
  P6["<b>6. Walk through example runs</b><br/>You decide, only if the walk-through shows a major risk"]
  P7["<b>7. Final check</b><br/>You approve before saving, small tasks may stay in the chat"]
  P0 --> P1
  P1 --> P2
  P2 --> P3
  P3 --> P4
  P4 --> P5
  P5 --> P6
  P6 --> P7
  classDef gate fill:#3a2d1a,stroke:#FF9F1C,color:#fff;
  classDef gateIf fill:#3a2d1a,stroke:#FF9F1C,color:#fff,stroke-dasharray:4 3;
  class P2,P7 gate;
  class P1,P3,P4,P5,P6 gateIf;
```

</details>

[Details](docs/web/docs/coding-agents-prompting-flow.md)

### `help-flow`
You want to know what Rosetta can do.

```text
/rosetta:help-flow What can you do?
```

<details>
<summary>Phases and skills</summary>

The question at the end of phase 3 (is a deeper drill-down needed?) is a check-in, not a gate.

```mermaid
%%{init: {"flowchart": {"useMaxWidth": false}}}%%
flowchart LR
  P0["<b>0. Load context</b><br/>skills: load-project-context"]
  P1["<b>1. List what exists</b>"]
  P2["<b>2. Match your question</b>"]
  P3["<b>3. Explain and guide</b><br/>skills: natural-writing<br/>also: reasoning"]
  P4["<b>4. Hand over to a workflow</b><br/><i>Optional, when you move from help to action</i>"]
  P0 --> P1
  P1 --> P2
  P2 --> P3
  P3 --> P4
```

</details>

[Details](docs/web/docs/help-flow.md)

## Next

See what each skill does, with examples: [Skills guide →](SKILLS.md).

## Sources
Phases, gates and skills of each diagram come from `instructions/r3/core/workflows/<flow>.md` and its phase files (17 workflows), extracted on 2026-12-08 and checked against the sources again on 2026-12-14. Examples for six workflows are adapted from a real `help-flow` run of `rosetta@rosetta` 3.1.34, with the `rosetta:` prefix added to the command; the others are illustrative requests written for this page. The small-task example under `coding-light-flow` comes from a real run on a sample HTTP service (2026-12-08). The big-task description under `coding-flow` follows the workflow files, not a recorded run. The approval sentences come from `instructions/r3/core/workflows/{coding-light-flow,coding-flow}.md`.
