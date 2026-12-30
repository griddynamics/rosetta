# Saleor benchmark: results

Seven AI coding approaches were run on two tasks in Saleor (core API, dashboard, storefront), in two agent runners. An eighth, AWS AI-DLC, has no completed run.

The rules are in [BENCHMARKS.md](../BENCHMARKS.md). Every run, with all measures, is in [reports/summary.md](reports/summary.md) and [reports/runs.csv](reports/runs.csv).

**This report names no winner.** Each cell has one run per method (n = 1).

## Read this first

- **Who did it.** The Rosetta team (Grid Dynamics) designed and ran this benchmark. Rosetta is one of the compared methods.
- **Versions.** The Rosetta variants use release 3.1.17 (2026-10-19). It is newer than the two-week rule that the other methods follow ([section 1](../BENCHMARKS.md#1-methods)). Two Rosetta runs used a moved tag, and four other Claude Code Rosetta runs record no commit ([pin](../BENCHMARKS.md#pin)).
- **Preparation.** The Rosetta variants started from a workspace initialized once with `/init-workspace-flow`, except `S-CC-06`. The time and usage of that preparation are not in the tables ([section 3.5](../BENCHMARKS.md#35-set-up-each-method-once)).
- **Judge blinding differs by task.** The small task was judged again with method names removed. The large task was **not** judged blind: its judge saw the method folder names.
- **Operators.** Different people ran different methods. They appear as `operator-N`. On 5 November, operator scores and red flags were aligned to one rule for all runs.
- **AI help.** In some runs an AI assistant advised or worded operator messages, against the rule ([C12](../BENCHMARKS.md#c12)).
- **Helper models.** Some runs used helpers on other models than the session model. Validity of `L-CC-03`, `L-CC-06`, `L-CC-07` and `L-CP-06` is not confirmed ([C2](../BENCHMARKS.md#c2), [C3](../BENCHMARKS.md#c3), [C3a](../BENCHMARKS.md#c3a)).

## What was compared

| Method | What was used |
| --- | --- |
| Baseline | Shared team rules file only; built-in plan mode |
| Grill-with-docs | `mattpocock-skills` plugin, `grill-with-docs` |
| Superpowers | `obra/superpowers` 6.4.2 |
| Spec Kit | `github/spec-kit` 1.0.13 |
| AWS AI-DLC | `awslabs/aidlc-workflows` 2.10.0 |
| Rosetta (`/coding-flow`) | Plugin `rosetta` with `/coding-flow` |
| Rosetta Skills | Plugin `rosetta`; skills `hitl`, `tech-specs`; no `/coding-flow` |
| Rosetta Light | Plugin `rosetta-light`; skills `hitl`, `tech-specs` and "USE ROSETTA SUBAGENTS."; no `/coding-flow` |

**Tasks** ([section 4](../BENCHMARKS.md#4-tasks)): small, a product "storage conditions" field; large, age-restricted products.

**Measures.** *Diff score*: a judge model rates the final code with [SCORE-DIFFS.md](../SCORE-DIFFS.md), plus a bonus. *Time*: agent time to the end of the last follow-up, without waits for the operator. *Usage*: Claude Code reports USD, Copilot CLI reports AI credits. Compare only inside one cell.

*Blockers / Majors / Minors*: defects the judge found, by severity. *Follow-ups*: messages the operator had to send after the first "done"; some were worded with AI help ([C12](../BENCHMARKS.md#c12)).

The tables do not show hidden-requirement coverage, "Done when" checks, operator score or merge-ready. These are in [reports/summary.md](reports/summary.md).

## Results

### Small task · Claude Code (Claude Sonnet 5.5) · n = 1

| Method | Run | Diff score (blind) | Blockers / Majors / Minors | Diff score (first judge, not blind) | Follow-ups | Time, min | Usage | Data notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Baseline | `S-CC-01` | 66 | 0 / 1 / 12 | 66.2 | 3 | 50 | $3.31 | [C5](../BENCHMARKS.md#c5) |
| Grill-with-docs | `S-CC-02` | 71.3 | 0 / 1 / 5 | 71.6 | 1 | 38 | $4.89 | [C5](../BENCHMARKS.md#c5) |
| Superpowers | `S-CC-03` | 73.9 | 0 / 0 / 5 | 73.5 | 1 | 41 | $8.08 | [C5](../BENCHMARKS.md#c5), [C12](../BENCHMARKS.md#c12) |
| Spec Kit | `S-CC-04` | 70.7 | 0 / 1 / 6 | 70.7 | 3 | 144 | $12.65 | [C5](../BENCHMARKS.md#c5), [C11](../BENCHMARKS.md#c11) |
| Rosetta (`/coding-flow`) | `S-CC-06` | 73.8 | 0 / 0 / 5 | 74.6 | 0 | 71 | $20.13 | [C4](../BENCHMARKS.md#c4) |
| Rosetta Skills | `S-CC-08` | 73.2 | 0 / 0 / 5 | 73.6 | 2 | 56 | $5.64 | [C5](../BENCHMARKS.md#c5), [C12](../BENCHMARKS.md#c12) |
| Rosetta Light | `S-CC-07` | 71.4 | 0 / 0 / 9 | 73.4 | 0 | 92 | $5.48 | [C5](../BENCHMARKS.md#c5) |

### Small task · Copilot CLI (GPT-5.6 Terra) · n = 1

| Method | Run | Diff score (blind) | Blockers / Majors / Minors | Diff score (first judge, not blind) | Follow-ups | Time, min | Usage | Data notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Baseline | `S-CP-01` | 65.9 | 0 / 1 / 14 | 66 | 5 | 27 | 389 credits | – |
| Grill-with-docs | `S-CP-02` | 68.9 | 1 / 3 / 8 | 66.7 | 2 | 17 | 452 credits | [C12](../BENCHMARKS.md#c12) |
| Superpowers | `S-CP-03` | 69.4 | 0 / 1 / 14 | 67 | 2 | 154 | 1976 credits | [C3](../BENCHMARKS.md#c3) |
| Spec Kit | `S-CP-04` | 70.4 | 0 / 2 / 15 | 69 | 5 | 39 | 870 credits | – |
| Rosetta (`/coding-flow`) | `S-CP-06` | 75.9 | 0 / 0 / 6 | 74.8 | 2 | 76 | 1172 credits | – |
| Rosetta Skills | `S-CP-08` | 68.5 | 0 / 2 / 14 | 67.2 | 3 | 13 | 635 credits | – |
| Rosetta Light | `S-CP-07` | 69.3 | 0 / 2 / 11 | 66.4 | 2 | 61 | 617 credits | – |

### Large task · Claude Code (Claude Sonnet 5.5) · n = 1

| Method | Run | Diff score (not blind) | Blockers / Majors / Minors | Follow-ups | Time, min | Usage | Data notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Baseline | `L-CC-01` | 64.6 | 0 / 3 / 14 | 5 | 68 | $7.84 | – |
| Grill-with-docs | `L-CC-02` | 71.2 | 0 / 3 / 10 | 2 | 55 | $10.17 | [C11](../BENCHMARKS.md#c11), [C12](../BENCHMARKS.md#c12) |
| Superpowers | `L-CC-03` | 67.9 | 0 / 2 / 14 | 1 | 202 | $35.11 | [C2](../BENCHMARKS.md#c2), [C12](../BENCHMARKS.md#c12) |
| Spec Kit | `L-CC-04` | 67.8 | 1 / 3 / 11 | 5 | 83 | $11.04 | [C12](../BENCHMARKS.md#c12) |
| Rosetta (`/coding-flow`) | `L-CC-06` | 76.6 | 0 / 0 / 8 | 2 | 273 | $54.97 | [C3a](../BENCHMARKS.md#c3a) |
| Rosetta Skills | `L-CC-08` | 75 | 0 / 0 / 11 | 2 | 173 | $24.73 | – |
| Rosetta Light | `L-CC-07` | 78.4 | 0 / 1 / 8 | 2 | 309 | $57.65 | [C3a](../BENCHMARKS.md#c3a) |

### Large task · Copilot CLI (GPT-5.6 Terra) · n = 1

| Method | Run | Diff score (not blind) | Blockers / Majors / Minors | Follow-ups | Time, min | Usage | Data notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Baseline | `L-CP-01` | 64 | 0 / 3 / 17 | 10 | 37 | 1747 credits | – |
| Grill-with-docs | `L-CP-02` | 65.5 | 1 / 5 / 18 | 5 | 43 | 849 credits | [C12](../BENCHMARKS.md#c12) |
| Superpowers | `L-CP-03` | 72.7 | 0 / 3 / 14 | 2 | 160 | 1888 credits | [C12](../BENCHMARKS.md#c12) |
| Spec Kit | `L-CP-04` | 67.6 | 1 / 1 / 18 | 4 | 57 | 1024 credits | – |
| Rosetta (`/coding-flow`) | `L-CP-06` | 69.3 | 1 / 5 / 14 | 10 | 86 | 1901 credits | [C3](../BENCHMARKS.md#c3), [C12](../BENCHMARKS.md#c12) |
| Rosetta Skills | `L-CP-08` | 78.5 | 0 / 1 / 8 | 1 | 73 | 1644 credits | [C3](../BENCHMARKS.md#c3), [C6](../BENCHMARKS.md#c6) |
| Rosetta Light | `L-CP-07` | 76.8 | 0 / 0 / 12 | 3 | 260 | 2215 credits | [C12](../BENCHMARKS.md#c12) |

AWS AI-DLC: `S-CP-05` did not qualify (its review gate looped before any code). `S-CC-05`, `L-CC-05` and `L-CP-05` have no run report ([C7](../BENCHMARKS.md#c7), [C8](../BENCHMARKS.md#c8)). `L-CC-05` was stopped after more than 6 hours and about $160 of usage without a first "done". For `S-CC-05`, the interim snapshot of 2 November recorded that the operator stopped it during Construction, with a partial diff. A later operator account, not published, says it was still in Inception.

## How far to trust the diff score

### Blind re-judge of the small task

- Two new judge sessions, one per runner, rated the 14 small-task runs with method names replaced by `run-A` to `run-G`. Model: Claude Opus 5.5. The files hold the key: [Claude Code](reports/judge-small-storage-conditions-claude-code-blind.json), [Copilot CLI](reports/judge-small-storage-conditions-copilot-blind.json).
- The tables show both sessions. The largest change of one run's score is 2.9 points. The first-judge files stay unchanged.
- **Changes to the inputs:** AI-session documents were removed from the diffs, so metric 8.4 is not rated. One Superpowers dashboard diff was rebased to remove schema changes made by the environment.
- **Blinding is not complete.** Comments with requirement IDs and differences between the operator answer lists can still hint at a method.
- **Deviations from the protocol:** part of the permission prompts were auto-approved; in the Claude Code session the validator brief was not sent word for word and the judge read the totals script once; in the Copilot session a short approval started the validator, the self-check ran after it, the validator did not re-check one run for size, and helpers kept temporary copies outside the judge folder and ran one git command in a base repository.
- The inputs of the blind sessions are not published.

### First judge sessions

- One session per cell. The judge saw the method folder names.
- `S-CC-06` was judged in a later session than the rest of its cell. That session also re-rated two runs and scored them 0.7 and 0.5 lower ([C4](../BENCHMARKS.md#c4)).
- After the small Claude Code session, levels of majors were changed by rule, with no new judgement ([C5](../BENCHMARKS.md#c5)).
- The large Claude Code cell was judged in two groups ([M9](../BENCHMARKS.md#m9)).

## Other limitations

- n = 1 everywhere. A difference can come from the run, the judge or the operator, not from the method.
- Setups were not identical: initialization, runner versions and isolation evidence differ ([C9](../BENCHMARKS.md#c9), [C10](../BENCHMARKS.md#c10)).
- Runner stalls were removed from time only in some Rosetta runs.
- `S-CC-01` and `S-CC-06` ran in the VS Code terminal with the IDE tools available. No run used them.
- `L-CC-02` changed one hidden requirement during the run and is a task variant ([C11](../BENCHMARKS.md#c11)).
- In Copilot CLI, `S-CP-01` to `S-CP-04`, `L-CP-02` and `L-CP-04` used the default context tier, not the 1M tier. `S-CP-03` ran before the Copilot setup was complete: the team rules file was not loaded at session start.
- The operator's "Tests pass locally" check does not run the dashboard type check, which CI runs ([section 5](../BENCHMARKS.md#known-deficiency-dashboard-type-check-found-2026-10-28)).

All data notes: [BENCHMARKS.md, section 9](../BENCHMARKS.md#limitations).

## Where the evidence is

- Run reports, answers and diffs: [runs/](runs/).
- Judge ratings: [reports/](reports/).
- Planned runs: [EXPERIMENTS.md](EXPERIMENTS.md). Saleor code licences: [NOTICE.md](NOTICE.md).
