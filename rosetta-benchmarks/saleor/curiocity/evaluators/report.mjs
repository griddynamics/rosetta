#!/usr/bin/env node
// `external` evaluator: finish_report (bench-run.py :547-583) + the §8 notes this plan's
// S6b bullet asks for (Curiocity run, local-package label, helper `claude --version`,
// helper+controller cost, operator-check verdict, the `/usage` rounding note). Second in
// the evaluator order, after `save` (plan "Evaluators: side effects by design").
//
// stdin contract (src/evaluators/external.ts): {workspacePath, workspaceDiffPath,
// trajectoryPath, rawTranscriptPath, qnaLogPath, caseDir, agentId, agentModel, sessionId}.
//
// No dependencies (D6).
import { runReportFinish, loadControllerState } from '../lib/finish-report.mjs';

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  const ctx = JSON.parse(raw || '{}');

  try {
    const state = loadControllerState();
    const status = (state && state.endStatus) || 'done'; // the controller's `end.status` is not itself persisted by the engine; default to "done" when the pipeline reached evaluation normally
    runReportFinish(status, ctx);
    process.stdout.write(JSON.stringify({ values: [{ name: 'report_ok', value: 100 }] }));
  } catch (err) {
    process.stderr.write(`report evaluator error: ${err && err.stack ? err.stack : err}\n`);
    // The report could not be finished: this IS the "report cannot be written" case the
    // plan's rule treats as fatal, so this evaluator throws (non-zero exit) rather than
    // reporting a clean value.
    process.exitCode = 1;
  }
}

main();
