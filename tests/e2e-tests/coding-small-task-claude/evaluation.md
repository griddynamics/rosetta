# S-CC-06 (rosetta-flow, Claude Code, small): evaluation

This case uses the benchmark’s existing infrastructure checks. The Curiocity profile
sets neutral score thresholds of `minScore: 0`, `minPassRate: 0` and `maxStddev: 100`.
The report records the product and judge scores separately.
Missing after-run evidence, judge scores or publication marks the evaluation incomplete.

At completion, the case checkpoint grades hidden-question coverage and records
the results of the dashboard, storefront and GraphQL checks.
The external evaluators save the artifacts, fill `report.md`, run the after-run checks,
and publish the results. The final evaluator runs the diff judge described in
BENCHMARKS.md section 6 and publishes its scores.
