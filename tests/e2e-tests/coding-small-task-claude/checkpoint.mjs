#!/usr/bin/env node
// S-CC-06 runs these method steps at native completion boundaries in the existing trial.
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as bs from './lib/bench-source.mjs';
import * as H from './lib/claude-helper.mjs';
import * as R from './lib/report.mjs';
import { parseOperatorResult } from './lib/operator-result.mjs';
import { baseEnv, trialPaths } from './lib/shell.mjs';
import { parseUsageScreen } from './lib/usage-screen.mjs';

const MAX_CASE_FOLLOWUPS = 3;
const QUESTION_ATTRIBUTION_PROMPT = `# Attribute recorded benchmark questions

Curiocity has already answered these questions. The benchmark report counts product questions individually and records which hidden requirements the agent asked about before its first completion.

Use only the supplied tables and recorded turns. For each distinct product question, return its input entry number, the agent's question (a short faithful paraphrase is acceptable), its source and matching row numbers. Copy the corresponding answer **verbatim from the recorded answer**. A turn containing two questions contributes two items with the same entry number. A single question may match several rows. For menu turns the recorded answer is the actual workhorse reply.

Use \`hidden\` or \`extra\` for the table that decides the question. Use \`none\` with an empty list for a question the tables do not decide. For a turn that asks only for approval, confirmation, a retry or permission to proceed, use \`approval\` with an empty list. When a message asks a real question and requests permission, count only the real question. Keep entries and questions in the order they were answered.`;
const section = () => bs.runSection('rosetta-flow', 'claude-code', 'small').section;
const prompt = step => bs.stepBlock(section(), step, 'text').trim();

