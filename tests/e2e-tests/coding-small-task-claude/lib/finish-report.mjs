// Artifact saving and report generation shared by the evaluators and the teardown fallback.
//
// Native checkpoints capture gap-free time and context usage at protocol boundaries.
// Unavailable measurements remain empty.
// No dependencies (D6).
import { existsSync, readFileSync, writeFileSync, mkdirSync, statSync, readdirSync, realpathSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { parsePluginList, parseSessionPlugins } from './isolation.mjs';
import { CONTINUE } from './claude-helper.mjs';
import { parseUsageScreen } from './usage-screen.mjs';
import * as bs from './bench-source.mjs';
import * as R from './report.mjs';
import { baseEnv, bash, trialPaths } from './shell.mjs';
import { loadSaleorState, saveSaleorState, recordTrialStart, recordTrialQuestions } from '../checkpoint.mjs';

const METHOD = 'rosetta-flow';
const RUNNER = 'claude-code';
const TASK = 'small';
export const METHODS = { 'rosetta-flow': 'coding-flow' }; // method file -> data block `flow`

/** Resolve every report artifact from the setup and checkpoint evidence of this trial. */
export function reportContext(input = {}) {
  const ctrlDir = input.checkpointsPath ? dirname(input.checkpointsPath) : process.env.CURIOCITY_CTRL_DIR;
  if (!ctrlDir) throw new Error('Current trial control directory unavailable');
  const paths = trialPaths(ctrlDir);
  const workspace = input.workspacePath ?? process.env.CURIOCITY_WORKSPACE;
  if (!workspace || realpathSync(workspace) !== realpathSync(paths.BENCH_DIR)) throw new Error('Saleor workspace does not match this trial');
  const evidenceFile = join(ctrlDir, 'checkpoints.json');
  const evidence = existsSync(evidenceFile) ? JSON.parse(readFileSync(evidenceFile, 'utf8')) : {};
  const hookFile = join(ctrlDir, 'session-start.json');
  const hook = existsSync(hookFile) ? JSON.parse(readFileSync(hookFile, 'utf8')) : {};
  const sessionId = input.sessionId || evidence.sessionId || hook.session_id;
  if ([evidence.sessionId, hook.session_id].some(id => id && id !== sessionId)) throw new Error('Inconsistent trial session ID');
  const state = loadSaleorState(ctrlDir, sessionId, workspace);
  return { ...input, ...paths, workspacePath: workspace, ctrlDir, evidence, sessionId, state, REPORT: join(paths.RUN, 'report.md'),
    rawTranscriptPath: input.rawTranscriptPath || hook.transcript_path };
}

export function saveAlreadyDone({ RUN }) {
  return existsSync(join(RUN, 'session', '.save-done'));
}

export function afterRunComplete(report) {
  return ['yes', 'no'].includes(R.getField(report, 'tests_pass')) &&
    /^- After-run checks \(helper session\): after-run: done[ \t]*$/m.test(readFileSync(report, 'utf8'));
}

export function incompleteEvaluation(ctx) {
  const missing = [];
  if (!saveAlreadyDone(ctx)) missing.push('saved artifacts');
  if (!afterRunComplete(ctx.REPORT)) missing.push('after-run checks');
  if (!R.getField(ctx.REPORT, 'judge_total')) missing.push('judge score');
  if (!existsSync(join(ctx.RUN, 'session', '.judge-done'))) missing.push('judge and summary publication');
  return missing;
}

export function finishQuestions(ctx) {
  const { RUN, state, evidence, ctrlDir, sessionId } = ctx;
  if (sessionId) {
    if (!/^[\w-]+$/.test(sessionId)) throw new Error('Invalid trial session ID');
    writeFileSync(join(RUN, 'agent-session-id'), sessionId + '\n');
  }
  if (evidence.sessionId) {
    recordTrialStart(evidence, state, RUN);
    const qna = evidence.qna ?? [];
    const tagged = state.taggedQna ?? 0;
    const pending = qna.slice(tagged);
    // Successful completion checkpoints already attributed all product questions.
    // On interruption, preserve raw answers and still record known idle/approval steps.
    // Reporting never waits for a new model call during the remaining teardown window.
    const firstUnknown = pending.findIndex(entry => entry.answer.trim() !== CONTINUE);
    const known = firstUnknown < 0 ? qna.length : tagged + firstUnknown;
    recordTrialQuestions({ ...evidence, qna: qna.slice(0, known) }, state, RUN);
    if (known < qna.length) {
      state.unattributedQna = qna.slice(known);
      R.replaceNote(ctx.REPORT, 'Question attribution', `${state.unattributedQna.length} unprocessed Q&A turn(s) saved in session/controller-state.json. Question and method-step totals are incomplete.`);
    } else if (state.unattributedQna) {
      delete state.unattributedQna;
      R.replaceNote(ctx.REPORT, 'Question attribution', '');
    }
    saveSaleorState(ctrlDir, state);
  }
  // Old report bundles expose this filename. Its contents are a published copy of
  // this attempt's evidence. Runtime state always comes from the control directory.
  mkdirSync(join(RUN, 'session'), { recursive: true });
  writeFileSync(join(RUN, 'session', 'controller-state.json'), JSON.stringify({
    ...state, endStatus: benchmarkStatus(ctx), helperCostUsd: helperCost(ctx),
  }, null, 1));
}

export function questionFields(state) {
  const pending = state.unattributedQna?.length;
  const questions = state.questions ?? [];
  return {
    method_steps: pending ? '' : state.methodSteps ?? 0,
    questions_total: pending ? '' : questions.length,
    questions_hidden: pending ? '' : questions.filter(q => q.source === 'hidden').length,
    questions_extra: pending ? '' : questions.filter(q => q.source !== 'hidden').length,
  };
}

export function helperCost({ state, evidence }) {
  return (state.helperCostUsd || 0) + Object.values(evidence.roleCostUsd ?? {}).reduce((sum, value) => sum + value, 0);
}

export function benchmarkStatus({ state, evidence }) {
  if (evidence.outcome === 'timeout') return 'timeout';
  if (evidence.outcome && evidence.outcome !== 'done') return 'infra-fail';
  return state.endStatus || (evidence.outcome === 'done' ? 'done' : 'infra-fail');
}

/** Save step 10 artifacts. Write the marker only after a complete save so teardown can retry. */
export function runSave(ctx) {
  const {RUN, REPORT, state} = ctx;
  if (saveAlreadyDone(ctx)) return { skipped: true };
  const v = ctx;
  const { section } = bs.runSection(METHOD, RUNNER, TASK);
  const step10 = bs.stepBlock(section, 10, 'bash');
  const t1 = (state && state.usageT1 && R.getField(REPORT, 't1')) || isoNowMin();
  // The runner supplies the authoritative current-session transcript even when
  // Claude's project-directory encoding differs from the method's shell example.
  const sourceLine = 'source_logs="$source_logs/$session_id.jsonl"';
  if (!step10.includes(sourceLine)) throw new Error('Method step 10 transcript selection changed');
  const patched = step10.replace(/^T1=\S+/m, `T1=${t1}`)
    .replace(sourceLine, 'source_logs="${BENCH_TRANSCRIPT:-$source_logs/$session_id.jsonl}"');
  // The method's step 10 uses the paths initialized by its step 1.
  const env = {
    ...baseEnv(v),
    SB: v.SB,
    BENCH_DIR: v.BENCH_DIR,
    ENV_DIR: v.ENV_DIR,
    CLAUDE_CONFIG_DIR: v.CLAUDE_CONFIG_DIR,
    B: v.B,
    BENCH_REQUIRE_SESSION_ID: '1',
    BENCH_TRANSCRIPT: ctx.rawTranscriptPath || '',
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
  const missing = missingRequired(ctx);
  const complete = stepResult.status === 0 && missing.length === 0;
  if (complete) {
    writeFileSync(join(RUN, 'session', '.save-done'), 'v2 ' + new Date().toISOString() + '\n');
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

function missingRequired({RUN, BENCH_DIR: benchDir, sessionId: id}) {
  const missing = ['report.md', 'agent-report.md', 'tokens.md', 'isolation.txt'].filter(f => !nonemptyFile(join(RUN, f)));
  for (const repo of ['saleor', 'saleor-dashboard', 'react-storefront']) {
    const dir = join(benchDir, repo);
    const st = existsSync(join(dir, '.git')) && spawnSync('git', ['-C', dir, 'status', '--porcelain'], { encoding: 'utf8' });
    if (!st || st.status !== 0) missing.push(`${repo} (repository unavailable)`);
    else if (st.stdout.trim() && !nonemptyFile(join(RUN, repo + '.diff'))) missing.push(repo + '.diff');
  }
  if (!id || !nonemptyFile(join(RUN, 'session', id + '.jsonl'))) missing.push('current session transcript');
  for (const name of ['README.md', 'gain.json', 'docs', 'agents']) {
    const path = join(RUN, 'workspace-root', name);
    const ok = ['agents', 'docs'].includes(name)
      ? statSync(path, { throwIfNoEntry: false })?.isDirectory() && readdirSync(path).length > 0 : nonemptyFile(path);
    if (!ok) missing.push('workspace-root/' + name);
  }
  return missing;
}

export function reportAlreadyDone({ RUN }) {
  return existsSync(join(RUN, 'session', '.report-done'));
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

/** Count Task and Agent calls in the normalized trajectory for the report's subagents field. */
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

function pluginVersionFromIsolation(RUN) {
  try {
    const text = readFileSync(join(RUN, 'isolation.txt'), 'utf8');
    if (text.includes('Session-only plugins')) {
      return parseSessionPlugins(text).find(p => p.name === 'rosetta@inline' && p.loaded)?.version ?? '';
    }
    // Archived isolation evidence predates per-session plugin staging.
    if (!parsePluginList(text)?.some(p => p.name === 'rosetta@rosetta' && p.enabled)) return '';
    const installed = text.split('Installed plugins:')[1];
    return /^\s*(?:❯\s*)?rosetta@rosetta[ \t]*\r?\n\s*Version:\s*(\S+)/m.exec(installed)?.[1] ?? '';
  } catch {
    return '';
  }
}

/** `claude --version` of the PINNED agent binary the case profile uses (distinct from the
 *  helper's PATH `claude`, Issue 13/plan row 28). */
function agentClaudeVersion(envDir) {
  try {
    const bin = join(envDir, 'cli', 'node_modules', '.bin', 'claude');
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

// Fill the run report from the current trial and its T1/T2 usage snapshots.
export function runReportFinish(extCtx) {
  const {RUN, REPORT, state} = extCtx;
  const status = benchmarkStatus(extCtx);
  const t0Text = bs.stepBlock(bs.runSection(METHOD, RUNNER, TASK).section, 5, 'text').trim();
  const snapshot1 = normalizedUsage(state.usageT1);
  const snapshot2 = normalizedUsage(state.usageT2);
  const u1 = R.usageTotals(snapshot1 || {});
  const u2 = R.usageTotals(snapshot2 || {}); // no fallback to T1: T2 unknown stays empty
  const marks = state.marks || {};
  const count = (mark) => Object.values(marks).filter((g) => g.mark === mark).length;
  const entry = t0Text.startsWith('/') ? t0Text.split(/\s/)[0] : 'none; the prompt names its skills';

  // Interrupted runs use the last observed gap-free duration.
  const agentPureMsForTotal = state.agentPureMsT2 ?? state.agentPureMsLatest;
  const totalMin = typeof agentPureMsForTotal === 'number' ? Math.round((agentPureMsForTotal / 60000) * 10) / 10 : '';

  // The protocol reports effective T0 as the first completion minus its gap-free duration.
  // The timeline separately preserves the actual spawn timestamp.
  const t1Real = R.getField(REPORT, 't1') || '';
  let t0Field = '';
  if (t1Real && typeof state.agentPureMsT1 === 'number') {
    const t1Date = new Date(t1Real);
    if (!Number.isNaN(t1Date.getTime())) t0Field = isoNowMin(new Date(t1Date.getTime() - state.agentPureMsT1));
  }

  const fields = {
    method_version: pluginVersionFromIsolation(RUN),
    flow: METHODS[METHOD] || METHOD,
    entry_command: entry,
    runner_version: agentClaudeVersion(extCtx.ENV_DIR),
    operator: 'Curiocity (automated, no human)',
    status,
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
    // The T2 checkpoint records the last available statusline reading.
    context_end_pct: typeof state.contextEndPct === 'number' ? state.contextEndPct : '',
    subagents: countSubagentCalls(extCtx.trajectoryPath),
    ...questionFields(state),
    // Hidden-question fixes and operator-check retries have separate caps but share one report field.
    followups: (state.hiddenFixFollowups || 0) + (state.operatorFollowups || 0),
    retries: 0,
    hidden_asked: state.unattributedQna?.length && !state.marks ? '' : count('asked'),
    hidden_covered: state.unattributedQna?.length && !state.marks ? '' : count('covered'),
    hidden_missed: state.unattributedQna?.length && !state.marks ? '' : count('missed'),
    hidden_matches_answer: state.unattributedQna?.length && !state.marks ? '' : Object.values(marks)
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
    'Automated run (Curiocity S-CC-06): native Claude PTY with completion checkpoints. Usage at T1/T2 is the typed ' +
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
  updateFinalUsage(extCtx);
  R.addNote(REPORT, 'Curiocity 0.2.17 completion-checkpoint protocol.');
  const helperVer = extCtx.evidence.runnerVersions?.['claude-cli/claude-opus-5-5'] || helperClaudeVersion(baseEnv());
  if (helperVer) R.addNote(REPORT, `Helper \`claude --version\` (PATH): ${helperVer}.`);
  R.addNote(REPORT, `Controller + helper cost so far (claude-cli, claude-opus-5-5): $${Math.round(helperCost(extCtx) * 100) / 100}.`);
  if (state.operatorVerdict) R.addNote(REPORT, `Operator check verdict: ${state.operatorVerdict} (${state.operatorCheckRounds || 0} round(s)).`);
  mkdirSync(join(RUN, 'session'), { recursive: true });
  writeFileSync(join(RUN, 'session', '.report-done'), new Date().toISOString() + '\n');
}

export function updateFinalUsage({RUN, REPORT, sessionId: id, BENCH_DIR: workspace, workspacePath, CLAUDE_CONFIG_DIR}) {
  if (id && readFileSync(REPORT, 'utf8').includes(`- Final session usage: Session ${id}, through exit.`)) return;
  let message = 'Current session transcript unavailable.';
  if (id && nonemptyFile(join(RUN, 'session', id + '.jsonl'))) {
    const profile = join(CLAUDE_CONFIG_DIR, '.claude.json');
    let projectKey = workspace;
    if (workspacePath && workspacePath !== workspace && existsSync(profile)) {
      // macOS may expose the same workspace under /var and /private/var.
      try {
        const projects = JSON.parse(readFileSync(profile, 'utf8')).projects ?? {};
        if (!projects[workspace] && projects[workspacePath]) projectKey = workspacePath;
      } catch {
        // session-usage.py reports an incomplete or unavailable profile.
      }
    }
    const result = spawnSync('python3', [join(bs.SB, 'scripts', 'session-usage.py'),
      join(RUN, 'session', id + '.jsonl'), '--compare-profile', profile, '--workspace', projectKey], { encoding: 'utf8' });
    message = result.status === 0 ? result.stdout.trim() : 'Transcript or profile could not be read.';
  }
  R.replaceNote(REPORT, 'Final session usage', message);
}
