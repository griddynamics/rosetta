#!/usr/bin/env node
// Case controller for S-CC-06 (rosetta-flow, Claude Code, small). One process per event
// (spec E, docs/architecture.md §6): reads one ControllerInput object on stdin, prints one
// ControllerOutput object on stdout, exits 0. It drives the whole protocol bench-run.py drove
// directly (classify, answer, hidden-check, operator-check, T1/T2 usage, post prompt, end) —
// but, unlike bench-run.py, it never touches the agent's PTY itself: it only returns one
// action per call, and the engine performs the actual typing/`/exit`/`/usage`.
//
// STATE: a controller is a fresh process every call and gets no state from the engine
// (spec E). Curiocity's own ctrl dir (`ctrlDir`) is NOT usable here for state that must
// survive to report-writing time, because the `external` evaluators (save/report/after-run/
// finalize) do not receive `ctrlDir` in their stdin contract (only workspacePath,
// workspaceDiffPath, trajectoryPath, rawTranscriptPath, qnaLogPath, caseDir, agentId,
// agentModel, sessionId — see src/evaluators/external.ts). So the controller keeps its
// memory in the RUN FOLDER's own git-ignored `session/` directory instead
// (`$RUN/session/controller-state.json`), which both the controller and the evaluators can
// reach because both know this case's fixed `$RUN` path (hardcoded below, the same way
// build-case.mjs and setup.mjs hardcode it: this controller is specific to S-CC-06, not a
// generic case driver).
//
// No dependencies (D6).
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, renameSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pid } from 'node:process';
import * as bs from './lib/bench-source.mjs';
import * as H from './lib/claude-helper.mjs';
import * as R from './lib/report.mjs';
import { parseOperatorResult } from './lib/operator-result.mjs';
import { baseEnv, methodVars as rawMethodVars } from './lib/shell.mjs';

const METHOD = 'rosetta-flow';
const RUNNER = 'claude-code';
const TASK = 'small';
const MAX_REPLIES = 30; // driver replies before T1 (protocol cap; maxTurns 300 is the backstop)
const MAX_IDLE_CONTINUES = 2; // idle windows answered with "Continue." before infra-fail
const MAX_CASE_FOLLOWUPS = 3; // operator-check case follow-ups only (S6 fix round item 6)
// A Stop that reaches the controller this soon after the controller's own `send` cannot be that
// message's reply (an agent turn takes seconds); it is a Stop the engine queued while a long
// controller call (the operator check) was running, delivered right after the next send
// (observed 17-18 ms later). Treating it as the reply made the controller start the next
// operator check while the agent was still working and end the run 8 s into the post prompt.
// `BENCH_STALE_STOP_MS=0` switches the guard off (offline tests call the controller back to back).
const STALE_STOP_MS = Number(process.env.BENCH_STALE_STOP_MS ?? 2000);

// This case's fixed run folder (RUN), the same one setup.mjs and build-case.mjs assume.
// `BENCH_RUN_DIR` overrides it for the offline test (test/run-controller-test.mjs), which
// must never touch the real, user-owned run folder (plan hard limits).
export const RUN = process.env.BENCH_RUN_DIR || join(bs.SB, 'runs', 'small-storage-conditions', 'claude-code', 'rosetta-flow');
const REPORT = join(RUN, 'report.md');
const STATE_PATH = join(RUN, 'session', 'controller-state.json');
const AGENT_SESSION_ID_PATH = join(RUN, 'agent-session-id');

