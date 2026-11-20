#!/usr/bin/env node
// `external` evaluator: the §8 helper-cost note (bench-run.py :696-697) + collect-results.py
// (bench-run.py :698 / rosetta-flow.md step 10's "check that your run shows up"). Last in
// the evaluator order (plan "Evaluators: side effects by design").
//
// No dependencies (D6).
import { spawnSync } from 'node:child_process';
import { join, relative, sep } from 'node:path';
import * as bs from '../lib/bench-source.mjs';
import * as R from '../lib/report.mjs';
import { REPORT, RUN, loadControllerState } from '../lib/finish-report.mjs';
import { HELPER_MODEL } from '../lib/claude-helper.mjs';
import { missingValuesForFolder } from '../lib/collect-results.mjs';
import { experimentsMdPath, setRunStatusDone } from '../lib/experiments.mjs';

const METHOD = 'rosetta-flow'; // this case's method-folder name, same constant as evaluators/judge.mjs
const RUNNER = 'claude-code';
const TASK = 'small';

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  JSON.parse(raw || '{}');

  const state = loadControllerState() || {};
  R.addNote(
    REPORT,
    `Helper sessions (${HELPER_MODEL}: classifier, simulated product owner, hidden-question grader, operator ` +
      `check, after-run checks) cost $${Math.round((state.helperCostUsd || 0) * 100) / 100} in total. Not part of ` +
      'this run\'s usage (same rule as bench-run.py §8).',
  );

  let collectOk = true;
  try {
    // R7: run it the way BENCHMARKS.md section 6 "Final table" says, with --out/--csv (not
    // bare), and PARSE its stdout -- the script exits 0 even when a run's report has
    // "Missing values" (collect-results.py's own `load()`: a missing required field is only
    // ever a warning, never a non-zero exit).
    // BENCH_COLLECT_RESULTS_OUT/_CSV override the real, TRACKED production paths (R6-style
    // safety: an offline test of this evaluator must never overwrite the checked-in
    // `saleor/reports/summary.md`/`runs.csv`).
    const outPath = process.env.BENCH_COLLECT_RESULTS_OUT || join(bs.SB, 'reports', 'summary.md');
    const csvPath = process.env.BENCH_COLLECT_RESULTS_CSV || join(bs.SB, 'reports', 'runs.csv');
    const r = spawnSync(
      'python3',
      [join(bs.SB, 'scripts', 'collect-results.py'), '--out', outPath, '--csv', csvPath],
      { cwd: bs.REPO, encoding: 'utf8', timeout: 120_000 },
    );
    if (r.status !== 0) {
      collectOk = false;
      R.addNote(REPORT, `collect-results.py exited ${r.status}: ${(r.stderr || r.stdout || '').trim().slice(0, 300)}`);
    } else {
      const thisRunFolder = relative(join(bs.SB, 'runs'), RUN).split(sep).join('/');
      const missing = missingValuesForFolder(r.stdout, thisRunFolder);
      if (missing.length) {
        collectOk = false;
        R.addNote(
          REPORT,
          `collect-results.py (exit 0) lists "Missing values" for THIS run's own folder (${thisRunFolder}): ` +
            missing.join('; ') +
            '. Exit 0 alone does not mean this report is complete; collect_results_ok reported as 0.',
        );
      }
    }
  } catch (err) {
    collectOk = false;
    R.addNote(REPORT, `collect-results.py could not run: ${err && err.message ? err.message : err}`);
  }

  // L3 (restored operator duty, method file step 10: "set S-CC-06 to done in EXPERIMENTS.md")
  // -- only once the report itself is actually "done" (same gate as the other end-of-run
  // writes below; a run that is not "done" must not have its EXPERIMENTS.md row flipped).
  let experimentsOk = true;
  if (R.getField(REPORT, 'status') === 'done') {
    try {
      const { runId } = bs.runSection(METHOD, RUNNER, TASK);
      const path = experimentsMdPath();
      const changed = setRunStatusDone(path, runId);
      R.addNote(REPORT, `EXPERIMENTS.md: ${runId}'s Status cell ${changed ? 'set to "done"' : 'already "done" (left unchanged)'} (${path}).`);
    } catch (err) {
      experimentsOk = false;
      R.addNote(REPORT, `EXPERIMENTS.md could not be updated: ${err && err.message ? err.message : err}`);
    }
  }

  process.stdout.write(JSON.stringify({ values: [{ name: 'finalize_ok', value: 100 }, { name: 'collect_results_ok', value: collectOk ? 100 : 0 }, { name: 'experiments_md_ok', value: experimentsOk ? 100 : 0 }] }));
}

main();
