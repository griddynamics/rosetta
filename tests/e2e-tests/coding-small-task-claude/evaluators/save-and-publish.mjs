#!/usr/bin/env node
// Save trial evidence and publish its final Markdown and CSV results.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as R from '../lib/report.mjs';
import { SB } from '../lib/bench-source.mjs';
import { HELPER_MODEL } from '../lib/claude-helper.mjs';
import { readSavedScore } from '../lib/judge.mjs';
import {
  afterRunComplete, finishQuestions, helperCost, questionFields, reportAlreadyDone, reportContext, runReportFinish, runSave, updateFinalUsage,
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

export function publishReport(ctx, { requireJudge = true } = {}) {
  const { RUN, REPORT, sessionId } = ctx;
  const sessionDir = join(RUN, 'session');
  const costsPath = join(sessionDir, 'after-run-cost.jsonl');
  const charges = existsSync(costsPath) ? readFileSync(costsPath, 'utf8').trim().split('\n') : [];
  const cost = charges.reduce((sum, line) => sum + Number(line), helperCost(ctx));
  R.replaceNote(
    REPORT, 'Helper sessions',
    `(${HELPER_MODEL}: classifier, simulated product owner, hidden-question grader, operator ` +
      `check, after-run checks) cost $${Math.round(cost * 100) / 100} in total. Not part of this run's usage.`, ' ',
  );

  const missing = [];
  if (!existsSync(join(sessionDir, '.save-done'))) missing.push('saved artifacts');
  if (!afterRunComplete(REPORT)) missing.push('after-run checks');
  if (requireJudge) {
    try {
      const fields = readSavedScore(RUN, sessionId);
      if (!fields || !Object.entries(fields).every(([key, value]) => R.getField(REPORT, key) === String(value))) {
        missing.push('validated judge score');
      }
    } catch (error) {
      missing.push(error.message);
    }
  }

  // The collector writes the available metrics even when required fields are missing.
  const result = spawnSync('python3', [
    join(SB, 'scripts', 'collect-results.py'), '--scc06-report', REPORT,
    '--out', join(sessionDir, 'summary.md'), '--csv', join(sessionDir, 'runs.csv'),
  ], { encoding: 'utf8', timeout: 120_000 });
  if (result.status !== 0) {
    const reason = result.error?.message || result.stderr?.trim().split('\n').at(-1) || `exit ${result.status ?? result.signal}`;
    missing.push(`summary publication: ${reason}`);
  }
  R.replaceNote(REPORT, 'Evaluation incomplete', missing.join(', '));
  if (missing.length) throw new Error(`Evaluation incomplete: ${missing.join(', ')}. See the saved report and retry with resume.mjs.`);

  return [
    { name: 'finalize_ok', value: 100 },
    { name: 'collect_results_ok', value: 100 },
    ...(requireJudge ? [{ name: 'judge_published', value: 100 }, { name: 'evaluation_complete', value: 100 }] : []),
  ];
}

async function main() {
  const mode = process.argv[2];
  if (mode === '--teardown') {
    // Setup publishes this file only after creating the current trial's report.
    const ctrlDir = process.env.CURIOCITY_CTRL_DIR;
    if (ctrlDir && existsSync(join(ctrlDir, 'saleor-trial.json'))) saveAndReport(reportContext());
    return;
  }
  if (mode !== undefined && mode !== '--publish') throw new Error(`Unknown report mode: ${mode}`);
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  const ctx = reportContext(JSON.parse(raw));
  const values = mode === '--publish' ? publishReport(ctx) : saveAndReport(ctx);
  process.stdout.write(JSON.stringify({ values }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
