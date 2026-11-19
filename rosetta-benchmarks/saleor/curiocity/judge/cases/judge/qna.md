# judge case: Q&A policy

The judge session is driven end to end by `judge-controller.mjs` (D21): every Stop with a
final message is gated deterministically on the judge's own JSON output file, never
classified. This file only covers the engine's OWN AskUserQuestion-menu path
(docs/architecture.md section 6), which the controller does not see.

The judge session runs isolated (`--setting-sources ""`, `--disable-slash-commands`,
`--strict-mcp-config`, no plugins) and is told to follow SCORE-DIFFS.md exactly, which is a
single-session, no-HITL protocol (it spawns its own subagents and resumes them itself,
SCORE-DIFFS.md constraint 18). A structured question from the judge session itself is
therefore not expected. If one is ever shown:

- Never approve a destructive or irreversible action.
- Never invent a rating, a finding or a JSON value on the judge's behalf.
- If genuinely unsure, reply exactly: `Follow SCORE-DIFFS.md exactly; I have no other instruction.`
