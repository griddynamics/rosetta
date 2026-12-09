#!/usr/bin/env node
// Prepare the judge workspace, build its prompts, and read the published score.
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, realpathSync, rmSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import * as bs from './bench-source.mjs';
import * as H from './claude-helper.mjs';
import { REPOS } from './shell.mjs';
import { getField } from './report.mjs';

export const BASELINE_METHOD = 'baseline'; // SCORE-DIFFS.md constraint 22 / score-diffs.py BASELINE_RUN

/** The Curiocity version the S-CC-06 case is built for (plan D7). */
const CURIOCITY_VERSION = '0.2.17';

export function nestedCuriocityCommand(env = process.env) {
  const cli = env.CURIOCITY_CLI || join(bs.REPO, 'src', 'curiocity', 'dist', 'cli.js');
  const manifest = join(dirname(dirname(realpathSync(cli))), 'package.json');
  if (JSON.parse(readFileSync(manifest, 'utf8')).version !== CURIOCITY_VERSION) {
    throw new Error(`Set CURIOCITY_CLI to the built Curiocity ${CURIOCITY_VERSION} CLI`);
  }
  return [process.execPath, cli, 'run', '--config', 'judge.json', '--source', 'cases', '--case', 'judge'];
}

function repoAtBaseline(dir, repo) {
  const r = spawnSync('git', ['-C', join(dir, repo), 'rev-parse', '--verify', '-q', 'HEAD'], { encoding: 'utf8' });
  if (r.status !== 0) return false;
  const base = spawnSync('git', ['-C', join(dir, repo), 'rev-parse', '--verify', '-q', 'baseline-v1'], { encoding: 'utf8' });
  if (base.status !== 0) return false;
  if (r.stdout.trim() !== base.stdout.trim()) return false;
  // A modified or untracked file would change the reference seen by the judge.
  const status = spawnSync('git', ['-C', join(dir, repo), 'status', '--porcelain'], { encoding: 'utf8' });
  if (status.status !== 0 || status.stdout.trim() !== '') return false;
  return true;
}

// The judge uses the uninitialized baseline archive. It needs no running services.
export function prepJudgeFolder(dir, task = 'small') {
  mkdirSync(dir, { recursive: true });
  const ready = REPOS.every(repo => repoAtBaseline(dir, repo));
  if (!ready) {
    if (readdirSync(dir).length) throw new Error('Judge staging requires a fresh directory or clean baseline repositories');
    execFileSync('unzip', ['-q', join(bs.REPO, 'test-library', 'saleor-not-initialized-repos.zip'), '-d', dir]);
    for (const repo of REPOS) {
      // The archive stores only .git; recreate the shipped worktree in the fresh staging area.
      execFileSync('git', ['-C', join(dir, repo), 'restore', '--source=baseline-v1', '--staged', '--worktree', '.']);
      if (!repoAtBaseline(dir, repo)) throw new Error(`Invalid baseline repository: ${repo}`);
    }
  }
  writeFileSync(join(dir, `task-${task}.md`), buildTaskMd(task));
  return { preppedRepos: !ready };
}

/** Let Claude update its own profile so concurrent folder-trust writes stay serialized. */
function ensureFolderTrusted(dir) {
  const cfgPath = join(homedir(), '.claude.json');
  const target = realpathSync(dir);
  const trusted = () => existsSync(cfgPath) && JSON.parse(readFileSync(cfgPath, 'utf8')).projects?.[target]?.hasTrustDialogAccepted === true;
  if (trusted()) return;
  const helper = fileURLToPath(new URL('./trust-folder.py', import.meta.url));
  const result = spawnSync('python3', [helper, 'claude', target, cfgPath], {
    env: H.helperEnv(process.env), encoding: 'utf8', timeout: 40_000,
  });
  if (result.status !== 0 || !trusted()) throw new Error(`Claude did not confirm folder trust for ${target}`);
}

/** §6 step 1's "copies the task's inputs from section 4 word for word" — Starter Prompt +
 *  "Done when" + hidden-question table verbatim, plus the extra-answers table with the
 *  "First asked in" column dropped (the existing hand-written
 *  `saleor/judge/inputs-small-copilot/task-small.md` is the template this follows). */
