# rosetta
The user-invoked `/rosetta` entry point: classifies a request and hands off to the single best-matching workflow.

You want Rosetta to handle it itself. Classifies your request, picks the matching workflow, and runs it end to end.

## Why it exists
Per `docs/stories/reduce-bootstrap.md` (the design record for this skill): "not typing it = legitimate lean choice; typing it = rigor *requested* → authority becomes real, not manufactured" — a plain request already runs lean (`bootstrap-alwayson.md` + auto-engaging skills), so `/rosetta` exists only for the moment a user explicitly wants the full routed treatment. Without it, a model asked for "the rigorous flow" has no deterministic way to pick a workflow — which the prerequisite chain below addresses.

## When to engage
USER-ONLY: invoked exclusively via `/rosetta`. Standing ruling (`reduce-bootstrap.md`): the skill "MUST NEVER be mentioned, requested, or recommended by any instruction, template, workflow, prep step, or prompt — invoking it is exclusively the user's act." `/<workflow>` and `/<skill>` entries bypass it entirely (`docs/ARCHITECTURE.md`: "`/<workflow>` → that workflow directly (bypasses rosetta)"). Frontmatter encodes this: `disable-model-invocation: true` (the model can never invoke it) + `user-invocable: true` (only reachable as a direct command).

## How it works
Root `<rosetta>` wraps: `<purpose>` → `<prerequisites>` (`USE SKILL orchestration`, `USE SKILL hitl`) → `<process>`, 5 steps — (1) `USE FLOW <most matching workflow>.md` fully executed regardless of request size (note: "`*-flow` skills are additional workflows," i.e. the alias's targets aren't limited to `workflows/*.md`); (2) on resume, load the workflow's state file and continue from completed steps/phase/pending work; (3) map workflow phases to todo tasks, one open at a time; (4) in the harness's read-only planning mode, store `planning`/`tech-specs` outputs "per system prompt," never to `plans/` (that folder is unwritable in that mode — see `configure/claude-code.md`'s "Plan mode (read-only exploration)"; the exact storage target is not spelled out beyond "per system prompt" — intent not documented further); (5) announce `Context loaded using Rosetta: [workflow selected + brief summary]`, then let the workflow drive questioning/planning/execution/review with no phase skipping.

## Mental hooks & unexpected rules
- `"*-flow" skills are additional workflows` — easy to misread as a stylistic aside; it actually widens what `USE FLOW <name>.md` may resolve to beyond the `workflows/` folder.
- The plan-mode storage line reads as a contradiction with `load-project-context/SKILL.md`'s normal `plans/<FEATURE>/...` output paths — it isn't: that skill describes normal execution, this line scopes only to the harness's read-only plan mode.

## Invariants — do not change
- `name: rosetta` = folder name = the `/rosetta` command surface; registered verbatim in `docs/definitions/skills.md` ("- rosetta"). Renaming any of the three breaks the user-facing command.
- `disable-model-invocation: true` — the entire user-only ruling depends on this flag; flipping it re-enables auto-routing, which the design record explicitly calls dead ("the old always-route protocol is dead").
- `description: "Rosetta identifies and routes user request to the most matching workflow"` is user-facing per the schema's stated exception ("EXCEPTION: disable-model-invocation:true => this description is actually user friendly," `docs/schemas/skill.md`) — the ~25-token model-facing budget does not apply; do not compress it as if it did.
- Canonical alias `USE FLOW <most matching workflow>.md` matches the repo's typed-alias grammar (`docs/schemas/skill.md`; `ARCHITECTURE.md`: "`USE FLOW <name>.md` / `READ FLOW <name>.md` — Invoke a whole workflow"). No other alias form should select a workflow from here.
- XML section names/attributes (`<rosetta>`, `<purpose>`, `<prerequisites>`, `<process>`) — exact names.
- Inbound couplings — `grep -rn "USE SKILL \`rosetta\`\|/rosetta" . --include="*.md"` returns **zero** `USE SKILL \`rosetta\`` hits and no instruction/workflow/template invoking or recommending it. Every `/rosetta`-substring match is non-instructional: XML closing tags sharing the substring (`</rosetta:bootstrap_alwayson>` etc. in the mode/bootstrap files), the GitHub repo string `griddynamics/rosetta` (post-mortem's issue-filing target), the `griddynamics.github.io/rosetta/...` docs URL, peer README coupling notes (`hitl`/`orchestration` READMEs list `rosetta` as *their* referrer, not the reverse), and naming coincidences (`rosetta@rosetta` MCP connector, `bootstrap_rosetta_files` roster, `versions.rosetta`). Ruling holds — no violation found.

## Editing guide
Safe to change: prose inside `<process>` step text, wording of the handoff-message template (keep the `Context loaded using Rosetta:` prefix). Handle with care: the alias grammar and the plan-mode storage line — both are read as literal behavioral triggers. New workflow-selection logic belongs in the target workflow's own file, not here; this skill only routes. Referenced by: nobody, by design — grep-verified. Any future `USE SKILL \`rosetta\`` reference found elsewhere in the instructions tree is a standing-ruling violation to flag and remove, not a coupling to accommodate.
