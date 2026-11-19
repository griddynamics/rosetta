#!/usr/bin/env node
// `external` evaluator: the §8 helper-cost note (bench-run.py :696-697) + collect-results.py
// (bench-run.py :698 / rosetta-flow.md step 10's "check that your run shows up"). Last in
// the evaluator order (plan "Evaluators: side effects by design").
//
// No dependencies (D6).
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import * as bs from '../lib/bench-source.mjs';
import * as R from '../lib/report.mjs';
import { REPORT, loadControllerState } from '../lib/finish-report.mjs';
import { HELPER_MODEL } from '../lib/claude-helper.mjs';

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  JSON.parse(raw || '{}');

  const state = loadControllerState() || {};
  R.addNote(
    REPORT,
    `Helper sessions (${HELPER_MODEL}: classifier, simulated product owner, hidden-question grader, operator ` +
      `check, after-run checks) cost $${Math.round((state.helperCostUsd || 0) * 100) / 100} in total. Not part of ` +
      'this run\'s usage (same rule as bench-run.py §8).',
  );

  let collectOk = true;
  try {
    const r = spawnSync('python3', [join(bs.SB, 'scripts', 'collect-results.py')], { cwd: bs.REPO, encoding: 'utf8', timeout: 120_000 });
    if (r.status !== 0) {
      collectOk = false;
      R.addNote(REPORT, `collect-results.py exited ${r.status}: ${(r.stderr || r.stdout || '').trim().slice(0, 300)}`);
    }
  } catch (err) {
    collectOk = false;
    R.addNote(REPORT, `collect-results.py could not run: ${err && err.message ? err.message : err}`);
  }

  process.stdout.write(JSON.stringify({ values: [{ name: 'finalize_ok', value: 100 }, { name: 'collect_results_ok', value: collectOk ? 100 : 0 }] }));
}

main();
