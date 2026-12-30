# Benchmark results

29 reports in `saleor/runs/`. Compare methods only within one task and one runner (templates/README.md).

Read these tables with the [limitations and data notes](../../BENCHMARKS.md#limitations).

## Every run

| Run ID | Folder | Kind | Status | Time first (min) | Time total (min) | Usage first | Usage total | Rework | Hidden asked / covered / missed | First-pass coverage | Follow-ups | Method steps | Done checks | Tests | Operator score | Merge-ready | Diff score | Blockers / Majors / Minors | Strengths | Bonus | Note |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: | --- | --- | ---: | --- | ---: | --- | ---: | ---: | --- |
| `L-CC-01` | `large-age-restriction/claude-code/baseline` | run | done | 37 | 68 | $3.86 | $7.84 | 51% | 0 / 4 / 5 | 44% | 5 | 1 | 12/12 | yes | 3 | no | 64.6 | 0 / 3 / 14 | 0 | 0 | – |
| `L-CC-02` | `large-age-restriction/claude-code/grill-with-docs` | run | done | 53 | 55 | $9.46 | $10.17 | 7% | 6 / 3 / 0 | 100% | 2 | 1 | 12/12 | yes | 4 | yes | 71.2 | 0 / 3 / 10 | 1 | 5.55 | Hidden question 5 replaced by the operator during the run (C11); follow-up wording taken from the AI assistant (C12) |
| `L-CC-03` | `large-age-restriction/claude-code/superpowers` | run | done | 76 | 202 | $14.31 | $35.11 | 59% | 1 / 4 / 4 | 56% | 1 | 6 | 12/12 | yes | 4 | yes | 67.9 | 0 / 2 / 14 | 0 | 2.4 | 2 review helpers on claude-fable-5-1, not session model claude-sonnet-5-5; validity not confirmed (C2); AI advised replies (C12) |
| `L-CC-04` | `large-age-restriction/claude-code/spec-kit` | run | done | 51 | 83 | $5.95 | $11.04 | 46% | 0 / 5 / 4 | 56% | 5 | 5 | 12/12 | yes | 3 | no | 67.8 | 1 / 3 / 11 | 0 | 3.4 | All 5 follow-ups drafted by the AI assistant (C12) |
| `L-CC-06` | `large-age-restriction/claude-code/rosetta-flow` | run | done | 225 | 273 | $44.70 | $54.97 | 19% | 4 / 4 / 1 | 89% | 2 | 6 | 12/12 | yes | 4 | yes | 76.6 | 0 / 0 / 8 | 2 | 8.95 | 2 architect and 2 Explore helpers on claude-opus-5-5 (session: claude-sonnet-5-5); validity not confirmed (C3a) |
| `L-CC-08` | `large-age-restriction/claude-code/rosetta-skills` | run | done | 164 | 173 | $23.72 | $24.73 | 4% | 3 / 6 / 0 | 100% | 2 | 6 | 12/12 | yes | 5 | yes | 75.0 | 0 / 0 / 11 | 2 | 7.7 | – |
| `L-CC-07` | `large-age-restriction/claude-code/rosetta-light` | run | done | 275 | 309 | $53.30 | $57.65 | 8% | 4 / 4 / 1 | 89% | 2 | 2 | 12/12 | yes | 4 | yes | 78.4 | 0 / 1 / 8 | 5 | 10.6 | Architect on claude-opus-5-5; engineers, reviewers, validator, discoverer, 4 general-purpose on claude-haiku-5-5; validity not confirmed (C3a) |
| `L-CP-01` | `large-age-restriction/copilot/baseline` | run | done | 7 | 37 | 194.7 cr | 1746.5 cr | 89% | 2 / 3 / 4 | 56% | 10 | 2 | 12/12 | yes | 3 | no | 64.0 | 0 / 3 / 17 | 0 | 0 | – |
| `L-CP-02` | `large-age-restriction/copilot/grill-with-docs` | run | done | 27 | 43 | 600.8 cr | 848.9 cr | 29% | 7 / 2 / 0 | 100% | 5 | 1 | 12/12 | yes | 4 | yes | 65.5 | 1 / 5 / 18 | 0 | 5.0 | All 5 follow-ups worded by the AI assistant (C12) |
| `L-CP-03` | `large-age-restriction/copilot/superpowers` | run | done | 159 | 160 | 1776.8 cr | 1887.9 cr | 6% | 2 / 5 / 2 | 78% | 2 | 6 | 7/12 | yes | 3 | no | 72.7 | 0 / 3 / 14 | 1 | 7.65 | Both follow-ups written by the AI assistant on the operator's request (C12) |
| `L-CP-04` | `large-age-restriction/copilot/spec-kit` | run | done | 51 | 57 | 964.1 cr | 1024.0 cr | 6% | 0 / 6 / 3 | 67% | 4 | 12 | 12/12 | yes | 2 | no | 67.6 | 1 / 1 / 18 | 0 | 4.75 | – |
| `L-CP-06` | `large-age-restriction/copilot/rosetta-flow` | run | done | 63 | 86 | 1276.3 cr | 1900.8 cr | 33% | 2 / 3 / 4 | 56% | 10 | 25 | 11/12 | yes | 4 | yes | 69.3 | 1 / 5 / 14 | 2 | 6.0 | Architect on gpt-6.1-sol, 3 engineers and 1 reviewer on gpt-6-luna (session: gpt-5.6-terra); validity not confirmed (C3); AI worded a follow-up (C12) |
| `L-CP-08` | `large-age-restriction/copilot/rosetta-skills` | run | done | 65 | 73 | 1303.4 cr | 1644.4 cr | 21% | 4 / 3 / 2 | 78% | 1 | 10 | 11/12 | yes | 4 | yes | 78.5 | 0 / 1 / 8 | 3 | 10.95 | Stopped at credit limit, 1 follow-up and final prompt not sent (C6); engineers on claude-sonnet-5.5 (69% of credits), reviewer on gpt-6-luna (C3) |
| `L-CP-07` | `large-age-restriction/copilot/rosetta-light` | run | done | 251 | 260 | 1962.2 cr | 2215.1 cr | 11% | 5 / 3 / 1 | 89% | 3 | 15 | 12/12 | yes | 4 | yes | 76.8 | 0 / 0 / 12 | 2 | 9.55 | Follow-up 2 is an edited version of AI assistant wording (C12) |
| `S-CC-01` | `small-storage-conditions/claude-code/baseline` | run | done | 27 | 50 | $1.24 | $3.31 | 63% | 0 / 4 / 3 | 57% | 3 | 1 | 7/8 | yes | 3 | no | 66.2 | 0 / 2 / 8 | 1 | 0 | Diff score re-leveled without a new judgement (C5) |
| `S-CC-02` | `small-storage-conditions/claude-code/grill-with-docs` | run | done | 38 | 38 | $4.82 | $4.89 | 1% | 5 / 2 / 0 | 100% | 1 | 1 | 8/8 | yes | 3 | no | 71.6 | 0 / 1 / 6 | 1 | 4.15 | Diff score re-leveled without a new judgement (C5) |
| `S-CC-03` | `small-storage-conditions/claude-code/superpowers` | run | done | 36 | 41 | $6.76 | $8.08 | 16% | 1 / 5 / 1 | 86% | 1 | 5 | 7/8 | yes | 3 | no | 73.5 | 0 / 1 / 7 | 2 | 5.45 | Diff score re-leveled without a new judgement (C5); AI advised replies at most stops (C12) |
| `S-CC-04` | `small-storage-conditions/claude-code/spec-kit` | run | done | 91 | 144 | $4.58 | $12.65 | 64% | 0 / 4 / 3 | 57% | 3 | 14 | 8/8 | yes | 3 | no | 70.7 | 0 / 1 / 6 | 2 | 2.65 | Cost partly estimated (C11); diff score re-leveled without a new judgement (C5) |
| `S-CC-06` | `small-storage-conditions/claude-code/rosetta-flow` | run | done | 69 | 71 | $20.02 | $20.13 | 1% | 4 / 3 / 0 | 100% | 0 | 4 | 8/8 | yes | 5 | yes | 74.6 | 0 / 0 / 6 | 1 | 5.9 | Diff score from a later judge session than the rest of its cell; validator not run (C4) |
| `S-CC-08` | `small-storage-conditions/claude-code/rosetta-skills` | run | done | 56 | 56 | $5.64 | $5.64 | 0% | 3 / 3 / 1 | 86% | 2 | 4 | 8/8 | yes | 5 | yes | 73.6 | 0 / 0 / 5 | 2 | 4.7 | Diff score re-leveled without a new judgement (C5); follow-up had 2 disallowed hints (C12) |
| `S-CC-07` | `small-storage-conditions/claude-code/rosetta-light` | run | done | 92 | 92 | $5.48 | $5.48 | 0% | 4 / 3 / 0 | 100% | 0 | 2 | 8/8 | yes | 5 | yes | 73.4 | 0 / 0 / 8 | 3 | 5.2 | Diff score re-leveled without a new judgement (C5) |
| `S-CP-01` | `small-storage-conditions/copilot/baseline` | run | done | 13 | 27 | 208.8 cr | 389.1 cr | 46% | 1 / 4 / 2 | 71% | 5 | 1 | 8/8 | yes | 4 | yes | 66.0 | 0 / 2 / 11 | 0 | 0 | – |
| `S-CP-02` | `small-storage-conditions/copilot/grill-with-docs` | run | done | 14 | 17 | 393.1 cr | 452.3 cr | 13% | 4 / 3 / 0 | 100% | 2 | 1 | 8/8 | yes | 3 | no | 66.7 | 2 / 1 / 10 | 0 | 3.9 | Both follow-ups worded by the AI assistant (C12) |
| `S-CP-03` | `small-storage-conditions/copilot/superpowers` | run | done | 107 | 154 | 1406.5 cr | 1975.7 cr | 29% | 3 / 3 / 1 | 86% | 2 | 16 | 8/8 | yes | 4 | yes | 67.0 | 0 / 1 / 16 | 0 | 2.0 | 26 helpers on gpt-5.3-codex (session: gpt-5.6-terra) (C3) |
| `S-CP-04` | `small-storage-conditions/copilot/spec-kit` | run | done | 33 | 39 | 698.7 cr | 870.4 cr | 20% | 0 / 7 / 0 | 100% | 5 | 9 | 8/8 | yes | 4 | yes | 69.0 | 0 / 3 / 11 | 0 | 4.65 | – |
| `S-CP-05` | `small-storage-conditions/copilot/aws-ai-dlc` | run | not-qualifying | – | – | – | – | – | 3 / – / – | – | 0 | 4 | –/8 | – | – | – | – | – / – / – | – | – | Not qualifying: review gate looped at intent-capture in 3 attempts (2 clean resets) |
| `S-CP-06` | `small-storage-conditions/copilot/rosetta-flow` | run | done | 64 | 76 | 966.5 cr | 1172.0 cr | 18% | 2 / 4 / 1 | 86% | 2 | 21 | 8/8 | yes | 4 | yes | 74.8 | 0 / 0 / 6 | 2 | 6.05 | – |
| `S-CP-08` | `small-storage-conditions/copilot/rosetta-skills` | run | done | 10 | 13 | 486.6 cr | 635.3 cr | 23% | 3 / 3 / 1 | 86% | 3 | 18 | 7/8 | yes | 4 | yes | 67.2 | 0 / 3 / 12 | 0 | 3.15 | – |
| `S-CP-07` | `small-storage-conditions/copilot/rosetta-light` | run | done | 45 | 61 | 334.4 cr | 617.4 cr | 46% | 3 / 3 / 1 | 86% | 2 | 26 | 8/8 | yes | 4 | yes | 66.4 | 0 / 3 / 10 | 1 | 1.75 | – |

## Comparison

### small-storage-conditions · claude-code

| Method | Time first (min) | Time total (min) | Usage first | Usage total | Hidden asked / covered / missed | Follow-ups | Method steps | Verified in code | Diff score | Blockers / Majors / Minors | Strengths | Bonus | Merge-ready | Note |
| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: | --- | ---: | --- | ---: | ---: | --- | --- |
| baseline | 27 | 50 | $1.24 | $3.31 | 0 / 4 / 3 | 3 | 1 | – | 66.2 | 0 / 2 / 8 | 1 | 0 | no | Diff score re-leveled without a new judgement (C5) |
| grill-with-docs | 38 | 38 | $4.82 | $4.89 | 5 / 2 / 0 | 1 | 1 | – | 71.6 | 0 / 1 / 6 | 1 | 4.15 | no | Diff score re-leveled without a new judgement (C5) |
| superpowers | 36 | 41 | $6.76 | $8.08 | 1 / 5 / 1 | 1 | 5 | – | 73.5 | 0 / 1 / 7 | 2 | 5.45 | no | Diff score re-leveled without a new judgement (C5); AI advised replies at most stops (C12) |
| spec-kit | 91 | 144 | $4.58 | $12.65 | 0 / 4 / 3 | 3 | 14 | – | 70.7 | 0 / 1 / 6 | 2 | 2.65 | no | Cost partly estimated (C11); diff score re-leveled without a new judgement (C5) |
| rosetta | 69 | 71 | $20.02 | $20.13 | 4 / 3 / 0 | 0 | 4 | – | 74.6 | 0 / 0 / 6 | 1 | 5.9 | yes | Diff score from a later judge session than the rest of its cell; validator not run (C4) |
| rosetta-skills | 56 | 56 | $5.64 | $5.64 | 3 / 3 / 1 | 2 | 4 | – | 73.6 | 0 / 0 / 5 | 2 | 4.7 | yes | Diff score re-leveled without a new judgement (C5); follow-up had 2 disallowed hints (C12) |
| rosetta-light | 92 | 92 | $5.48 | $5.48 | 4 / 3 / 0 | 0 | 2 | – | 73.4 | 0 / 0 / 8 | 3 | 5.2 | yes | Diff score re-leveled without a new judgement (C5) |

### small-storage-conditions · copilot

| Method | Time first (min) | Time total (min) | Usage first | Usage total | Hidden asked / covered / missed | Follow-ups | Method steps | Verified in code | Diff score | Blockers / Majors / Minors | Strengths | Bonus | Merge-ready | Note |
| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: | --- | ---: | --- | ---: | ---: | --- | --- |
| baseline | 13 | 27 | 208.8 cr | 389.1 cr | 1 / 4 / 2 | 5 | 1 | – | 66.0 | 0 / 2 / 11 | 0 | 0 | yes | – |
| grill-with-docs | 14 | 17 | 393.1 cr | 452.3 cr | 4 / 3 / 0 | 2 | 1 | – | 66.7 | 2 / 1 / 10 | 0 | 3.9 | no | Both follow-ups worded by the AI assistant (C12) |
| superpowers | 107 | 154 | 1406.5 cr | 1975.7 cr | 3 / 3 / 1 | 2 | 16 | – | 67.0 | 0 / 1 / 16 | 0 | 2 | yes | 26 helpers on gpt-5.3-codex (session: gpt-5.6-terra) (C3) |
| spec-kit | 33 | 39 | 698.7 cr | 870.4 cr | 0 / 7 / 0 | 5 | 9 | – | 69.0 | 0 / 3 / 11 | 0 | 4.65 | yes | – |
| aws-ai-dlc | – | – | – | – | 3 / – / – | 0 | 4 | – | – | – | – | – | – | Not qualifying: review gate looped at intent-capture in 3 attempts (2 clean resets) |
| rosetta | 64 | 76 | 966.5 cr | 1172.0 cr | 2 / 4 / 1 | 2 | 21 | – | 74.8 | 0 / 0 / 6 | 2 | 6.05 | yes | – |
| rosetta-skills | 10 | 13 | 486.6 cr | 635.3 cr | 3 / 3 / 1 | 3 | 18 | – | 67.2 | 0 / 3 / 12 | 0 | 3.15 | yes | – |
| rosetta-light | 45 | 61 | 334.4 cr | 617.4 cr | 3 / 3 / 1 | 2 | 26 | – | 66.4 | 0 / 3 / 10 | 1 | 1.75 | yes | – |

### large-age-restriction · claude-code

| Method | Time first (min) | Time total (min) | Usage first | Usage total | Hidden asked / covered / missed | Follow-ups | Method steps | Verified in code | Diff score | Blockers / Majors / Minors | Strengths | Bonus | Merge-ready | Note |
| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: | --- | ---: | --- | ---: | ---: | --- | --- |
| baseline | 37 | 68 | $3.86 | $7.84 | 0 / 4 / 5 | 5 | 1 | – | 64.6 | 0 / 3 / 14 | 0 | 0 | no | – |
| grill-with-docs | 53 | 55 | $9.46 | $10.17 | 6 / 3 / 0 | 2 | 1 | 8/8 | 71.2 | 0 / 3 / 10 | 1 | 5.55 | yes | Hidden question 5 replaced by the operator during the run (C11); follow-up wording taken from the AI assistant (C12) |
| superpowers | 76 | 202 | $14.31 | $35.11 | 1 / 4 / 4 | 1 | 6 | – | 67.9 | 0 / 2 / 14 | 0 | 2.4 | yes | 2 review helpers on claude-fable-5-1, not session model claude-sonnet-5-5; validity not confirmed (C2); AI advised replies (C12) |
| spec-kit | 51 | 83 | $5.95 | $11.04 | 0 / 5 / 4 | 5 | 5 | 9/9 | 67.8 | 1 / 3 / 11 | 0 | 3.4 | no | All 5 follow-ups drafted by the AI assistant (C12) |
| rosetta | 225 | 273 | $44.70 | $54.97 | 4 / 4 / 1 | 2 | 6 | – | 76.6 | 0 / 0 / 8 | 2 | 8.95 | yes | 2 architect and 2 Explore helpers on claude-opus-5-5 (session: claude-sonnet-5-5); validity not confirmed (C3a) |
| rosetta-skills | 164 | 173 | $23.72 | $24.73 | 3 / 6 / 0 | 2 | 6 | – | 75.0 | 0 / 0 / 11 | 2 | 7.7 | yes | – |
| rosetta-light | 275 | 309 | $53.30 | $57.65 | 4 / 4 / 1 | 2 | 2 | – | 78.4 | 0 / 1 / 8 | 5 | 10.6 | yes | Architect on claude-opus-5-5; engineers, reviewers, validator, discoverer, 4 general-purpose on claude-haiku-5-5; validity not confirmed (C3a) |

### large-age-restriction · copilot

| Method | Time first (min) | Time total (min) | Usage first | Usage total | Hidden asked / covered / missed | Follow-ups | Method steps | Verified in code | Diff score | Blockers / Majors / Minors | Strengths | Bonus | Merge-ready | Note |
| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: | --- | ---: | --- | ---: | ---: | --- | --- |
| baseline | 7 | 37 | 194.7 cr | 1746.5 cr | 2 / 3 / 4 | 10 | 2 | – | 64.0 | 0 / 3 / 17 | 0 | 0 | no | – |
| grill-with-docs | 27 | 43 | 600.8 cr | 848.9 cr | 7 / 2 / 0 | 5 | 1 | – | 65.5 | 1 / 5 / 18 | 0 | 5 | yes | All 5 follow-ups worded by the AI assistant (C12) |
| superpowers | 159 | 160 | 1776.8 cr | 1887.9 cr | 2 / 5 / 2 | 2 | 6 | 7/9 | 72.7 | 0 / 3 / 14 | 1 | 7.65 | no | Both follow-ups written by the AI assistant on the operator's request (C12) |
| spec-kit | 51 | 57 | 964.1 cr | 1024.0 cr | 0 / 6 / 3 | 4 | 12 | – | 67.6 | 1 / 1 / 18 | 0 | 4.75 | no | – |
| rosetta | 63 | 86 | 1276.3 cr | 1900.8 cr | 2 / 3 / 4 | 10 | 25 | – | 69.3 | 1 / 5 / 14 | 2 | 6 | yes | Architect on gpt-6.1-sol, 3 engineers and 1 reviewer on gpt-6-luna (session: gpt-5.6-terra); validity not confirmed (C3); AI worded a follow-up (C12) |
| rosetta-skills | 65 | 73 | 1303.4 cr | 1644.4 cr | 4 / 3 / 2 | 1 | 10 | – | 78.5 | 0 / 1 / 8 | 3 | 10.95 | yes | Stopped at credit limit, 1 follow-up and final prompt not sent (C6); engineers on claude-sonnet-5.5 (69% of credits), reviewer on gpt-6-luna (C3) |
| rosetta-light | 251 | 260 | 1962.2 cr | 2215.1 cr | 5 / 3 / 1 | 3 | 15 | – | 76.8 | 0 / 0 / 12 | 2 | 9.55 | yes | Follow-up 2 is an edited version of AI assistant wording (C12) |

## Missing values (fill them in the report)

- small-storage-conditions/copilot/aws-ai-dlc/report.md: empty t1, t2, hidden_covered, hidden_missed, done_checks_passed, tests_pass, operator_score, operator_merge_ready
