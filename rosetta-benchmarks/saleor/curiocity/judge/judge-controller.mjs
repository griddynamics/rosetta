#!/usr/bin/env node
// Case controller for the nested `judge` Curiocity case (D21/D18): replaces the operator
// for BENCHMARKS.md section 6 Sequence steps 5-9. Every transition is gated
// DETERMINISTICALLY on the judge's own JSON output file (it exists, parses, has `totals`
// for the rated method, and its mtime is newer than the last message this controller
// sent) — NEVER on an LLM classification (plan: "Each transition is gated deterministically
// on the judge JSON ..., not on an LLM classification").
//
// Env (set by evaluators/judge.mjs when it spawns the nested `curiocity run`):
//   BENCH_JUDGE_JSON_PATH   absolute path to the judge's output JSON (required)
//   BENCH_JUDGE_METHOD      the rated run's method-folder name, the JSON's one "runs" key
//   BENCH_JUDGE_STATE_PATH  override for this controller's own state file (tests only;
//                           defaults to a dotfile next to the JSON path, so a test that
//                           points BENCH_JUDGE_JSON_PATH at its own temp file automatically
//                           gets an isolated state file too, with no separate override)
//
// No dependencies (D6).
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { CONTINUE } from '../lib/claude-helper.mjs';
import { dirname, join } from 'node:path';

const MAX_NUDGES = 2; // "Continue." at most twice, then the evaluator records a failure (§8)
// A Stop with no new JSON is NOT "the judge is stuck": after "Approved, continue." the judge
// starts the validator as a BACKGROUND subagent and stops once per turn while it waits
// (S-CC-06, 2026-11-24: three such stops in 5 s used up the nudge ladder -> infra-fail while
// the validator was still running). So a nudge needs real silence: at least NUDGE_GAP_MS since
// the controller's last message (or the start), and no background task reported by the Stop
// payload (waited on for at most MAX_BG_WAIT_MS). Anything shorter just `wait`s; a judge that
// is really stuck is still caught here once the gap has passed, and by the engine's freeze
// watchdog.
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

/** True when `path` exists, parses, has `runs[method].totals.total` (a number — written only
 *  by `score-diffs.py`, never by the judge itself, per SCORE-DIFFS.md's own JSON schema
 *  comment), and its mtime is strictly after `afterMs` (or always, when `afterMs` is null —
 *  the very first gate, checked against the controller's own start time instead, see
 *  `main()`). Never throws: any read/parse problem is simply "not ready yet". */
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

export function jsonTotalsReady(path, method, afterMs) {
  const score = readScore(path, method);
  return Boolean(score && (afterMs == null || score.mtimeMs > afterMs));
}

export function loadState(jPath) {
  const p = statePath(jPath);
  const attempt = process.env.BENCH_JUDGE_ATTEMPT;
  if (existsSync(p)) {
    const saved = JSON.parse(readFileSync(p, 'utf8'));
    if (!attempt || saved.attempt === attempt) return saved;
  }
  return { attempt, stage: 'await-rate', startMs: null, lastSentAt: null, lastMsgAt: null, nudges: 0, endStatus: null };
}

export function saveState(state, jPath) {
  const p = statePath(jPath);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, JSON.stringify(state, null, 1));
}

function emit(action, extra = {}) {
  process.stdout.write(JSON.stringify({ action, ...extra }));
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

/** One event (`stop` or `idle`): both are handled identically — this controller never
 *  classifies, it only checks the JSON gate, so there is nothing an `idle` re-check would
 *  do differently from a `stop`. */
export function handleEvent(input, state, method, jPath, now = Date.now()) {
  if (state.startMs === null) {
    const elapsed = (input.timing && input.timing.elapsedMs) || 0;
    state.startMs = now - elapsed;
  }
  if (state.stage === 'done') return { action: 'end', status: state.endStatus || 'done' };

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
      return { action: 'end', status: 'infra-fail' };
    }
    if (input.backgroundTasks?.length) return { action: 'wait', reason: 'validator still running' };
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
    const bg = Array.isArray(input.backgroundTasks) && input.backgroundTasks.length > 0;
    if ((!retryEarlyValidator && sinceMsg < NUDGE_GAP_MS) || (bg && sinceMsg < MAX_BG_WAIT_MS)) {
      return { action: 'wait', reason: bg ? 'background task running' : 'nudge gap not elapsed' };
    }
    state.nudges = (state.nudges || 0) + 1;
    if (state.nudges > MAX_NUDGES) {
      state.stage = 'done';
      state.endStatus = 'infra-fail';
      return { action: 'end', status: 'infra-fail' };
    }
    state.lastMsgAt = now;
    return { action: 'send', text: nudge, kind: 'nudge' };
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
    return { action: 'send', text: SELF_CHALLENGE, kind: 'self-challenge' };
  }
  if (state.stage === 'await-fix') {
    state.stage = 'await-validate';
    state.approvedAtMs = now;
    return { action: 'send', text: APPROVE, kind: 'approve' };
  }
  // await-validate (step 9's totals re-run) -> end.
  state.stage = 'done';
  state.endStatus = 'done';
  return { action: 'end', status: 'done' };
}

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  const input = JSON.parse(raw);
  const method = process.env.BENCH_JUDGE_METHOD;
  if (!method) throw new Error('BENCH_JUDGE_METHOD is not set');
  const jPath = jsonPath();
  const state = loadState(jPath);
  try {
    const out = handleEvent(input, state, method, jPath);
    emit(out.action, out);
  } finally {
    saveState(state, jPath);
  }
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    process.stderr.write(String(err && err.stack ? err.stack : err) + '\n');
    process.exit(1);
  });
}
