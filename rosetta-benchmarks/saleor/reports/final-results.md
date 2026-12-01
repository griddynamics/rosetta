# Saleor benchmark: final results

**Question:** I give a task to an AI agent and want the work done on its own, with a result I can trust. What does each method cost me, how long does it take, and how much risk is left in the result?

Six methods, two tasks (small: storage conditions; large: age-restricted products), two runners (Claude Code, Copilot CLI). One run per method and cell. "Claude Code" and "Copilot CLI" as a method = the runner with no method added (plan mode).

## How to read this report

- **There is no single rating.** The methods differ on several separate measures: cost, time, how much the AI did itself, and errors. A method can be the fastest and have more errors, or have the fewest errors and cost more. As with laptops, a light one and a powerful one are each the right choice for a different user. So the report shows each measure separately and groups the runs by risk tolerance.
- **Total cost** = AI cost + person time at $50 per hour. Person time is estimated: 1 min per agent question answered, 5 min per follow-up (check the result, write the message). AI cost: Claude Code `/usage` in USD; Copilot CLI AI credits at $0.01 each (GitHub Copilot billing). The parameters are at the top of [`scripts/final-charts.py`](../scripts/final-charts.py).
- **Done by AI** = hidden requirements the agent found itself, of 7 (small) or 9 (large). The operator added the rest as follow-ups.
- **One run per method and cell.** Differences of 1–2 judge points are within noise.
- **Compare within one task.** The large task has more scope (9 hidden requirements, 12 checks, three apps).

## 1. Cost and time

![Total cost, time, and requirements done by AI](final-cost-time.svg)

## 2. Errors and judge score

![Errors found by the judge and judge score](final-quality.svg)

Judge score: 0–100 from the diff judge v2. A run with no findings scores about 70; the bonus for correct work beyond the baseline adds 0–11.

## 3. Risk tolerance leagues

A league is set by the state of the result after the follow-ups. Cost does not change the league. Inside a league, rows are in order of total cost.

| League | Small task | Large task |
|---|---|---|
| **Zero risk tolerance**: the result works and you can trust it | no feature bug, no breakage, no judge blocker, all checks pass, at most 2 missed requirements | same, at most 3 missed requirements |
| **Low risk tolerance**: a few errors to fix | at most 2 bugs or breakages, at most 1 failed check, no judge blocker | at most 3 bugs or breakages, at most 1 failed check, no judge blocker |
| **High risk tolerance** | more than that, a judge blocker, or no result | same |

Feature bug: the agent said "done", but the feature does not work (example: Save stays disabled). Breakage: a page fails, or the type check or tests fail. Missed requirements are fixed by follow-ups; their cost is in the person time.

### Small task

| League | Runner | Method | Total cost | Agent / person time, min | Done by AI | Bugs / breakages | What happened |
|---|---|---|---:|---|---|---|---|
| Zero risk tolerance | Copilot CLI | Superpowers | $31.42 | 154 / 14 | 6 of 7 | 0 / 0 | Missed: webhook/CSV export |
| Low risk tolerance | Claude Code | Superpowers | $13.08 | 41 / 6 | 6 of 7 | 0 / 0 | 1 check failed |
| Low risk tolerance | Claude Code | Claude Code | $15.81 | 50 / 15 | 4 of 7 | 0 / 0 | 3 missed requirements; 1 check failed |
| Low risk tolerance | Claude Code | Grill-with-docs | $20.72 | 38 / 19 | 7 of 7 | 0 / 1 | Dashboard type check fails |
| Low risk tolerance | Claude Code | Rosetta | $22.31 | 56 / 20 | 6 of 7 | 0 / 1 | Dashboard type check fails (the judge was told to ignore type errors) |
| Low risk tolerance | Copilot CLI | Rosetta | $23.02 | 13 / 20 | 6 of 7 | 1 / 0 | Save button disabled; 1 check failed |
| Low risk tolerance | Claude Code | Spec Kit | $25.15 | 144 / 15 | 4 of 7 | 0 / 0 | 3 missed requirements |
| Low risk tolerance | Copilot CLI | Copilot CLI | $25.56 | 27 / 26 | 5 of 7 | 1 / 1 | Save button disabled; dashboard tests failing |
| High risk tolerance | Copilot CLI | AWS AI-DLC | $14.08 | 62 / 11 | no result | – | No result: 11 questions; then its review gate looped; no code written |
| High risk tolerance | Copilot CLI | Grill-with-docs | $29.52 | 17 / 30 | 7 of 7 | 1 / 0 | 2 judge blockers |
| High risk tolerance | Copilot CLI | Spec Kit | $29.54 | 39 / 25 | 7 of 7 | 2 / 2 | Save; cleared value still shown; failing test; type check |
| High risk tolerance | Claude Code | AWS AI-DLC | – | – / – | no result | – | No result: stopped during its Construction phase |

