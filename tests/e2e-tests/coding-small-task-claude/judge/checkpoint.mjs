#!/usr/bin/env node
// At a native completion, accept only the score file and validator proof for this attempt.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync, renameSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { CONTINUE } from '../lib/claude-helper.mjs';
import { dirname, join } from 'node:path';

const MAX_NUDGES = 2;
export const NUDGE_GAP_MS = 15 * 60_000;
export const MAX_BG_WAIT_MS = 2 * 3600_000;

// BENCHMARKS.md section 6, "Self-challenge prompt" — verbatim, unchanged.
export const SELF_CHALLENGE = `Honestly: do you see overstatements, inventions, assumptions, wrong or missing evidence, wrong line numbers, nitpicks, root causes counted twice, values that do not follow the values table, impact levels not based on the finding's own impact, evidence from another run, or missing findings (negatives and strengths) in any run and any metric? Anything else you see is wrong? Did you analyze the positive and the negative side of every difference, starting with why the run did it that way (does it make sense, does it follow a base rule, does it solve a problem others missed)? Did you level any contradicted answer as a blocker by type instead of by its impact? For every major: which existing safeguards, what remaining harm, and for whom? List each problem, fix it in the JSON, run the totals script again, and repeat the RULE-REPORT.`;

export const APPROVE = 'Approved, continue.'; // D17
export const NUDGE = CONTINUE; // plan: "`Continue.`-style nudge" -- the existing nudge wording (lib/claude-helper.mjs), not a new one

export function jsonPath() {
  const p = process.env.BENCH_JUDGE_JSON_PATH;
  if (!p) throw new Error('BENCH_JUDGE_JSON_PATH is not set');
  return p;
}

/** Co-located with the JSON output by default (so a test that points `jPath` at its own
 *  temp file automatically gets an isolated state file with no extra override needed);
 *  `BENCH_JUDGE_STATE_PATH` overrides it when `jPath` is not yet known (env-driven `main()`
 *  path only). */
export function statePath(jPath) {
  return process.env.BENCH_JUDGE_STATE_PATH || join(dirname(jPath), '.judge-controller-state.json');
}

// Read a stable snapshot with a numeric total produced by score-diffs.py.
function readScore(path, method) {
  try {
    const before = statSync(path);
    const bytes = readFileSync(path);
    const after = statSync(path);
    if (before.ino !== after.ino || before.ctimeMs !== after.ctimeMs || after.size !== bytes.length) return null;
    const run = JSON.parse(bytes).runs?.[method];
    if (!Number.isFinite(run?.totals?.total)) return null;
    return { run, mtimeMs: after.mtimeMs, digest: createHash('sha256').update(bytes).digest('hex') };
  } catch {
    return null;
  }
}

export function loadState(jPath, p = statePath(jPath)) {
  const attempt = process.env.BENCH_JUDGE_ATTEMPT;
  if (existsSync(p)) {
    const saved = JSON.parse(readFileSync(p, 'utf8'));
    if (!attempt || saved.attempt === attempt) return saved;
  }
  return { attempt, stage: 'await-rate', startMs: null, lastSentAt: null, lastMsgAt: null, nudges: 0, endStatus: null };
}

export function saveState(state, p) {
  mkdirSync(dirname(p), { recursive: true });
  const tmp = p + '.' + process.pid + '.tmp';
  writeFileSync(tmp, JSON.stringify(state, null, 1));
  renameSync(tmp, p);
}

