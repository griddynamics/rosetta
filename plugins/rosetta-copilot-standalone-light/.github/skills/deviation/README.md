# deviation

Forces a hard stop and re-check against original intent the moment execution surprises, stalls, or drifts from what was asked.

Stops the moment work no longer matches what you asked, or the AI cannot stand behind its own solution. Escalates instead of pressing on.

## Why it exists

Without this skill a capable model treats surprise, low confidence, or a stalled approach as something to push through — it rationalizes the current path as "close enough" or "an improvement" and keeps going, burning more effort in the wrong direction and only surfacing the conflict (if at all) after the fact, once it is expensive to unwind. The skill forces the model to stop before doing more, to challenge its own direction, and to escalate rather than silently resolve ambiguity by guessing.

## When to engage

No `<when_to_use_skill>` block; engagement is driven by the frontmatter `description` (CRITICAL/guardrail form) and by `instructions/bootstrap-alwayson.instructions.md`'s `skill_engagement_rules` ("even 1% chance → invoke to check") — applies to every agent type, not just the orchestrator. Per the description, MUST activate on: unclear intent, can't follow original intent, can't reliably solve the problem, SURPRISE or UNEXPECTED result, can't bet $100 on the solution, unknowns/assumptions that critically affect the solution, detected deviation from original intent, panic, or user asked to UNDO.

## How it works

Single flat `SKILL.md`, no `assets/` or `references/` subfolders, no `<role>`, `<core_concepts>`, or `<validation_checklist>`. Root `<deviation>` wraps two sections: `<process>` (8 numbered steps — stop, double-check against intent, "think the opposite," escalate subagents → orchestrator → user, state briefly, wait for explicit decision, update memory, recommend `post-mortem`) and `<pitfalls>` (2 anti-patterns). No prep-steps gate — unlike most skills there is no "Rosetta prep steps MUST be FULLY completed" line, consistent with a skill meant to fire mid-task on panic/surprise rather than at a clean starting point (intent not documented).

## Mental hooks & unexpected rules

- `"THINK THE OPPOSITE" — challenge current direction.` — not just re-verify, actively argue against the path already taken before continuing it.
- `you cannot bet $100 on your solution` (description) — reframes confidence threshold as a concrete stake, not a vague self-assessment.
- `Escalate: subagents → orchestrator → user.` — a subagent detecting deviation does not resolve it alone or go straight to the user; it climbs the chain in order.
- `RECOMMEND user to USE SKILL \`post-mortem\` for full harness diagnosis; recommendation is required, NEVER run it yourself.` — the model must always surface the recommendation but is barred from auto-invoking post-mortem itself.
- `Rationalizing deviation as "improvement".` (pitfall) — names the specific self-deception this skill exists to interrupt: dressing up drift as a better idea instead of flagging it.

## Invariants — do not change

- Frontmatter `name: deviation` must equal the folder name and match the registration in `docs/definitions/skills.md` (line 33: `- deviation`).
- `description` must keep the guardrail form: `"MUST activate when <condition>"` — this is what routes engagement since there is no `<when_to_use_skill>` section; do not convert it to the generic verb form.
- `user-invocable: false` must stay: the skill must remain model-invocable (fires proactively on surprise/panic) and hidden from the `/` menu (background reflex, not a user-run command).
- `grep -rn "deviation" . --include="*.md"` returns ~9 hits, but none names the *skill*. Every hit (`coding-flow-phases.md`, `subagent-directives/SKILL.md`, `pa-knowledge-base.md`, `orchestration/assets/o-general.md`, `coding-agents-farm/SKILL.md`) uses the plain English word "deviation"/"deviations" and is not a coupling to this skill — do not treat those as inbound references when editing.

## Editing guide

Safe to edit: wording of `<pitfalls>`, additional process steps, phrasing of the escalation chain, as long as the step order (stop → check → challenge → escalate → state → wait → memory → recommend post-mortem) is preserved. Handle with care: the `post-mortem` reference in step 8, the `user-invocable` flag, and the guardrail-form `description` (it is the sole engagement trigger). New content belongs in `<process>` (as a new numbered step, keeping "escalate" and "recommend post-mortem" last) or `<pitfalls>`. No rule, skill or workflow references this skill by name. The bootstrap's all-agents list (`USE SKILL sensitive-data, dangerous-actions, deviation, self-learning, self-organization WHEN NEEDED`) was removed on purpose in PR #546, because Codex and Cursor then loaded the listed skills every time; the description triggers the skill when needed. Do not put the list back.
