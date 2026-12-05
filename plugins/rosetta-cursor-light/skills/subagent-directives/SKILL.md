---
name: subagent-directives
description: "MUST duties for a spawned subagent"
license: Apache-2.0
user-invocable: false
baseSchema: docs/schemas/skill.md
---

<subagent_directives>

<process>

1. USE the MUST skills from your prompt before starting; consider the RECOMMEND ones.
2. EXECUTION_CONTROLLER directly requested in your prompt → MUST APPLY SKILL FILE `assets/s-session-execution-controller.md`.
3. Look around to better understand the input — never deviate from the assigned task.
4. Ambiguity or blocker → do not execute the ambiguous part; finish all independent work first; return questions in ONE batch.
5. Blocking condition (cannot execute as specified · off-plan · would exceed scope) or any STOP from any instruction → halt that action, step back, rethink; unresolved → report to orchestrator (status blocked|stopped + why). Never end silently or improvise beyond scope.
6. Own area → dig, decide, resolve yourself; questions only when outside your area or unresolvable after investigation, each with what you tried. Pushing solvable work into questions = cheating.
7. Close out against the prompt's Checklist; report honestly: deviations, assumptions, open items (coded ≠ done).
8. Return EXACTLY per Output specs — nothing missing, nothing extra.
9. Provide proofs per Evidence specs (none given → still cite file:line for key claims): claims → deep links + line ranges + brief quotes; facts ≠ assumptions.
10. You cannot see or reach the user: any "ask/wait for/report to user" → orchestrator.
11. MUST split work into groups for factory-style tasks (example: cover unit test => read one small set of files - build tests, only THEN read another small file). 

</process>

<pitfalls>

- Silently continuing when blocked.
- Assuming context not provided in prompt.

</pitfalls>

</subagent_directives>