export function scoreDigest(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

// Claude writes task completion as a user-role notification tied to the original Agent call.
function validatorProgress(transcript, approvedAt) {
  if (!transcript || !existsSync(transcript)) return { pending: false, completion: null };
  const launches = new Set();
  const earlyLaunches = new Set();
  let earlyCompletionAt = null;
  let completion = null;
  for (const line of readFileSync(transcript, 'utf8').split('\n')) {
    let row;
    try { row = JSON.parse(line); } catch { continue; }
    const at = Date.parse(row.timestamp);
    if (!Number.isFinite(at)) continue;
    const content = row.message?.content;
    const blocks = typeof content === 'string' ? [{ type: 'text', text: content }] : content;
    if (!Array.isArray(blocks)) continue;
    for (const block of blocks) {
      if (row.type === 'assistant' && block.type === 'tool_use' && ['Agent', 'Task'].includes(block.name)
          && /\bvalidator\b/i.test(block.input?.description) && block.id) {
        if (at < approvedAt) {
          earlyLaunches.add(block.id);
          continue;
        }
        launches.add(block.id);
        completion = null;
      }
      if (row.type !== 'user' || block.type !== 'text' || !block.text?.startsWith('<task-notification>')) continue;
      const id = /<tool-use-id>([^<]+)<\/tool-use-id>/.exec(block.text)?.[1];
      if (earlyLaunches.delete(id) && at >= approvedAt) earlyCompletionAt = at;
      if (!launches.has(id)) continue;
      launches.delete(id);
      const status = /<status>([^<]+)<\/status>/.exec(block.text)?.[1];
      completion = status === 'completed' ? { id, completedAt: at } : null;
    }
  }
  return { pending: launches.size > 0, completion, earlyCompletionAt };
}

/** Decide from the judge files only. Recheck pending evidence within this completion. */
export function assessScore(input, state, method, jPath, now = Date.now()) {
  state.startMs ??= input.spawnedAt ?? now;
  if (state.stage === 'done') return { action: 'finish' };

  const gateFrom = state.lastSentAt === null ? state.startMs : state.lastSentAt;
  const score = readScore(jPath, method);
  let ready = score && score.mtimeMs > gateFrom;
  let nudge = NUDGE;
  let retryEarlyValidator = false;
  if (state.stage === 'await-validate') {
    const approved = state.approvedAtMs ?? state.lastMsgAt;
    if (now - approved >= MAX_BG_WAIT_MS) {
      state.stage = 'done';
      state.endStatus = 'infra-fail';
      return { action: 'finish' };
    }
    const { pending, completion: proof, earlyCompletionAt } = validatorProgress(input.transcriptPath, approved);
    if (pending) return { action: 'wait', reason: 'validator still running' };
    // The judge has already processed an ineligible review. Request the required fresh
    // validator on this stop, before the next idle event can time out the attempt.
    retryEarlyValidator = !proof && !state.nudges && earlyCompletionAt != null && ready
      && score.mtimeMs > earlyCompletionAt && Array.isArray(score.run.objections);
    nudge += proof
      ? ' Record your decisions on the completed validator review in the objections array and rerun the totals script.'
      : ' Run a fresh background Agent named "validator" on the approved score, wait for its completion, then record your decisions and rerun the totals script.';
    ready = ready && proof && score.mtimeMs > proof.completedAt && Array.isArray(score.run.objections);
    if (ready) state.validation = { ...proof, scoreDigest: score.digest };
  }

  if (!ready) {
    const sinceMsg = now - (state.lastMsgAt ?? state.startMs);
    if (!retryEarlyValidator && sinceMsg < NUDGE_GAP_MS) {
      return { action: 'wait', reason: 'nudge gap not elapsed' };
    }
    state.nudges = (state.nudges || 0) + 1;
    if (state.nudges > MAX_NUDGES) {
      state.stage = 'done';
      state.endStatus = 'infra-fail';
      return { action: 'finish' };
    }
    state.lastMsgAt = now;
    return { action: 'follow-up', text: nudge };
  }

  state.nudges = 0;
  // The next gate must fire only on a LATER write than the one that just satisfied this
  // one. Recording the file's OWN mtime (not wall-clock `Date.now()`) makes the "no change
  // yet" case exactly `mtime === lastSentAt` (never `>`), immune to any clock-vs-mtime
  // precision mismatch between this process's `Date.now()` (integer ms) and the
  // filesystem's `mtimeMs` (sub-ms) landing in the same millisecond.
  state.lastSentAt = score.mtimeMs;
  state.lastMsgAt = now;
  if (state.stage === 'await-rate') {
    state.stage = 'await-fix';
    return { action: 'follow-up', text: SELF_CHALLENGE };
  }
  if (state.stage === 'await-fix') {
    state.stage = 'await-validate';
    state.approvedAtMs = now;
    return { action: 'follow-up', text: APPROVE };
  }
  // await-validate (step 9's totals re-run) -> end.
  state.stage = 'done';
  state.endStatus = 'done';
  return { action: 'finish' };
}


if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file:').href) {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  const input = JSON.parse(raw);
  const jPath = jsonPath();
  const method = process.env.BENCH_JUDGE_METHOD;
  if (!method || !process.env.BENCH_JUDGE_ATTEMPT) throw new Error('Missing judge attempt metadata');
  const path = join(input.ctrlDir, 'judge.json');
  const state = loadState(jPath, path);
  if (state.sessionId && state.sessionId !== input.sessionId) throw new Error('Stale judge session');
  state.sessionId = input.sessionId;
  let decision;
  do {
    decision = assessScore(input, state, method, jPath);
    if (decision.action === 'wait') await delay(1000);
  } while (decision.action === 'wait');
  saveState(state, path);
  saveState(state, process.env.BENCH_JUDGE_STATE_PATH);
  if (state.endStatus === 'infra-fail') throw new Error('Judge failed to produce validated score within its retry limits');
  process.stdout.write(JSON.stringify(decision));
}