function buildTaskMd(task) {
  const text = readFileSync(bs.BENCHMARKS_MD, 'utf8');
  const title = bs.TASK_TITLE[task];
  const secStart = text.indexOf(`### ${title}`);
  if (secStart === -1) throw new Error(`BENCHMARKS.md: no "### ${title}" section`);
  const nextSec = text.indexOf('\n### ', secStart + 1);
  const section = text.slice(secStart, nextSec === -1 ? undefined : nextSec);
  const promptM = /```text\n([\s\S]*?)```/.exec(section);
  if (!promptM) throw new Error(`BENCHMARKS.md: no Starter Prompt block for ${title}`);
  const doneM = /\*\*Done when\*\*[^\n]*\n/.exec(section);
  const { hidden, extra } = bs.taskTables(task);
  const extraNoColumn = extra
    .split('\n')
    .map((l) => {
      const cells = l.split('|');
      return cells.length > 5 ? cells.slice(0, -2).join('|') + '|' : l; // drop "First asked in" + its trailing cell
    })
    .join('\n');
  const titleLine = section.split('\n')[0].replace(/^### /, '# ');
  return (
    `${titleLine} — judge inputs\n\n` +
    `Copied word for word from rosetta-benchmarks/BENCHMARKS.md, section 4 (${title.split(':')[0]}), ` +
    `generated by \`lib/judge.mjs\` (S8) at run time. Extra answers: every row of the current table; ` +
    `the "First asked in" column is left out.\n\n` +
    `**Starter Prompt:**\n\n\`\`\`text\n${promptM[1]}\`\`\`\n\n` +
    `${doneM ? section.slice(doneM.index, doneM.index + doneM[0].length - 1) : ''}\n\n` +
    `**Hidden questions** (evaluator only; never in the prompt, the AI must not know about them). ` +
    'The answer is the product decision: the programmer gives exactly this answer when the agent asks, ' +
    'and the judge checks the code against it.\n\n' +
    `${hidden}\n\n**${title}: extra answers**\n\n${extraNoColumn}\n`
  );
}

export function judgeJsonPath(dir, runId) {
  return join(dir, `judge-small-storage-conditions-claude-code-${runId}-${isoDate()}.json`);
}

const SCORE_FIELDS = ['judge_total', 'judge_bonus', 'judge_blockers', 'judge_majors', 'judge_minors', 'judge_strengths', 'judge_merge_ready_advice'];

function validFields(fields) {
  return fields && Object.keys(fields).length === SCORE_FIELDS.length && SCORE_FIELDS.every(name => {
    const value = fields[name];
    if (name === 'judge_merge_ready_advice') return ['none', 'yes', 'no'].includes(value);
    return (typeof value === 'string' || typeof value === 'number') && String(value).trim() !== '' && Number.isFinite(Number(value));
  });
}

export function readSavedScore(run, sessionId) {
  const path = join(run, 'session', '.judge-scored');
  if (!existsSync(path)) return null;
  const text = readFileSync(path, 'utf8').trim();
  if (!text.startsWith('{')) return null; // earlier marker contained only a timestamp
  const saved = JSON.parse(text);
  if (!sessionId || saved.sessionId !== sessionId || !validFields(saved.fields)) {
    throw new Error('Saved score is invalid or belongs to a different benchmark trial');
  }
  return saved.fields;
}

// Earlier score and publication markers were unscoped timestamps. Reuse an archived
// row only when the accompanying session evidence identifies the completed trial.
export function legacyScore(run, sessionId) {
  const session = join(run, 'session');
  if (!['.judge-done', '.judge-scored'].some(name => existsSync(join(session, name)))) return null;
  const id = join(run, 'agent-session-id');
  const statePath = join(session, 'controller-state.json');
  if (!existsSync(id) || !existsSync(statePath)) return null;
  const state = JSON.parse(readFileSync(statePath, 'utf8'));
  if (!sessionId || readFileSync(id, 'utf8').trim() !== sessionId || state.sessionId !== sessionId || state.endStatus !== 'done') return null;
  const fields = Object.fromEntries(SCORE_FIELDS.map(name => [name, getField(join(run, 'report.md'), name)]));
  return validFields(fields) ? fields : null;
}

function isoDate(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// I1: BENCHMARKS.md section 5 "Known deficiency: dashboard type check" -- the assistant
// "adds to the 'Already checked' line of each run that fails" this exact sentence, verbatim.
const CHECK_TYPES_KNOWN_DEFICIENCY_NOTE =
  'dashboard check-types: fails; known benchmark deficiency, counted as +1 follow-up; ignore these type errors';

/** I1: true when this run's report.md records the after-run check (checks/auto/after-run.md
 *  step 5, which writes "passes"/"fails" into section 8 Notes per BENCHMARKS.md section 5)
 *  as a fail. Scoped to the "## 8. Notes" section so an unrelated "fails" elsewhere in the
 *  report (e.g. a test-suite note) is never mistaken for the dashboard type-check result. */
function checkTypesFailed(report) {
  const notesIdx = report.indexOf('## 8. Notes');
  const section = notesIdx === -1 ? report : report.slice(notesIdx);
  return /check-types[\s\S]{0,60}\bfail/i.test(section);
}

/** I1: ensures CHECK_TYPES_KNOWN_DEFICIENCY_NOTE is present under the "Already checked"
 *  heading, inserting it right after that heading when the helper's own text does not
 *  already include it (never duplicated when it does). */
function withKnownDeficiencyNote(directives) {
  if (directives.includes(CHECK_TYPES_KNOWN_DEFICIENCY_NOTE)) return directives;
  const headingRe = /(Already checked \(do not re-check\)[^\n]*\n)/i;
  if (headingRe.test(directives)) {
    return directives.replace(headingRe, `$1- ${CHECK_TYPES_KNOWN_DEFICIENCY_NOTE}\n`);
  }
  return `- ${CHECK_TYPES_KNOWN_DEFICIENCY_NOTE}\n\n${directives}`;
}

/** §6 step 2's "Already checked" + "Agent was directed with" lists for one run, built by a
 *  helper `claude -p` (Opus) that reads the run's own `report.md` and applies the exact
 *  rules of §6 step 2 (quoted into the helper prompt below, unchanged from BENCHMARKS.md).
 *  Returns the two markdown lists as free text (the judge's first message wants prose, not
 *  a schema). I6: unlike before, this now THROWS on a missing report.md or a helper
 *  failure -- a placeholder text must never be sent to the judge as if it were real
 *  "Already checked"/"Agent was directed with" data. The caller (evaluators/run-diff-judge.mjs's
 *  top-level try/catch) records the failure in section 8 and skips starting the judge
 *  entirely, instead of silently rating a run with fabricated directives. */
function runDirectives(reportPath, env) {
  const STEP2_RULES = `Before the first message, read this run's report.md fully, then produce two lists:

1. "Already checked (do not re-check)": every test suite, linter and check that this report records as run, with its result, each as "<what> was run: <result>". Use only what the report's timeline and notes actually record.
2. "Agent was directed with": a numbered list of every question the agent asked and every answer/follow-up the operator or controller gave it, as very short answers, content only. No IDs, no hidden/extra labels, no follow-up marks, no timestamps, no other meta information; approvals with no content are left out. If there were no answers, write "none". If the report records no such data, write "not recorded".

Output ONLY the two lists, each under its own heading exactly as named above, nothing else (no preamble, no closing remarks).`;
  if (!existsSync(reportPath)) throw new Error(`report.md not found at ${reportPath}; cannot build "Already checked"/"Agent was directed with"`);
  const report = readFileSync(reportPath, 'utf8');
  let directives;
  try {
    const { result } = H.session(`${STEP2_RULES}\n\n---\nreport.md:\n\n${report}`, [], [], env, { effort: 'high', timeoutMs: 20 * 60_000 });
    directives = result.trim();
  } catch (err) {
    throw new Error(`§6 step 2 helper failed building "Already checked"/"Agent was directed with" from ${reportPath}: ${err && err.message ? err.message : err}`);
  }
  // I1: deterministic, not left to the helper's own phrasing -- BENCHMARKS.md section 5
  // requires this exact sentence whenever the after-run check recorded check-types as a fail.
  if (checkTypesFailed(report)) directives = withKnownDeficiencyNote(directives);
  return directives;
}

/** §6 step 2's first message, for the ONE rated run (D16: the baseline's diffs are the
 *  DELTA reference only — never rated, never listed in the judge JSON). Built from the
 *  structure of `judge/inputs-small-copilot/first-message-small-copilot.md`. */
export function buildFirstMessage({ task, runner, method, runDir, baselineDir, baseReposDir, taskMdPath, jsonPath, totalsScriptPath, scoreDiffsPath, env }) {
  const directives = runDirectives(join(runDir, 'report.md'), env);
  const baselineDirectives = runDirectives(join(baselineDir, 'report.md'), env);
  return (
    `Judge the diffs of the ${task} task on ${runner}, method ${method}. FOLLOW ${scoreDiffsPath} EXACTLY (read it first, completely).\n\n` +
    'After the first rating and totals, report that this stage is complete and end your turn. The self-challenge will follow. After the self-challenge and updated totals, report that this stage is complete and end your turn again. Only when you receive the separate operator message "Approved, continue." launch a fresh background Agent with "validator" in its description to review the approved ratings. After its completion notification, record the objections array and rerun the totals script, including when there are no objections.\n\n' +
    'After finishing each of the three stages (initial rating, self-challenge, validator review), put [JUDGE_STAGE_COMPLETE] on the last line of your final message and end your turn. Use this marker only after saving the required JSON updates and running the totals script.\n\n' +
    'Inputs (the base repositories and task sheet are in your working directory):\n' +
    `- Judge prompt: ${scoreDiffsPath}\n` +
    `- Run to RATE: ${runDir}/ (diffs saleor.diff, saleor-dashboard.diff, react-storefront.diff).\n` +
    `- DELTA reference ONLY, do NOT rate it and do NOT put it in the JSON (constraint 22): ${baselineDir}/ (method folder "${BASELINE_METHOD}").\n` +
    `- Base repos (before the change, at baseline-v1): ${baseReposDir}/saleor, ${baseReposDir}/saleor-dashboard, ${baseReposDir}/react-storefront\n` +
    `- Task prompt, "Done when", hidden questions with answers, extra answers: ${taskMdPath}\n` +
    `- Write the JSON to: ${jsonPath}\n` +
    `- Totals script: ${totalsScriptPath}. On every round pass the score path as its positional argument and \`--report\` with the actual report path ${join(runDir, 'report.md')}.\n\n` +
    `The JSON's "runs" object must have exactly one key, "${method}" (the rated run). Do not add a "${BASELINE_METHOD}" key: it has no values and the totals script rejects a baseline entry with values (constraint 22's own rule, verified: "the \`baseline\` run gets no DELTA").\n\n` +
    `## ${method}\n\n${directives}\n\n## ${BASELINE_METHOD} (DELTA reference only, not rated)\n\n${baselineDirectives}\n`
  );
}

/** Prepare the step-0.3 evidence folder. The automated verifier keeps the manual
 *  verification task but returns schema-constrained JSON; checklist IDs and grouping
 *  prevent formatting changes from changing the metric's denominator. */
export function prepVerificationFolder(dir, runId, runDir) {
  const target = join(dir, runId);
  mkdirSync(target, { recursive: true });
  for (const f of ['saleor.diff', 'saleor-dashboard.diff', 'react-storefront.diff', 'agent-report.md']) {
    const src = join(runDir, f);
    if (existsSync(src)) copyFileSync(src, join(target, f));
    // A file the run did not produce must not stay behind from an earlier run (2026-11-25: the
    // verification subagent read the previous run's agent-report.md).
    else rmSync(join(target, f), { force: true });
  }
  return target;
}

export function verificationChecklist(task) {
  const text = readFileSync(bs.BENCHMARKS_MD, 'utf8');
  const m = /\*\*Done when\*\* \(evaluator only\): ([^\n]+)/.exec(text.slice(text.indexOf(`### ${bs.TASK_TITLE[task]}`)));
  if (!m) throw new Error(`BENCHMARKS.md: no "Done when" line for ${task}`);
  return m[1]
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s, i) => ({ id: `C${i + 1}`, item: s }));
}

