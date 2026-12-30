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

<style>
abbr.col-tip { position: relative; cursor: help; text-decoration: underline dotted; }
abbr.col-tip:hover::after, abbr.col-tip:focus::after {
  content: attr(data-tip); position: absolute; top: 1.6em; left: 0; z-index: 20;
  width: 14rem; padding: .5rem .7rem; border-radius: 6px; background: #1f2430; color: #fff;
  font-size: .8rem; font-weight: 400; line-height: 1.4; text-align: left; white-space: normal;
}
th:nth-last-child(-n+3) abbr.col-tip::after { left: auto; right: 0; }
</style>

## Results

*Blockers / Majors*: serious defects the diff judge found in the final code. *Follow-ups*: messages the operator had to send after the first "done".

*Rosetta (`/coding-flow`)*: full plugin with its coding workflow. *Rosetta Skills*: full plugin, two skills named in the prompt. *Rosetta Light*: the light plugin, two skills and its subagents named in the prompt.

### Small task · Claude Code (Claude Sonnet 5.5) · n = 1

| Method | <abbr class="col-tip" tabindex="0" data-tip="A judge model rates the final code, then adds a bonus. Higher is better. The judge did not see method names.">Diff score (blind)</abbr> | <abbr class="col-tip" tabindex="0" data-tip="Serious defects the judge found in the final code. Fewer is better.">Blockers / Majors</abbr> | <abbr class="col-tip" tabindex="0" data-tip="Messages the operator sent after the agent first reported done.">Follow-ups</abbr> | <abbr class="col-tip" tabindex="0" data-tip="Agent time to the end of the last follow-up, without waits for the operator.">Time, min</abbr> | <abbr class="col-tip" tabindex="0" data-tip="Claude Code reports USD. Copilot CLI reports AI credits. Compare only inside one table.">Usage</abbr> |
| --- | --- | --- | --- | --- | --- |
| Baseline | 66 | 0 / 1 | 3 | 50 | $3.31 |
| Grill-with-docs | 71.3 | 0 / 1 | 1 | 38 | $4.89 |
| Superpowers | 73.9 | 0 / 0 | 1 | 41 | $8.08 |
| Spec Kit | 70.7 | 0 / 1 | 3 | 144 | $12.65 |
| Rosetta (`/coding-flow`) | 73.8 | 0 / 0 | 0 | 71 | $20.13 |
| Rosetta Skills | 73.2 | 0 / 0 | 2 | 56 | $5.64 |
| Rosetta Light | 71.4 | 0 / 0 | 0 | 92 | $5.48 |

### Small task · Copilot CLI (GPT-5.6 Terra) · n = 1

| Method | <abbr class="col-tip" tabindex="0" data-tip="A judge model rates the final code, then adds a bonus. Higher is better. The judge did not see method names.">Diff score (blind)</abbr> | <abbr class="col-tip" tabindex="0" data-tip="Serious defects the judge found in the final code. Fewer is better.">Blockers / Majors</abbr> | <abbr class="col-tip" tabindex="0" data-tip="Messages the operator sent after the agent first reported done.">Follow-ups</abbr> | <abbr class="col-tip" tabindex="0" data-tip="Agent time to the end of the last follow-up, without waits for the operator.">Time, min</abbr> | <abbr class="col-tip" tabindex="0" data-tip="Claude Code reports USD. Copilot CLI reports AI credits. Compare only inside one table.">Usage</abbr> |
| --- | --- | --- | --- | --- | --- |
| Baseline | 65.9 | 0 / 1 | 5 | 27 | 389 credits |
| Grill-with-docs | 68.9 | 1 / 3 | 2 | 17 | 452 credits |
| Superpowers | 69.4 | 0 / 1 | 2 | 154 | 1976 credits |
| Spec Kit | 70.4 | 0 / 2 | 5 | 39 | 870 credits |
| Rosetta (`/coding-flow`) | 75.9 | 0 / 0 | 2 | 76 | 1172 credits |
| Rosetta Skills | 68.5 | 0 / 2 | 3 | 13 | 635 credits |
| Rosetta Light | 69.3 | 0 / 2 | 2 | 61 | 617 credits |

### Large task · Claude Code (Claude Sonnet 5.5) · n = 1

| Method | <abbr class="col-tip" tabindex="0" data-tip="A judge model rates the final code, then adds a bonus. Higher is better. The judge saw method names.">Diff score (not blind)</abbr> | <abbr class="col-tip" tabindex="0" data-tip="Serious defects the judge found in the final code. Fewer is better.">Blockers / Majors</abbr> | <abbr class="col-tip" tabindex="0" data-tip="Messages the operator sent after the agent first reported done.">Follow-ups</abbr> | <abbr class="col-tip" tabindex="0" data-tip="Agent time to the end of the last follow-up, without waits for the operator.">Time, min</abbr> | <abbr class="col-tip" tabindex="0" data-tip="Claude Code reports USD. Copilot CLI reports AI credits. Compare only inside one table.">Usage</abbr> |
| --- | --- | --- | --- | --- | --- |
| Baseline | 64.6 | 0 / 3 | 5 | 68 | $7.84 |
| Grill-with-docs | 71.2 | 0 / 3 | 2 | 55 | $10.17 |
| Superpowers | 67.9 | 0 / 2 | 1 | 202 | $35.11 |
| Spec Kit | 67.8 | 1 / 3 | 5 | 83 | $11.04 |
| Rosetta (`/coding-flow`) | 76.6 | 0 / 0 | 2 | 273 | $54.97 |
| Rosetta Skills | 75 | 0 / 0 | 2 | 173 | $24.73 |
| Rosetta Light | 78.4 | 0 / 1 | 2 | 309 | $57.65 |

### Large task · Copilot CLI (GPT-5.6 Terra) · n = 1

| Method | <abbr class="col-tip" tabindex="0" data-tip="A judge model rates the final code, then adds a bonus. Higher is better. The judge saw method names.">Diff score (not blind)</abbr> | <abbr class="col-tip" tabindex="0" data-tip="Serious defects the judge found in the final code. Fewer is better.">Blockers / Majors</abbr> | <abbr class="col-tip" tabindex="0" data-tip="Messages the operator sent after the agent first reported done.">Follow-ups</abbr> | <abbr class="col-tip" tabindex="0" data-tip="Agent time to the end of the last follow-up, without waits for the operator.">Time, min</abbr> | <abbr class="col-tip" tabindex="0" data-tip="Claude Code reports USD. Copilot CLI reports AI credits. Compare only inside one table.">Usage</abbr> |
| --- | --- | --- | --- | --- | --- |
| Baseline | 64 | 0 / 3 | 10 | 37 | 1747 credits |
| Grill-with-docs | 65.5 | 1 / 5 | 5 | 43 | 849 credits |
| Superpowers | 72.7 | 0 / 3 | 2 | 160 | 1888 credits |
| Spec Kit | 67.6 | 1 / 1 | 4 | 57 | 1024 credits |
| Rosetta (`/coding-flow`) | 69.3 | 1 / 5 | 10 | 86 | 1901 credits |
| Rosetta Skills | 78.5 | 0 / 1 | 1 | 73 | 1644 credits |
| Rosetta Light | 76.8 | 0 / 0 | 3 | 260 | 2215 credits |

## Method and evidence

- [Full report](https://github.com/griddynamics/rosetta/blob/main/rosetta-benchmarks/saleor/REPORT.md)
- [Benchmark rules and limitations](https://github.com/griddynamics/rosetta/blob/main/rosetta-benchmarks/BENCHMARKS.md)
