# judge (nested case): evaluation

This case has no `llm-judge` evaluator and no scoring of its own (`curiocity.json`'s `gate`
is neutral: `minScore: 0, minPassRate: 0, maxStddev: 100`). Its only output is the diff
judge's own JSON (SCORE-DIFFS.md), written by the judge session itself to the path named in
`prompt.md`'s first message; `evaluators/judge.mjs` (the S-CC-06 case that starts this
nested case) reads that JSON and copies its `judge_*` fields into the rated run's
`report.md` (BENCHMARKS.md section 6, step 10). This file is required by Curiocity's case
discovery (docs/architecture.md section 8) but is pure prose with nothing for an evaluator
to interpret.