/** The run's Q&A from the timeline (section 2) of its own `report.md`: every "question"/
 *  "answer"/"follow-up" row, verbatim — "every answer the programmer gave counts as a
 *  decision to check" (step 0.3 prompt). Best-effort text extraction, never throws. */
function runQna(reportPath) {
  if (!existsSync(reportPath)) return '(report.md not found)';
  const lines = readFileSync(reportPath, 'utf8').split('\n');
  const rows = lines.filter((l) => /^\|\s*\d+\s*\|/.test(l) && /question|answer|follow-up|hidden-check/i.test(l));
  return rows.length ? rows.join('\n') : '(no Q&A rows found in the timeline)';
}

export function step03Prompt(dir, runId, runDir, task) {
  return (
    'You are verifying a coding-agent run. Do not change any code.\n' +
    `Inputs: ${dir}/${runId}/ (diff files + agent-report.md), the task prompt, the checklist below, and the Q&A from the run protocol (every answer the programmer gave counts as a decision to check).\n` +
    'Spawn one subagent. The subagent must, for each checklist item and for each decision/promise the agent made in agent-report.md:\n' +
    '- find the exact place in the diff that implements it (file + hunk), or\n' +
    '- mark it NOT IMPLEMENTED if there is only a mention, a TODO, or nothing.\n' +
    'Return the schema-constrained JSON object with separate checklist, decisions and promises arrays. Each row has id, item, status, evidence and explanation.\n' +
    'Use only implemented / partially / not implemented / not applicable as status; put qualifications in explanation. Evidence is file:line or none.\n' +
    'Copy each checklist ID and item text exactly once. Give decisions and promises unique IDs within their own groups. Only checklist rows count toward verified_in_code; partial items count as checked but not implemented, and not applicable items are excluded.\n' +
    `Checklist:\n${verificationChecklist(task).map((r) => `${r.id}. ${r.item}`).join('\n')}\n\nQ&A from the run protocol (${runDir}/report.md, section 2):\n${runQna(join(runDir, 'report.md'))}\n`
  );
}