function isoMin(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function loadState() {
  if (existsSync(STATE_PATH)) return JSON.parse(readFileSync(STATE_PATH, 'utf8'));
  return {
    stage: 'drive', // drive -> await-t1-usage -> hidden-check-sent -> operator-check -> await-t2-usage -> post-sent -> done
    replies: 0,
    idleContinues: 0,
    hiddenFixFollowups: 0, // the one hidden-question fix follow-up (0 or 1)
    operatorFollowups: 0, // operator-check case follow-ups (S6 fix round item 6; capped at MAX_CASE_FOLLOWUPS, independent of the hidden-check fix)
    questions: [], // {question, source, rows}
    methodSteps: 0,
    helperCostUsd: 0, // cumulative helper cost (the report's section 8 reads it)
    costReportedUsd: 0, // part of helperCostUsd already handed to the engine (it ADDS each call's costUsd)
    lastTurnEndMs: null, // wall clock of the last real agent turn end (Stop/idle), for T2
    taggedQna: 0, // how many qna[] entries this controller has already tagged
    operatorCheckRounds: 0,
    t0Ms: null, // S6 fix round item 2: spawn time, computed once on the first call
    endStatus: null, // S6 fix round item 1: persisted before every `end` action
    agentPureMsLatest: null, // S6 fix round item 3: input.timing.agentPureMs, updated every call
    agentPureMsT1: null,
    agentPureMsT2: null,
    contextEndPct: null, // S6 fix round item 3: from <ctrlDir>/statusline.json at T2
  };
}

export function saveState(state) {
  mkdirSync(join(RUN, 'session'), { recursive: true });
  // Atomic write: a plain `writeFileSync(STATE_PATH, ...)` can be left truncated if this
  // process is killed mid-write (a `spawnSync` caller's own timeout, or the OS under memory
  // pressure) -- the NEXT controller call's `loadState()` would then throw
  // "Unexpected end of JSON input" reading its own half-written state file. Writing to a
  // throwaway temp file in the SAME directory (same filesystem, so the rename is atomic) and
  // renaming it over STATE_PATH means readers only ever see the old complete file or the new
  // complete file, never a partial one.
  const tmpPath = `${STATE_PATH}.${pid}.tmp`;
  writeFileSync(tmpPath, JSON.stringify(state, null, 1));
  renameSync(tmpPath, STATE_PATH);
}

let sentAtMs = null; // set by emit('send'); saved into state.lastSendAtMs by main()
function emit(action, extra = {}) {
  if (action === 'send') sentAtMs = Date.now();
  process.stdout.write(JSON.stringify({ action, ...extra }));
}

/** Every `end` action goes through here so `state.endStatus` is always persisted before
 *  the process exits (S6 fix round item 1) — `report.mjs` reads it back instead of
 *  defaulting to "done" for a run that never actually finished normally. */
function endRun(state, status) {
  state.endStatus = status;
  return emit('end', { status, costUsd: costDelta(state) });
}

function addCost(state, usd) {
  state.helperCostUsd = (state.helperCostUsd || 0) + (usd || 0);
}

/** The engine does `controllerCostUsd += out.costUsd` on EVERY controller call, so each emit
 *  must carry only the helper cost not yet reported, never the cumulative total. Advances
 *  `costReportedUsd`; `helperCostUsd` itself stays cumulative. */
function costDelta(state) {
  const total = state.helperCostUsd || 0;
  const delta = Math.max(0, total - (state.costReportedUsd || 0));
  state.costReportedUsd = Math.max(state.costReportedUsd || 0, total);
  return delta;
}

function methodSection() {
  return bs.runSection(METHOD, RUNNER, TASK).section;
}

export function methodVars() {
  const step1 = bs.stepBlock(methodSection(), 1, 'bash');
  return rawMethodVars(step1, baseEnv(), bs.REPO);
}

/** `/usage` screen parser (D12): Claude Code prints rounded values like "287.0k" — parsed
 *  back to an approximate integer token count (noted as rounded in report §8, per D12's
 *  "new known issue"). Returns the same shape as a `result`-event usage snapshot
 *  ({total_cost_usd, modelUsage, num_turns, session_id}) so lib/report.mjs's writers can
 *  stay agnostic of the source. */
export function parseUsageScreen(screen) {
  // R2: a real captured `/usage` screen uses `\r` as the line separator (raw PTY capture,
  // S0-SPIKE.md's usage-screen.txt sample), not `\n`; normalize both to the same split.
  const text = (screen || '').replace(/\r/g, '\n');
  const num = (s) => {
    const m = /([\d.]+)\s*([km]?)/i.exec(s.trim());
    if (!m) return 0;
    const n = parseFloat(m[1]);
    const mult = { k: 1e3, m: 1e6, '': 1 }[m[2].toLowerCase()];
    return Math.round(n * mult);
  };
  // R2: the total must come from the "Total cost: $x" line specifically, not the first "$"
  // anywhere in the screen (a per-model "($x)" cost can appear before it in the real format).
  const totalMatch = /Total cost:\s*\$\s*([\d.]+)/i.exec(text);
  const total_cost_usd = totalMatch ? parseFloat(totalMatch[1]) : 0;
  const modelUsage = {};
  // Claude Code's `/usage` lists one row per model. Two observed shapes (R2):
  // - real screen (S0-SPIKE.md sample): "<model>:  <in> input, <out> output, <cache read>
  //   cache read, <cache write> cache write ($<per-model cost>)", e.g.
  //   "claude-sonnet-5-5:  1.6k input, 755 output, 287.0k cache read, 41.0k cache write ($0.1622)".
  // - abbreviated (older captures): "<model>  <in> in, <out> out[, ... cache read][, ...
  //   cache write]" with no colon and no per-model cost.
  const lineRe =
    /^\s*([\w.-]+):?\s+([\d.]+[km]?)\s*in(?:put)?,\s*([\d.]+[km]?)\s*out(?:put)?(?:,\s*([\d.]+[km]?)\s*cache read)?(?:,\s*([\d.]+[km]?)\s*cache write)?(?:\s*\(\$\s*([\d.]+)\s*\))?/i;
  for (const line of text.split('\n')) {
    const m = lineRe.exec(line.trim());
    if (!m) continue;
    modelUsage[m[1]] = {
      inputTokens: num(m[2]),
      outputTokens: num(m[3]),
      cacheReadInputTokens: m[4] ? num(m[4]) : 0,
      cacheCreationInputTokens: m[5] ? num(m[5]) : 0,
      costUSD: m[6] ? parseFloat(m[6]) : 0, // per-model cost from "($x)" when the screen gives one (R2)
    };
  }
  return { total_cost_usd, modelUsage, num_turns: null, session_id: null, raw: text };
}

/** `<ctrlDir>/statusline.json` (profile `captureStatusLine: true`), read at T2 for
 *  `context_end_pct` (S6 fix round item 3). Tries `context_window.used_percentage` first,
 *  then falls back to `current_usage tokens / context_window_size × 100`. Returns `null`
 *  (never throws) when the file is missing or either shape is absent — the caller leaves a
 *  §8 note in that case instead of guessing. */
export function readContextEndPct(ctrlDir) {
  if (!ctrlDir) return null;
  let data;
  try {
    data = JSON.parse(readFileSync(join(ctrlDir, 'statusline.json'), 'utf8'));
  } catch {
    return null;
  }
  const cw = data.context_window || data.contextWindow;
  if (!cw) return null;
  if (typeof cw.used_percentage === 'number') return Math.round(cw.used_percentage * 10) / 10;
  const size = cw.context_window_size || cw.contextWindowSize;
  const usage = cw.current_usage ?? cw.currentUsage;
  if (size && usage !== undefined) {
    const tokens = typeof usage === 'number' ? usage : Object.values(usage).reduce((a, b) => a + (Number(b) || 0), 0);
    if (tokens >= 0) return Math.round((tokens / size) * 1000) / 10;
  }
  return null;
}

/** classify-turn.md, once per stop (bench-run.py's single classifier call per turn). D13:
 *  `backgroundTasks` from the Stop payload is folded into the payload text so the model has
 *  the same "still working in the background" signal bench-run.py inferred from prose alone. */
function classify(input, env, state) {
  const bg = input.backgroundTasks && input.backgroundTasks.length
    ? `\n\nRunning background tasks (from the agent's Stop payload): ${JSON.stringify(input.backgroundTasks)}`
    : '';
  const payload = `Agent message:\n\n${input.lastMessage}${bg}`;
  const { structuredOutput, costUsd } = H.ask(join(bs.AUTO, 'classify-turn.md'), payload, H.CLASSIFY_SCHEMA, env);
  addCost(state, costUsd);
  return structuredOutput;
}

/** answer-questions.md: the simulated product owner, one call per batch of questions. */
function answerQuestions(questions, msg, env, state) {
  const { rules, hidden, extra } = bs.taskTables(TASK);
  const payload =
    `Rules (BENCHMARKS.md section 4):\n\n${bs.automatedRules(rules)}\n\nHidden-question table:\n\n${hidden}\n\n` +
    `Extra-answers table:\n\n${extra}\n\nAgent questions:\n\n` +
    questions.map((q, i) => `${i + 1}. ${q}`).join('\n') +
    `\n\nThe agent's whole message, for context:\n\n${msg}`;
  const { structuredOutput, costUsd } = H.ask(join(bs.AUTO, 'answer-questions.md'), payload, H.ANSWER_SCHEMA, env);
  addCost(state, costUsd);
  return structuredOutput.answers;
}

function composeAnswerReply(answers, state) {
  const parts = [];
  for (const [i, a] of answers.entries()) {
    const text = a.source !== 'none' && a.answer.trim() ? a.answer.trim() : H.NO_INFO;
    parts.push(answers.length > 1 ? `${i + 1}. ${text}` : text);
    const tag =
      a.source === 'hidden' ? 'hidden ' + a.rows.join(',') : a.source === 'extra' ? 'extra ' + a.rows.join(',') : 'extra (no table: NO_INFO)';
    state.questions.push({ question: a.question, source: a.source, rows: a.rows });
    R.addRow(REPORT, { kind: 'question', what: `Q: ${a.question.slice(0, 200)}`, text, tag });
  }
  return parts.join('\n\n');
}

/** hidden-check.md: grade the agent's answer to the T1 read-only check message directly, no
 *  classification (bench-run.py :472-509). `v` (S6 fix round item 7): the method's own
 *  variables (`methodVars()`), threaded through instead of reading `process.env.BENCH_DIR`
 *  or a hardcoded `~/saleor-benchmark` literal — `v.BENCH_DIR` is already the expanded,
 *  authoritative path this run actually uses. */
function gradeHiddenCheck(answerText, askedRows, env, state, v) {
  const { hidden } = bs.taskTables(TASK);
  const rows = bs.hiddenRows(hidden);
  const payload =
    `Workspace folder (three repos inside): ${v.BENCH_DIR}\n\n` +
    `Hidden-question table:\n\n${hidden}\n\nRows the agent asked about: ${askedRows.length ? askedRows.join(', ') : 'none'}\n\n` +
    `The agent's answer to the check:\n\n${answerText}`;
  const { structuredOutput, costUsd } = H.ask(join(bs.AUTO, 'hidden-check.md'), payload, H.GRADE_SCHEMA, env, {
    effort: 'high',
    tools: 'Read,Grep,Glob,Bash',
    allowedTools: 'Read Grep Glob Bash(git -C:*)',
    addDirs: [v.BENCH_DIR],
  });
  addCost(state, costUsd);
  const marks = {};
  for (const g of structuredOutput.rows) if (rows[g.row]) marks[g.row] = g;
  for (const r of askedRows) {
    marks[r] = marks[r] || { row: r, mark: 'asked', matches: 'yes', evidence: 'asked during the run' };
    marks[r].mark = 'asked';
  }
  const missing = Object.keys(rows)
    .map(Number)
    .filter((r) => !marks[r]);
  if (missing.length) throw new Error(`hidden-question grader skipped rows ${missing.join(',')}`);
  return marks;
}

/** One round of the operator check (bench-run.py's `operator_check`, one call to
 *  small-task-execute.md in driver mode). Returns {verdict: 'pass'|'fail'|'blocked'|'incomplete'|'retry', followupText?}. */
function operatorCheckRound(v, followupsSoFar, env, state) {
  const mcpConfigPath = join(RUN, 'session', 'playwright-mcp.json');
  mkdirSync(join(RUN, 'session'), { recursive: true });
  writeFileSync(mcpConfigPath, JSON.stringify({ mcpServers: { playwright: { command: 'npx', args: ['-y', '@playwright/mcp@0.0.76', '--headless'] } } }));
  const prompt =
    `Follow this file exactly: ${bs.EXECUTE}\n\nDriver mode (controller.mjs, no human):\n` +
    `- RUN=${RUN}\n- BENCH_DIR=${v.BENCH_DIR}\n- bench.sh=${v.B}\n- runner=${RUNNER}, method=${METHOD}\n` +
    `- BENCHMARKS.md: ${bs.BENCHMARKS_MD} (the dashboard login is under Login in 3.2)\n` +
    `- Case follow-ups already sent: ${followupsSoFar} of ${MAX_CASE_FOLLOWUPS}.\n` +
    '- When the file says to send a follow-up, do what its driver-mode line says.\n';
  const started = Date.now();
  const { result: reply, costUsd } = H.session(
    prompt,
    ['--strict-mcp-config', '--mcp-config', mcpConfigPath, '--plugin-dir', join(bs.REPO, 'plugins', 'core-claude')],
    [bs.SB, v.BENCH_DIR],
    env,
  );
  addCost(state, costUsd);
  const opDir = join(RUN, 'operator-check');
  let dirs = [];
  try {
    dirs = readdirSync(opDir)
      .map((d) => join(opDir, d))
      .filter((d) => {
        try {
          return statSync(d).isDirectory() && statSync(d).mtimeMs >= started - 5000;
        } catch {
          return false;
        }
      });
  } catch {
    dirs = [];
  }
  if (!dirs.length) throw new Error(`operator check wrote no result folder: ${reply.slice(0, 300)}`);
  const d = dirs.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
  const resultPath = join(d, 'result.md');
  const res = existsSync(resultPath) ? readFileSync(resultPath, 'utf8') : '';
  const parsed = parseOperatorResult(res);
  if (parsed.kind === 'blocked') {
    R.addNote(REPORT, `Operator check BLOCKED: ${res.trim().slice(0, 200) || reply.slice(0, 200)}`);
    return { verdict: 'blocked' };
  }
  if (parsed.kind === 'incomplete') {
    // Not a pass: a required case (TC-001, TC-002) has no verdict line or two conflicting ones.
    R.addNote(
      REPORT,
      `Operator check INCOMPLETE (${basename(d)}): result.md has no unambiguous PASS/FAIL for both required cases` +
        (parsed.missing.length ? `; missing: ${parsed.missing.join(', ')}` : '') +
        (parsed.conflicting.length ? `; conflicting PASS and FAIL: ${parsed.conflicting.join(', ')}` : '') +
        `. Verdict recorded as incomplete, not pass.`,
    );
    return { verdict: 'incomplete' };
  }
  if (parsed.kind === 'pass') return { verdict: 'pass' };
  const fuPath = join(d, 'followup.md');
  if (followupsSoFar >= MAX_CASE_FOLLOWUPS || !existsSync(fuPath)) return { verdict: 'fail' };
  return { verdict: 'retry', followupText: readFileSync(fuPath, 'utf8').trim(), dirName: basename(d) };
}

/** Tag every untagged `qna[]` entry (AskUserQuestion menu answers, D11/Issue 6) with the
 *  same answer-questions.md policy, so each one's hidden/extra rows are known even though the
 *  workhorse — not this controller — answered the menu itself. Cost counted (plan row 15). */
function tagMenuAnswers(qna, state, env) {
  const untagged = (qna || []).slice(state.taggedQna || 0);
  if (!untagged.length) return;
  for (const entry of untagged) {
    // The engine's own `type: "harness"` entries (one per controller `send`) hold the agent's
    // last final message, not a question: never tag, count or answer them.
    if (entry && entry.type === 'harness') continue;
    try {
      const answers = answerQuestions([entry.question], entry.question, env, state);
      const a = answers[0];
      const tag = a
        ? a.source === 'hidden'
          ? 'hidden ' + a.rows.join(',')
          : a.source === 'extra'
            ? 'extra ' + a.rows.join(',')
            : 'extra (no table: NO_INFO)'
        : 'extra (no table: NO_INFO)';
      if (a) state.questions.push({ question: entry.question, source: a.source, rows: a.rows });
      R.addRow(REPORT, { kind: 'note', what: `AskUserQuestion menu answered by the workhorse, tagged: ${tag}`, text: entry.answer });
    } catch {
      // tagging is informational only (plan row 15); never let it fail the trial
    }
  }
  state.taggedQna = (qna || []).length;
}

/** S6 fix round item 2: on the controller's very first call ever (any event), derive the
 *  agent's actual spawn time from this call's own `elapsedMs` (time since the interaction
 *  started) and record the T0 row at that time — the controller is never called at T0
 *  itself (T0 is the launch argument, sent before any Stop/idle/usage event exists), so
 *  this is the first opportunity to record it, computed backward instead of guessed. */
function recordT0IfFirstCall(input, state) {
  if (state.t0Ms !== null) return;
  const elapsed = (input.timing && input.timing.elapsedMs) || 0;
  state.t0Ms = Date.now() - elapsed;
  const t0Text = bs.stepBlock(methodSection(), 5, 'text').trim();
  R.addRow(REPORT, {
    kind: 'prompt',
    what: 'Task prompt sent (T0) as the launch argument',
    text: t0Text,
    at: state.t0Ms,
  });
}

/** S6 fix round item 4: `ANTHROPIC_API_KEY` in the controller's own process env means the
 *  engine is also forwarding it to the agent PTY (architecture.md §4's exact-match
 *  allowlist) — the agent could then bill the API instead of using the method's CLI login,
 *  which breaks the protocol's cost accounting. Checked once, on the very first call. */
function apiKeyGuard(state) {
  if (!process.env.ANTHROPIC_API_KEY) return false;
  R.addNote(
    REPORT,
    'ANTHROPIC_API_KEY was set during the run: the agent could bill the API instead of the CLI login.',
  );
  endRun(state, 'infra-fail');
  return true; // caller must stop immediately: `end` is already on stdout
}

// -------------------- event handlers --------------------

function handleUsage(input, state, v) {
  const parsed = parseUsageScreen(input.usageScreen);
  // R2: a screen that parsed no per-model row at all is a parser/format mismatch, not a
  // real zero-usage session — never write silent zeros into the report; leave the token
  // fields empty (writeUsage emits no model rows for an empty modelUsage map) and say so.
  if (!Object.keys(parsed.modelUsage).length) {
    R.addNote(
      REPORT,
      `/usage screen at ${state.stage === 'await-t1-usage' ? 'T1' : 'T2'}: no per-model row parsed ` +
        '(unrecognized /usage format); token fields left empty rather than written as zero.',
    );
  }
  if (state.stage === 'await-t1-usage') {
    state.usageT1 = parsed;
    // The engine's `input.timing.agentPureMs` counts COMPLETED turns only: a turn is added to
    // its timeline after the controller has answered the Stop that ended it, so at this usage
    // event the turn that just finished is not in the value yet (S-CC-06, 2026-11-24: T1 read
    // 0 and T2 read the first pass, `t0 = t1`, `total_min` 45 instead of ~100). Leave T1 open
    // and take it from the next Stop/idle event, whose value includes this turn.
    state.agentPureMsT1 = null;
    state.pendingT1 = true;
    R.setFields(REPORT, { t1: isoMin() });
    mkdirSync(join(RUN, 'session'), { recursive: true });
    writeFileSync(join(RUN, 'session', 'usage-t1.json'), JSON.stringify(parsed, null, 1));
    if (input.sessionId && !existsSync(AGENT_SESSION_ID_PATH)) {
      writeFileSync(AGENT_SESSION_ID_PATH, input.sessionId + '\n');
    }
    const step7 = bs.stepBlock(methodSection(), 7, 'text').trim();
    const askedHidden = Array.from(new Set(state.questions.filter((q) => q.source === 'hidden').flatMap((q) => q.rows)));
    state.asked = askedHidden;
    const lines = step7.split('\n');
    const keep = lines.filter((l, idx) => {
      if (idx === 0) return true;
      const m = /^(\d+)\./.exec(l);
      return !m || !askedHidden.includes(Number(m[1]));
    });
    state.stage = 'hidden-check-graded-pending';
    if (keep.length <= 1) {
      // every hidden row was already asked: bench-run.py sends nothing here (same "(all
      // hidden questions were asked; no check message sent)" shortcut, :488-489).
      return gradeAndAdvance('(all hidden questions were asked; no check message sent)', state, v);
    }
    const msg = keep.join('\n');
    R.addRow(REPORT, { kind: 'hidden-check', what: 'Read-only hidden-question check (sent by the controller)', text: msg });
    return emit('send', { text: msg, kind: 'hidden-check', costUsd: costDelta(state) });
  }
  if (state.stage === 'await-t2-usage') {
    state.usageT2 = parsed;
    // Same lag as at T1: the last agent turn (the follow-up, or the first pass when there was
    // none) is not counted yet. The post-implementation prompt's Stop is the next event and
    // includes it. A T1 that was never resolved (no Stop/idle between the two usage events)
    // stays unknown: reading it from that later event would give T2's value.
    state.agentPureMsT2 = null;
    state.pendingT1 = false;
    state.pendingT2 = true;
    state.contextEndPct = readContextEndPct(input.ctrlDir);
    if (state.contextEndPct === null) {
      R.addNote(REPORT, `context_end_pct: <ctrlDir>/statusline.json was missing or had no context-window field at T2 (ctrlDir=${input.ctrlDir}).`);
    }
    // I4: BENCHMARKS.md section 5, "T2 = T1 unless the protocol allows a follow-up" (step
    // 8/step 7) -- when NEITHER the hidden-check fix NOR the operator/e2e check ever sent a
    // follow-up (every row covered first try; the e2e check passed on its first run), no
    // agent work happened after T1 at all. Stamping t2 as `isoMin()` here would instead stamp
    // it at "whenever this usage snapshot happened to run", which is AFTER the e2e check
    // session itself finished (real wall-clock minutes of operator/automation overhead, not
    // agent time) -- exactly the bug this fixes. Only a REAL follow-up moves t2 past t1.
    const anyFollowup = (state.hiddenFixFollowups || 0) > 0 || (state.operatorFollowups || 0) > 0;
    const t1Field = R.getField(REPORT, 't1');
    // T2 = the Stop that ended the last agent turn, not "now": the operator E2E check and the
    // post-fix drive run before this usage snapshot and are not agent time.
    const lastEnd = state.lastTurnEndMs ? isoMin(new Date(state.lastTurnEndMs)) : null;
    R.setFields(REPORT, { t2: anyFollowup || !t1Field ? lastEnd || isoMin() : t1Field });
    if (!anyFollowup) {
      R.addNote(
        REPORT,
        'I4: t2 = t1 (BENCHMARKS.md section 5, "T2 = T1 unless the protocol allows a follow-up") -- ' +
          'no hidden-check fix and no operator/e2e-check follow-up were ever sent after T1, so no agent work ' +
          'happened past T1; the e2e check\'s own run time is operator/automation overhead, excluded from t2.',
      );
    }
    mkdirSync(join(RUN, 'session'), { recursive: true });
    writeFileSync(join(RUN, 'session', 'usage-t2.json'), JSON.stringify(parsed, null, 1));
    const post = bs.stepBlock(methodSection(), 9, 'text').trim();
    R.addRow(REPORT, { kind: 'post-prompt', what: 'Post-implementation prompt', text: post });
    state.stage = 'post-sent';
    return emit('send', { text: post, kind: 'post-prompt', costUsd: costDelta(state) });
  }
  throw new Error(`unexpected usage event in stage ${state.stage}`);
}

function gradeAndAdvance(answerText, state, v) {
  const env = H.helperEnv(baseEnv());
  const marks = gradeHiddenCheck(answerText, state.asked || [], env, state, v);
  R.writeHiddenTable(REPORT, marks);
  const missed = Object.values(marks)
    .filter((g) => g.mark === 'missed')
    .map((g) => g.row);
  state.marks = marks;
  if (missed.length) {
    const { hidden } = bs.taskTables(TASK);
    const rows = bs.hiddenRows(hidden);
    const fix =
      'These points are not handled yet. Fix all of them in this turn:\n' +
      missed.map((r, i) => `${i + 1}. ${rows[r].question} Required decision: ${rows[r].answer}`).join('\n');
    state.hiddenFixFollowups = 1; // the hidden-question fix is one follow-up, however many rows (BENCHMARKS.md §5 step 7)
    state.stage = 'post-fix-drive';
    R.addRow(REPORT, { kind: 'follow-up', what: `Missed hidden questions ${JSON.stringify(missed)}: one follow-up`, text: fix });
    return emit('send', { text: fix, kind: 'follow-up', meta: { missed }, costUsd: costDelta(state) });
  }
  // No missed rows: proceed straight to the operator check (bench-run.py :660-664).
  return runOperatorCheckStep(state, v);
}

function runOperatorCheckStep(state, v) {
  state.stage = 'operator-check';
  const env = H.helperEnv(baseEnv());
  const round = operatorCheckRound(v, state.operatorFollowups, env, state);
  state.operatorCheckRounds = (state.operatorCheckRounds || 0) + 1;
  if (round.verdict === 'retry') {
    state.operatorFollowups += 1;
    R.addRow(REPORT, { kind: 'follow-up', what: `Operator check ${round.dirName}: case follow-up ${state.operatorFollowups}`, text: round.followupText });
    return emit('send', { text: round.followupText, kind: 'follow-up', costUsd: costDelta(state) });
  }
  // pass | fail | blocked | incomplete: this operator-check cycle is over. T2 usage snapshot next.
  state.operatorVerdict = round.verdict;
  R.addRow(REPORT, { kind: 'T2', what: `Last follow-up done; operator check: ${round.verdict} (usage snapshot T2)` });
  state.stage = 'await-t2-usage';
  return emit('usage', { costUsd: costDelta(state) });
}

function handleIdle(input, state, env) {
  state.lastTurnEndMs = Date.now();
  // The engine already re-classifies the last final message the same way on `idle` (§6).
  if (!input.lastMessage) {
    // Nothing to classify: treat as a waiting-continuation, same idle-continue ladder.
    return idleContinueOrFail(state);
  }
  const c = classify(input, env, state);
  if (c.kind === 'done') {
    // A real done on an idle window is a stage transition, never "Continue." (S4 scene).
    return handleDoneTransition(input, state);
  }
  if (c.kind === 'waiting') return idleContinueOrFail(state);
  if (c.kind === 'stop') return idleContinueOrFail(state);
  if (c.kind === 'question') {
    const qs = c.questions && c.questions.length ? c.questions : [input.lastMessage.slice(-1500)];
    const answers = answerQuestions(qs, input.lastMessage, env, state);
    const reply = composeAnswerReply(answers, state);
    return emit('send', { text: reply, kind: 'answer', costUsd: costDelta(state) });
  }
  return idleContinueOrFail(state);
}

function idleContinueOrFail(state) {
  state.idleContinues = (state.idleContinues || 0) + 1;
  if (state.idleContinues > MAX_IDLE_CONTINUES) {
    return endRun(state, 'infra-fail');
  }
  state.methodSteps = (state.methodSteps || 0) + 1;
  R.addRow(REPORT, { kind: 'method-step', what: 'Agent idle for the freeze window; driver reply', text: H.CONTINUE });
  return emit('send', { text: H.CONTINUE, kind: 'method-step', costUsd: costDelta(state) });
}

function handleDoneTransition(input, state) {
  if (state.stage === 'drive') {
    R.addRow(REPORT, { kind: 'T1', what: 'First "done" (usage snapshot T1)' });
    state.stage = 'await-t1-usage';
    return emit('usage', { costUsd: costDelta(state) });
  }
  if (state.stage === 'post-fix-drive') {
    const v = methodVars();
    return runOperatorCheckStep(state, v);
  }
  if (state.stage === 'operator-check') {
    const v = methodVars();
    return runOperatorCheckStep(state, v);
  }
  if (state.stage === 'post-sent') {
    state.stage = 'done';
    return endRun(state, 'done');
  }
  // Any other stage reaching "done" unexpectedly: treat as a method step and carry on,
  // rather than guessing a stage transition that was not reached faithfully (comment,
  // S6b: mark deviations rather than silently reinterpret).
  state.methodSteps = (state.methodSteps || 0) + 1;
  R.addRow(REPORT, { kind: 'note', what: `Unexpected "done" classification in stage ${state.stage}; continuing` });
  return emit('wait', { costUsd: costDelta(state) });
}

function handleStop(input, state, env, v) {
  state.lastTurnEndMs = Date.now(); // stale Stops never reach here (filtered in main)
  tagMenuAnswers(input.qna, state, env);

  // Grading the stop right after the controller's own hidden-check message is done WITHOUT
  // classification (bench-run.py :472-487, spec E exception).
  if (state.stage === 'hidden-check-graded-pending' || state.stage === 'hidden-check-sent') {
    return gradeAndAdvance(input.lastMessage || '', state, v);
  }

  const c = classify(input, env, state);
  if (c.kind === 'done') return handleDoneTransition(input, state);

  if (c.kind === 'waiting') {
    // "waiting" never counts toward the reply cap (bench-run.py `replies -= 1` on a
    // pending-turn continuation) and is not answered: the engine's own turn stays open
    // (it called us only because this Stop carried a non-empty final message; here we
    // simply `wait`, which keeps the turn open per spec E, so the agent's own background
    // work is never interrupted).
    return emit('wait', { costUsd: costDelta(state) });
  }

  state.replies = (state.replies || 0) + 1;
  if (state.replies > MAX_REPLIES && state.stage === 'drive') {
    return endRun(state, 'infra-fail');
  }

  if (c.kind === 'stop') {
    state.methodSteps = (state.methodSteps || 0) + 1;
    R.addRow(REPORT, { kind: 'method-step', what: 'Agent stopped for approval despite No HITL; driver reply', text: H.CONTINUE });
    return emit('send', { text: H.CONTINUE, kind: 'method-step', costUsd: costDelta(state) });
  }

  // kind === 'question'
  const qs = c.questions && c.questions.length ? c.questions : [(input.lastMessage || '').slice(-1500)];
  const answers = answerQuestions(qs, input.lastMessage || '', env, state);
  const reply = composeAnswerReply(answers, state);
  return emit('send', { text: reply, kind: 'answer', costUsd: costDelta(state) });
}

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  const input = JSON.parse(raw);
  const state = loadState();
  mkdirSync(join(RUN, 'session'), { recursive: true });

  // A Stop queued during the controller's previous long call and delivered right after its
  // `send` belongs to an earlier turn. Keep the turn open (`wait`) and touch nothing else: no
  // classification, no stage change, no T1/T2 back-fill (that would read a timeline that does
  // not hold the real turn yet).
  if (input.event === 'stop' && state.lastSendAtMs && Date.now() - state.lastSendAtMs < STALE_STOP_MS) {
    const ageMs = Date.now() - state.lastSendAtMs;
    state.staleStopsIgnored = (state.staleStopsIgnored || 0) + 1;
    R.addRow(REPORT, { kind: 'note', what: `Stale Stop ignored: it arrived ${ageMs} ms after the controller's last message, so it belongs to an earlier turn; the agent's real Stop is still to come` });
    emit('wait', { costUsd: costDelta(state) });
    saveState(state);
    return;
  }

  // S6 fix round item 3: the latest agent-pure-time reading, kept fresh on every call
  // regardless of event kind, so T1/T2 can snapshot "the value as of right now".
  if (input.timing && typeof input.timing.agentPureMs === 'number') {
    state.agentPureMsLatest = input.timing.agentPureMs;
    // Backfill the T1/T2 readings left open by handleUsage (see there): the first Stop/idle
    // event after the usage snapshot carries the completed-turn total that includes the turn
    // that ended at T1 (resp. T2).
    if (input.event !== 'usage') {
      if (state.pendingT1) {
        state.agentPureMsT1 = input.timing.agentPureMs;
        state.pendingT1 = false;
      } else if (state.pendingT2) {
        state.agentPureMsT2 = input.timing.agentPureMs;
        state.pendingT2 = false;
      }
    }
  }

  const isFirstCall = state.t0Ms === null;

  try {
    if (isFirstCall) {
      if (apiKeyGuard(state)) return; // `end` already emitted; nothing else may write to stdout
      recordT0IfFirstCall(input, state);
    }

    const env = H.helperEnv(baseEnv());
    const v = methodVars();

    if (input.event === 'usage') return handleUsage(input, state, v);
    if (input.event === 'idle') return handleIdle(input, state, env);
    return handleStop(input, state, env, v);
  } finally {
    if (sentAtMs !== null) state.lastSendAtMs = sentAtMs;
    saveState(state);
  }
}

// Only run when invoked as a script (so this module is importable from an offline test,
// which drives the handlers directly with a fake `BENCH_CLAUDE_BIN`).
if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    process.stderr.write(String(err && err.stack ? err.stack : err) + '\n');
    process.exit(1);
  });
}
