# Core skills

*[← Start here](README.md) · Next: [Workflow cheat sheet →](WORKFLOWS.md)*

**Who is this for?** Anyone who wants to know what the twelve skills Rosetta uses most do, and in which workflows they work.

A **skill** is a piece of know-how for one kind of work. You can use it in two ways. Start a workflow, and the workflow brings in the skills it needs. That is our combination, and you approve along the way. Or call a skill yourself with `/rosetta:<name> <request>`. You choose the skills and their order, and the result is yours. For a whole task, a workflow is the preferred way. Call a single skill when you want one specific step.

## How skills get used

- **Inside a workflow.** A step names the skills it needs. For example, the discovery step (phase 3) of `init-workspace-flow` names `codemap`, and its documentation step (phase 7) names `reverse-engineering`.
- **By you.** `/rosetta:<name> <request>`, for example `/rosetta:testing`.
- **By the agent's own choice.** The bootstrap rule tells the top agent to use `hitl`, `orchestration` (unless the task is trivial), `questioning`, `risk-assessment` and `load-project-context` when needed. `hitl` and `load-project-context` also run at session start.

## The twelve at a glance

| Skill | What it gives you | Type it | Details |
|---|---|---|---|
| `discovery` | What is already there | `/rosetta:discovery` | [README](instructions/r3/core/skills/discovery/README.md) |
| `design` | What to build | `/rosetta:design` | [README](instructions/r3/core/skills/design/README.md) |
| `reasoning` | Think harder on a hard choice | `/rosetta:reasoning` | [README](instructions/r3/core/skills/reasoning/README.md) |
| `questioning` | Ask before guessing | `/rosetta:questioning` | [README](instructions/r3/core/skills/questioning/README.md) |
| `tech-specs` | What the result must satisfy | `/rosetta:tech-specs` | [README](instructions/r3/core/skills/tech-specs/README.md) |
| `planning` | A plan the agent can follow | `/rosetta:planning` | [README](instructions/r3/core/skills/planning/README.md) |
| `hitl` | You stay in control | `/rosetta:hitl` | [README](instructions/r3/core/skills/hitl/README.md) |
| `orchestration` | Who does the work | `/rosetta:orchestration` | [README](instructions/r3/core/skills/orchestration/README.md) |
| `coding` | Write the change, only the change | `/rosetta:coding` | [README](instructions/r3/core/skills/coding/README.md) |
| `debugging` | Root cause before fix | `/rosetta:debugging` | [README](instructions/r3/core/skills/debugging/README.md) |
| `testing` | Tests you can trust | `/rosetta:testing` | [README](instructions/r3/core/skills/testing/README.md) |
| `security` | Review with evidence | `/rosetta:security` | [README](instructions/r3/core/skills/security/README.md) |

## Understand and decide

### `discovery`: what is already there

**What it is.** Finds out what exists before anything changes: affected areas, current behavior, earlier attempts, dependencies.

**Takes part in:** the discovery steps of `coding-flow` (phase 1), `init-workspace-flow` (phase 3) and `requirements-authoring-flow` (phase 1); `coding-light-flow` does it inside its single design pass. These steps do the job as their own instructions and do not load the skill by name.

**You get** facts with their sources, what is still unknown, and whether that is enough to go on. It decides nothing.

**Example.** What discovery reported about a small sample HTTP service before any change:

> `app.py` has one file and one handler. `do_GET` returns `200 ok`. The server listens on port 8080 and uses `HTTPServer`, which runs one request at a time. There are no tests, no dependencies, no git repository and no project docs.

### `design`: what to build

**What it is.** Chooses the approach: the alternatives, the tradeoffs, one committed decision and the reason. For risky areas it brings in a playbook (payments, multi-tenancy, migration cutover, and others).

**Takes part in:** the design step of `coding-flow` (phase 2) and of `coding-light-flow` (phase 1, solution_design). These steps do the job as their own instructions and do not load the skill by name.

**You get** a decision, and what was rejected and why.

*Real run, `coding-flow` (A is a fixed-window counter, C a sliding-window log, D a proxy or Redis):*

> I recommend an in-process token bucket per client IP, with the standard library only [...]. I rejected A because of the 2x boundary burst. I rejected C because its extra accuracy costs memory for no clear gain. I rejected D because it is out of scope for a toy service. I'd revisit D if you run several instances.

### `reasoning`: think harder on a hard choice

**What it is.** Works a hard choice through in eight steps and ends with an answer, a confidence number and caveats. If the confidence is below 0.8 it goes around again. It is not for simple, low-risk work.

**Takes part in:** required in `coding-flow` (phases 2 and 4), `coding-light-flow` (phase 1), `code-analysis-flow` (phase 2) and `research-flow` (phase 2); a building block in `adhoc-flow`; recommended in the code review steps of both coding flows and in `help-flow`.

