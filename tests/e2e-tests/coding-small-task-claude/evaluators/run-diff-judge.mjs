#!/usr/bin/env node
// Run the judge on the independently validated diffs of this trial and record the score.
import { closeSync, existsSync, openSync, rmSync, mkdirSync, readFileSync, renameSync, writeFileSync, copyFileSync, mkdtempSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as bs from '../lib/shell.mjs';
import * as J from '../lib/judge.mjs';
import { taskById } from '../lib/load-task.mjs';
import * as H from '../lib/claude-helper.mjs';
import * as R from '../lib/report.mjs';
import { baseEnv, REPOS } from '../lib/shell.mjs';
import { reportContext } from '../lib/finish-report.mjs';
import { scoreDigest } from '../judge/on-completion.mjs';

// Bind the score file to the validator completion recorded by this nested attempt.
function judgeValidatorGate(jsonPath, method, attempt, evidencePath) {
  let checkpoint;
  try {
    checkpoint = JSON.parse(readFileSync(evidencePath, 'utf8'));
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

function runNestedJudgeSession(judgeCaseDir, env, logPath) {
  const [cmd, ...args] = J.nestedCuriocityCommand(env);
  const log = openSync(logPath, 'wx');
  try {
    process.stderr.write(`Judge progress: ${logPath}\n`);
    return spawnSync(cmd, args, {
      cwd: judgeCaseDir, env, encoding: 'utf8', timeout: 8 * 3600_000, maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', log],
    });
  } finally {
    closeSync(log);
  }
}

function clearScore(report) {
  const block = readFileSync(report, 'utf8').split('\n---\n')[0];
  R.setFields(report, Object.fromEntries([...block.matchAll(/^(judge_\w+):/gm)].map(([, field]) => [field, ''])));
}

function saveScore(marker, sessionId, fields) {
  const temp = marker + '.' + process.pid;
  writeFileSync(temp, JSON.stringify({ sessionId, fields }) + '\n');
  renameSync(temp, marker);
}

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  const { RUN, REPORT, ctrlDir, sessionId } = reportContext(JSON.parse(raw));
  const scoredMarker = join(RUN, 'session', '.judge-scored');
  try {
    const saved = J.readSavedScore(RUN, sessionId);
    const previous = saved ?? J.legacyScore(RUN, sessionId);
    if (previous) {
      R.setFields(REPORT, previous);
      if (!saved) saveScore(scoredMarker, sessionId, previous);
      process.stdout.write(JSON.stringify({ values: [{ name: 'judge_skipped', value: 100 }] }));
      return;
    }
    clearScore(REPORT);
    const env = H.helperEnv(baseEnv());
    const { runId } = taskById(TASK);
    const stage = mkdtempSync(join(ctrlDir, 'judge-'));
    const dir = join(stage, 'baseline');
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
    const attempt = randomUUID();
    const judgeSessionDir = join(RUN, 'session', 'judge-session');
    const evidence = join(judgeSessionDir, `attempt-${attempt}.json`);
    const scores = join(RUN, 'session', 'judge-scores', attempt);
    mkdirSync(scores, { recursive: true });
    mkdirSync(judgeSessionDir, { recursive: true });
    const jsonPath = J.judgeJsonPath(scores, runId);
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
    const caseTemplate = join(template, 'cases', 'judge');
    mkdirSync(nestedCase, { recursive: true });
    for (const file of ['qna.md', 'evaluation.md']) {
      copyFileSync(join(caseTemplate, file), join(nestedCase, file));
    }
    const nestedConfig = JSON.parse(readFileSync(join(caseTemplate, 'config.json'), 'utf8'));
    // OpenRouter (Bearer-token gateway) knows models by slug: claude-opus-5-5 -> anthropic/claude-opus-5.5.
    if (env.CURIOCITY_CLAUDE_AUTH_TOKEN) {
      for (const [agent, model] of Object.entries(nestedConfig.agentModels ?? {})) {
        nestedConfig.agentModels[agent] = model.replace(/^claude-([a-z]+)-(\d+)-(\d+)$/, 'anthropic/claude-$1-$2.$3');
      }
    }
    nestedConfig.checkpoint.args = [resolve(caseTemplate, nestedConfig.checkpoint.args[0]), jsonPath, evidence, attempt];
    nestedConfig.setup = nestedConfig.setup.map(script => resolve(caseTemplate, script));
    writeFileSync(join(nestedCase, 'config.json'), JSON.stringify(nestedConfig));
    writeFileSync(join(nestedCase, 'prompt.md'), message);
    const profile = JSON.parse(readFileSync(join(template, 'judge.json'), 'utf8'));
    profile.out = judgeSessionDir;
    // Through a gateway the harness roles call the Anthropic API directly instead of the local `claude` CLI.
    if (env.CURIOCITY_CLAUDE_BASE_URL) {
      for (const [role, model] of Object.entries(profile.models ?? {})) {
        profile.models[role] = env.CURIOCITY_CLAUDE_AUTH_TOKEN
          // claude-cli/claude-opus-5-5 -> openrouter/anthropic/claude-opus-5.5 (Chat Completions)
          ? model.replace(/^claude-cli\/claude-([a-z]+)-(\d+)-(\d+)$/, 'openrouter/anthropic/claude-$1-$2.$3')
          : model.replace(/^claude-cli\//, 'anthropic/');
      }
    }
    writeFileSync(join(judgeCaseDir, 'judge.json'), JSON.stringify(profile));
    // Include only the three clean baseline repos and the judge rubric's task
    // sheet. The trial receives its own unpacked copy and native workspace snapshot.
    const zip = spawnSync('zip', ['-q', '-r', '-y', join(nestedCase, 'src.zip'), ...REPOS, `task-${TASK}.md`],
      { cwd: dir, encoding: 'utf8' });
    if (zip.status !== 0) throw new Error(`Could not stage judge source: ${zip.stderr || zip.error}`);
    const logPath = join(judgeSessionDir, `attempt-${attempt}.log`);
    const run = runNestedJudgeSession(judgeCaseDir, env, logPath);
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
    const gate = judgeValidatorGate(verifiedScore, METHOD, attempt, evidence);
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
    copyFileSync(evidence, join(scores, '.judge-controller-state.json'));
    const totalsScript = join(bs.SB, 'scripts', 'score-diffs.py');
    const totals = spawnSync('python3', [totalsScript, verifiedScore, '--report', REPORT], { encoding: 'utf8', timeout: 120_000 });
    if (totals.status !== 0) throw new Error(`score-diffs.py exited ${totals.status}: ${(totals.stderr || totals.stdout || '').trim().slice(0, 500)}`);
    const fields = J.parseTotalsOutput(totals.stdout, join('saleor', 'runs', 'small-storage-conditions', RUNNER, METHOD, 'report.md'));
    saveScore(scoredMarker, sessionId, fields);
    R.setFields(REPORT, fields);
    R.addNote(
      REPORT,
      `Diff judge (BENCHMARKS.md section 6, automated per plan S8): JSON at ${jsonPath}; judge transcript under ` +
        `${judgeSessionDir} (D23: judge cost/time not part of this run's own numbers). ` +
        'D17: the self-challenge’s "Approved, continue." was sent automatically by the judge completion checkpoint.',
    );

    process.stdout.write(JSON.stringify({ values: [{ name: 'judge_ran', value: 100 }] }));
  } catch (err) {
    process.stderr.write(`judge evaluator warning: ${err && err.stack ? err.stack : err}\n`);
    try {
      clearScore(REPORT);
      R.addNote(REPORT, `Diff judge could not complete: ${err && err.message ? err.message : err} (D23: never fatal to this run's report).`);
    } catch {
      /* report.md itself unreadable: nothing left to note, but this evaluator still must not fail the trial */
    }
    process.stdout.write(JSON.stringify({ values: [{ name: 'judge_ran', value: 0 }] }));
  }
}

main();