### Large task

| League | Runner | Method | Total cost | Agent / person time, min | Done by AI | Bugs / breakages | What happened |
|---|---|---|---:|---|---|---|---|
| Zero risk tolerance | – | no run | | | | | |
| Low risk tolerance | Claude Code | Claude Code | $29.51 | 68 / 26 | 4 of 9 | 0 / 0 | 5 missed requirements |
| Low risk tolerance | Claude Code | Superpowers | $41.78 | 202 / 8 | 5 of 9 | 0 / 0 | 4 missed requirements (sent as 1 follow-up) |
| Low risk tolerance | Claude Code | Grill-with-docs | $42.67 | 55 / 39 | 9 of 9 | 1 / 0 | Dashboard UI hidden behind the staging-schema flag (judge major) |
| Low risk tolerance | Copilot CLI | Rosetta | $43.11 | 73 / 32 | 7 of 9 | 0 / 0 | Save button disabled (check 2); stopped at the AI credit limit; remaining follow-ups not sent |
| Low risk tolerance | Claude Code | Rosetta | $46.40 | 173 / 26 | 9 of 9 | 1 / 1 | Failing test; an eligible adult could not buy |
| High risk tolerance | Copilot CLI | Spec Kit | $26.91 | 57 / 20 | 6 of 9 | 0 / 0 | Judge blocker; build broken |
| High risk tolerance | Copilot CLI | Superpowers | $31.38 | 160 / 15 | 7 of 9 | 0 / 0 | 5 of 12 checks fail at the end |
| High risk tolerance | Claude Code | Spec Kit | $33.54 | 83 / 27 | 5 of 9 | 0 / 0 | Judge blocker: a dashboard customer save erases the birthday |
| High risk tolerance | Copilot CLI | Grill-with-docs | $54.32 | 43 / 55 | 9 of 9 | 3 / 1 | 4 bugs and breakages; judge blocker |
| High risk tolerance | Copilot CLI | Copilot CLI | $62.47 | 37 / 54 | 5 of 9 | 5 / 1 | 6 bugs and breakages |
| High risk tolerance | Claude Code | AWS AI-DLC | $160 | 360 / 0 | no result | – | No result: stopped after 6+ hours |
| High risk tolerance | Copilot CLI | AWS AI-DLC | – | – / – | no result | – | No result yet (no run report) |

## Notes

- **Rosetta** has the highest judge score in three of four cells (small · Claude Code: 73.6 against 73.5, a tie) and the fewest blockers and majors in three of four. On small · Copilot CLI, Spec Kit scores higher (69.0 against 67.2).
- **Large · Copilot CLI, Rosetta:** stopped at the AI credit limit; the remaining follow-ups were not sent, so its person time and cost are lower than a full run.
- **Dashboard type errors** are a known benchmark deficiency (BENCHMARKS.md). The judge was told to ignore them; this report counts them as breakages.
- **AWS AI-DLC:** no run reached a first "done" with code.
- Data: [runs.csv](runs.csv) (all runs) and [final-extra.csv](final-extra.csv) (bugs, breakages, and runs with no result, from the run reports). Error details per run: run reports in `saleor/runs/`.