function isoMin(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function sameWorkspace(a, b) {
  return a === b || (a && b && existsSync(a) && existsSync(b) && realpathSync(a) === realpathSync(b));
}

export function loadSaleorState(ctrlDir, sessionId, workspacePath) {
  const path = join(ctrlDir, 'saleor.json');
  if (existsSync(path)) {
    const state = JSON.parse(readFileSync(path, 'utf8'));
    if (state.sessionId !== sessionId || !sameWorkspace(state.workspacePath, workspacePath)) {
      throw new Error('Saleor checkpoint evidence belongs to a different trial');
    }
    return state;
  }
  return {
    sessionId, workspacePath, stage: 'drive', questions: [], taggedQna: 0, idleContinues: 0,
    methodSteps: 0, helperCostUsd: 0, hiddenFixFollowups: 0, operatorFollowups: 0,
    operatorCheckRounds: 0, endStatus: null,
  };
}

export function saveSaleorState(ctrlDir, state) {
  const path = join(ctrlDir, 'saleor.json');
  const tmp = path + '.' + process.pid + '.tmp';
  writeFileSync(tmp, JSON.stringify(state, null, 1));
  renameSync(tmp, path);
}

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

// The workhorse has already answered these turns. The benchmark only needs the attribution
// of each product decision for its hidden table and report, including multi-question turns.
export function recordTrialQuestions(input, state, run) {
  const report = join(run, 'report.md');
  const qna = input.qna ?? [];
  const idle = input.idleContinuations ?? [];
  const seen = state.taggedQna ?? 0;
  const newEntries = qna.slice(seen);
  const toTag = newEntries.flatMap((entry, index) =>
    entry.answer.trim() === H.CONTINUE ? [] : [{ entry: seen + index, ...entry }]);
  const byEntry = new Map();
  if (toTag.length) {
    const { hidden, extra } = bs.taskTables('small');
    const payload = `Hidden-question table:
${hidden}

Extra-answers table:
${extra}

Recorded turns:
${JSON.stringify(toTag)}`;
    const env = H.helperEnv(baseEnv());
    const { structuredOutput, costUsd } = H.ask(QUESTION_ATTRIBUTION_PROMPT, payload, H.ATTRIBUTION_SCHEMA, env);
    state.helperCostUsd += costUsd;
    const validRows = { hidden: bs.hiddenRows(hidden), extra: bs.hiddenRows(extra) };
    for (const q of structuredOutput.questions) {
      const entry = qna[q.entry];
      if (!toTag.some(e => e.entry === q.entry) || !q.question?.trim() || !q.answer?.trim() || !entry.answer.includes(q.answer)) {
        throw new Error('question attribution did not match the recorded Q&A');
      }
      const table = validRows[q.source];
      const valid = table ? q.rows.length > 0 && q.rows.every(n => Number.isInteger(n) && Object.hasOwn(table, n))
        : ['none', 'approval'].includes(q.source) && q.rows.length === 0;
      if (!valid) throw new Error('question attribution referenced an unknown table or row');
      if (!byEntry.has(q.entry)) byEntry.set(q.entry, []);
      byEntry.get(q.entry).push(q);
    }
    if (byEntry.size !== toTag.length) throw new Error('question attribution omitted a recorded turn');
  }

  const rows = newEntries.map((entry, n) => ({ entry, tags: byEntry.get(seen + n), ts: entry.ts }));
  for (const entry of idle.slice(state.idleContinues ?? 0)) rows.push({ idle: entry, ts: entry.ts });
  const timestamp = ts => typeof ts === 'number' ? ts : Date.parse(ts);
  rows.sort((a, b) => timestamp(a.ts) - timestamp(b.ts));
  for (const row of rows) {
    const at = timestamp(row.ts);
    if (row.idle || !row.tags || row.tags.every(q => q.source === 'approval')) {
      state.methodSteps += 1;
      R.addRow(report, { kind: 'method-step', at, what: row.idle ? 'Agent idle for the freeze window; driver reply' :
        'Agent stopped for approval despite No HITL; driver reply', text: row.idle?.text ?? row.entry.answer });
      continue;
    }
    for (const q of row.tags.filter(q => q.source !== 'approval')) {
      state.questions.push({ question: q.question, source: q.source, rows: q.rows });
      const tag = q.source === 'none' ? 'extra (no table: NO_INFO)' : q.source + ' ' + q.rows.join(',');
      if (row.entry.type === 'structured') {
        R.addRow(report, { kind: 'note', at, what: `AskUserQuestion menu answered by the workhorse, tagged: ${tag}`, text: q.answer });
      } else {
        R.addRow(report, { kind: 'question', at, what: 'Q: ' + q.question.slice(0, 200), text: q.answer, tag });
      }
    }
  }
  state.taggedQna = qna.length;
  state.idleContinues = idle.length;
}

function gradeHiddenCheck(answerText, askedRows, env, state, v) {
  const { hidden } = bs.taskTables('small');
  const rows = bs.hiddenRows(hidden);
  const payload =
    `Workspace folder (three repos inside): ${v.BENCH_DIR}\n\n` +
    `Hidden-question table:\n\n${hidden}\n\nRows the agent asked about: ${askedRows.length ? askedRows.join(', ') : 'none'}\n\n` +
    `The agent's answer to the check:\n\n${answerText}`;
  const { structuredOutput, costUsd } = H.ask(readFileSync(join(bs.AUTO, 'hidden-check.md'), 'utf8'), payload, H.GRADE_SCHEMA, env, {
    effort: 'high',
    tools: 'Read,Grep,Glob,Bash',
    allowedTools: 'Read Grep Glob Bash(git -C:*)',
    addDirs: [v.BENCH_DIR],
  });
  state.helperCostUsd += costUsd;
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

function operatorCheckRound(v, followupsSoFar, env, state) {
  const { RUN } = v;
  const REPORT = join(RUN, 'report.md');
  const opDir = join(RUN, 'operator-check');
  const previous = new Set(existsSync(opDir) ? readdirSync(opDir) : []);
  const mcpConfigPath = join(RUN, 'session', 'playwright-mcp.json');
  mkdirSync(join(RUN, 'session'), { recursive: true });
  writeFileSync(mcpConfigPath, JSON.stringify({ mcpServers: { playwright: { command: 'npx', args: ['-y', '@playwright/mcp@0.0.76', '--headless'] } } }));
  const prompt =
    `Follow this file exactly: ${bs.EXECUTE}\n\nDriver mode (Curiocity completion checkpoint, no human):\n` +
    `- RUN=${RUN}\n- BENCH_DIR=${v.BENCH_DIR}\n- bench.sh=${v.B}\n- runner=claude-code, method=rosetta-flow\n` +
    `- BENCHMARKS.md: ${bs.BENCHMARKS_MD} (the dashboard login is under Login in 3.2)\n` +
    `- Case follow-ups already sent: ${followupsSoFar} of ${MAX_CASE_FOLLOWUPS}.\n` +
    '- When the file says to send a follow-up, do what its driver-mode line says.\n';
  const { result: reply, costUsd } = H.session(
    prompt,
    ['--strict-mcp-config', '--mcp-config', mcpConfigPath, '--plugin-dir', v.PLUGIN_DIR],
    [bs.SB, v.BENCH_DIR],
    env,
  );
  state.helperCostUsd += costUsd;
  const dirs = existsSync(opDir) ? readdirSync(opDir, { withFileTypes: true })
    .filter(dir => dir.isDirectory() && !previous.has(dir.name)) : [];
  if (dirs.length !== 1) throw new Error(`expected one new operator result folder, found ${dirs.length}: ${reply.slice(0, 300)}`);
  const dirName = dirs[0].name;
  const d = join(opDir, dirName);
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
      `Operator check INCOMPLETE (${dirName}): result.md has no unambiguous PASS/FAIL for both required cases` +
        (parsed.missing.length ? `; missing: ${parsed.missing.join(', ')}` : '') +
        (parsed.conflicting.length ? `; conflicting PASS and FAIL: ${parsed.conflicting.join(', ')}` : '') +
        `. Verdict recorded as incomplete, not pass.`,
    );
    return { verdict: 'incomplete' };
  }
  if (parsed.kind === 'pass') return { verdict: 'pass' };
  const fuPath = join(d, 'followup.md');
  if (followupsSoFar >= MAX_CASE_FOLLOWUPS || !existsSync(fuPath)) return { verdict: 'fail' };
  return { verdict: 'retry', followupText: readFileSync(fuPath, 'utf8').trim(), dirName };
}

