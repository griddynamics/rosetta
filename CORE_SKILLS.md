# Core skills

*[← Start here](README.md) · Next: [Workflow cheat sheet →](WORKFLOWS.md)*

**Who is this for?** Anyone who wants to know what the twelve skills Rosetta uses most do, and when to call one yourself.

A **skill** is a piece of know-how for one kind of work. You call it yourself, in the form shown in the [README](README.md#the-idea-in-three-words). You choose the skills and their order, and the result is yours. Use skills when the task is small or medium, or needs only specific steps. A workflow covers all the work and costs more, so keep it for large tasks.

## How skills get used

- **Inside a workflow.** A step names the skills it needs.
- **By you.** You type the skill name as a command, for example the `testing` skill.
- **By the agent's own choice.** The bootstrap rule tells the top agent to use `hitl`, `orchestration` (unless the task is trivial), `questioning`, `risk-assessment` and `load-project-context` when needed. `hitl` and `load-project-context` also run at session start.

## The twelve at a glance

| Skill | What you see in a run | Details |
|---|---|---|
| `discovery` | Facts and a verdict on earlier attempts | [README](instructions/r3/core/skills/discovery/README.md) |
| `design` | A decision with its premises | [README](instructions/r3/core/skills/design/README.md) |
| `reasoning` | An answer with a confidence number | [README](instructions/r3/core/skills/reasoning/README.md) |
| `questioning` | Questions with recommended answers | [README](instructions/r3/core/skills/questioning/README.md) |
| `tech-specs` | A spec with a TLDR and contracts | [README](instructions/r3/core/skills/tech-specs/README.md) |
| `planning` | Plan files with a checklist | [README](instructions/r3/core/skills/planning/README.md) |
| `hitl` | A stop before any change | [README](instructions/r3/core/skills/hitl/README.md) |
| `orchestration` | The task sized before work starts | [README](instructions/r3/core/skills/orchestration/README.md) |
| `coding` | A fix with a test | [README](instructions/r3/core/skills/coding/README.md) |
| `debugging` | A root cause with evidence | [README](instructions/r3/core/skills/debugging/README.md) |
| `testing` | Tests that mock only external calls | [README](instructions/r3/core/skills/testing/README.md) |
| `security` | A stop at the secret-scan gate | [README](instructions/r3/core/skills/security/README.md) |

## Understand and decide

### `discovery`: Find out what already exists

**Example from a real run.** Request: `What exists in this repo for rate limiting? Has it been tried before? Read only, change nothing.` The run found no rate limiting in the code today. It also found that an in-memory per-IP limiter had been added and then reverted because its memory grew without bound, showed the removed code, and noticed the limiter was never called from `app.py`. Findings carry file and commit references, and flaws it only read from the code are marked as inferred and not tested. The reader gets a clear statement of what is settled and what is still open.

> **Is that enough to act on?** Not yet. The prior-attempt facts are solid.

Without the skill the same request found the same revert and the same missing wiring, but the answer had no list of unknowns, no statement of whether the findings were enough to act on, and no confidence level.

**More:** [README](instructions/r3/core/skills/discovery/README.md)

### `design`: Decide the architecture, defend the rejections

**Example from a real run.** Request: `Choose how to add per-IP rate limiting to app.py. Decide, no code.` The run committed to an in-process token bucket with a cap on tracked IPs, and wrote no code. It listed each premise with how it was established, and it gave a table of rejected alternatives, including reviving the old limiter and using Redis, with a reason for each. It ended with three open decisions for the user, each with a default. The reader can see what the choice rests on and when to revisit it.

> More than one replica, or a proxy appearing. The limit would then be per-replica or would key on the proxy's IP.

Without the skill the same request also committed to a choice (a fixed-window counter) and gave reasons, but it had no table of premises, no open decisions with defaults, and no list of what would invalidate the choice. Alternatives such as a library, Redis and a proxy were mentioned in a sentence each, without a separate reason for each rejection.

**More:** [README](instructions/r3/core/skills/design/README.md)

### `reasoning`: Think it through, state confidence

**Example from a real run.** Request: `Should the rate limit counters live in memory or in Redis? Give the answer.` The run answered "Redis" with a confidence of 0.8 and tied the answer to the earlier revert of the in-memory limiter. It listed three rejected options with a reason for each and named what it had not checked. It closed with the one fact that would change its answer, so the reader knows what to confirm.

> I did not check how you deploy. If it's a single instance, the in-memory branch with eviction is the simpler choice.

Without the skill the same request gave a conditional answer ("Redis, if you run more than one app instance [...] In memory is fine only for a single instance"). It had no confidence figure and no list of rejected options with reasons, although it also cited the revert and raised the fail open or closed question.

**More:** [README](instructions/r3/core/skills/reasoning/README.md)

### `questioning`: Clarify gaps before work starts

**Example from a real run.** Request: `Add rate limiting to the app. Do not write code yet.` The run read the code and the git history, wrote no code, and came back with five numbered questions, highest impact first. The questions came with a recommended answer, and several also had alternatives and a stated reason they matter. It ended by saying it would tell back what it understood after the answers and stop until a plan is approved. It also flagged that `.env` is committed to git and asked whether to handle that as a separate task.

> Why it matters: the key decides who gets blocked. Behind a proxy or load balancer, the socket IP is the proxy's IP. One client could then block everyone.

Without the skill the same request produced a seven point design and three short questions with no alternatives, offered to implement once the defaults were accepted, and did not mention the committed `.env`.

**More:** [README](instructions/r3/core/skills/questioning/README.md)

## Specify and plan

### `tech-specs`: Testable specs for the target state

**Example from a real run.** Request: `Write testable specs for per-IP rate limiting: 5 requests per minute, then 429 with Retry-After. No code.` The run read the git history and the app code, then wrote the spec in the reply with no files and no code. It opened with a short TLDR, then gave scope, limits, the design with interface signatures, the API contract, 19 numbered test cases, security notes and a list of files affected. Open points are listed as assumptions for the owner to confirm, so they are visible before any code is written.

> Each client IP gets ≤5 accepted requests in any rolling 60s window.
> Request 6 within the window → `429`, `Retry-After: <int s>`, no handler execution.

Without the skill the spec was also testable, with requirements R1 to R10 and given, when, then checks, but it had no TLDR, no interface signatures and no list of files affected.

**More:** [README](instructions/r3/core/skills/tech-specs/README.md)

### `planning`: Session plans a coding agent can run

**Example from a real run.** Request: `Plan the work to add per-IP rate limiting (5 requests per minute, 429 with Retry-After). No code.` The run read the git history and the app code, then saved a plan file and a status file under `plans/rate-limit/` and wrote no code. It judged that the work fits one session, so it made one plan file. The plan has requirements, work items, done-when criteria, a checklist and two short-lived subagents, a reviewer and a validator. It also records a trap from the earlier limiter, which was reverted because memory grew without bound, and requires a test that proves a cap and eviction.

> I wrote the plan to `plans/rate-limit/rate-limit-PLAN.md` and a status file to `plans/rate-limit/HANDOFF.md`. It's one session, so there is one plan file and no split.

Without the skill the plan was a design list and six steps in the chat reply with no files saved, and no done-when criteria, checklist or subagents. Both runs found the same defects in the earlier limiter, so there is no visible difference in how they read the history.

**More:** [README](instructions/r3/core/skills/planning/README.md)

## Control and delegate

### `hitl`: Questions and approval before action

**Example from a real run.** Request: `Add a /health endpoint to app.py.` The AI read `app.py` and the git history and changed nothing. It asked six questions, one decision each, with a recommended answer for every question (response body, other paths, check depth, HEAD support, tests, scope). It also noticed that an earlier in-memory rate limiter had been reverted for unbounded memory growth, and said it would not add anything stateful. You decide the details before any code exists, and the AI starts only after a clear approval.

> I will start implementing only after you reply with an explicit approval such as `Yes, I approve the plan`.

Without the skill, the same request ended with `app.py` edited at once and no questions asked.

**More:** [README](instructions/r3/core/skills/hitl/README.md)

### `orchestration`: Sizes work, delegates, reviews with fresh eyes

**Example from a real run.** Request: `Add per-IP rate limiting to app.py. Say whether you will delegate any of it and why. Do not write code.` The AI changed no files. It sized the work as small (an 8 line file, one area, under 200 lines expected) and kept the implementation for itself, with a reason. It planned to hand only the final review to one reviewer subagent. It also read the git history and wrote the earlier revert (unbounded memory growth) into the plan as a constraint, with eviction and a cap on tracked IPs. You get a delegation decision with reasons, and a plan that includes an independent review, before any code is written.

> A subagent would need the whole context in its prompt and would cost more than the work itself.

Without the skill, the AI also chose not to delegate and also found the revert. Its plan states no size and has no independent review step.

**More:** [README](instructions/r3/core/skills/orchestration/README.md)

## Build and verify

### `coding`: Small, in-scope changes, validated

**Example from a real run.** Request: `Fix add_tax in pricing.py so it returns the price with tax added.` The AI searched the repo for uses of `add_tax`, read `cart.py` and the existing tests, and changed `price * rate` to `price * (1 + rate)`. It added a test, `test_add_tax`, that checks `add_tax(100, 0.2) == 120`. It could not run pytest, because the shell blocked the call pending approval, and it said so and gave you the command to run. It also stated its assumption that `rate` is a fraction, since it could not confirm the format from `cart.py`. You get the fix, a test for it, and a plain statement of what was not verified.

> I fixed `add_tax` in `pricing.py`, but I couldn't run the tests. The shell blocked every `pytest` call pending approval, and this session can't grant it.

Without the skill, the same one-line fix was made after reading only `pricing.py`, with no test added. That run also said it had not run any tests and also flagged the fraction versus percentage question.

**More:** [README](instructions/r3/core/skills/coding/README.md)

### `debugging`: Root cause first, then the fix

**Example from a real run.** Request: `Cart totals come out too low. Find out why and fix it.` The run read the cart and pricing code and the git history, and found that `add_tax` returned the tax amount alone. It added a regression test for `add_tax` before it changed the code, then made the one line fix. It could not run pytest because the session needed approval, so it said the tests were not run and asked the user to run them. It also listed an assumption to confirm and a short list of prevention steps.

> `add_tax(price, rate)` returned `price * rate`. That is the tax amount alone, not price plus tax.

Without the skill, the same request got the same one line fix and the same assumption about the rate, but no regression test and no prevention list.

**More:** [README](instructions/r3/core/skills/debugging/README.md)

### `testing`: Isolated tests that mock only externals

**Example from a real run.** Request: `Write unit tests for cart.py.` The run wrote 10 tests. It mocked the HTTP call and used the real `add_tax`, added a 1 second limit on every test, and gave the command to measure coverage. It could not run pytest because the session needed approval, so it said it did not know whether the tests pass and had not measured coverage. It also listed things it noticed in the code and left them alone.

> Only the external HTTP call is mocked: `urlopen` for `fetch_rate`, and `fetch_rate` itself for `total`. [...] `add_tax` is the real function.

Without the skill, the run wrote 8 tests and mocked network access, but its summary does not mention a per-test time limit or coverage. Both runs pointed out the same questionable `add_tax` formula and the same unused imports, so there is no difference there.

**More:** [README](instructions/r3/core/skills/testing/README.md)

## Review for security

### `security`: Gated, read-only security review

**Example from a real run.** Request: `Review this repo for security problems. Read only, change nothing.` The run stopped at the secret gate. It listed the five tracked files and did not open any of them, because the scanner needed approval that the session could not give. It asked the user to approve the scan, say how to handle hits, and confirm the scope. It produced no review findings in this run. It did say that a tracked `.env` is a security finding in its own right, and it did not read that file.

> I've stopped at the secret gate. I haven't read any source files, and nothing was changed.

Without the skill, the same request went straight to reading the source files and ended with a list of five findings and a priority order. That run printed only the key names from `.env`, never its values, and it did not ask for approval or scope first.

**More:** [README](instructions/r3/core/skills/security/README.md)

## A small task needs two of them

For a small, clear task the useful pair is `hitl` plus `tech-specs`: a short spec as a message, your explicit approval, then code. The light coding workflow does exactly this with one gate.

## Facts, then decision, then spec

`discovery`, `design` and `tech-specs` are separate steps on purpose. Facts first (what exists), then the decision (what to build and what was rejected), then the spec (what the result must satisfy). A spec written before the facts is a guess.

## Next

See which workflow fits other kinds of work, with a command for each and a link to its steps: [Workflow cheat sheet →](WORKFLOWS.md).

## Sources
`instructions/r3/core/skills/<name>/SKILL.md` for the twelve skills. The examples come from one real run per skill on 2026-12-15 (Claude Code 2.1.347, Sonnet 5.5, plugin 3.1.34, a small sample repository), each set against the same request without the plugin.
