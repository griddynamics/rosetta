# S-CC-06 (rosetta-flow, Claude Code, small): evaluation

This case gates on infrastructure only (D10: accepted by the protocol's existing checks, no
new numeric thresholds). `curiocity.json`'s `gate` is neutral
(`minScore: 0, minPassRate: 0, maxStddev: 100`), so the suite exit code reflects infra
failures, not a score.

The controller grades hidden-question coverage and records the UI/API operator check.
The external evaluators save the artifacts, fill `report.md`, run the after-run checks,
and publish the results. The final evaluator runs the diff judge described in
BENCHMARKS.md section 6 and publishes its scores.