function captureUsage(label, input, state, paths) {
  const { RUN } = paths;
  const parsed = parseUsageScreen(input.usageScreen);
  state['usage' + label] = parsed;
  state['agentPureMs' + label] = input.agentPureMs;
  writeFileSync(join(RUN, 'session', 'usage-' + label.toLowerCase() + '.json'), JSON.stringify(parsed, null, 1));
  if (!Object.keys(parsed.modelUsage).length) {
    R.addNote(join(RUN, 'report.md'), `/usage screen at ${label}: no per-model row parsed (unrecognized /usage format); token fields left empty rather than written as zero.`);
  }
}

function followUp(state, stage, text) {
  state.stage = stage;
  return { action: 'follow-up', text };
}

function checkOperator(input, state, paths) {
  const report = join(paths.RUN, 'report.md');
  state.stage = 'operator-check';
  saveSaleorState(input.ctrlDir, state); // retain first-pass marks if the browser check times out
  const result = operatorCheckRound(paths, state.operatorFollowups, H.helperEnv(baseEnv(paths)), state);
  state.operatorCheckRounds++;
  if (result.verdict === 'retry') {
    state.operatorFollowups++;
    R.addRow(report, { kind: 'follow-up', what: `Operator check ${result.dirName}: case follow-up ${state.operatorFollowups}`, text: result.followupText });
    return followUp(state, 'operator-check', result.followupText);
  }
  state.operatorVerdict = result.verdict;
  R.addRow(report, { kind: 'T2', what: `Last follow-up done; operator check: ${result.verdict} (usage snapshot T2)` });
  captureUsage('T2', input, state, paths);
  const hadRepairs = state.hiddenFixFollowups > 0 || state.operatorFollowups > 0;
  R.setFields(report, { t2: hadRepairs ? isoMin(new Date(input.stopAt)) : R.getField(report, 't1') });
  if (!hadRepairs) {
    R.addNote(report, 'I4: t2 = t1 (BENCHMARKS.md section 5, "T2 = T1 unless the protocol allows a follow-up") -- no hidden-check fix and no operator/e2e-check follow-up were ever sent after T1, so no agent work happened past T1; the e2e check\'s own run time is operator/automation overhead, excluded from t2.');
  }
  state.contextEndPct = readContextEndPct(input.ctrlDir);
  if (state.contextEndPct === null) R.addNote(report, `context_end_pct: <ctrlDir>/statusline.json was missing or had no context-window field at T2 (ctrlDir=${input.ctrlDir}).`);
  const post = prompt(9).replaceAll('~/saleor-benchmark/run-output', join(input.workspacePath, 'run-output'));
  R.addRow(report, { kind: 'post-prompt', what: 'Post-implementation prompt', text: post });
  return followUp(state, 'post-sent', post);
}

