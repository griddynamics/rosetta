# S10 — Real-session test and improve loop (coding-flow impl_validation)

- **Depends on:** R1, O1, G-loop (user confirms the exit numbers).
- **Parallel:** no; runs alone.
- **Driver:** the ORCHESTRATOR. Per iteration it spawns (1) a fresh scorer agent, then (2) a fresh engineer agent, and gates before the next iteration. `LOOP-LOG.md` is the only memory across iterations.

## Inputs
- `agents/TEMP/transcript/oracle-qa/*.json` (8 sessions, message questions from O1). Scoring rules `oracle-qa/README.md:19-27`.
- Sessions: claude `<claude-medium>`, `<claude-large>`; codex `<codex-1>`, `<codex-2>`; copilot-cli `<copilot-cli-1>`; copilot-vscode `<copilot-vscode-1>`; cursor `<cursor-1>`, `<cursor-2>`.
- `agents/TEMP/transcript/loop/LOOP-LOG.md`.

## Iteration i
1. **Orchestrator:** rebuild `dist`; run `extract` (defaults) on all 8; save to `agents/TEMP/transcript/loop/<i>/`.
2. **Scorer** (fresh; owns scoring AND miss classification):
   - (a) answers every question with the CLI only (`extract`/`dig`/`lookup`), writing `answers.json` before opening any key;
   - (b) opens the keys and scores per README (an invented number scores 0; "not recorded" must carry its reason; a question whose key is "not recorded" counts as correct only if stated so);
   - (c) classifies each miss: table gap / defect / shape-size / oracle ambiguity, with evidence (it may read raw files in this step);
   - (d) appends the score and classification to `LOOP-LOG.md`.
3. **Engineer** (fresh): reads `LOOP-LOG.md`; fixes table gaps (edit `T/tables/*`, log before → after) and defects (fix + synthetic unit test); runs the S9 gate; appends its changes to `LOOP-LOG.md`.
4. **Orchestrator gate:** reviews score delta and diff; continue, stop or escalate.

**Exit** (confirmed at G-loop; default): ≥ 95% of questions within tolerance across all 8, 0 invented numbers, no unexplained `unknown_type`. Stop after 2 iterations without gain; hard stop at 6; residuals go to H1.

## Also (engineer of the last iteration, or a dedicated short session)
- **Cursor bubble-to-line key** (FR-TRNS-0021): research on a COPY of `state.vscdb` (else `readOnly`); reliability per session → H-cursor if reliable. Implement nothing before approval.
- **dig default spill check** (FR-TRNS-0003/0091, default 32000): in a Claude Code session, run dig with the default budget on a large area and check whether the 32000-byte result is still moved to a file with a preview by the harness (it spilled a ~32 KB output earlier). Record sizes and outcome; report only, the default changes only with the user.
- **NFR-TRNS-0002 limits** (P-15): measure wall and peak RSS locally on claude `<claude-large>` and codex `<codex-2>`, plus the synthetic fixtures. Record the runner spec (CPU, cores, RAM, OS, Node). Propose limits → H-limits. CI-runner numbers only after a user-approved push.

## Rules
- NFR-TRNS-0003: all outputs and logs stay under `agents/TEMP/transcript/loop/`; `S10-handoff.md` holds counts and the change list only. Run the real-content scan on `git diff`.
- Never write near stores.

## Checklist
- [ ] Score table (iteration × session).
- [ ] Table change log.
- [ ] Defects fixed with synthetic tests; S9 gate green.
- [ ] Limits + runner spec.
- [ ] Cursor key findings.
- [ ] `coding-flow-state.md` updated.