**You get** a reasoned answer that says how sure it is and what would change it.

*Real run, `coding-flow` (the skill was loaded):*

> Confidence in the design is 0.8. It would drop if Q2 or Q4 show a proxy or multi-instance setup.

### `questioning`: ask before guessing

**What it is.** Asks a few targeted questions when an unknown blocks safe progress. Scope comes first, each question has a recommended answer and an alternative, and the agent stops while a critical blocker remains.

**Takes part in:** required in `code-analysis-flow` (phase 3) and `init-workspace-flow` (phase 8); recommended in `coding-flow` (phases 2 and 4), `coding-light-flow` (phase 1), `api-aqa-flow`, `testgen-flow` and `ui-aqa-flow`.

**You get** questions you can answer in one line each.

*Real run, `coding-flow` (the skill was loaded):*

> Reply with the number and your choice. "Defaults ok" accepts all my recommendations.
>
> 4. **Deployment.** Does one process run the service?
>    - Recommended: yes, so in-memory state is enough.
>    - If you run several instances, each one limits on its own, and the real limit is the number of instances times the setting.

## Specify and plan

### `tech-specs`: what the result must satisfy

**What it is.** Turns the decision into a spec you can test: contracts, interfaces, data model. The spec is sized to the task: a message of up to 100 lines for a small task, 100-200 for medium, 200-500 for large.

**Takes part in:** the plan step of `coding-flow` (phase 4), `coding-light-flow` (phase 1), and `adhoc-flow` as one of the building blocks it composes into a plan.

**You get** a target state where every line can be checked.

*Real run, `coding-flow` (specs shown at the first gate):*

> If no token is available, the server returns `429` with `Retry-After: <whole seconds, minimum 1>`, `Content-Length` and a short text body. The request does not reach the normal handler.

### `planning`: a plan the agent can follow

**What it is.** Builds a plan for the work: intent, acceptance criteria, a final checklist, the order of dependencies, and approval gates. It says what to do, not how, and points to the specs instead of copying them. For a small or trivial request the skill does nothing.

**Takes part in:** the plan step of `coding-flow` (phase 4), `coding-light-flow` (phase 1), and `adhoc-flow` as one of its building blocks. In `coding-light-flow` the plan is one of three files you review at the gate: architecture notes, specs, plan.

**You get** a plan you can read in a few minutes before any code exists.

*Real run, `coding-flow` (plan shown at the first gate):*

> 1. **Implementation** (`engineer` subagent, `coding` skill). Add a `RateLimiter` class to `app.py` [...]
> 2. **Code review** (`reviewer` subagent) [...]
> 4. **Tests** (`engineer` subagent, `testing` skill, stdlib `unittest`, with a fake clock so there are no sleeps).

## Control and delegate

### `hitl`: you stay in control

**What it is.** Human in the loop: it is how approval works. It is loaded at session start. For a small task there is one gate after the specs, a medium task adds phase gates, a large one adds major decisions.

**Takes part in:** every session, and it is named in 14 workflows. The gates: `coding-flow` after design (phase 3), after the plan (phase 6) and after implementation (phase 10); `coding-light-flow` once, after the design (phase 3).

**You get** a stop before anything is built. An approval is an exact sentence, for example "Yes, I reviewed the design" or "Approve, the plan and specs were reviewed". "ok" and questions are never approval. Say exactly `fully autonomous` or `No HITL` to skip the gates; the safety checks (sensitive data, dangerous actions, risk assessment) stay on.

*Real run, `coding-flow` (the first answer approved only the design):*

> Your reply counts as approval of the design only. It does not cover the plan and specs, so I'm holding the gate. [...]
> To start Phase 7, type one of these exact sentences:
> - "Yes, I reviewed the plan."
> - "Approve, the plan and specs were reviewed."
> [...] I will wait for the sentence before I change any code.

### `orchestration`: who does the work

**What it is.** Sizes the task and decides who works on it. Small, under 200 lines in one area: the main agent, with subagents only for review. Medium, under 2000 lines and up to 3 areas: subagents where the context is separate. Large: the agent delegates and manages the team, briefing each subagent.

**Takes part in:** 12 workflows: `adhoc-flow`, `api-aqa-flow`, `code-analysis-flow`, `coding-agents-prompting-flow`, `coding-flow`, `coding-light-flow`, `external-lib-flow`, `modernization-flow`, `research-flow`, `security-flow` (medium and above), `testgen-flow`, `ui-aqa-flow`. `coding-light-flow` skips it for a small task.

**You get** the right amount of help for the size of the work.

*Real run, `coding-light-flow` on a small task (an `engineer` subagent wrote the code, a `reviewer` checked it, a test engineer wrote the tests):*

> A separate reviewer read the code and found no correctness bugs. It could not execute anything, so the review was static only.

