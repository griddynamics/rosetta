#!/usr/bin/env node
// `external` evaluator: step 10 (bench-run.py :681-684 / rosetta-flow.md step 10) — save
// run-output, run session-usage.py, copy workspace-root files. First in the evaluator
// order (plan "Evaluators: side effects by design"): `save` -> `report` -> `after-run` ->
// `finalize`. Idempotent (lib/finish-report.mjs's marker file), so the teardown fallback
// calling it again after a non-`done` end is a safe no-op.
//
// stdin contract (src/evaluators/external.ts): {workspacePath, workspaceDiffPath,
// trajectoryPath, rawTranscriptPath, qnaLogPath, caseDir, agentId, agentModel, sessionId}.
// stdout contract: {"values":[{"name","value", ...}]}, value 0-100.
//
// Rule (plan): exits 0 with informational values on non-critical problems; non-zero only
// when the report cannot be written at all.
//
// No dependencies (D6).
import { runSave } from '../lib/finish-report.mjs';

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  JSON.parse(raw || '{}'); // contract validation only; this case's paths are hardcoded (see lib/finish-report.mjs)

  try {
    const res = runSave();
    process.stdout.write(JSON.stringify({ values: [{ name: 'save_ok', value: 100 }, { name: 'save_skipped', value: res.skipped ? 100 : 0 },
      { name: 'save_complete', value: res.skipped || res.complete ? 100 : 0 }] }));
  } catch (err) {
    // Only a failure that leaves the report unwritable is fatal (plan rule); step 10 itself
    // is best-effort copying, so report it but still succeed unless report.md is missing.
    process.stderr.write(`save evaluator warning: ${err && err.message ? err.message : err}\n`);
    process.stdout.write(JSON.stringify({ values: [{ name: 'save_ok', value: 0 }] }));
  }
}

main();
