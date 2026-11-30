#!/usr/bin/env node
// `external` evaluator: the after-run checks (bench-run.py :689-695 / checks/auto/after-run.md)
// — tests, cleanup, red flags, the agent's claims, size of the change, the dashboard
// type-check deficiency note. Third in the evaluator order, after `report` (so report.md's
// data block and notes already exist for after-run.md's own edits to build on).
//
// bench-run.py only ran these when `status == "done"`; this evaluator does the same,
// reading the `status` field `report.mjs` just wrote.
//
// No dependencies (D6).
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import * as bs from '../lib/bench-source.mjs';
import * as H from '../lib/claude-helper.mjs';
import * as R from '../lib/report.mjs';
import { baseEnv } from '../lib/shell.mjs';
import { RUN, REPORT, methodVars } from '../lib/finish-report.mjs';

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  JSON.parse(raw || '{}');

  const status = R.getField(REPORT, 'status');
  if (status !== 'done') {
    process.stdout.write(JSON.stringify({ values: [{ name: 'after_run_ran', value: 0 }] }));
    R.addNote(REPORT, `After-run checks skipped: status is "${status}", not "done" (bench-run.py :690 only runs them on a completed run).`);
    return;
  }

  const v = methodVars();
  const env = H.helperEnv(baseEnv());
  const prompt =
    `Follow this file: ${join(bs.AUTO, 'after-run.md')}\n\nRun report: ${REPORT}\nRun folder: ${RUN}\n` +
    `Workspace (three repos): ${v.BENCH_DIR}\nMethod file: ${join(bs.SB, 'methods', 'rosetta-flow.md')}\n` +
    `BENCHMARKS.md: ${bs.BENCHMARKS_MD}\nStart tag: rosetta-v1\n`;
  try {
    // S6 fix round item 5: explicit margin under the evaluator's own `timeoutSec` (28800s
    // / 8h in config.json) — the last real Python run's after-run phase took ~4h (F8); 6h
    // leaves headroom for this call while still being comfortably under the outer cap.
    const { result: reply, costUsd } = H.session(prompt, [], [bs.SB, v.BENCH_DIR], env, { effort: 'high', timeoutMs: 6 * 3600_000 });
    mkdirSync(join(RUN, 'session'), { recursive: true });
    appendFileSync(join(RUN, 'session', 'after-run-cost.jsonl'), JSON.stringify(costUsd ?? 0) + '\n');
    const ok = /after-run: done/.test(reply);
    R.addNote(REPORT, `After-run checks (helper session): ${reply.trim().split('\n').pop() || '(no reply)'}`);
    process.stdout.write(JSON.stringify({ values: [{ name: 'after_run_ran', value: 100 }, { name: 'after_run_ok', value: ok ? 100 : 0 }], costUsd }));
  } catch (err) {
    process.stderr.write(`after-run evaluator warning: ${err && err.message ? err.message : err}\n`);
    R.addNote(REPORT, `After-run checks could not run: ${err && err.message ? err.message : err}`);
    process.stdout.write(JSON.stringify({ values: [{ name: 'after_run_ran', value: 0 }] }));
  }
}

main();
