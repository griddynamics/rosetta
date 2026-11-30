// Core logic shared by the `save`/`report` evaluators and the teardown fallback: a Node
// port of bench-run.py's step-10 save ( :681-684) and `finish_report` ( :547-583). Kept in
// `lib/` (not inline in the evaluator scripts) so the teardown fallback — invoked as a
// case `teardown` shell line, with env vars, not the `external` evaluator's JSON-stdin
// contract — can call the same functions directly.
//
// The controller captures gap-free time and context usage at the protocol boundaries.
// Unavailable measurements remain empty.
// No dependencies (D6).
import { existsSync, readFileSync, writeFileSync, mkdirSync, statSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { parseUsageScreen } from './usage-screen.mjs';
import * as bs from './bench-source.mjs';
import * as R from './report.mjs';
import { baseEnv, bash, methodVars as rawMethodVars } from './shell.mjs';

const METHOD = 'rosetta-flow';
const RUNNER = 'claude-code';
const TASK = 'small';
export const METHODS = { 'rosetta-flow': 'coding-flow' }; // method file -> data block `flow`

export const RUN = process.env.BENCH_RUN_DIR || join(bs.SB, 'runs', 'small-storage-conditions', 'claude-code', 'rosetta-flow');
export const REPORT = join(RUN, 'report.md');
export const STATE_PATH = join(RUN, 'session', 'controller-state.json');
export const REPORT_MARKER = join(RUN, 'session', '.report-done');
const SAVE_MARKER = join(RUN, 'session', '.save-done');

export function methodVars() {
  const { section } = bs.runSection(METHOD, RUNNER, TASK);
  const step1 = bs.stepBlock(section, 1, 'bash');
  return rawMethodVars(step1, baseEnv(), bs.REPO);
}

export function loadControllerState() {
  if (!existsSync(STATE_PATH)) return null;
  return JSON.parse(readFileSync(STATE_PATH, 'utf8'));
}

export function saveAlreadyDone() {
  if (!existsSync(SAVE_MARKER)) return false;
  if (readFileSync(SAVE_MARKER, 'utf8').startsWith('v2 ')) return true;
  return missingRequired(process.env.BENCH_DIR_OVERRIDE || methodVars().BENCH_DIR).length === 0;
}

/** Step 10 (bench-run.py :681-684, rosetta-flow.md step 10): copy `run-output/`, run
 *  `session-usage.py`, copy workspace-root files. Idempotent once COMPLETE (a marker file; a
 *  second call is then a no-op so the teardown fallback never double-runs it); an incomplete
 *  save writes no marker and is retried by the next call. */
export function runSave() {
  if (saveAlreadyDone()) return { skipped: true };
  const v = methodVars();
  const { section } = bs.runSection(METHOD, RUNNER, TASK);
  const step10 = bs.stepBlock(section, 10, 'bash');
  const state = loadControllerState();
  const t1 = (state && state.usageT1 && R.getField(REPORT, 't1')) || isoNowMin();
  const patched = step10.replace(/^T1=\S+/m, `T1=${t1}`);
  // SAFETY: step10 uses $RUN/$BENCH_DIR/$SB/$CLAUDE_CONFIG_DIR as bash variables that the
  // METHOD FILE's own step 1 normally exports. This function runs step 10 ALONE (never
  // preceded by step 1), so those variables must be exported explicitly here — an unset
  // $RUN would silently expand to "", turning `cp -R ".../run-output/." "$RUN/"` into a
  // write to "/" and `rmdir "$RUN/workspace-root"` into `rmdir "/workspace-root"`. `RUN`
  // is always this module's own `RUN` constant (which honors `BENCH_RUN_DIR` for tests),
  // never `v.RUN`, so a test run can NEVER touch the real run folder even if the method
  // file's hardcoded path and this module's constant ever drifted apart.
  const env = {
    ...baseEnv(),
    SB: v.SB,
    BENCH_DIR: process.env.BENCH_DIR_OVERRIDE || v.BENCH_DIR, // test override, see test/run-evaluators-test.mjs
    ENV_DIR: v.ENV_DIR,
    CLAUDE_CONFIG_DIR: process.env.BENCH_CLAUDE_CONFIG_DIR || v.CLAUDE_CONFIG_DIR,
    B: v.B,
    BENCH_REQUIRE_SESSION_ID: '1',
    RUN,
  };
  // capture:true — step10's own stdout/stderr must never leak onto THIS process's stdout,
  // which the `external` evaluator contract requires to carry exactly one JSON object.
  const stepResult = bash(patched, env, { cwd: bs.REPO, check: false, capture: true });
  if (stepResult.status !== 0) {
    process.stderr.write(`runSave: step 10 exited ${stepResult.status}\n${(stepResult.stderr || '').slice(-2000)}\n`);
  }
  mkdirSync(join(RUN, 'session'), { recursive: true });
  // Marker only for a COMPLETE save: a partial save (step 10 failed, or a required file is
  // missing) keeps what exists, records a note, and stays retryable so a repeat `save` can
  // pick up late files (e.g. the agent's diff/agent-report landing after the first call).
  const missing = missingRequired(env.BENCH_DIR);
  const complete = stepResult.status === 0 && missing.length === 0;
  if (complete) {
    writeFileSync(SAVE_MARKER, 'v2 ' + new Date().toISOString() + '\n');
  } else {
    try {
      R.addNote(
        REPORT,
        `Save incomplete (step 10 exit ${stepResult.status}; missing: ${missing.join(', ') || 'none'}): ` +
          'existing files were kept and no save marker was written, so a repeat `save` retries the copy.',
      );
    } catch {
      /* report.md unwritable: the stderr line above is the only record */
    }
  }
  return { skipped: false, complete, missing, t1 };
}

function nonemptyFile(path) {
  const stat = statSync(path, { throwIfNoEntry: false });
  return stat?.isFile() && stat.size > 0;
}

export function missingRequired(benchDir) {
  const missing = ['report.md', 'agent-report.md', 'tokens.md', 'isolation.txt'].filter(f => !nonemptyFile(join(RUN, f)));
  for (const repo of ['saleor', 'saleor-dashboard', 'react-storefront']) {
    const dir = join(benchDir, repo);
    const st = existsSync(join(dir, '.git')) && spawnSync('git', ['-C', dir, 'status', '--porcelain'], { encoding: 'utf8' });
    if (!st || st.status !== 0) missing.push(`${repo} (repository unavailable)`);
    else if (st.stdout.trim() && !nonemptyFile(join(RUN, repo + '.diff'))) missing.push(repo + '.diff');
  }
  const id = agentSessionId();
  if (!id || !nonemptyFile(join(RUN, 'session', id + '.jsonl'))) missing.push('current session transcript');
  for (const name of ['README.md', 'gain.json', 'docs', 'agents']) {
    const path = join(RUN, 'workspace-root', name);
    const ok = ['agents', 'docs'].includes(name)
      ? statSync(path, { throwIfNoEntry: false })?.isDirectory() && readdirSync(path).length > 0 : nonemptyFile(path);
    if (!ok) missing.push('workspace-root/' + name);
  }
  return missing;
}

function agentSessionId() {
  const path = join(RUN, 'agent-session-id');
  if (!nonemptyFile(path)) return null;
  const id = readFileSync(path, 'utf8').trim();
  return /^[\w-]+$/.test(id) ? id : null;
}

export function reportAlreadyDone() {
  if (existsSync(REPORT_MARKER)) return true;
  // Reports written before the separate marker contain this evaluator's signature.
  return existsSync(REPORT) && readFileSync(REPORT, 'utf8').includes('- Automated run (Curiocity S-CC-06, not bench-run.py)');
}

function isoNowMin(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function normalizedUsage(u) {
  if (typeof u?.raw === 'string') return parseUsageScreen(u.raw);
  if (!u || (!Object.keys(u.modelUsage || {}).length && !u.total_cost_usd)) return null;
  return u;
}

export function usageMeasured(u) {
  return u && Object.values(R.usageTotals(u)).some(value => value !== '');
}

export function usageTotalsOrEmpty(u) {
  return R.usageTotals(normalizedUsage(u) || {});
}

/** Count of `Task`/`Agent` tool_call events in a normalized trajectory.jsonl (the
 *  `subagents` data-block field; bench-run.py counted the same tool_use names on the
 *  headless stream, `agent.task_calls`). Best-effort: absent/unreadable -> 0. */
function countSubagentCalls(trajectoryPath) {
  if (!trajectoryPath || !existsSync(trajectoryPath)) return 0;
  let n = 0;
  for (const line of readFileSync(trajectoryPath, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try {
      const ev = JSON.parse(line);
      if (ev.kind === 'tool_call' && (ev.name === 'Task' || ev.name === 'Agent')) n++;
    } catch {
      /* ignore malformed lines */
    }
  }
  return n;
}

function pluginVersionFromIsolation() {
  try {
    const text = readFileSync(join(RUN, 'isolation.txt'), 'utf8');
    const m = /Installed plugins:[\s\S]*?Version:\s*(\S+)/.exec(text);
    return m ? m[1] : '';
  } catch {
    return '';
  }
}

/** `claude --version` of the PINNED agent binary the case profile uses (distinct from the
 *  helper's PATH `claude`, Issue 13/plan row 28). */
function agentClaudeVersion() {
  try {
    const bin = join(process.env.HOME || '', 'saleor-benchmark', 'envs', 'rosetta', 'cli', 'node_modules', '.bin', 'claude');
    const r = spawnSync(bin, ['--version'], { encoding: 'utf8', timeout: 10_000 });
    return (r.stdout || '').trim();
  } catch {
    return '';
  }
}

function helperClaudeVersion(env) {
  try {
    const r = spawnSync(process.env.BENCH_CLAUDE_BIN || 'claude', ['--version'], { encoding: 'utf8', env, timeout: 10_000 });
    return (r.stdout || '').trim();
  } catch {
    return '';
  }
}

/** Port of `finish_report` (bench-run.py :547-583): fills the data block from the
 *  controller's state + the T1/T2 `/usage` snapshots, writes the usage table + Appendix A,
 *  and adds the §8 notes this plan's S6b bullet asks for. `extCtx` is the `external`
 *  evaluator's own stdin contract object (trajectoryPath, agentModel, sessionId, …), when
 *  called from `evaluators/report.mjs`; omit it from the teardown fallback (best-effort:
 *  none of those paths are guaranteed to still exist after a hard kill). */
export function runReportFinish(status, extCtx = {}) {
  const state = loadControllerState() || {};
  const t0Text = bs.stepBlock(bs.runSection(METHOD, RUNNER, TASK).section, 5, 'text').trim();
  const snapshot1 = normalizedUsage(state.usageT1);
  const snapshot2 = normalizedUsage(state.usageT2);
  const u1 = R.usageTotals(snapshot1 || {});
  const u2 = R.usageTotals(snapshot2 || {}); // no fallback to T1: T2 unknown stays empty
  const marks = state.marks || {};
  const count = (mark) => Object.values(marks).filter((g) => g.mark === mark).length;
  const entry = t0Text.startsWith('/') ? t0Text.split(/\s/)[0] : 'none; the prompt names its skills';

  // S6 fix round item 3: gap-free agent time. `agentPureMsT2` is set once the operator
  // check concludes; a run that never reached T2 (ended early) still has whatever the
  // controller last saw in `agentPureMsLatest`.
  const agentPureMsForTotal = state.agentPureMsT2 ?? state.agentPureMsLatest;
  const totalMin = typeof agentPureMsForTotal === 'number' ? Math.round((agentPureMsForTotal / 60000) * 10) / 10 : '';

  // R4: `t0` in the data block is the protocol's EFFECTIVE start, not the real spawn time.
  // BENCHMARKS.md's "Time without the operator's gaps" / S6b "Gap-free time, fixed": `t1` is
  // the real time of the first "done"; the gap-free DURATION used to derive `t0` from it
  // (`t0 = t1 − that duration`) is `agentPureMsT1` (the controller's own gap-free reading at
  // T1), never `t1` itself and never the controller's real spawn time. The REAL start stays
  // only in the timeline's row #1 (written by `recordT0IfFirstCall` from `state.t0Ms`); this
  // data-block field must not duplicate it. Left empty (never guessed) when either `t1` or
  // `agentPureMsT1` is unavailable.
  const t1Real = R.getField(REPORT, 't1') || '';
  let t0Field = '';
  if (t1Real && typeof state.agentPureMsT1 === 'number') {
    const t1Date = new Date(t1Real);
    if (!Number.isNaN(t1Date.getTime())) t0Field = isoNowMin(new Date(t1Date.getTime() - state.agentPureMsT1));
  }

  const fields = {
    method_version: pluginVersionFromIsolation(),
    flow: METHODS[METHOD] || METHOD,
    entry_command: entry,
    runner_version: agentClaudeVersion(),
    operator: 'curiocity controller.mjs (automated, no human)',
    status,
    // R4: effective start (t1 − gap-free time at T1), NOT the real spawn time (that stays
    // in timeline row #1 only). See the comment above `t0Field`.
    t0: t0Field,
    t1: t1Real,
    t2: R.getField(REPORT, 't2') || '',
    total_min: totalMin,
    t1_input_tokens: u1.input,
    t1_output_tokens: u1.output,
    t1_cache_read_tokens: u1.cache_read,
    t1_cache_write_tokens: u1.cache_write,
    t1_cost_usd: u1.cost,
    t2_input_tokens: u2.input,
    t2_output_tokens: u2.output,
    t2_cache_read_tokens: u2.cache_read,
    t2_cache_write_tokens: u2.cache_write,
    t2_cost_usd: u2.cost,
    // S6 fix round item 3: read at T2 from <ctrlDir>/statusline.json by the controller
    // itself (readContextEndPct); this script only relays whatever it stored.
    context_end_pct: typeof state.contextEndPct === 'number' ? state.contextEndPct : '',
    subagents: countSubagentCalls(extCtx.trajectoryPath),
    method_steps: state.methodSteps || 0,
    questions_total: (state.questions || []).length,
    questions_hidden: (state.questions || []).filter((q) => q.source === 'hidden').length,
    questions_extra: (state.questions || []).filter((q) => q.source !== 'hidden').length,
    // S6 fix round item 6: the hidden-check fix and the operator-check retries are counted
    // separately in state (independent caps); the report field is their total, as
    // bench-run.py's single `run.followups` counter always was.
    followups: (state.hiddenFixFollowups || 0) + (state.operatorFollowups || 0),
    retries: 0,
    hidden_asked: count('asked'),
    hidden_covered: count('covered'),
    hidden_missed: count('missed'),
    hidden_matches_answer: Object.values(marks)
      .filter((g) => g.mark !== 'missed')
      .reduce((a, g) => a + ({ yes: 1, partly: 0.5 }[g.matches] || 0), 0),
  };
  R.setFields(REPORT, fields);
  R.writeUsage(REPORT, snapshot1, snapshot2, extCtx.agentModel || 'claude-sonnet-5-5');
  const unmeasured = [
    ['T1', state.usageT1],
    ['T2', state.usageT2],
  ]
    .filter(([, u]) => !usageMeasured(normalizedUsage(u)))
    .map(([label, u]) => `${label} (${u ? 'the /usage screen had no parseable per-model row' : 'no /usage snapshot was taken'})`);
  if (unmeasured.length) {
    R.addNote(
      REPORT,
      `Usage NOT measured at ${unmeasured.join(' and ')}: the matching t1_*/t2_* token and cost fields are left empty ` +
        '(unknown data is never guessed; T2 is never filled from T1) and the usage table has no rows for it.',
    );
  }

  R.addNote(
    REPORT,
    'Automated run (Curiocity S-CC-06, not bench-run.py): PTY session via the `claude-cli` controller ' +
      '(`controller.mjs`), not a headless `claude -p` stream-json session. Usage at T1/T2 is the typed ' +
      '`/usage` screen (D12), parsed from its rounded values (e.g. "287.0k"); see the rounding note below. ' +
      '`total_min` follows the protocol\'s gap-free-time rule exactly ("Time without the operator\'s ' +
      'gaps": a wait for the agent\'s own background subagents counts as agent time, never removed) — ' +
      `agentPureMs at T1 was ${typeof state.agentPureMsT1 === 'number' ? Math.round((state.agentPureMsT1 / 60000) * 10) / 10 + ' min' : 'not recorded'}. ` +
      // R4: explain the t0 arithmetic explicitly (data block t0 is the EFFECTIVE start, not
      // the real spawn time; the real spawn time is timeline row #1 only).
      `data-block \`t0\` (${t0Field || '(empty: t1 or agentPureMsT1 unavailable)'}) is the protocol's EFFECTIVE start, computed as ` +
      `\`t1 − agentPureMs at T1\` (${t1Real || '(no t1)'} − ${typeof state.agentPureMsT1 === 'number' ? Math.round((state.agentPureMsT1 / 60000) * 10) / 10 + ' min' : 'n/a'}), ` +
      `never the real session-spawn time; the real spawn time (${typeof state.t0Ms === 'number' ? isoNowMin(new Date(state.t0Ms)) : 'not recorded'}) is recorded only in timeline row #1 ("Task prompt sent (T0) as the launch argument").`,
  );
  updateFinalUsage();
  R.addNote(
    REPORT,
    'Curiocity version: this run used the LOCAL npm-packed build installed in ' +
      '`~/saleor-benchmark/envs/curiocity/` (Curiocity 0.2.16 not yet published to npm at run time, ' +
      'Issue 9) — label kept here so a later comparison knows which build ran.',
  );
  const helperVer = helperClaudeVersion(baseEnv());
  if (helperVer) R.addNote(REPORT, `Helper \`claude --version\` (PATH, used by the controller's \`claude -p\` calls): ${helperVer}.`);
  R.addNote(REPORT, `Controller + helper cost so far (claude-cli, claude-opus-5-5): $${Math.round((state.helperCostUsd || 0) * 100) / 100}.`);
  if (state.operatorVerdict) R.addNote(REPORT, `Operator check verdict: ${state.operatorVerdict} (${state.operatorCheckRounds || 0} round(s)).`);
  mkdirSync(join(RUN, 'session'), { recursive: true });
  writeFileSync(REPORT_MARKER, new Date().toISOString() + '\n');
}

export function updateFinalUsage() {
  const id = agentSessionId();
  if (id && readFileSync(REPORT, 'utf8').includes(`- Final session usage: Session ${id}, through exit.`)) return;
  let message = 'Current session transcript unavailable.';
  if (id && nonemptyFile(join(RUN, 'session', id + '.jsonl'))) {
    const vars = methodVars();
    const workspace = process.env.BENCH_DIR_OVERRIDE || vars.BENCH_DIR;
    const profile = join(process.env.BENCH_CLAUDE_CONFIG_DIR || vars.CLAUDE_CONFIG_DIR, '.claude.json');
    const result = spawnSync('python3', [join(bs.SB, 'scripts', 'session-usage.py'),
      join(RUN, 'session', id + '.jsonl'), '--compare-profile', profile, '--workspace', workspace], { encoding: 'utf8' });
    message = result.status === 0 ? result.stdout.trim() : 'Transcript or profile could not be read.';
  }
  R.replaceNote(REPORT, 'Final session usage', message);
}
