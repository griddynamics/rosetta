// R7: pure parsing helper for `collect-results.py`'s stdout (BENCHMARKS.md section 6 "Final
// table": `python3 .../collect-results.py --out .../summary.md --csv .../runs.csv`). The
// script exits 0 even when a run's data block is missing required fields -- it only prints
// them under a "## Missing values (fill them in the report)" section, one bullet per report,
// exactly `- <folder>/report.md: empty <fields...>` (collect-results.py's own `load()`:
// `warnings.append(f"{rel}/report.md: empty {', '.join(missing)}")`, `rel` = the run's folder
// relative to `saleor/runs/`). `evaluators/finalize.mjs` must not treat "exit 0" as "this
// run's report is complete" -- it has to actually read this section for ITS OWN folder.
//
// No dependencies (D6).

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
