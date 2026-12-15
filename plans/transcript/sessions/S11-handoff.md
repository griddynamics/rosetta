# S11 handoff - test top-up and final-trial defect fixes
`T` = src/rosettify/src/commands/transcript; tests under src/rosettify/tests.
## AC matrix
All 185 ACs of the 71 TRNS ids: a test file names the id number and the AC number (file-level match, scripted; no id missing). 47 ACs are named as `AC<n>:` inside a describe that carries the id, not as `<id>.AC<n>`. Not renamed.
## Fixes (trial `agents/TEMP/transcript/loop/4/trial-report.md`), each with a test
- (a) EPIPE: `frontends/cli.ts` `onStdoutError` on `process.stdout` in `runCli`: EPIPE exits 0 silently; other stdout errors print one sanitized JSON line, exit 1. e2e: `| head -c 10`, stderr empty, no stack trace.
- (b) Empty `turns`: cause was the budget cut (main turn rows collapsed to `turn_ranges`, cut step 5) while `cut` was left out because `--sections turns` excluded it. `engine/budget.ts` now returns `cut` in a narrowed call whenever steps were applied (nothing cut: no `cut`, as before). Unit: budget-steps; e2e: `--sections turns --budget-bytes 3000`.
- (c) `heuristics/shell.ts`: file targets containing `$name` or `${` are dropped.
- (d) `>>`, `&>>`, `tee -a` give op `append` (method stays `shell-heuristic`); repetition `WRITE_OPS` excludes it, so no rewrite. Additive: `append` added to `Artifact.op`, schema enum, `ShellOp`, and `FILE_COUNTED_OPS` (still counted as a file write in stats).
## Contract (additive)
`op: "append"` in aggregates files / `file_op` facets; `cut` may now appear when `sections` omits it.
## Gate
typecheck, typecheck:tests, build green; npm test 2943 passed (3 runs); test:coverage 97.91 stmts / 93.69 branches / 98.91 funcs / 98.76 lines; test:perf only the known-red extract RSS ratio (1.693); run-extract.py 5: 8 sessions exit 0.
## Not done
Reviewer subagent pass (S11 step 2) and `coding-flow-state.md` update not done here; no version bump, no commit, no requirement-doc edits. Existing test `tee -a` expectation changed from write to append. Requirement text for FR-TRNS-0078 does not mention append: the doc needs a sentence.
## Final fix round
- Tests: EPIPE e2e assert CLI status via PIPESTATUS (output over 64 KB); `--sections turns` pins `cut` naming turns; real tests for 0015.AC1 (97 subs) and AC3 (eval folder, sibling excluded); ROSETTIFY_LOG restored; Math.random removed.
- Help: schemas topic names `help transcript --topic schemas` and `transcript --help --topic schemas` (e2e checks both); field note defines path classes `mixed`, `opaque`.
- Claude thread rows lacked time/output_chars/cache_read_share under `--area`: diagnostics are counted in the area, so rows left them out silently. Now kept when the area names the whole thread; a range area gives an `anomaly` warning naming the threads.
- Codex continuation file as path: `dialects/codex.ts` discover reads from the thread's earliest file, warning names it; turns, time equal the root-path run.
- Spawn-row cut call is narrower: `top_n: 1` (additive `CutCall.top_n`), or first half of rows by parent range when top_n is already 1.
- Gate: 2953 tests; coverage 97.92/93.65/98.91/98.75; perf only the known red (ratio 1.728); run-extract 6: 8 sessions exit 0.
