// Publishes the run's row into the tracked `saleor/reports/summary.md` and `runs.csv` by
// running collect-results.py (BENCHMARKS.md section 6 "Final table"). Shared by the
// `finalize` evaluator and by the `judge` evaluator: the judge runs AFTER `finalize` (D18) and
// writes `judge_*` into report.md only then, so it must publish again, otherwise the tracked
// summary and CSV keep the pre-judge row (empty judge columns) while report.md has the scores.
//
// No dependencies beyond the sibling libs (D6).
import { realpathSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, relative, sep } from 'node:path';
import * as bs from './bench-source.mjs';
import * as R from './report.mjs';

const MISSING_VALUES_MARKER = '## Missing values (fill them in the report)';

/** Every "Missing values" bullet whose folder is exactly `relFolder` (POSIX-style, no
 *  leading/trailing slash, e.g. "small-storage-conditions/claude-code/rosetta-flow" --
 *  collect-results.py's own `rel = rep.parent.relative_to(RUNS)`, printed with `/` on any
 *  platform it runs on). Returns `[]` when the script printed no such section at all (every
 *  report had every required field) or named a different folder. */
export function missingValuesForFolder(stdout, relFolder) {
  const idx = (stdout || '').indexOf(MISSING_VALUES_MARKER);
  if (idx === -1) return [];
  const section = stdout.slice(idx + MISSING_VALUES_MARKER.length);
  const prefix = `- ${relFolder}/report.md:`;
  return section
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith(prefix));
}

/** Runs collect-results.py the way BENCHMARKS.md section 6 says (with --out/--csv) and PARSES
 *  its stdout: the script exits 0 even when a run's report has "Missing values". Adds the
 *  §8 notes for every problem. Returns `true` when the script ran and this run's own folder
 *  has no missing value. BENCH_COLLECT_RESULTS_OUT/_CSV override the real, TRACKED paths so
 *  an offline test never overwrites the checked-in files. */
export function publishSummary(report, run, { archived = false } = {}) {
  try {
    let thisRunFolder = 'small-storage-conditions/claude-code/rosetta-flow';
    let selection = ['--scc06-report', report];
    if (!archived) {
      const runsRoot = realpathSync(process.env.BENCH_COLLECT_RESULTS_RUNS || join(bs.SB, 'runs'));
      thisRunFolder = relative(runsRoot, realpathSync(run)).split(sep).join('/');
      if (thisRunFolder.split('/').length !== 3 || thisRunFolder.startsWith('../') ||
          realpathSync(join(runsRoot, thisRunFolder, 'report.md')) !== realpathSync(report)) {
        R.replaceNote(report, 'Summary publication', `Run is outside the collector's <task>/<runner>/<method>/report.md paths under ${runsRoot}.`);
        return false;
      }
      selection = ['--runs', runsRoot];
    }
    const output = archived ? join(run, 'session') : join(bs.SB, 'reports');
    const outPath = archived ? join(output, 'summary.md') : process.env.BENCH_COLLECT_RESULTS_OUT || join(output, 'summary.md');
    const csvPath = archived ? join(output, 'runs.csv') : process.env.BENCH_COLLECT_RESULTS_CSV || join(output, 'runs.csv');
    const r = spawnSync(
      'python3',
      [join(bs.SB, 'scripts', 'collect-results.py'), ...selection, '--out', outPath, '--csv', csvPath],
      { cwd: bs.REPO, encoding: 'utf8', timeout: 120_000 },
    );
    if (r.status !== 0) {
      R.addNote(report, `collect-results.py exited ${r.status}: ${(r.stderr || r.stdout || '').trim().slice(0, 300)}`);
      return false;
    }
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
    if (archived) R.replaceNote(report, 'Summary publication', 'Published session/summary.md and session/runs.csv for this saved run.');
    return true;
  } catch (err) {
    R.addNote(report, `collect-results.py could not run: ${err && err.message ? err.message : err}`);
    return false;
  }
}
