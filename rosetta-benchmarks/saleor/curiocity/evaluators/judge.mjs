#!/usr/bin/env node
// `external` evaluator: the diff judge (BENCHMARKS.md section 6), automated end to end
// (plan S8, D16-D23). Fifth and last evaluator for S-CC-06, after `finalize` (D18).
//
// Plan rule (D23): the judge is NOT part of the benchmark. Its own cost and time are never
// measured or added to the run's data block or helper-cost note; only a §8 note records
// where its JSON and transcript are. Plan rule (hard limits / "Evaluators: side effects by
// design"): on ANY judge failure this evaluator exits 0 with an informational value and a
// §8 note — the run's report.md must still be valid even if the judge never ran at all.
//
// stdin contract (src/evaluators/external.ts): {workspacePath, workspaceDiffPath,
// trajectoryPath, rawTranscriptPath, qnaLogPath, caseDir, agentId, agentModel, sessionId}.
//
// No dependencies (D6).
import { existsSync, rmSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import * as bs from '../lib/bench-source.mjs';
import * as J from '../lib/judge.mjs';
import * as H from '../lib/claude-helper.mjs';
import * as R from '../lib/report.mjs';
import { publishSummary } from '../lib/publish-summary.mjs';
import { baseEnv } from '../lib/shell.mjs';
import { RUN, REPORT } from '../lib/finish-report.mjs';
import { scoreDigest, loadState as loadJudgeControllerState, statePath as judgeControllerStatePath } from '../judge/judge-controller.mjs';

// Bind the score file to the validator completion recorded by this nested attempt.
function judgeValidatorGate(jsonPath, method, attempt) {
  let controllerState;
  try {
    controllerState = loadJudgeControllerState(jsonPath);
  } catch (err) {
    return { ok: false, reason: `judge-controller state could not be read (${judgeControllerStatePath(jsonPath)}): ${err && err.message ? err.message : err}` };
  }
  if (!controllerState || controllerState.endStatus !== 'done') {
    return { ok: false, reason: `judge-controller state endStatus is ${JSON.stringify(controllerState && controllerState.endStatus)}, not "done" (${judgeControllerStatePath(jsonPath)})` };
  }
  const proof = controllerState.validation;
  if (controllerState.attempt !== attempt || !proof?.id || !Number.isFinite(proof.completedAt)
      || proof.scoreDigest !== scoreDigest(jsonPath)) {
    return { ok: false, reason: 'missing validator completion for this attempt and score file' };
  }
  let data;
  try {
    data = JSON.parse(readFileSync(jsonPath, 'utf8'));
  } catch (err) {
    return { ok: false, reason: `judge JSON could not be read/parsed (${jsonPath}): ${err && err.message ? err.message : err}` };
  }
  const run = data && data.runs && data.runs[method];
  if (!run || !Array.isArray(run.objections)) {
    return { ok: false, reason: `judge JSON has no "objections" array for "${method}" (SCORE-DIFFS.md §6 step 5: the validator step never recorded a decision)` };
  }
  return { ok: true };
}

const METHOD = 'rosetta-flow'; // this run's method-folder name (D16's rated method)
const RUNNER = 'claude-code';
const TASK = 'small';
const SCORED_MARKER = join(RUN, 'session', '.judge-scored');
const DONE_MARKER = join(RUN, 'session', '.judge-done');

/** The nested `curiocity run` invocation for the `judge` case (D21). Overridable in full
 *  via `BENCH_JUDGE_CURIOCITY_CMD` (JSON array `[command, ...args]`) so the offline test can
 *  point it at a fake/stub runner instead of a real `curiocity` binary (plan hard limits:
 *  never run `curiocity run` for either case from a test). */
function runNestedJudgeSession(judgeCaseDir, env) {
  const override = process.env.BENCH_JUDGE_CURIOCITY_CMD;
  let command;
  if (override) {
    command = JSON.parse(override);
  } else {
    const nested = J.nestedCuriocityCommand(process.env);
    command = nested.cmd;
    if (!nested.fromEnv) {
      R.addNote(REPORT, `CURIOCITY_CLI is not set: the judge case was started with \`${command.slice(0, 3).join(' ')}\` (fails while curiocity@${J.CURIOCITY_VERSION} is not on npm).`);
    }
  }
  const [cmd, ...args] = command;
  // S6 fix round's isolation rule, same as helperEnv (plan: "Run the nested Curiocity with
  // env WITHOUT CLAUDE_CONFIG_DIR, CLAUDECODE, CLAUDE_CODE*, ANTHROPIC_API_KEY").
  const cleanEnv = H.helperEnv(env);
  return spawnSync(cmd, args, { cwd: judgeCaseDir, env: cleanEnv, encoding: 'utf8', timeout: 8 * 3600_000, maxBuffer: 64 * 1024 * 1024 });
}

function publishScore() {
  const ok = publishSummary(REPORT, RUN);
  R.replaceNote(REPORT, 'Judge publication', ok ? 'Published summary.md and runs.csv.' : 'Publication incomplete. Retry to publish the saved score.');
  if (ok) writeFileSync(DONE_MARKER, 'v2 ' + new Date().toISOString() + '\n');
  process.stdout.write(JSON.stringify({ values: [{ name: 'judge_ran', value: 100 }, { name: 'judge_published', value: ok ? 100 : 0 }] }));
}

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  JSON.parse(raw || '{}'); // contract validation only; this case's paths are hardcoded

  if (existsSync(DONE_MARKER) && readFileSync(DONE_MARKER, 'utf8').startsWith('v2 ')) {
    process.stdout.write(JSON.stringify({ values: [{ name: 'judge_skipped', value: 100 }] }));
    return;
  }

  try {
    if (existsSync(SCORED_MARKER)) return publishScore();
    // Older releases marked scoring and publication together, including failed publications.
    if (existsSync(DONE_MARKER) && R.getField(REPORT, 'judge_total') !== '') {
      writeFileSync(SCORED_MARKER, 'publication pending\n');
      return publishScore();
    }
    const env = H.helperEnv(baseEnv());
    const { runId } = bs.runSection(METHOD, RUNNER, TASK);
    const dir = J.judgeDir();

    // §6 step 0.3: schema-constrained verification with a fixed checklist denominator.
    const replyPath = join(RUN, 'session', 'step03-verification-reply.md');
    const structuredPath = join(RUN, 'session', 'step03-verification.json');
    R.setFields(REPORT, { verified_in_code: '' });
    rmSync(structuredPath, { force: true });
    rmSync(replyPath, { force: true });
    R.replaceNote(REPORT, 'Step 0.3', '');
    let verified = '';
    try {
      const target = J.prepVerificationFolder(dir, runId, RUN);
      const prompt = J.step03Prompt(dir, runId, RUN, TASK);
      const { result, structuredOutput, raw } = H.session(prompt, [], [target, RUN], env, { effort: 'high', timeoutMs: 2 * 3600_000, schema: J.verificationSchema() });
      // Keep the raw reply (the helper runs with --no-session-persistence, so it is otherwise
      // lost): a failed parse can then be reproduced and re-parsed without another LLM call.
      mkdirSync(join(RUN, 'session'), { recursive: true });
      writeFileSync(replyPath, result);
      writeFileSync(join(RUN, 'session', 'step03-verification-response.json'), JSON.stringify(raw, null, 2) + '\n');
      writeFileSync(structuredPath, JSON.stringify(structuredOutput ?? null, null, 2) + '\n');
      const validation = J.summarizeStructuredVerification(structuredOutput, J.verificationChecklist(TASK));
      verified = validation.value;
      if (verified) R.setFields(REPORT, { verified_in_code: verified });
      const outcome = validation.errors.length
        ? `verified_in_code empty. Invalid structured verification: ${validation.errors.join('; ')}`
        : verified ? `verified_in_code=${verified} (task checklist only)`
          : 'verified_in_code empty. No applicable checklist items.';
      R.replaceNote(REPORT, 'Step 0.3', `${outcome} Raw reply saved at ${replyPath}; structured result at ${structuredPath}.`);
    } catch (err) {
      R.replaceNote(REPORT, 'Step 0.3', `Verification failed: ${err.message}.`);
    }

    // §6 step 1: idempotent judge-folder prep (D22: isolated launch flags replace the
    // separate config dir; no login step here).
    J.prepJudgeFolder(dir, TASK);

    // Autonomous start: mark the judge folder trusted so Claude Code never shows the
    // folder-trust dialog (it ignores keys for ~1 s, so the engine's dialog rule cannot
    // answer it; see ensureFolderTrusted). Failure is non-fatal and goes to report §8.
    const trust = J.ensureFolderTrusted(dir);
    R.addNote(REPORT, `Judge folder trust (${trust.status}): ${trust.detail}.`);

    // §6 step 2: the first message, for the ONE rated run (D16).
    const baselineDir = join(bs.SB, 'runs', 'small-storage-conditions', RUNNER, J.BASELINE_METHOD);
    const jsonPath = J.judgeJsonPath(runId);
    mkdirSync(J.judgeJsonDir(), { recursive: true }); // R6: honors BENCH_JUDGE_JSON_DIR, never hardcoded to bs.SB
    const message = J.buildFirstMessage({
      task: 'small-storage-conditions',
      runner: RUNNER,
      method: METHOD,
      runDir: RUN,
      baselineDir,
      baseReposDir: dir,
      taskMdPath: join(dir, `task-${TASK}.md`),
      jsonPath,
      totalsScriptPath: join(bs.SB, 'scripts', 'score-diffs.py'),
      scoreDiffsPath: join(bs.REPO, 'rosetta-benchmarks', 'SCORE-DIFFS.md'),
      env,
    });
    // BENCH_JUDGE_CASE_DIR: tests point this at a temp copy, so they never write the tracked
    // judge/cases/judge/prompt.md (the real run always uses the checked-in case folder).
    const judgeCaseDir = process.env.BENCH_JUDGE_CASE_DIR || join(bs.SB, 'curiocity', 'judge');
    // I3: judge.json's "out": "../judge-session" resolves against the nested `curiocity
    // run`'s cwd (judgeCaseDir below), not against judge.json's own directory -- so the real
    // output is the SIBLING saleor/curiocity/judge-session/, never judgeCaseDir/judge-session
    // (.gitignore and every §8 note here must name that real path, not a guessed one).
    const judgeSessionDir = join(dirname(judgeCaseDir), 'judge-session');
    writeFileSync(join(judgeCaseDir, 'cases', 'judge', 'prompt.md'), message);

    // §6 steps 3-9: the nested Curiocity case drives the judge session end to end (D21);
    // `judge-controller.mjs` gates every transition on `jsonPath` deterministically.
    const nestedEnv = {
      ...env,
      BENCH_JUDGE_JSON_PATH: jsonPath,
      BENCH_JUDGE_METHOD: METHOD,
      BENCH_JUDGE_ATTEMPT: randomUUID(),
    };
    const run = runNestedJudgeSession(judgeCaseDir, nestedEnv);
    if (run.status !== 0) {
      R.addNote(
        REPORT,
        `Judge session (nested Curiocity case) exited ${run.status}: ${(run.stderr || run.stdout || '').trim().slice(0, 300)}. ` +
          `Judge JSON (if any): ${jsonPath}; transcript: the judge run's own ${judgeSessionDir} (D23: not part of this run's cost/time).`,
      );
      process.stdout.write(JSON.stringify({ values: [{ name: 'judge_ran', value: 0 }] }));
      return;
    }

    // §6 step 10: copy the judge's `judge_*` fields into this run's report.md -- R5 gate
    // first: both the judge controller's own endStatus AND the JSON's recorded validator
    // step (not just "the nested process exited 0").
    if (!existsSync(jsonPath)) throw new Error(`judge session ended but ${jsonPath} does not exist`);
    const gate = judgeValidatorGate(jsonPath, METHOD, nestedEnv.BENCH_JUDGE_ATTEMPT);
    if (!gate.ok) {
      R.addNote(
        REPORT,
        `Diff judge (BENCHMARKS.md section 6): judge_* fields left EMPTY -- gate failed: ${gate.reason}. ` +
          `JSON at ${jsonPath}; judge transcript under ${judgeSessionDir} (D23).`,
      );
      process.stdout.write(JSON.stringify({ values: [{ name: 'judge_ran', value: 0 }] }));
      return;
    }
    const totalsScript = join(bs.SB, 'scripts', 'score-diffs.py');
    const totals = spawnSync('python3', [totalsScript, jsonPath], { encoding: 'utf8', timeout: 120_000 });
    if (totals.status !== 0) throw new Error(`score-diffs.py exited ${totals.status}: ${(totals.stderr || totals.stdout || '').trim().slice(0, 500)}`);
    const fields = J.parseTotalsOutput(totals.stdout, join('saleor', 'runs', 'small-storage-conditions', RUNNER, METHOD, 'report.md'));
    R.setFields(REPORT, fields);
    R.addNote(
      REPORT,
      `Diff judge (BENCHMARKS.md section 6, automated per plan S8): JSON at ${jsonPath}; judge transcript under ` +
        `${judgeSessionDir} (D23: judge cost/time not part of this run's own numbers). ` +
        'D17: the self-challenge’s "Approved, continue." was sent automatically by judge-controller.mjs, no human approval.',
    );

    mkdirSync(join(RUN, 'session'), { recursive: true });
    writeFileSync(SCORED_MARKER, new Date().toISOString() + '\n');
    publishScore();
  } catch (err) {
    process.stderr.write(`judge evaluator warning: ${err && err.stack ? err.stack : err}\n`);
    try {
      R.addNote(REPORT, `Diff judge could not complete: ${err && err.message ? err.message : err} (D23: never fatal to this run's report).`);
    } catch {
      /* report.md itself unreadable: nothing left to note, but this evaluator still must not fail the trial */
    }
    process.stdout.write(JSON.stringify({ values: [{ name: 'judge_ran', value: 0 }] }));
  }
}

main();
