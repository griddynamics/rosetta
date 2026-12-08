#!/usr/bin/env node
// Publish the independently validated diff score after the ordinary run metrics.
import { closeSync, existsSync, openSync, rmSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, mkdtempSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as bs from '../lib/bench-source.mjs';
import * as J from '../lib/judge.mjs';
import * as H from '../lib/claude-helper.mjs';
import * as R from '../lib/report.mjs';
import { publishSummary } from '../lib/publish-summary.mjs';
import { baseEnv } from '../lib/shell.mjs';
import { reportContext } from '../lib/finish-report.mjs';
import { scoreDigest, loadState as loadJudgeState, statePath as judgeStatePath } from '../judge/checkpoint.mjs';

// Bind the score file to the validator completion recorded by this nested attempt.
function judgeValidatorGate(jsonPath, method, attempt, evidencePath) {
  let checkpoint;
  try {
    checkpoint = loadJudgeState(jsonPath, evidencePath);
  } catch (err) {
    return { ok: false, reason: `judge checkpoint could not be read (${evidencePath}): ${err && err.message ? err.message : err}` };
  }
  if (!checkpoint || checkpoint.endStatus !== 'done') {
    return { ok: false, reason: `judge checkpoint endStatus is ${JSON.stringify(checkpoint && checkpoint.endStatus)}, not "done" (${evidencePath})` };
  }
  const proof = checkpoint.validation;
  if (checkpoint.attempt !== attempt || !proof?.id || !Number.isFinite(proof.completedAt)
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
const template = fileURLToPath(new URL('../judge/', import.meta.url));

// The override lets the offline suite exercise runner failures deterministically.
function runNestedJudgeSession(judgeCaseDir, env, logPath) {
  const command = process.env.BENCH_JUDGE_CURIOCITY_CMD
    ? JSON.parse(process.env.BENCH_JUDGE_CURIOCITY_CMD)
    : J.nestedCuriocityCommand(env);
  const [cmd, ...args] = command;
  // S6 fix round's isolation rule, same as helperEnv (plan: "Run the nested Curiocity with
  // env WITHOUT CLAUDE_CONFIG_DIR, CLAUDECODE, CLAUDE_CODE*, ANTHROPIC_API_KEY").
  const cleanEnv = H.helperEnv(env);
  const log = openSync(logPath, 'wx');
  try {
    process.stderr.write(`Judge progress: ${logPath}\n`);
    return spawnSync(cmd, args, {
      cwd: judgeCaseDir, env: cleanEnv, encoding: 'utf8', timeout: 8 * 3600_000, maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', log],
    });
  } finally {
    closeSync(log);
  }
}

function publishScore(REPORT, RUN, DONE_MARKER, archived) {
  const ok = publishSummary(REPORT, RUN, { archived });
  R.replaceNote(REPORT, 'Judge publication', ok ? 'Published summary.md and runs.csv.' : 'Publication incomplete. Retry to publish the saved score.');
  if (ok) writeFileSync(DONE_MARKER, 'v2 ' + new Date().toISOString() + '\n');
  process.stdout.write(JSON.stringify({ values: [{ name: 'judge_ran', value: 100 }, { name: 'judge_published', value: ok ? 100 : 0 }] }));
}

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  const { RUN, REPORT, ctrlDir, sessionId, archived } = reportContext(JSON.parse(raw));
  if (archived) process.env.BENCH_JUDGE_JSON_DIR = join(RUN, 'session', 'judge-scores');
  const SCORED_MARKER = join(RUN, 'session', '.judge-scored');
  const DONE_MARKER = join(RUN, 'session', '.judge-done');

  if (existsSync(DONE_MARKER) && readFileSync(DONE_MARKER, 'utf8').startsWith('v2 ')) {
    process.stdout.write(JSON.stringify({ values: [{ name: 'judge_skipped', value: 100 }] }));
    return;
  }

  try {
    if (existsSync(SCORED_MARKER)) {
      const marker = readFileSync(SCORED_MARKER, 'utf8');
      if (marker.startsWith('{')) {
        const saved = JSON.parse(marker);
        if (saved.sessionId !== sessionId) throw new Error('Saved score belongs to a different benchmark trial');
        R.setFields(REPORT, saved.fields);
      }
      return publishScore(REPORT, RUN, DONE_MARKER, archived);
    }
    // Older releases marked scoring and publication together, including failed publications.
    if (existsSync(DONE_MARKER) && R.getField(REPORT, 'judge_total') !== '') {
      writeFileSync(SCORED_MARKER, 'publication pending\n');
      return publishScore(REPORT, RUN, DONE_MARKER, archived);
    }
    // A resumed or imported report may still contain a previous attempt's ratings.
    const emptyScores = Object.fromEntries([...readFileSync(REPORT, 'utf8').split('\n---\n')[0]
      .matchAll(/^(judge_\w+):/gm)].map(([, field]) => [field, '']));
    R.setFields(REPORT, emptyScores);
    const env = H.helperEnv(baseEnv());
    const { runId } = bs.runSection(METHOD, RUNNER, TASK);
    const stage = mkdtempSync(join(ctrlDir, 'judge-'));
    const dir = process.env.BENCH_JUDGE_DIR || join(stage, 'baseline');
    J.prepJudgeFolder(dir, TASK);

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
      baseReposDir: '.',
      taskMdPath: `./task-${TASK}.md`,
      jsonPath,
      totalsScriptPath: join(bs.SB, 'scripts', 'score-diffs.py'),
      scoreDiffsPath: join(bs.REPO, 'rosetta-benchmarks', 'SCORE-DIFFS.md'),
      env,
    });
    const judgeCaseDir = join(stage, 'run');
    const nestedCase = join(judgeCaseDir, 'cases', 'judge');
    const judgeSessionDir = join(RUN, 'session', 'judge-session');
    const caseTemplate = join(template, 'cases', 'judge');
    mkdirSync(nestedCase, { recursive: true });
    for (const file of ['qna.md', 'evaluation.md']) {
      copyFileSync(join(caseTemplate, file), join(nestedCase, file));
    }
    const nestedConfig = JSON.parse(readFileSync(join(caseTemplate, 'config.json'), 'utf8'));
    nestedConfig.checkpoint.args = nestedConfig.checkpoint.args.map(arg => resolve(caseTemplate, arg));
    nestedConfig.setup = nestedConfig.setup.map(script => resolve(caseTemplate, script));
    writeFileSync(join(nestedCase, 'config.json'), JSON.stringify(nestedConfig));
    writeFileSync(join(nestedCase, 'prompt.md'), message);
    const profile = JSON.parse(readFileSync(join(template, 'judge.json'), 'utf8'));
    profile.out = judgeSessionDir;
    writeFileSync(join(judgeCaseDir, 'judge.json'), JSON.stringify(profile));
    // Include only the three clean baseline repos and the judge rubric's task
    // sheet. The trial receives its own unpacked copy and native workspace snapshot.
    const zip = spawnSync('zip', ['-q', '-r', '-y', join(nestedCase, 'src.zip'), ...J.REPOS, `task-${TASK}.md`],
      { cwd: dir, encoding: 'utf8' });
    if (zip.status !== 0) throw new Error(`Could not stage judge source: ${zip.stderr || zip.error}`);
    const attempt = randomUUID();
    mkdirSync(judgeSessionDir, { recursive: true });
    const nestedEnv = {
      ...env,
      BENCH_JUDGE_JSON_PATH: jsonPath,
      BENCH_JUDGE_METHOD: METHOD,
      BENCH_JUDGE_STATE_PATH: join(judgeSessionDir, `attempt-${attempt}.json`),
      BENCH_JUDGE_ATTEMPT: attempt,
    };
    const logPath = join(judgeSessionDir, `attempt-${attempt}.log`);
    const run = runNestedJudgeSession(judgeCaseDir, nestedEnv, logPath);
    if (run.status !== 0) {
      R.addNote(
        REPORT,
        `Judge session (nested Curiocity case) exited ${run.status ?? run.signal}: ${(run.error?.message || run.stdout || '').trim().slice(0, 300)}. Progress log: ${logPath}. ` +
          `Judge JSON (if any): ${jsonPath}; transcript: the judge run's own ${judgeSessionDir} (D23: not part of this run's cost/time).`,
      );
      process.stdout.write(JSON.stringify({ values: [{ name: 'judge_ran', value: 0 }] }));
      return;
    }

    // The native session must provide both a current score and validator evidence.
    if (!existsSync(jsonPath)) throw new Error(`judge session ended but ${jsonPath} does not exist`);
    // The totals script rewrites its input. Evaluate one immutable snapshot of the validated bytes.
    const verifiedScore = join(stage, 'verified-score.json');
    copyFileSync(jsonPath, verifiedScore);
    const gate = judgeValidatorGate(verifiedScore, METHOD, nestedEnv.BENCH_JUDGE_ATTEMPT, nestedEnv.BENCH_JUDGE_STATE_PATH);
    if (!gate.ok) {
      R.addNote(
        REPORT,
        `Diff judge (BENCHMARKS.md section 6): judge_* fields left EMPTY -- gate failed: ${gate.reason}. ` +
          `JSON at ${jsonPath}; judge transcript under ${judgeSessionDir} (D23).`,
      );
      process.stdout.write(JSON.stringify({ values: [{ name: 'judge_ran', value: 0 }] }));
      return;
    }
    // Keep the historical bundle filename as a copy of this attempt's proof.
    copyFileSync(nestedEnv.BENCH_JUDGE_STATE_PATH, judgeStatePath(jsonPath));
    const totalsScript = join(bs.SB, 'scripts', 'score-diffs.py');
    const totals = spawnSync('python3', [totalsScript, verifiedScore], { encoding: 'utf8', timeout: 120_000 });
    if (totals.status !== 0) throw new Error(`score-diffs.py exited ${totals.status}: ${(totals.stderr || totals.stdout || '').trim().slice(0, 500)}`);
    const fields = J.parseTotalsOutput(totals.stdout, join('saleor', 'runs', 'small-storage-conditions', RUNNER, METHOD, 'report.md'));
    R.setFields(REPORT, fields);
    R.addNote(
      REPORT,
      `Diff judge (BENCHMARKS.md section 6, automated per plan S8): JSON at ${jsonPath}; judge transcript under ` +
        `${judgeSessionDir} (D23: judge cost/time not part of this run's own numbers). ` +
        'D17: the self-challenge’s "Approved, continue." was sent automatically by the judge completion checkpoint.',
    );

    mkdirSync(join(RUN, 'session'), { recursive: true });
    writeFileSync(SCORED_MARKER, JSON.stringify({ sessionId, fields }) + '\n');
    publishScore(REPORT, RUN, DONE_MARKER, archived);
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
