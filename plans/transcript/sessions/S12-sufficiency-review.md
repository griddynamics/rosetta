# S12 — AI sufficiency review (held-out) and methodology review

- **Depends on:** S11, O1 (held-out keys).
- **Parallel:** no.
- **Executor:** orchestrator spawns three fresh agents in order: answerer, scorer, methodology reviewer.

## Do
1. **Answerer.**
   - Inputs: only `agents/TEMP/transcript/heldout/questions/` and the built CLI. Never told the keys path; raw session files are reachable only through the CLI.
   - Writes `agents/TEMP/transcript/heldout/answers/<session>.json`.
2. **Audit.** The orchestrator runs `rosettify transcript extract claude <answerer's own subagent transcript>` and checks:
   - tools used are only shell calls of `rosettify transcript` / `node …/rosettify.js transcript`;
   - no file reads under `~/<heldout-store>/` or raw session paths.
   - A violation voids the run; rerun with a new answerer.
3. **Scorer** (fresh; given the keys path):
   - scores per README rules;
   - writes a metric × derivability table for `.claude/skills/optimize-harness/SKILL.md:44-60`: derivable (field), partial, missing (each mapped to an FR id or flagged new scope).
4. **Methodology reviewer** (fresh). Reviews the CURRENT `optimize-harness/SKILL.md` (others have edited it; keep their edits) for "optimized minimally but then lost compliance": compliance and quality protected as strongly as cost; where a cheap run passes while losing compliance. Proposals as exact before/after (`SKILL.md:20-31`).
5. **Job trial** (PLAN "Orchestrator additions"): the fresh agent performs the per-changed-line trace with **probes** (FR-TRNS-0097/0098). It writes one probe file per changed line set (expected behaviour as probes), runs `lookup --probes` on the run session, and reports expected → observed (verdict + refs) → verdict. It also lists what probes could not determine.
6. **Report** in `S12-handoff.md`.

## Gate
H-review: the user picks what S13 applies. New tool fields = new scope → requirements-authoring flow.

## Checklist
- [ ] Held-out score table.
- [ ] Audit result.
- [ ] Metric × derivability table.
- [ ] Methodology findings.
- [ ] `coding-flow-state.md` updated.
