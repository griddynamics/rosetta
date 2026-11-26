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
export function jsonTotalsReady(path, method, afterMs) {
  if (!existsSync(path)) return false;
  let st;
  try {
    st = statSync(path);
  } catch {
    return false;
  }
  if (afterMs !== null && afterMs !== undefined && st.mtimeMs <= afterMs) return false;
  let data;
  try {
    data = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return false;
  }
  const run = data && data.runs && data.runs[method];
  return !!(run && run.totals && typeof run.totals.total === 'number');
}

export function loadState(jPath) {
  const p = statePath(jPath);
  if (existsSync(p)) return JSON.parse(readFileSync(p, 'utf8'));
  return { stage: 'await-rate', startMs: null, lastSentAt: null, lastMsgAt: null, nudges: 0, endStatus: null };
}

export function saveState(state, jPath) {
  const p = statePath(jPath);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, JSON.stringify(state, null, 1));
}

function emit(action, extra = {}) {
  process.stdout.write(JSON.stringify({ action, ...extra }));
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
  const ready = jsonTotalsReady(jPath, method, gateFrom);

  if (!ready) {
    const sinceMsg = now - (state.lastMsgAt ?? state.startMs);
    const bg = Array.isArray(input.backgroundTasks) && input.backgroundTasks.length > 0;
    if (sinceMsg < NUDGE_GAP_MS || (bg && sinceMsg < MAX_BG_WAIT_MS)) {
      return { action: 'wait', reason: bg ? 'background task running' : 'nudge gap not elapsed' };
    }
    state.nudges = (state.nudges || 0) + 1;
    if (state.nudges > MAX_NUDGES) {
      state.stage = 'done';
      state.endStatus = 'infra-fail';
      return { action: 'end', status: 'infra-fail' };
    }
    state.lastMsgAt = now;
    return { action: 'send', text: NUDGE, kind: 'nudge' };
  }

  // Final stage: a JSON write is not enough while the validator subagent still runs (it may
  // rewrite the JSON). Wait WITHOUT mutating state so the same write still counts as ready
  // on the next event; bounded by MAX_BG_WAIT_MS since the last message.
  if (state.stage === 'await-validate') {
    const bgNow = Array.isArray(input.backgroundTasks) && input.backgroundTasks.length > 0;
    if (bgNow && now - (state.lastMsgAt ?? state.startMs) < MAX_BG_WAIT_MS) {
      return { action: 'wait', reason: 'validator still running' };
    }
  }

  state.nudges = 0;
  // The next gate must fire only on a LATER write than the one that just satisfied this
  // one. Recording the file's OWN mtime (not wall-clock `Date.now()`) makes the "no change
  // yet" case exactly `mtime === lastSentAt` (never `>`), immune to any clock-vs-mtime
  // precision mismatch between this process's `Date.now()` (integer ms) and the
  // filesystem's `mtimeMs` (sub-ms) landing in the same millisecond.
  state.lastSentAt = statSync(jPath).mtimeMs;
  state.lastMsgAt = now;
  if (state.stage === 'await-rate') {
    state.stage = 'await-fix';
    return { action: 'send', text: SELF_CHALLENGE, kind: 'self-challenge' };
  }
  if (state.stage === 'await-fix') {
    state.stage = 'await-validate';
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