## Build and verify

### `coding`: write the change, only the change

**What it is.** Writes the change: features, fixes, refactors, including pipelines and infrastructure code. It does only what was requested, with no extra features or side refactors, and keeps the change small. The bar: all tests pass and the code compiles, with no warnings or errors, unless you ask to skip.

**Takes part in:** `coding-flow` (phases 7, 8, 11, 12: implementation, code review, tests, test review) and `coding-light-flow` (phases 4 to 7) require it; `api-aqa-flow`, `ui-aqa-flow` and `testgen-flow` recommend it.

**You get** a change that stays inside the request.

*Real run, `coding-light-flow` (the skill was loaded in this run):*

> The file grew from 10 to 78 lines, against my estimate of 25-40 lines added. Most of the extra is `load_config`, the 429 branch and docstrings. I left it as is. Do you want it trimmed?

### `debugging`: root cause before fix

**What it is.** Investigates an error, a failing test or unexpected behavior. For each issue it gives the root cause with evidence, a specific fix, how to test it and how to prevent it. A fix that only hides the symptom counts as a failure.

**Takes part in:** recommended across `coding-flow` (phases 7, 8, 9, 11, 12, 13) and `coding-light-flow` (phases 4 to 8), and in the test correction steps of `api-aqa-flow` (phase 7) and `ui-aqa-flow` (phase 8).

**You get** a fix you can trace back to its cause.

*Real run, a bug fix in `coding-light-flow` (the workflow found the cause itself; the debugging skill was not loaded in that run):*

> `add_tax` in `pricing.py` returns only the tax amount, not price plus tax, so checkout totals come out far too low. The fix is one line. [...]
> **Rejected:** change `cart.py` to compute `subtotal + add_tax(...)`. This leaves a misleadingly named `add_tax` that returns only the tax, and any other caller would stay wrong.

### `testing`: tests you can trust

**What it is.** Writes tests that are isolated and repeatable, with at least 80% coverage, all passing. Only external calls (HTTP, API, SQL, message queues) are mocked, and each test has a one-second timeout so an accidental real call shows up. Complex scenarios get sequence diagrams.

**Takes part in:** `coding-flow` (phases 11 and 12: tests, test review) and `coding-light-flow` (phases 6 and 7) require it; the other steps of both flows, `api-aqa-flow` (phase 5) and `ui-aqa-flow` (phases 4 to 6) recommend it.

**You get** tests that fail when the code is wrong and nothing else.

*Real run, `coding-light-flow` (the skill was loaded in this run):*

> `test_app.py`: 11 `unittest` tests: limit and window boundaries; `Retry-After` value; IP isolation; expired-entry cleanup; a thread-safety check; config parsing; an in-process HTTP test over real sockets [...]
> I ran `python3 -B -m unittest -v test_app` and got 11 tests OK in 1.02 s. [...]
> **Not measured:** test coverage percentage. The stdlib has no tool for it, so the 80% target is unchecked.

## Review for security

### `security`: review with evidence

**What it is.** Runs an authorized security review of software, infrastructure or an interface, and prepares inputs for fixing what it finds. It treats everything it inspects as untrusted data and works only inside the authorized scope. It is the core skill that belongs to one workflow.

**Takes part in:** `security-flow`, all eight steps: readiness, authorize, deterministic gates, model and select, inspect and test, normalize and triage, independent review, report and package. For active testing the flow also uses `dangerous-actions` and `risk-assessment`.

**You get** findings with the evidence preserved, and inputs for remediation tasks.

*Real run, `security-flow` (the run stopped at the first step because the test session did not let the helper run commands):*

> I am not running the gate myself. The workflow requires a subagent, and the gate has to pass before any model reads the file. [...] Even with Bash allowed, the review stops if the environment cannot be shown to be dev or QA. An above-QA or unclear environment is a stop you cannot override.

## A small task needs two of them

For a small, clear task the useful pair is `hitl` plus `tech-specs`: a short spec as a message, your explicit approval, then code. `/rosetta:coding-light-flow` does exactly this with one gate.

## Facts, then decision, then spec

`discovery`, `design` and `tech-specs` are separate steps on purpose. Facts first (what exists), then the decision (what to build and what was rejected), then the spec (what the result must satisfy). A spec written before the facts is a guess.

## Next

See which workflow fits other kinds of work, with a diagram of the steps and the skills each one names: [Workflow cheat sheet →](WORKFLOWS.md).

## Sources
`instructions/r3/core/skills/<name>/SKILL.md` for the twelve skills; `instructions/r3/core/workflows/<flow>.md` and their phase files for where each skill takes part (searched for each skill name on 2026-12-08). Real runs on 2026-12-08: `rosetta@rosetta` 3.1.34, Sonnet 5.5, `claude -p`, a nine-line sample HTTP service and two small pricing programs.
