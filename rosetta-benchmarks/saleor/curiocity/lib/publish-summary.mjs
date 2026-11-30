// Publishes the run's row into the tracked `saleor/reports/summary.md` and `runs.csv` by
// running collect-results.py (BENCHMARKS.md section 6 "Final table"). Shared by the
// `finalize` evaluator and by the `judge` evaluator: the judge runs AFTER `finalize` (D18) and
// writes `judge_*` into report.md only then, so it must publish again, otherwise the tracked
// summary and CSV keep the pre-judge row (empty judge columns) while report.md has the scores.
//
// No dependencies beyond the sibling libs (D6).
import { spawnSync } from 'node:child_process';
import { join, relative, sep } from 'node:path';
import * as bs from './bench-source.mjs';
import * as R from './report.mjs';
import { missingValuesForFolder } from './collect-results.mjs';

/** Runs collect-results.py the way BENCHMARKS.md section 6 says (with --out/--csv) and PARSES
 *  its stdout: the script exits 0 even when a run's report has "Missing values". Adds the
 *  §8 notes for every problem. Returns `true` when the script ran and this run's own folder
 *  has no missing value. BENCH_COLLECT_RESULTS_OUT/_CSV override the real, TRACKED paths so
 *  an offline test never overwrites the checked-in files. */
export function publishSummary(report, run) {
  try {
    const outPath = process.env.BENCH_COLLECT_RESULTS_OUT || join(bs.SB, 'reports', 'summary.md');
    const csvPath = process.env.BENCH_COLLECT_RESULTS_CSV || join(bs.SB, 'reports', 'runs.csv');
    const r = spawnSync(
      'python3',
      [join(bs.SB, 'scripts', 'collect-results.py'), '--out', outPath, '--csv', csvPath],
      { cwd: bs.REPO, encoding: 'utf8', timeout: 120_000 },
    );
    if (r.status !== 0) {
      R.addNote(report, `collect-results.py exited ${r.status}: ${(r.stderr || r.stdout || '').trim().slice(0, 300)}`);
      return false;
    }
    const thisRunFolder = relative(join(bs.SB, 'runs'), run).split(sep).join('/');
    const missing = missingValuesForFolder(r.stdout, thisRunFolder);
    if (missing.length) {
      R.addNote(
        report,
        `collect-results.py (exit 0) lists "Missing values" for THIS run's own folder (${thisRunFolder}): ` +
          missing.join('; ') +
          '. Exit 0 alone does not mean this report is complete; collect_results_ok reported as 0.',
      );
      return false;
    }
    return true;
  } catch (err) {
    R.addNote(report, `collect-results.py could not run: ${err && err.message ? err.message : err}`);
    return false;
  }
}
