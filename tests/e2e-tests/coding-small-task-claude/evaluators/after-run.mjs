#!/usr/bin/env node
// After save-and-publish.mjs records a completed run, apply checks/auto/after-run.md to its artifacts.
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import * as bs from '../lib/bench-source.mjs';
import * as H from '../lib/claude-helper.mjs';
import * as R from '../lib/report.mjs';
import { baseEnv } from '../lib/shell.mjs';
import { reportContext } from '../lib/finish-report.mjs';

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  const v = reportContext(JSON.parse(raw));
  const { RUN, REPORT } = v;

  const status = R.getField(REPORT, 'status');
  if (status !== 'done') {
    process.stdout.write(JSON.stringify({ values: [{ name: 'after_run_ran', value: 0 }] }));
    R.addNote(REPORT, `After-run checks skipped: status is "${status}", not "done".`);
    return;
  }

  const env = H.helperEnv(baseEnv(v));
  // An interrupted recovery can be retried without counting partially written
  // Done-when rows twice. The original report is the starting point for each attempt.
  mkdirSync(join(RUN, 'session'), { recursive: true });
  const stage = mkdtempSync(join(RUN, 'session', 'after-run-'));
  const workingReport = join(stage, 'report.md');
  copyFileSync(REPORT, workingReport);
  const prompt =
    `Follow this file: ${join(bs.AUTO, 'after-run.md')}\n\nRun report: ${workingReport}\nRun folder: ${RUN}\n` +
    `Workspace (three repos): ${v.BENCH_DIR}\nMethod file: ${join(bs.SB, 'methods', 'rosetta-flow.md')}\n` +
    `BENCHMARKS.md: ${bs.BENCHMARKS_MD}\nStart tag: rosetta-v1\n`;
  try {
    // S6 fix round item 5: explicit margin under the evaluator's own `timeoutSec` (28800s
    // / 8h in config.json) — the last real Python run's after-run phase took ~4h (F8); 6h
    // leaves headroom for this call while still being comfortably under the outer cap.
    const { result: reply, costUsd } = H.session(prompt, [], [bs.SB, v.BENCH_DIR, RUN], env, { effort: 'high', timeoutMs: 6 * 3600_000 });
    mkdirSync(join(RUN, 'session'), { recursive: true });
    appendFileSync(join(RUN, 'session', 'after-run-cost.jsonl'), JSON.stringify(costUsd ?? 0) + '\n');
    const outcome = reply.trim().split('\n').pop();
    const ok = outcome === 'after-run: done' && ['yes', 'no'].includes(R.getField(workingReport, 'tests_pass'));
    if (ok) {
      R.replaceNote(workingReport, 'After-run checks could not run', '');
      R.replaceNote(workingReport, 'After-run checks (helper session)', outcome);
      renameSync(workingReport, REPORT);
    } else {
      R.replaceNote(REPORT, 'After-run checks (helper session)', outcome || '(no reply)');
    }
    process.stdout.write(JSON.stringify({ values: [{ name: 'after_run_ran', value: 100 }, { name: 'after_run_ok', value: ok ? 100 : 0 }], costUsd }));
  } catch (err) {
    process.stderr.write(`after-run evaluator warning: ${err && err.message ? err.message : err}\n`);
    R.replaceNote(REPORT, 'After-run checks could not run', err.message);
    process.stdout.write(JSON.stringify({ values: [{ name: 'after_run_ran', value: 0 }] }));
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

main();
