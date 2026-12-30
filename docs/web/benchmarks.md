---
layout: docs
title: Benchmarks
permalink: /benchmarks/
---

# Benchmark on Saleor

We ran seven AI coding approaches on two tasks in [Saleor](https://github.com/saleor/saleor), an open-source e-commerce platform, in Claude Code and in Copilot CLI. An eighth approach, AWS AI-DLC, has no completed run.

**This page names no winner.** Each table has one run per method.

## Before you read the numbers

- The Rosetta team (Grid Dynamics) designed and ran this benchmark. Rosetta is one of the compared methods.
- The Rosetta variants use a newer release than the age rule that the other methods follow.
- Small task: the diff score comes from a blind judge (method names removed; blinding is not complete). Large task: the judge was **not** blind.
- Different people ran different methods. Some runs had AI help on the operator's side, or helper models other than the session model.
- Validity is **not confirmed** for `L-CC-03` (Superpowers), `L-CC-06` (Rosetta), `L-CC-07` (Rosetta Light) and `L-CP-06` (Rosetta), all on the large task.
- `L-CP-08` (Rosetta Skills, large task, Copilot CLI) stopped at the credit limit with one follow-up not sent. `L-CC-02` (Grill-with-docs) changed one requirement during the run. Part of the `S-CC-04` cost is an estimate.
- The Rosetta variants started from a workspace prepared once with `/init-workspace-flow` (one run, `S-CC-06`, did not). The time and usage of that preparation are not in the tables.
- Usage is USD in Claude Code and AI credits in Copilot CLI. Compare only inside one table.

## Results

*Rosetta (`/coding-flow`)*: full plugin with its coding workflow. *Rosetta Skills*: full plugin, two skills named in the prompt. *Rosetta Light*: the light plugin, two skills and its subagents named in the prompt.

### Small task · Claude Code (Claude Sonnet 5.5) · n = 1

| Method | Diff score (blind) | Time, min | Usage |
| --- | --- | --- | --- |
| Baseline | 66 | 50 | $3.31 |
| Grill-with-docs | 71.3 | 38 | $4.89 |
| Superpowers | 73.9 | 41 | $8.08 |
| Spec Kit | 70.7 | 144 | $12.65 |
| Rosetta (`/coding-flow`) | 73.8 | 71 | $20.13 |
| Rosetta Skills | 73.2 | 56 | $5.64 |
| Rosetta Light | 71.4 | 92 | $5.48 |

### Small task · Copilot CLI (GPT-5.6 Terra) · n = 1

| Method | Diff score (blind) | Time, min | Usage |
| --- | --- | --- | --- |
| Baseline | 65.9 | 27 | 389 credits |
| Grill-with-docs | 68.9 | 17 | 452 credits |
| Superpowers | 69.4 | 154 | 1976 credits |
| Spec Kit | 70.4 | 39 | 870 credits |
| Rosetta (`/coding-flow`) | 75.9 | 76 | 1172 credits |
| Rosetta Skills | 68.5 | 13 | 635 credits |
| Rosetta Light | 69.3 | 61 | 617 credits |

### Large task · Claude Code (Claude Sonnet 5.5) · n = 1

| Method | Diff score (not blind) | Time, min | Usage |
| --- | --- | --- | --- |
| Baseline | 64.6 | 68 | $7.84 |
| Grill-with-docs | 71.2 | 55 | $10.17 |
| Superpowers | 67.9 | 202 | $35.11 |
| Spec Kit | 67.8 | 83 | $11.04 |
| Rosetta (`/coding-flow`) | 76.6 | 273 | $54.97 |
| Rosetta Skills | 75 | 173 | $24.73 |
| Rosetta Light | 78.4 | 309 | $57.65 |

### Large task · Copilot CLI (GPT-5.6 Terra) · n = 1

| Method | Diff score (not blind) | Time, min | Usage |
| --- | --- | --- | --- |
| Baseline | 64 | 37 | 1747 credits |
| Grill-with-docs | 65.5 | 43 | 849 credits |
| Superpowers | 72.7 | 160 | 1888 credits |
| Spec Kit | 67.6 | 57 | 1024 credits |
| Rosetta (`/coding-flow`) | 69.3 | 86 | 1901 credits |
| Rosetta Skills | 78.5 | 73 | 1644 credits |
| Rosetta Light | 76.8 | 260 | 2215 credits |

## Method and evidence

- [Full report](https://github.com/griddynamics/rosetta/blob/main/rosetta-benchmarks/saleor/REPORT.md)
- [Benchmark rules and limitations](https://github.com/griddynamics/rosetta/blob/main/rosetta-benchmarks/BENCHMARKS.md)
