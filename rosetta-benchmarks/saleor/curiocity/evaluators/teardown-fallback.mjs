#!/usr/bin/env node
// Teardown fallback (plan, "Evaluators: side effects by design"): "if `save` never ran,
// teardown runs `save` + `report` with the stored status (infra-fail or timeout) (idempotent
// marker)." Wired into the case's `teardown` array (a Curiocity `setup`/`teardown` shell
// line, NOT an `external` evaluator): the engine runs this on EVERY trial end, including a
// soft/hard timeout or an `eval-error`, when the normal `save`/`report`/`after-run`/
// `finalize` evaluator chain never ran at all (§7: evaluators are skipped on `timeout`).
// `runSave()`'s own marker file makes a second, redundant call here a safe no-op whenever
// the evaluator chain DID run normally.
//
// Env (Curiocity `teardown` contract, curion/setup.ts `scriptEnv`): CURIOCITY_WORKSPACE,
// CURIOCITY_CASE, CURIOCITY_AGENT, CURIOCITY_REPEAT, CURIOCITY_CTRL_DIR. No JSON-stdin
// contract here (that is the `external` evaluator's contract, §11) — this is a plain shell
// script invocation, so it has no `trajectoryPath`/`agentModel`/etc.; `runReportFinish` is
// called with no `extCtx`, so `subagents` stays 0 and `runner_version`/`agentModel` fall
// back to their own best-effort lookups (see lib/finish-report.mjs).
//
// No dependencies (D6).
import { reportAlreadyDone, updateFinalUsage, saveAlreadyDone, runSave, runReportFinish, loadControllerState } from '../lib/finish-report.mjs';

function main() {
  if (saveAlreadyDone() && reportAlreadyDone()) {
    updateFinalUsage();
    process.stdout.write('teardown-fallback: save already ran; nothing to do\n');
    return;
  }
  const state = loadControllerState();
  const status = (state && state.endStatus) || 'timeout'; // teardown fires only on an abnormal end; default to timeout, the most common cause
  process.stdout.write(`teardown-fallback: save never ran; running save + report with status "${status}"\n`);
  try {
    runSave();
  } catch (err) {
    process.stderr.write(`teardown-fallback: save failed: ${err && err.message ? err.message : err}\n`);
  }
  try {
    if (reportAlreadyDone()) updateFinalUsage();
    else runReportFinish(status);
  } catch (err) {
    process.stderr.write(`teardown-fallback: report failed: ${err && err.message ? err.message : err}\n`);
  }
}

main();
