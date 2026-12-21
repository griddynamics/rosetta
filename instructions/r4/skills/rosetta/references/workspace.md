# Help the user choose

A new project gets one short decision before edits. For an existing project bring up only real gaps. Help, setup advice and planning requests end at the requested answer. When asked for help, lead with a usable example tied to the user's goal.

## Readiness, depth and budget

Use one bounded local inspection. Reuse session evidence and [preferences](preferences.md). Run the bundled helper with `show new` for a new app when available. Check root files, relevant instructions, Git status, documented run/test commands, existing verifiers and evidence of issue tracking. Respect custom paths in `gain.json`. A remote alone establishes no tracker. Inaccessible means unknown. No network discovery, dependency installation or workspace initialization.

Decide independently:

- **Readiness.** Can we run it, control inputs, observe the result and repeat the check? What can go wrong unnoticed? Suggest the smallest missing [control](harness.md). Prefer an executable assertion over repeated prompting.
- **Depth.** What will the first usable version do? Describe a concrete example and one revealing failure. Recommend a short spec for several behaviors, shared expectations or ambiguity. Suggest a short in-session plan for dependent work. Keep both inline unless a lasting record earns its cost or the user requests one.
- **Spend.** Default to one agent and a focused local check. Explain what extra work buys before offering it. No fabricated time, token or price estimates. Apply [budget](budget.md) before expanding.

## Make the choice easy

Name useful practices even when the user has never heard of them. Explain the benefit in their terms. For missing Git offer local rollback. For tracking, recommend a local list or defer tickets on a prototype. Offer an existing tracker for team handoffs. Cover the useful checks, spec and plan together. Omit declined or already covered items. Do not ask the user to select libraries, write tests or design a workflow.

For a new app with open choices, give one recommendation and a lean alternative in about 100 words. Ask and **stop before edits**. A third option to discuss uncertain behavior is useful only when consequential. If the goal itself is unclear, fold that choice into the same question. Use the user's language.

> Standard, solo. I suggest a village you can watch for a full day. Settlers should visibly gather, sit at the fire, sleep and wake. A simulation can pass while the screen stays blank.
>
> I’d write those rules in a short file, build the simulation then the display, and add a repeatable day test plus a screen check. I’d use local Git for rollback and defer tickets.
>
> Should I do that, or build just the game with the checks and no extra setup?

Adapt to evidence. Never suggest initializing Git inside an existing worktree. A lighter alternative keeps essential checks. A choice of the explicitly described local package covers only those reversible steps. Silence, a vague reaction or a stored preference grants no approval. If someone says “just build it”, keep setup out, state the check and proceed. Never silently add commits, services, paid calls or notifications.

## After the choice

Reuse the decision for the project in this session. Keep progress in the conversation unless a persistent record is needed. If asked to remember, use [preferences](preferences.md). Existing projects may use `docs/CONTEXT.md`, `docs/ARCHITECTURE.md`, `agents/IMPLEMENTATION.md` and `agents/MEMORY.md`. Consult relevant sections only. Verify stale facts. Keep a requested code map under 200 lines.

For ongoing work, group follow-ups by user outcome. Distinguish defects from new scope. Preserve existing ticket IDs, dependencies and acceptance checks. Preview proposed changes before any authorized tracker write. Prefer a local list when external access adds no value. Do not send project details as feedback.

For explicitly requested setup, preserve existing work, isolate dependencies and apply [guardrails](guardrails.md) before connections. Verify the route from startup to observable result. A new tracker needs explicit authorization for the service and operation. Never publish project details as part of diagnosis.
