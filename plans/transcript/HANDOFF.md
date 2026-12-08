# transcript — Handoff index

Status: design approved; SPECS + PLAN revision 1 (review-plan-1 applied).
Next: S3b (`sessions/S3b-engine-state.md`), then S3d, S3e, S4. Done: S0, S1, S2, S3a, S3c. Diagnostics units (0052, 0056, 0059, 0074-0079, 0084-0089) planned in S3b/S3d/S3e, the dialect sessions, S6a/S6b and S7; stage 2 placeholder S7b.

## Blockers
- none (H0 resolved at plan review).

## Deferred decisions
- G-loop exit numbers (before S10).
- H-limits, H-cursor (S10).
- H-review (S12).
- H-scripts (S13).
- `plans/transcript/` will be committed with placeholders (S14 step 7).

## Session handoffs
`sessions/S<n>-handoff.md`, written by each session at its end (none yet).

## Common issues
- Rebuild `dist` before e2e/perf. Never build inside a parallel group (PLAN "Gates").
- `scripts/bump_versions.sh` is interactive (S14).
- `pre_commit.py` regenerates `plugins/` through the network (S14).
