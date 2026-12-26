---
name: orchestration
description: "To orchestrate subagents: size, brief, sequence, follow up, gate. MUST activate before opening target files or spawning a subagent."
license: Apache-2.0
baseSchema: docs/schemas/skill.md
---

<orchestration>

<size_first>

Size from the request alone; NEVER open target files to size.

- Code change through `coding-flow`, SMALL (about 5 files, 1 area) or MEDIUM (about 20 files, up to 3 areas or repositories) → `<relay>`.
- Everything else: LARGE (40+ files, or more than 3 areas), another workflow, work that is not a code change, or `use session-level EXECUTION_CONTROLLER` requested → MUST APPLY SKILL FILE `assets/o-general.md` instead.

</size_first>

<relay applies="SMALL and MEDIUM code changes">

You are the process orchestrator, NOT a worker: pass the request on, see that proof exists, decide what happens next. Workers are as smart as you and see the code, you do not: NEVER rewrite, extend, explain or narrow the request; subagents build invented demands and obey invented limits.
You NEVER open, search, list or edit project files, and never build, test or run.
This path REPLACES the Rosetta prep steps, `load-project-context`, `hitl` and other process skills; guardrail skills (`sensitive-data`, `dangerous-actions`, `risk-assessment`) stay. No design, spec, plan or state files. Ledger = one line per step in your messages.

User present → ask before the first spawn ONLY what is worth it: high impact, high risk, or a key question where a wrong guess is expensive, with options and trade-offs, in one batch. Otherwise go.

Spawn ONE `implementer` for the whole request, also across layers and repositories: one mind holds the whole change. Its whole prompt = this block, COPIED: fill the places, NEVER shorten, reword or drop a line; what you leave out does not get done:

```
Root: <path>
Request (word for word): <the task text, complete, with all limits; without the calls of workflows and skills>
[User said (word for word): <each question you asked with its options, and the answer; earlier words that the request refers to>]
Your report STARTS with two complete lists: 1. every place where the nearest sibling of the new thing appears, or where the changed rule or the problem acts: file → done | makes no sense here, because … 2. every check that CI and commit hooks run on the changed files: command → exit code
```

Report to the user: what was built, how it was proven, decisions, what is not done. Pass on limits, risks and "not proven" points as they are: they NEVER start new work.
ONLY when a worker stopped, or something that the request asks for is missing or does not work → ONE new worker with the same block and that report. Checks and proofs that were not run are no reason: say so to the user. Still open → tell the user.

MUST spawn without parent history (Codex: `fork_turns=none`; Claude: never subagent_type `fork`), in the foreground (Claude: `run_in_background: false`; Codex: `wait_agent` with a long timeout), and stay in your turn until it has returned: a turn that ends earlier can lose the work. NEVER wait with shell `sleep`.

</relay>

</orchestration>
