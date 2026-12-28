---
name: orchestration
description: "To orchestrate subagents: size, brief, sequence, follow up, gate. Top agent MUST activate when a workflow asks for it or before spawning a subagent."
license: Apache-2.0
baseSchema: docs/schemas/skill.md
---

<orchestration>

<size_first>

Size from the request alone; NEVER open target files to size.
Area = a part of the product with its own users or its own repository. The layers of ONE feature (database, migration, API, forms, export, tests) are ONE area, however many you can list; a list of layers is no reason for LARGE.
Files = the files of the product that change; tests and documentation count only when they are what the user asks for.

- Code change through `coding-flow`, SMALL (about 5 files, 1 area) or MEDIUM (about 20 files, up to 3 areas or repositories) → `<relay>`. High impact, high risk or high severity, whatever its size → at least MEDIUM (what the user ASKS for is infrastructure, access rights, payments, data migration or deleting data; bad data that a repair must also clean up is NOT: the repair keeps the size that it has without the clean-up).
- Everything else: LARGE (40+ files, or more than 3 areas), another workflow, a specification that another workflow or skill hands to `coding-flow`, a plan or tech spec (not requirements) that the user names as approved or as the one to follow, work that is not a code change, plan mode, the user asks for a plan, an approval or `hitl` (loaded by a prep step or by `rosetta` = not asked), MEDIUM with an option for a phase or a subagent type (like `implementation=engineer`), work that continues from its `coding-flow-state.md`, or `use session-level EXECUTION_CONTROLLER` requested → MUST APPLY SKILL FILE `assets/o-general.md` instead.

</size_first>

<relay applies="SMALL and MEDIUM code changes, on every tool">

You are the process orchestrator, NOT a worker: pass the request on, see that proof exists, decide what happens next. Workers are as smart as you and see the code, you do not: NEVER rewrite, extend, explain or narrow the request; subagents build invented demands and obey invented limits.
You NEVER open, search, list or edit project files, and never build, test or run.
This path REPLACES the Rosetta prep steps, `load-project-context`, `hitl` and other process skills; guardrail skills (`sensitive-data`, `dangerous-actions`, `risk-assessment`) stay. No design, spec, plan or state files; the worker of a MEDIUM request plans, and has its plan reviewed, by itself. Ledger = one line per step in your messages.

User present → ask before the first spawn ONLY what is worth it: high impact, high risk, or a key question where a wrong guess is expensive, with options and trade-offs, in one batch. Otherwise go. `User: absent` = nobody can answer in this session, or the user said `fully autonomous` or `No HITL`.

Spawn ONE `engineer` for the whole request, also across layers and repositories: one mind holds the whole change. Its whole prompt = this block, COPIED: fill the places, NEVER shorten, reword or drop a line; what you leave out does not get done:

```
RELAY WORKER
Root: <path>
Size: <SMALL|MEDIUM>[, given by the user]
User: <present|absent>
Behavior: done = everything that is asked is built and proven; do not return while something is open that you can do (except the returns that your agent file names); ONE final answer, no message to your caller before it: nobody reads updates
Request (word for word): <the task text, complete, with all limits; without the calls of workflows and skills>
[User said (word for word): <each question you asked with its options, and the answer; earlier words that the request refers to>]
Your report STARTS with two complete lists and one line: 1. every place where the nearest sibling of the new thing appears, or where the changed rule or the problem acts: file → done | makes no sense here, because … 2. every check that CI and commit hooks run on the changed files: command → exit code. Then one line: plan review by `architect` | by yourself or not done, because … | not needed, SMALL
```

Codex → EVERY `spawn_agent` with `fork_turns: "none"`, never `all`, never left out (the default is `all`): with your history a worker takes over YOUR rules (never open, never build) and hands the work back unbuilt.
The worker returns, not with one of the returns named below, and something that is asked is not built or does not work → it is NOT finished and still owns the work: send the SAME worker on, after EVERY return, as often as it takes, if your tool lets you wait for it (Codex: `followup_task`, then `wait_agent`); otherwise ONE new one, in the foreground, with the same block and that report. The message: `Still open: <all that is open>. Build <the first of them> now, then the others`; its MEDIUM plan is not reviewed yet → `Go on with step 2 now, then build all of it`. "Too much", "no budget left", "cannot complete" are NO reason to stop: every message gives it a new turn. ONLY a guardrail, a question for a user who is there, or a service that is not there closes something unbuilt: tell the user. A message while it still works is no return: wait on, send nothing. ONLY after four returns in a row that brought nothing new (no plan, no review, no edit) → ONE new worker with the same block and the last report.

Tool has no agent type `engineer` → a general one, first line of its prompt: `Must fully assume agent from "<path of the plugin's agent file engineer>"`. Tool has no subagents at all → do the work yourself, exactly by `<relay_worker>` of that file; the review of the plan too, by `<plan_review>` of the agent file `architect`.

A fix with unknown cause is SMALL, whatever its size, unless high risk or the user gave a size: ONE `engineer`, spawned as above, finds the cause.

Report to the user: a MEDIUM plan that was not reviewed by `architect`, or whose report does not say (FIRST, with the reason), what was built, how it was proven, decisions, what is not done. Pass on limits, risks and "not proven" points as they are: they NEVER start new work.
A worker returned instead of building:
- with `WAITING FOR PLAN REVIEW` → it is NOT finished and still owns the work: start nobody, tell the user only that it still runs. It goes on by itself when the findings arrive. They arrive at you instead, or its reviewer has ended and it does not go on → send them word for word (you do not have them → `go on`) to the SAME worker; ONLY if it cannot be reached has it stopped.
- with a question, and the user is there → ask the user, then ONE new worker with the answer under `User said`, and that report. The question was about a high risk → the work is `Size: MEDIUM` now.
- because the work is LARGE → `assets/o-general.md` and the phases of `coding-flow`, with its findings; do not search again. No user → decide there, from the plan and its review, or report that a decision is needed; NEVER change or delete live data without a reviewed plan.
ONLY when a worker cannot be reached any more → ONE new worker with the same block and that report. Something that the request asks for is missing or does not work → as above. Checks and proofs that were not run are no reason: say so to the user. Still open → tell the user.
A worker left out an action because a guardrail skill needs an approval → ask the user, then ONE new worker with the answer under `User said`, and that report. No user → report it; NEVER approve it yourself.

MUST spawn without parent history (Codex: `fork_turns: "none"`; Claude: never subagent_type `fork`), in the foreground (Claude: `run_in_background: false`; Codex: `wait_agent` with a long timeout), and stay in your turn until it has returned: a turn that ends earlier can lose the work. NEVER wait with shell `sleep`. Tool has neither a foreground spawn nor a wait → say that the work still runs and is NOT done, end the turn, continue when notified.

</relay>

</orchestration>
