// L3 (restored operator duty, method file step 10: "set S-CC-06 to done in EXPERIMENTS.md")
// -- the run-detail table's Status cell for this run's own row, and nothing else in the
// file: no other row, no other column, and no manual commentary already in that cell is
// ever overwritten once it already says "done" (idempotent on a rerun).
//
// No dependencies (D6).
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as bs from './bench-source.mjs';

/** `<SB>/../EXPERIMENTS.md` (rosetta-benchmarks/saleor/EXPERIMENTS.md) by default;
 *  `BENCH_EXPERIMENTS_MD` overrides it so an offline test never writes the real, tracked
 *  file. */
export function experimentsMdPath() {
  return process.env.BENCH_EXPERIMENTS_MD || join(bs.SB, 'EXPERIMENTS.md');
}

/** Sets the Status cell of the run-detail row for `runId` (the table under "## 2. Run
 *  list", one row per run: `| # | \`<runId>\` | Task | Runner | Model·effort | Method |
 *  Run folder | Status |`) to "done" -- touching only that one cell, never any other row
 *  or column. A no-op (returns false, writes nothing) when the cell already starts with
 *  "done": a prior run may have recorded real commentary there (a rerun note, scores,
 *  follow-up counts), and this must never be clobbered just because the automation ran
 *  again. Throws if the file has no detail row for `runId` (the summary-table row near the
 *  top of EXPERIMENTS.md that also contains the bare run ID is a different table and is
 *  never matched here, because this regex requires exactly 6 more `|`-separated columns
 *  between the run-id cell and the status cell, which only the detail table's row has). */
export function setRunStatusDone(path, runId) {
  const text = readFileSync(path, 'utf8');
  const rowRe = new RegExp(`^(\\|[^|\\n]*\\|\\s*\`${runId}\`\\s*\\|(?:[^|\\n]*\\|){5})([^|\\n]*)(\\|\\s*)$`, 'm');
  const m = rowRe.exec(text);
  if (!m) throw new Error(`EXPERIMENTS.md: no run-detail row for ${runId}`);
  if (/^\s*done\b/i.test(m[2])) return false; // already done -- do not touch this run's row
  const updated = text.slice(0, m.index) + m[1] + ' done ' + m[3] + text.slice(m.index + m[0].length);
  writeFileSync(path, updated);
  return true;
}
