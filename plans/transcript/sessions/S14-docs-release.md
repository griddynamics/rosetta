# S14 — Docs, requirement status, version, pre-commit (coding-flow final_validation)

- **Depends on:** S13.
- **Parallel:** no; runs alone.
- **Executor:** engineer (sonnet).

## Do
1. **`docs/ARCHITECTURE.md` § Rosettify:** transcript bullet. Sync `docs/web/docs/architecture.md` with the `sync-web-site` skill.
2. **`src/rosettify/README.md`:** transcript usage with synthetic examples.
3. **`src/rosettify/CODEMAP.md`:** ADD the `commands/transcript/` section only. Report its existing staleness (no specs section) in the handoff; do not rewrite it.
4. **`agents/IMPLEMENTATION.md`:** one concise transcript entry.
5. **`TRANSCRIPT.md`:** every unit `implementation="Implemented"` + `implementationNotes`; update INDEX.md (requirements-authoring rules).
6. **Version 3.4.0:**
   - pipe answers to `scripts/bump_versions.sh`: menu `2`, then `y` only at the `src/rosettify/package.json` prompt, `n` elsewhere;
   - verify `git diff --stat` shows only that file and revert any other bump;
   - set `src/rosettify/package-lock.json` root versions (`:3`, `:9`) by hand.
7. **Placeholders (P-28):** in `plans/transcript/**`, replace real session-id prefixes and home/local store paths with placeholders (e.g. `<claude-medium>`, `~/<store>/…`). Real ids stay only in `agents/TEMP/`. Run the real-content scan on `git diff`.
8. Run `venv/bin/python scripts/pre_commit.py` until green.

## Traps
- `pre_commit.py` plugin sync uses the network and regenerates `plugins/`. Report files outside own paths; do not revert others' work.
- `ci-rosettify.yml` fails if the version is already published.
- Commit only on request; stage own paths only.

## Checklist
- [ ] Docs facts only; web synced.
- [ ] 54 units Implemented.
- [ ] 3.4.0 in package.json and lock.
- [ ] Placeholders applied in `plans/transcript/**`; scan clean.
- [ ] pre_commit green.
- [ ] `coding-flow-state.md` updated.
