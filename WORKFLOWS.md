# Workflow cheat sheet

*[← Start here](README.md)*

**Who is this for?** People already using Rosetta who need the right workflow fast, and people who want to see what is inside one.

**How workflows get used.**

- **By you.** `/rosetta:<name>-flow <request>`, for example `/rosetta:init-workspace-flow`. A name that ends in `-flow` is a workflow.
- **Through the router.** `/rosetta:rosetta <request>` sorts your request and picks the matching workflow.
- **With your approvals.** The workflow runs its phases in order and stops at the gates. You reply with an explicit approval sentence. "ok" is never approval.

**Not sure which workflow?** Ask which skills or workflows fit your task: `I need to do XYZ. Advise which skills or workflows I should use to work more efficiently.`

**How to read the diagrams.** Each box is a phase, in order, from left to right. Look at the orange boxes first: they show where you are asked.

- A solid orange box is a gate. The agent stops until you act, and the label says what it waits for: `you approve`, `you answer` or `you run tests and report`.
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
  P0["<b>0. prerequisites</b>"]
  P1["<b>1. context</b><br/>asks you which IDEs you use and for the gain.json fields<br/>skills: large-workspace-handling (if composite workspace)"]
  P2["<b>2. shells</b><br/>engineer<br/><i>only: not when running as a plugin</i><br/>skills: harness, load-project-context<br/>asks you to confirm the IDE selection<br/>asks you to confirm the verification results"]
  P3["<b>3. discovery</b><br/>discoverer<br/>skills: codemap"]
  P4["<b>4. rules</b><br/>built-in<br/><i>DISABLED</i>"]
  P5["<b>5. patterns</b><br/>engineer<br/><i>only: if you directly ask for it (skipped by default)</i><br/>skills: reverse-engineering, large-workspace-handling (if 100+ source files)"]
  P6["<b>6. code-graph</b><br/>engineer<br/>you answer"]
  P7["<b>7. documentation</b><br/>architect<br/>skills: reverse-engineering, large-workspace-handling (if 100+ source files)"]
  P8["<b>8. questions</b><br/>you answer<br/>skills: questioning, large-workspace-handling (if 100+ source files)"]
  P9["<b>9. verification</b><br/>reviewer"]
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
  P0["<b>0. prerequisites</b><br/>skills: load-project-context, hitl"]
  P1["<b>1. choose_workspace_layout</b><br/>you answer: pick a layout option, asked again until you pick<br/>skills: large-workspace-handling (if you pick option 2 or 3)"]
  P2["<b>2. reference_source_code</b><br/><i>only: single repo workspace (option 1)</i><br/>asks you if there is reference code to add"]
  P3["<b>3. business_context</b><br/>interviews you<br/>skills: hitl"]
  P4["<b>4. technical_context</b><br/>interviews you<br/>skills: hitl"]
  P5["<b>5. modernization</b><br/><i>only: modernization goal</i><br/>interviews you<br/>skills: hitl"]
  P6["<b>6. configure_ecosystem</b>"]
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
  P0["<b>0. prerequisites</b><br/>skills: load-project-context, orchestration (if not small), hitl (unless No HITL or Fully Autonomous), requirements-use (if requirements)"]
  P1["<b>1. solution_design</b><br/>architect<br/>skills: reasoning, tech-specs, planning, requirements-use (if requirements)<br/>also: questioning, codemap"]
  P2["<b>2. review_plan</b><br/>reviewer<br/><i>only: medium,large</i>"]
  P3["<b>3. user_review_design</b><br/>you approve"]
  P4["<b>4. implementation</b><br/>engineer<br/>skills: coding<br/>also: debugging, sensitive-data, testing, dangerous-actions"]
  P5["<b>5. review_code</b><br/>reviewer<br/>skills: coding<br/>also: reasoning, debugging, sensitive-data, testing, dangerous-actions<br/>also runs the code locally to check it works"]
  P6["<b>6. tests</b><br/>engineer<br/>skills: testing, coding<br/>also: debugging, sensitive-data, dangerous-actions"]
  P7["<b>7. review_tests</b><br/>reviewer<br/><i>only: medium,large</i><br/>skills: testing, coding<br/>also: debugging, sensitive-data, dangerous-actions"]
  P8["<b>8. final_validation</b><br/>validator<br/><i>only: medium,large</i><br/>also: coding, debugging, sensitive-data, testing, dangerous-actions"]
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
  P0["<b>0. prerequisites</b><br/>skills: load-project-context, orchestration (if not small), hitl (unless No HITL or Fully Autonomous), requirements-use (if requirements)"]
  P1["<b>1. discovery</b><br/>discoverer<br/><i>only: if request is non-specific, unclear, ambiguous, or has gaps</i><br/>skills: load-project-context, requirements-use (if requirements)<br/>also: codemap"]
  P2["<b>2. design</b><br/>architect<br/>skills: reasoning<br/>also: questioning"]
  P3["<b>3. user_review_design</b><br/>you approve<br/><i>small: combined with phase 6</i>"]
  P4["<b>4. tech_plan</b><br/>architect<br/>skills: tech-specs, planning, reasoning (if medium or large), requirements-use (if requirements)<br/>also: questioning"]
  P5["<b>5. review_plan</b><br/>reviewer<br/><i>only: medium,large</i>"]
  P6["<b>6. user_review_plan</b><br/>you approve"]
  P7["<b>7. implementation</b><br/>engineer<br/>skills: coding<br/>also: debugging, sensitive-data, testing, dangerous-actions"]
  P8["<b>8. review_code</b><br/>reviewer<br/>skills: coding<br/>also: reasoning, debugging, sensitive-data, testing, dangerous-actions<br/>small: also runs the code locally to check it works"]
  P9["<b>9. impl_validation</b><br/>validator<br/><i>only: medium,large</i><br/>also: reverse-engineering, debugging, sensitive-data, testing, dangerous-actions"]
  P10["<b>10. user_review_impl</b><br/>you approve<br/><i>small: combined with phase 13</i>"]
  P11["<b>11. tests</b><br/>engineer<br/>skills: testing, coding<br/>also: debugging, sensitive-data, dangerous-actions"]
  P12["<b>12. review_tests</b><br/>reviewer<br/><i>only: medium,large</i><br/>skills: testing, coding<br/>also: debugging, sensitive-data, dangerous-actions"]
  P13["<b>13. final_validation</b><br/>validator<br/><i>only: medium,large</i><br/>also: coding, debugging, sensitive-data, testing, dangerous-actions"]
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
  P0["<b>0. Prerequisites</b><br/>skills: load-project-context, orchestration, hitl"]
  P1["<b>1. Existing Library Analysis for Reusing in Target State</b>"]
  P2["<b>2. Old Code Analysis, Generating Original Specs</b>"]
  P3["<b>3. Pre-Modernization Test Coverage (OPTIONAL)</b><br/>you approve, only if: you opt in to this phase"]
  P4["<b>4. Class Group Analysis</b>"]
  P5["<b>5. Cross-Project Analysis</b>"]
  P6["<b>6. Implementation Mapping, Generating Target Specs</b>"]
  P7["<b>7. Final Review</b><br/>asks you for clarifications"]
  P8["<b>8. Implementation</b><br/>you approve<br/>runs: coding-flow"]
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
  P0["<b>0. Prerequisites</b><br/>skills: load-project-context, orchestration, hitl"]
  P1["<b>1. Discovery</b><br/>you answer, only if: the request has no project path"]
  P2["<b>2. Analysis</b>"]
  P3["<b>3. Publishing</b>"]
  P4["<b>4. Verification</b>"]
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
  P0["<b>1. prerequisites</b><br/>skills: load-project-context, orchestration, hitl"]
  P1["<b>2. build_plan</b><br/>skills: reasoning (if needed or large)"]
  P2["<b>3. review_plan</b><br/>reviewer<br/>you approve, only if: medium, large"]
  P3["<b>4. execute_plan</b>"]
  P4["<b>5. review_and_summarize</b>"]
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
  P0["<b>0. prerequisites</b><br/>skills: load-project-context, orchestration, hitl, large-workspace-handling (if large), requirements-authoring (if requirements reverse-engineering requested)"]
  P1["<b>1. context_load</b><br/>discoverer<br/>also: load-project-context"]
  P2["<b>2. scope_and_classify</b><br/>discoverer<br/>skills: reasoning"]
  P3["<b>3. clarify_unknowns</b><br/>you answer<br/>skills: questioning"]
  P4["<b>4. requirements_branch</b><br/>architect<br/>you approve each unit, only if: you requested requirements reverse-engineering (skipped otherwise)<br/>skills: reverse-engineering, requirements-authoring, large-workspace-handling"]
  P5["<b>5. analyze_small</b><br/>architect<br/><i>only: small</i><br/>skills: reverse-engineering"]
  P6["<b>6. analyze_large_parallel</b><br/>architect<br/><i>only: large</i><br/>skills: large-workspace-handling, reverse-engineering"]
  P7["<b>7. summarize</b><br/>architect<br/><i>only: large</i><br/>skills: reverse-engineering"]
  P8["<b>8. review</b><br/>reviewer<br/>also: reasoning"]
  P9["<b>9. user_review</b><br/>you approve"]
  P10["<b>10. finalize</b><br/>architect"]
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
  P0["<b>0. prerequisites</b><br/>skills: load-project-context, hitl, requirements-authoring, reverse-engineering (if reverse engineering)"]
  P1["<b>1. discovery</b><br/>discoverer<br/>skills: requirements-authoring<br/>also: reverse-engineering"]
  P2["<b>2. research</b><br/>requirements-engineer<br/><i>skipped when: local context is complete</i><br/>skills: requirements-authoring"]
  P3["<b>3. intent_capture</b><br/>requirements-engineer<br/>you approve<br/>skills: requirements-authoring"]
  P4["<b>4. outline</b><br/>requirements-engineer<br/>you approve<br/>skills: requirements-authoring"]
  P5["<b>5. draft</b><br/>requirements-engineer<br/>you approve each batch of drafts, after a walk-through<br/>skills: requirements-authoring"]
  P6["<b>6. validate</b><br/>reviewer<br/>you review the findings as a walk-through<br/>skills: requirements-authoring<br/>also: reverse-engineering"]
  P7["<b>7. user_review</b><br/>you approve, story by story"]
  P8["<b>8. finalization</b><br/>requirements-engineer<br/>skills: requirements-authoring"]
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
  P0["<b>0. prerequisites</b><br/>skills: load-project-context, orchestration, hitl"]
  P1["<b>1. context_load</b><br/>researcher"]
  P2["<b>2. prompt_craft</b><br/>researcher<br/>you approve the research prompt<br/>skills: reasoning"]
  P3["<b>3. execute_research</b><br/>researcher<br/>skills: research"]
  P4["<b>4. finalize</b><br/>researcher"]
  P0 --> P1
  P1 --> P2
  P2 --> P3
  P3 --> P4
  P4 -. goal set, not yet met .-> P3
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
  P0["<b>0. project_config_loading</b><br/>discoverer<br/>skills: sensitive-data<br/>also: questioning"]
  P1["<b>1. data_collection</b><br/>discoverer<br/>skills: data-collection"]
  P2["<b>2. gap_and_contradiction_analysis</b><br/>architect<br/>skills: qa-knowledge"]
  P3["<b>3. question_generation</b><br/>architect<br/>you answer in questions.md<br/>also: questioning"]
  P4["<b>4. requirements_document_generation</b><br/>architect<br/>you approve the requirements summary<br/>skills: qa-knowledge"]
  P5["<b>5. test_case_generation</b><br/>engineer<br/>you approve test-scenarios.md<br/>skills: qa-knowledge<br/>also: coding (if it writes outside plans/testgen-KEY/)"]
  P6["<b>6. test_case_export</b><br/>engineer<br/>you give the TMS target and approve the export<br/>skills: qa-knowledge<br/>also: coding (if it writes outside plans/testgen-KEY/), hitl"]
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
  P0["<b>0. project_config_loading</b><br/>discoverer<br/>you answer, only if: project config does not exist<br/>skills: qa-structure, sensitive-data<br/>also: questioning"]
  P1["<b>1. data_collection</b><br/>discoverer<br/>skills: data-collection, qa-knowledge, reverse-engineering, qa-structure"]
  P2["<b>2. api_spec_analysis</b><br/>discoverer<br/>skills: qa-knowledge, reverse-engineering, sensitive-data, qa-structure"]
  P3["<b>3. gap_and_requirements_clarification</b><br/>architect<br/>you answer<br/>skills: qa-knowledge, qa-structure<br/>also: questioning"]
  P4["<b>4. test_case_specification</b><br/>architect<br/>you approve<br/>skills: qa-knowledge, sensitive-data, qa-structure<br/>also: hitl"]
  P5["<b>5. test_implementation</b><br/>engineer<br/>you run tests and report<br/>skills: qa-knowledge, qa-structure<br/>also: testing, coding"]
  P6["<b>6. execution_and_report_analysis</b><br/>engineer<br/>you provide the test report, only if: not already in agents/user-instructions/<br/>skills: qa-knowledge, sensitive-data, qa-structure"]
  P7["<b>7. test_corrections</b><br/>engineer<br/>you approve<br/>skills: qa-knowledge, qa-structure<br/>also: coding, debugging, hitl"]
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
  P0["<b>1. data_collection</b><br/>discoverer<br/>skills: data-collection, sensitive-data, qa-structure, qa-knowledge"]
  P1["<b>2. requirements_clarification</b><br/>architect<br/>you answer<br/>skills: qa-knowledge, qa-structure<br/>also: questioning"]
  P2["<b>3. code_analysis</b><br/>discoverer<br/>skills: qa-knowledge, reverse-engineering, sensitive-data, qa-structure"]
  P3["<b>4. selector_identification</b><br/>engineer<br/>you provide page source, only if: frontend code is unavailable or selectors are not found<br/>skills: qa-knowledge, qa-structure, sensitive-data<br/>also: testing"]
  P4["<b>5. selector_implementation</b><br/>engineer<br/>skills: qa-knowledge, qa-structure<br/>also: testing, coding"]
  P5["<b>6. test_implementation</b><br/>engineer<br/>you run tests and report<br/>skills: qa-knowledge, qa-structure<br/>also: testing, coding"]
  P6["<b>7. test_report_analysis</b><br/>engineer<br/>you provide the test report, only if: not already in agents/user-instructions/<br/>skills: qa-knowledge, sensitive-data, qa-structure"]
  P7["<b>8. test_corrections</b><br/>engineer<br/>you approve<br/>skills: qa-knowledge, qa-structure<br/>also: debugging, coding, hitl"]
  P0 --> P1
  P1 --> P2
  P2 --> P3
  P3 --> P4
  P4 --> P5
  P5 --> P6
  P6 --> P7
  P7 -. tests still fail .-> P6
  P5 -. selector or page-object method missing .-> P4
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
  R["aqa-flow<br/>router"]
  G["you decide, only if: request is unclear (pick the flow) or mixed (pick the order of sequential runs)"]
  T0["ui-aqa-flow"]
  T1["api-aqa-flow"]
  T2["testgen-flow"]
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
  P0["<b>0. prerequisites</b><br/>skills: load-project-context, hitl, orchestration (if medium and above)"]
  P1["<b>1. readiness</b><br/>executor<br/>you approve, only if: the filename-only secret gate finds DEV/QA candidate files<br/>skills: subagent-directives, security, sensitive-data"]
  P2["<b>2. authorize</b><br/>engineer<br/>you approve<br/>skills: subagent-directives, security, risk-assessment"]
  P3["<b>3. deterministic_gates</b><br/>executor<br/><i>only: development/change/pr/pipeline</i><br/>skills: subagent-directives, security"]
  P4["<b>4. model_and_select</b><br/>architect<br/>skills: subagent-directives, security"]
  P5["<b>5. inspect_and_test</b><br/>engineer<br/>skills: subagent-directives, security, sensitive-data, dangerous-actions (if active testing), risk-assessment (if active testing)"]
  P6["<b>6. normalize_and_triage</b><br/>executor, engineer<br/>skills: subagent-directives, security"]
  P7["<b>7. independent_review</b><br/>reviewer<br/>skills: subagent-directives, security"]
  P8["<b>8. report_and_package</b><br/>engineer<br/>you approve the proposed task INDEX<br/>skills: subagent-directives, security, sensitive-data"]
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
  P0["<b>0. prerequisites</b><br/>skills: load-project-context, orchestration, hitl, coding-agents-prompt-authoring"]
  P1["<b>1. discover</b><br/>discoverer<br/>you answer, only if: discovered context conflicts with your intent or critical references are missing"]
  P2["<b>2. extract_intake</b><br/>prompt-engineer<br/>you approve the Prompt Brief"]
  P3["<b>3. blueprint</b><br/>prompt-engineer<br/>you approve, only if: architecture or tradeoffs are ambiguous"]
  P4["<b>4. for_each_prompt_loop</b><br/>prompt-engineer<br/>draft, one file at a time<br/>you decide, only if: loop stalls, conflicts appear, or intent becomes unclear"]
  P5["<b>5. for_each_prompt_loop</b><br/>prompt-engineer<br/>hardening and edit, per prompt<br/>you decide, only if: loop stalls, conflicts appear, or intent becomes unclear"]
  P6["<b>6. simulate</b><br/>prompt-engineer<br/>you decide, only if: simulation exposes major behavioral risk"]
  P7["<b>7. validate</b><br/>prompt-engineer<br/>you approve before persistence (small tasks may stay in-memory)"]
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
  P0["<b>0. prerequisites</b><br/>skills: load-project-context"]
  P1["<b>1. list_capabilities</b><br/>discoverer"]
  P2["<b>2. match_and_acquire</b><br/>discoverer"]
  P3["<b>3. guide</b><br/>discoverer<br/>skills: natural-writing<br/>also: reasoning"]
  P4["<b>4. handoff</b><br/>orchestrator<br/><i>only: optional, when you move from help to action</i>"]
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
