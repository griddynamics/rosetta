#!/usr/bin/env node
// Save trial evidence, publish the benchmark report, or verify evaluation completion.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as bs from '../lib/bench-source.mjs';
import * as R from '../lib/report.mjs';
import { HELPER_MODEL } from '../lib/claude-helper.mjs';
import { experimentsMdPath, setRunStatusDone } from '../lib/experiments.mjs';
import { publishSummary } from '../lib/publish-summary.mjs';
import {
  finishQuestions, helperCost, incompleteEvaluation, questionFields, reportAlreadyDone, reportContext, runReportFinish, runSave, updateFinalUsage,
} from '../lib/finish-report.mjs';

function saveAndReport(ctx) {
  finishQuestions(ctx);
  const values = [];
  try {
    const { skipped, complete } = runSave(ctx);
    values.push({ name: 'save_ok', value: 100 }, { name: 'save_skipped', value: skipped ? 100 : 0 },
      { name: 'save_complete', value: skipped || complete ? 100 : 0 });
  } catch (err) {
    process.stderr.write(`Save warning: ${err.message}\n`);
    values.push({ name: 'save_ok', value: 0 });
  }
  if (reportAlreadyDone(ctx)) {
    R.setFields(ctx.REPORT, questionFields(ctx.state));
    updateFinalUsage(ctx);
  } else runReportFinish(ctx);
  values.push({ name: 'report_ok', value: 100 });
  return values;
}

function publishReport(ctx) {
  const { RUN, REPORT } = ctx;
  const path = join(RUN, 'session', 'after-run-cost.jsonl');
  const afterRunCost = existsSync(path) ? readFileSync(path, 'utf8').trim().split('\n').reduce((sum, line) => sum + Number(line), 0) : 0;
  R.replaceNote(
    REPORT, 'Helper sessions',
    `(${HELPER_MODEL}: classifier, simulated product owner, hidden-question grader, operator ` +
      `check, after-run checks) cost $${Math.round((helperCost(ctx) + afterRunCost) * 100) / 100} in total. Not part of ` +
      'this run\'s usage.', ' ',
  );

  const collectOk = publishSummary(REPORT, RUN, { archived: ctx.archived });

  let experimentsOk = true;
  if (!ctx.archived && R.getField(REPORT, 'status') === 'done') {
    try {
      const { runId } = bs.runSection('rosetta-flow', 'claude-code', 'small');
      const path = experimentsMdPath();
      const changed = setRunStatusDone(path, runId);
      R.addNote(REPORT, `EXPERIMENTS.md: ${runId}'s Status cell ${changed ? 'set to "done"' : 'already "done" (left unchanged)'} (${path}).`);
    } catch (err) {
      experimentsOk = false;
      R.addNote(REPORT, `EXPERIMENTS.md could not be updated: ${err && err.message ? err.message : err}`);
    }
  }

  return [
    { name: 'finalize_ok', value: 100 },
    { name: 'collect_results_ok', value: collectOk ? 100 : 0 },
    { name: 'experiments_md_ok', value: experimentsOk ? 100 : 0 },
  ];
}

function verifyEvaluation(ctx) {
  const missing = incompleteEvaluation(ctx);
  R.replaceNote(ctx.REPORT, 'Evaluation incomplete', missing.join(', '));
  if (missing.length) {
    throw new Error(`Evaluation incomplete: ${missing.join(', ')}. Use resume.mjs with the saved run.`);
  }
  return [{ name: 'evaluation_complete', value: 100 }];
}

const mode = process.argv[2];
if (mode === '--teardown') {
  // Setup publishes this file only after creating the current trial's report.
  const ctrlDir = process.env.CURIOCITY_CTRL_DIR;
  if (ctrlDir && existsSync(join(ctrlDir, 'saleor-trial.json'))) saveAndReport(reportContext());
} else {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  const ctx = reportContext(JSON.parse(raw));
  let values;
  switch (mode) {
    case '--publish': values = publishReport(ctx); break;
    case '--verify': values = verifyEvaluation(ctx); break;
    case undefined: values = saveAndReport(ctx); break;
    default: throw new Error(`Unknown report mode: ${mode}`);
  }
  process.stdout.write(JSON.stringify({ values }));
}
