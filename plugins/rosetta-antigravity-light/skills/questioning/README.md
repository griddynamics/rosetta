# questioning
Loop-until-clear clarification gate: batches a few high-impact questions, each with a priority, a "why it matters," and an enterprise safe default, instead of guessing or asking everything at once.

A few high-impact questions before work starts, each one decision, with why it matters and a recommended answer. Anything researchable it answers itself.

## Why it exists
Failure mode fixed: users rarely state scope, security, UX, and technical decisions correctly in one shot, and a model left to its own judgment either silently assumes and proceeds, or dumps an unbounded list of questions instead of a few independent ones, or asks once and stops instead of looping as answers reshape the picture, or asks without a recommended default so the user has nothing to approve/reject quickly, or loses track of which questions are still open. `questioning` forces a bounded, prioritized, default-carrying loop with an explicit halt condition instead.

## When to engage
Trigger (`<when_to_use_skill>`): critical/high unknowns affecting scope, security, UX, or technical delivery block safe planning continuation. Actor: orchestrator/top-agent only — `rules/bootstrap-alwayson.md`: "Subagents: MUST USE SKILL `subagent-directives`; never `hitl`, `questioning` — subagents cannot see the user." No stated file prerequisite beyond the impact threshold itself (skip low/nitpicking). Relation to `hitl`: `hitl`'s own `<process>` "Questioning:" block is a denser, session-wide superset of this skill's `<rules>` — same priority order, same "one decision per question," same todo-task tracking, same STOP-on-unresolved-critical-blockers gate, plus the same relentless interview loop and design-tree walk.

## How it works
Single flat `SKILL.md`, no `assets/`/`references/` subfolders. `<role>` casts the executor as "a clarification specialist for execution blockers." `<when_to_use_skill>` states trigger + output shape. `<rules>` (14 bullets) is the entire mechanism: filter to critical/high/major impact, prioritize scope > security/privacy > UX > technical, ask few independent questions per round, loop until clear, one decision per question, attach why-it-matters + safe default, track open questions as todo tasks, STOP if critical blockers stay unresolved, then push harder: relentlessly interview, walk the design tree branch-by-branch, provide recommended and alternative answers including a simple option, research answers yourself first when possible, keep the wording compressed, and loop until no gaps remain without nitpicking. No `<process>`, `<validation_checklist>`, `<best_practices>`, `<pitfalls>`, `<resources>`, or `<templates>` — all optional per schema, none used here.

## Mental hooks & unexpected rules
- "Ask few independent questions at a time" — a batch, not one-by-one and not an unbounded dump; unlike `hitl` it names no fixed batch size (contrast `hitl`'s explicit "5-10 targeted MECE questions per batch").
- "Adjust and loop with questions until crystal clear" — open-ended looping, bounded only by the STOP rule, not by a round count.
- "Include why it matters and enterprise safe defaults (best practices, safer execution, reliable handling, etc)" — every question must ship a recommended answer, not just the ask.
- "STOP when critical blockers remain unresolved" — a legitimate full-task halt, not just a pause for one answer.
- "Interview user relentlessly about every aspect of his task" — this is intentionally stronger than a normal clarification pass; the skill is now explicitly adversarial toward hidden assumptions.
- "Walk down each branch of the design tree, resolving dependencies between decisions one-by-one." — the loop is meant to narrow uncertainty structurally, not just collect miscellaneous answers.
- "If a question can be answered by web search, exploring the codebase, checking knowledge sources, do it first." — the skill owns self-service discovery before asking.

## Invariants — do not change
- `name: questioning` must equal the folder name; registered in `docs/definitions/skills.md` (line 8). `requirements-authoring/SKILL.md`: "USE SKILL `questioning` for Q&A." `requirements-use/SKILL.md`: "If requirements are missing or unclear, USE SKILL `questioning`." Both resolve the skill by this exact name.
- `description`: "To ask targeted clarification questions only when high-impact unknowns block safe execution." — GENERIC form, within the shared ~25-token budget (`docs/schemas/skill.md`); dropping "high-impact" or "block safe execution" would blur the entry threshold callers rely on.
- Root `<questioning>` wrapper must match `name`, per the shared `<[the_skill_name]>` convention.
- `rules/bootstrap-alwayson.md` hardcodes `` `questioning` `` by exact backtick name in the subagents engagement line — renaming breaks that gate.
- Priority order "scope > security/privacy > UX > technical" is duplicated verbatim in `hitl`'s own Questioning process; changing the order here without updating `hitl` desyncs the two.
- Inbound couplings from `grep -rn "questioning" . --include="*.md"`: `skills/init-workspace-flow/SKILL.md:110` ("4. Required: USE SKILL `questioning`"); `skills/coding-flow/SKILL.md:58,80` (recommended-skills lists); `skills/code-analysis-flow/SKILL.md:14,62` ("gates critical/high unknowns through `questioning`", required skill); `requirements-authoring/SKILL.md:35`; `requirements-use/SKILL.md:36`; `coding-agents-prompt-authoring/references/pa-intake.md:8` ("USE SKILL questioning"); `pa-patterns.md:15` ("using questioning.md skill" — stale `.md`-suffixed informal reference); `pa-schemas.md:72` (names "questioning" as a standard prep-step category). Renaming or removing the skill breaks all of these.

## Editing guide
Safe to change: wording inside `<rules>` and the `<role>` line — no other file quotes them verbatim except the priority order and the core gating rules called out above. Handle with care: the scope>security/privacy>UX>technical order; the "one decision per question"/todo-tracking rules; and the new relentless-interview, design-tree, and "research first" bullets, since `hitl` now mirrors those ideas independently rather than delegating. New content (e.g., a worked question-with-default example) has no home yet; adding one creates this skill's first `references/` file. Referenced by: `skills/init-workspace-flow/SKILL.md`, `coding-flow.md`, `code-analysis-flow.md`; `skills/requirements-authoring`, `skills/requirements-use`, `skills/coding-agents-prompt-authoring` (`references/pa-intake.md`, `pa-patterns.md`, `pa-schemas.md`); `rules/bootstrap-alwayson.md`.