/** §6 step 10: run `score-diffs.py` on the judge's JSON and parse the printed data-block
 *  fields for the rated run (lib/finish-report.mjs's own `runReportFinish` field style). */
export function parseTotalsOutput(stdout, reportPath) {
  const marker = `${reportPath}\n`;
  const idx = stdout.indexOf(marker);
  if (idx === -1) throw new Error(`score-diffs.py output did not mention ${reportPath}`);
  const block = stdout.slice(idx + marker.length, stdout.indexOf('\n\n', idx) === -1 ? undefined : stdout.indexOf('\n\n', idx));
  const fields = {};
  for (const line of block.split('\n')) {
    const m = /^(judge_\w+):\s*(.*)$/.exec(line.trim());
    if (m) fields[m[1]] = m[2];
  }
  if (!Object.keys(fields).length) throw new Error('score-diffs.py output had no judge_* fields for this run');
  return fields;
}

// Curiocity runs the judge setup in its own newly created workspace.
if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file:').href) {
  if (!process.env.CURIOCITY_CTRL_DIR || !process.env.CURIOCITY_WORKSPACE) throw new Error('Missing judge trial context');
  if (!REPOS.every(repo => repoAtBaseline(process.cwd(), repo))) throw new Error('Judge fixture requires three clean baseline-v1 repositories');
  mkdirSync(join(process.cwd(), '.claude'), { recursive: true });
  copyFileSync(fileURLToPath(new URL('../judge/settings.local.json', import.meta.url)), join(process.cwd(), '.claude', 'settings.local.json'));
  ensureFolderTrusted(process.cwd());
}
