#!/usr/bin/env node
// Save step 10 outputs first, then fill the report. An incomplete save is
// informational and remains retryable when teardown runs.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { setFields } from '../lib/report.mjs';
import {
  finishQuestions, questionFields, reportAlreadyDone, reportContext, runReportFinish, runSave, updateFinalUsage,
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
    setFields(ctx.REPORT, questionFields(ctx.state));
    updateFinalUsage(ctx);
  } else runReportFinish(ctx);
  values.push({ name: 'report_ok', value: 100 });
  return values;
}

if (process.argv.includes('--teardown')) {
  // Setup publishes this file only after creating the current trial's report.
  const ctrlDir = process.env.CURIOCITY_CTRL_DIR;
  if (ctrlDir && existsSync(join(ctrlDir, 'saleor-trial.json'))) saveAndReport(reportContext());
} else {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  const ctx = reportContext(JSON.parse(raw));
  process.stdout.write(JSON.stringify({ values: saveAndReport(ctx) }));
}
