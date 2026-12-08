# V2 — Final validation (coding-flow final_validation, validator)

- **Depends on:** S14.
- **Parallel:** no.
- **Executor:** validator subagent (fresh).

## Do
1. Check the final state against the intent and SPECS:
   - 54 units Implemented with notes and tests;
   - docs and version consistent;
   - `pre_commit.py` green;
   - real-content scan on `git diff`;
   - the held-out sufficiency result and the S13 skill change present.
2. Report to `V2-handoff.md`.

## Gate
H-final: coverage matrix + loop and sufficiency summaries → user approval. Commit/PR only if asked.

## Checklist
- [ ] Report written.
- [ ] `coding-flow-state.md` updated.
