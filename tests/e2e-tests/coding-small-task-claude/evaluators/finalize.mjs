#!/usr/bin/env node
// Record helper costs in report section 8 and publish the run in the summary table.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as bs from '../lib/bench-source.mjs';
import * as R from '../lib/report.mjs';
import { reportContext, helperCost, incompleteEvaluation } from '../lib/finish-report.mjs';
import { HELPER_MODEL } from '../lib/claude-helper.mjs';
import { publishSummary } from '../lib/publish-summary.mjs';
import { experimentsMdPath, setRunStatusDone } from '../lib/experiments.mjs';

const METHOD = 'rosetta-flow'; // this case's method-folder name, same constant as evaluators/judge.mjs
const RUNNER = 'claude-code';
const TASK = 'small';

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  const ctx = reportContext(JSON.parse(raw));
  const { RUN, REPORT } = ctx;

  if (process.argv.includes('--verify')) {
    const missing = incompleteEvaluation(ctx);
    R.replaceNote(REPORT, 'Evaluation incomplete', missing.join(', '));
    if (missing.length) throw new Error(`Evaluation incomplete: ${missing.join(', ')}. Use resume.mjs with the saved run.`);
    process.stdout.write(JSON.stringify({ values: [{ name: 'evaluation_complete', value: 100 }] }));
    return;
  }

  const path = join(RUN, 'session', 'after-run-cost.jsonl');
  const afterRunCost = existsSync(path) ? readFileSync(path, 'utf8').trim().split('\n').reduce((sum, line) => sum + Number(line), 0) : 0;
  R.replaceNote(
    REPORT, 'Helper sessions',
    `(${HELPER_MODEL}: classifier, simulated product owner, hidden-question grader, operator ` +
      `check, after-run checks) cost $${Math.round((helperCost(ctx) + afterRunCost) * 100) / 100} in total. Not part of ` +
      'this run\'s usage.', ' ',
  );

  // R7 + judge re-publish: see lib/publish-summary.mjs (the judge evaluator calls it again).
  const collectOk = publishSummary(REPORT, RUN, { archived: ctx.archived });

  // L3 (restored operator duty, method file step 10: "set S-CC-06 to done in EXPERIMENTS.md")
  // -- only once the report itself is actually "done" (same gate as the other end-of-run
  // writes below; a run that is not "done" must not have its EXPERIMENTS.md row flipped).
  let experimentsOk = true;
  if (!ctx.archived && R.getField(REPORT, 'status') === 'done') {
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