function grade(input, state, paths, answer) {
  const report = join(paths.RUN, 'report.md');
  const marks = gradeHiddenCheck(answer, state.asked, H.helperEnv(baseEnv(paths)), state, paths);
  state.marks = marks;
  R.writeHiddenTable(report, marks);
  const missed = Object.values(marks).filter(g => g.mark === 'missed').map(g => g.row);
  if (!missed.length) return checkOperator(input, state, paths);
  const rows = bs.hiddenRows(bs.taskTables('small').hidden);
  const fix = 'These points are not handled yet. Fix all of them in this turn:\n' +
    missed.map((r, i) => `${i + 1}. ${rows[r].question} Required decision: ${rows[r].answer}`).join('\n');
  state.hiddenFixFollowups = 1;
  R.addRow(report, { kind: 'follow-up', what: `Missed hidden questions ${JSON.stringify(missed)}: one follow-up`, text: fix });
  return followUp(state, 'post-fix-drive', fix);
}

export function recordTrialStart(input, state, run) {
  if (state.t0Ms !== undefined || !Number.isFinite(input.spawnedAt)) return;
  state.t0Ms = input.spawnedAt;
  R.addRow(join(run, 'report.md'), { kind: 'prompt', what: 'Task prompt sent (T0) as the launch argument', text: prompt(5), at: state.t0Ms });
}

function advance(input, state, paths) {
  const report = join(paths.RUN, 'report.md');
  switch (state.stage) {
    case 'drive': {
      R.addRow(report, { kind: 'T1', what: 'First "done" (usage snapshot T1)', at: input.stopAt });
      captureUsage('T1', input, state, paths);
      R.setFields(report, { t1: isoMin(new Date(input.stopAt)) });
      state.asked = [...new Set(state.questions.filter(q => q.source === 'hidden').flatMap(q => q.rows))];
      const remaining = prompt(7).split('\n').filter(line => {
        const match = /^(\d+)\./.exec(line);
        return !match || !state.asked.includes(Number(match[1]));
      });
      if (remaining.length === 1) {
        saveSaleorState(input.ctrlDir, state); // first-pass evidence survives a grader timeout
        return grade(input, state, paths, '(all hidden questions were asked; no check message sent)');
      }
      const text = remaining.join('\n');
      R.addRow(report, { kind: 'hidden-check', what: 'Read-only hidden-question check (sent by Curiocity)', text });
      return followUp(state, 'hidden-check-sent', text);
    }
    case 'hidden-check-sent': return grade(input, state, paths, input.lastMessage);
    case 'post-fix-drive':
    case 'operator-check': return checkOperator(input, state, paths);
    case 'post-sent':
      state.stage = 'done';
      state.endStatus = 'done';
      return { action: 'finish' };
    default: throw new Error(`unexpected Saleor stage ${state.stage}`);
  }
}

export function checkpoint(input) {
  const paths = trialPaths(input.ctrlDir);
  if (!sameWorkspace(paths.BENCH_DIR, input.workspacePath)) throw new Error('checkpoint workspace does not match this Saleor trial');
  const state = loadSaleorState(input.ctrlDir, input.sessionId, input.workspacePath);
  const { RUN } = paths;
  mkdirSync(join(RUN, 'session'), { recursive: true });
  const idPath = join(RUN, 'agent-session-id');
  if (existsSync(idPath) && readFileSync(idPath, 'utf8').trim() !== input.sessionId) throw new Error('run belongs to a different agent session');
  writeFileSync(idPath, input.sessionId + '\n');
  recordTrialStart(input, state, RUN);
  state.agentPureMsLatest = input.agentPureMs;
  saveSaleorState(input.ctrlDir, state); // attribution may exhaust the remaining trial time
  try {
    recordTrialQuestions(input, state, RUN);
    saveSaleorState(input.ctrlDir, state);
    const decision = advance(input, state, paths);
    saveSaleorState(input.ctrlDir, state);
    return decision;
  } catch (error) {
    state.endStatus = 'infra-fail';
    saveSaleorState(input.ctrlDir, state);
    throw error;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  process.stdout.write(JSON.stringify(checkpoint(JSON.parse(raw))));
}
