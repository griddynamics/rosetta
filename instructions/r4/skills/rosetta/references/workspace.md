# Project readiness playbook

Apply the [harness guide](harness.md) now, before setup advice. The entry skill's helper returns both texts together. Do not run it twice. Keep discovery local and read-only. Reuse relevant instructions and inspect only enough to confirm the project's actual practices. A marker is a clue. A remote cannot establish tracker use. No visible marker means unknown unless verified.

## Assess all six, recommend selectively

| Capability | Decision to explain |
|---|---|
| Git | Can the user undo an experiment? Offer local Git only outside a worktree. No automatic commits. |
| Spec | Would a short record of agreed behavior prevent drift next session? A README example may suffice. |
| Plan | What should work first? Show the smallest useful sequence. Keep it in chat unless a handoff needs a file. |
| Verification harness | Name the repeatable test and real output check. Which failure would one alone miss? |
| Debug controls | Which seed, clock, fixture or capture lets the agent reproduce a problem without asking the user to replay it? |
| Issue tracking | How will unfinished work survive? For a prototype defer tickets until handoffs matter. Reuse an existing tracker where appropriate. |

## Respond

For an open new app use about 120 words. Name depth, staffing and one observable result. Give a short evidence line from actual observations, including preference lookup status. Use six compact rows or bullets with a decision and practical reason each. Include deferred items. Combine related rows if helpful. Omit suppressed prompts. No software shopping list. Do not imply proposed checks already passed.

Example only, assuming an empty directory and a successful lookup:

> **Standard · solo.** Watch a full day of gathering, fire visits, sleep and waking.
>
> Checked an empty folder outside Git. No saved setup choices.
>
> - Git — initialize locally so you can roll back experiments.
> - Spec — keep the daily rules in the README for next time.
> - Plan — simulate a day first, then draw it.
> - Harness — test a day and inspect the screen. A passing simulation can still show a blank village.
> - Debug — jump to nighttime to reproduce sleep bugs.
> - Tracking — defer tickets until someone else needs to pick up work.
>
> Recommended, lean (game and checks only), or customize?

Wait for the answer. Preserve essential checks on every route. The choice covers only the described, authorized reversible steps. Never silently add commits, paid services or notifications. For immediate execution or settled choices, skip the menu. For existing projects show only actionable gaps. For help alone give one usable example and stop.

## After the choice

Reuse the decision for the project in this session. Keep progress in the conversation unless a persistent record is needed. If asked to remember, use [preferences](preferences.md). Existing projects may use `docs/CONTEXT.md`, `docs/ARCHITECTURE.md`, `agents/IMPLEMENTATION.md` and `agents/MEMORY.md`. Consult relevant sections only. Verify stale facts. Keep a requested code map under 200 lines.

For ongoing work, group follow-ups by user outcome. Distinguish defects from new scope. Preserve existing ticket IDs, dependencies and acceptance checks. Preview proposed changes before any authorized tracker write. Prefer a local list when external access adds no value. Do not send project details as feedback.

For explicitly requested setup, preserve existing work, isolate dependencies and apply [guardrails](guardrails.md) before connections. Verify the route from startup to observable result. A new tracker needs explicit authorization for the service and operation. Never publish project details as part of diagnosis.
