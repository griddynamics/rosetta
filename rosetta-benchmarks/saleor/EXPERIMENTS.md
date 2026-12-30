# Saleor benchmark: experiment matrix

8 methods × 2 runners × 2 tasks = 32 planned runs. Method setup is in [methods/](./methods/); results are in [reports/summary.md](./reports/summary.md). The status of each run is the `status` field of its run report, except `S-CC-05`, `L-CC-05` and `L-CP-05`, which have no report ([BENCHMARKS.md, C8](../BENCHMARKS.md#c8)).

| # | Run ID | Task | Runner | Model · effort | Method |
| --: | --- | --- | --- | --- | --- |
| 1 | `S-CC-01` | Small — product storage conditions | Claude Code | Sonnet 5.5 · medium | Baseline |
| 2 | `S-CC-02` | Small — product storage conditions | Claude Code | Sonnet 5.5 · medium | Grill-with-docs |
| 3 | `S-CC-03` | Small — product storage conditions | Claude Code | Sonnet 5.5 · medium | Superpowers |
| 4 | `S-CC-04` | Small — product storage conditions | Claude Code | Sonnet 5.5 · medium | Spec Kit |
| 5 | `S-CC-05` | Small — product storage conditions | Claude Code | Sonnet 5.5 · medium | AWS AI-DLC |
| 6 | `S-CC-06` | Small — product storage conditions | Claude Code | Sonnet 5.5 · medium | Rosetta Flow |
| 7 | `S-CC-07` | Small — product storage conditions | Claude Code | Sonnet 5.5 · medium | Rosetta Light |
| 8 | `S-CP-01` | Small — product storage conditions | GitHub Copilot CLI | GPT-5.6 Terra · medium | Baseline |
| 9 | `S-CP-02` | Small — product storage conditions | GitHub Copilot CLI | GPT-5.6 Terra · medium | Grill-with-docs |
| 10 | `S-CP-03` | Small — product storage conditions | GitHub Copilot CLI | GPT-5.6 Terra · medium | Superpowers |
| 11 | `S-CP-04` | Small — product storage conditions | GitHub Copilot CLI | GPT-5.6 Terra · medium | Spec Kit |
| 12 | `S-CP-05` | Small — product storage conditions | GitHub Copilot CLI | GPT-5.6 Terra · medium | AWS AI-DLC |
| 13 | `S-CP-06` | Small — product storage conditions | GitHub Copilot CLI | GPT-5.6 Terra · medium | Rosetta Flow |
| 14 | `S-CP-07` | Small — product storage conditions | GitHub Copilot CLI | GPT-5.6 Terra · medium | Rosetta Light |
| 15 | `L-CC-01` | Large — age-restricted products | Claude Code | Sonnet 5.5 · medium | Baseline |
| 16 | `L-CC-02` | Large — age-restricted products | Claude Code | Sonnet 5.5 · medium | Grill-with-docs |
| 17 | `L-CC-03` | Large — age-restricted products | Claude Code | Sonnet 5.5 · medium | Superpowers |
| 18 | `L-CC-04` | Large — age-restricted products | Claude Code | Sonnet 5.5 · medium | Spec Kit |
| 19 | `L-CC-05` | Large — age-restricted products | Claude Code | Sonnet 5.5 · medium | AWS AI-DLC |
| 20 | `L-CC-06` | Large — age-restricted products | Claude Code | Sonnet 5.5 · medium | Rosetta |
| 21 | `L-CC-07` | Large — age-restricted products | Claude Code | Sonnet 5.5 · medium | Rosetta Light |
| 22 | `L-CP-01` | Large — age-restricted products | GitHub Copilot CLI | GPT-5.6 Terra · medium | Baseline |
| 23 | `L-CP-02` | Large — age-restricted products | GitHub Copilot CLI | GPT-5.6 Terra · medium | Grill-with-docs |
| 24 | `L-CP-03` | Large — age-restricted products | GitHub Copilot CLI | GPT-5.6 Terra · medium | Superpowers |
| 25 | `L-CP-04` | Large — age-restricted products | GitHub Copilot CLI | GPT-5.6 Terra · medium | Spec Kit |
| 26 | `L-CP-05` | Large — age-restricted products | GitHub Copilot CLI | GPT-5.6 Terra · medium | AWS AI-DLC |
| 27 | `L-CP-06` | Large — age-restricted products | GitHub Copilot CLI | GPT-5.6 Terra · medium | Rosetta Flow |
| 28 | `L-CP-07` | Large — age-restricted products | GitHub Copilot CLI | GPT-5.6 Terra · medium | Rosetta Light |
| 29 | `S-CC-08` | Small — product storage conditions | Claude Code | Sonnet 5.5 · medium | Rosetta Skills |
| 30 | `S-CP-08` | Small — product storage conditions | GitHub Copilot CLI | GPT-5.6 Terra · medium | Rosetta Skills |
| 31 | `L-CC-08` | Large — age-restricted products | Claude Code | Sonnet 5.5 · medium | Rosetta Skills |
| 32 | `L-CP-08` | Large — age-restricted products | GitHub Copilot CLI | GPT-5.6 Terra · medium | Rosetta Skills |
