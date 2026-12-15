# S13 — optimize-harness integration

- **Depends on:** S12 + H-review.
- **Parallel:** no.
- **Executor:** prompt-engineer subagent (coding-agents-prompt-authoring).

## Goal
The skill derives its metrics from `rosettify transcript` instead of the hard-coded scripts. Phases come from main-thread turns and the spawn tree.

## Inputs
- CURRENT `.claude/skills/optimize-harness/SKILL.md` (modified by others; keep their edits): Metrics `:44-52`, Diagnosis `:54-60`, Editing rules `:20-31`.
- `assets/{metrics,phasecost,docdiag}.py`; `S12-handoff.md` approved items; SPECS §6 (`transcript-SPECS.md:350-491`).

## Do
1. Rewrite Metrics/Diagnosis to call `npx -y rosettify@latest transcript …`. This works only once 3.4.0 is published (after merge + publish workflow). Until then, test with `node src/rosettify/dist/bin/rosettify.js` and state the order in the handoff. Map each metric to its output field.
2. Cost = tokens per model × prices, computed skill-side (FR-TRNS-0067).
3. Apply the approved methodology edits with exact before/after; audit removed lines (`SKILL.md:25`).
4. **H-scripts:** ask whether to delete `assets/*.py`. Without a yes, keep them and mark them legacy.

## Checklist
- [ ] No phase names hard-coded.
- [ ] Every metric names its tool field.
- [ ] Removed-line audit done; H-scripts answered.
- [ ] `coding-flow-state.md` updated.
