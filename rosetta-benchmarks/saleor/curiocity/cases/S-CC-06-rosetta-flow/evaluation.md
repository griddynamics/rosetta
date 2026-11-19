# S-CC-06 (rosetta-flow, Claude Code, small): evaluation

This case gates on infrastructure only (D10: accepted by the protocol's existing checks, no
new numeric thresholds). `curiocity.json`'s `gate` is neutral
(`minScore: 0, minPassRate: 0, maxStddev: 100`), so the suite exit code reflects infra
failures, not a score.

No `llm-judge` evaluator is configured for this case. The protocol's own scoring — the
hidden-question coverage, the operator check's UI/API verdict, the diff judge
(BENCHMARKS.md section 6) — happens outside Curiocity, on the saved run folder, exactly as
for a manual or `bench-run.py` run. The case's four `external` evaluators (`save`, `report`,
`after-run`, `finalize`) do not score the work; they save artifacts, fill `report.md`, run
the after-run checks, and run `collect-results.py` (Parity matrix rows 25–29).
