// Task data for the S-CC-06 case: prompts, hidden questions, extra answers, Done-when checklist.
// Read from storage-conditions-task.json and validated by field. No Markdown parsing.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CASE_DIR } from './bench-source.mjs';

export const TASK_FILE = join(CASE_DIR, 'storage-conditions-task.json');
const TASK_VERSION = 1;

const isText = value => typeof value === 'string' && value.trim() !== '';
const isLines = value => Array.isArray(value) && value.length > 0 && value.every(line => typeof line === 'string');
const isId = value => Number.isInteger(value) && value > 0;

function checkRows(problems, name, rows, keys) {
  if (!Array.isArray(rows) || !rows.length) {
    problems.push(`${name}: expected a non-empty array`);
    return;
  }
  const seen = new Set();
  rows.forEach((row, index) => {
    const at = `${name}[${index}]`;
    if (!isId(row?.id)) problems.push(`${at}.id: expected a positive integer`);
    else if (seen.has(row.id)) problems.push(`${at}.id: duplicate ${row.id}`);
    else seen.add(row.id);
    for (const key of keys) {
      const value = row?.[key];
      if (!isText(value)) problems.push(`${at}.${key}: expected non-empty text`);
      // A pipe or a line break would corrupt the rendered Markdown table.
      else if (/[|\n]/.test(value)) problems.push(`${at}.${key}: must not contain "|" or a line break`);
    }
  });
}

/** Throws one Error that lists every problem found, each with its field path. */
export function validateTask(task) {
  const problems = [];
  if (task?.version !== TASK_VERSION) problems.push(`version: expected ${TASK_VERSION}`);
  for (const key of ['id', 'runId', 'title']) if (!isText(task?.[key])) problems.push(`${key}: expected non-empty text`);
  for (const key of ['starterPrompt', 'agentPrompt', 'postImplementationPrompt', 'qnaRules']) {
    if (!isLines(task?.[key]) || !isText(task[key].join('\n'))) problems.push(`${key}: expected a non-empty array of lines`);
  }
  if (isLines(task?.agentPrompt) && isLines(task?.starterPrompt) && !task.agentPrompt.join('\n').includes(task.starterPrompt.join('\n'))) {
    problems.push('agentPrompt: must contain starterPrompt unchanged');
  }

  if (!Array.isArray(task?.doneWhen) || !task.doneWhen.length) problems.push('doneWhen: expected a non-empty array');
  else {
    const seen = new Set();
    task.doneWhen.forEach((entry, index) => {
      if (!/^C[1-9]\d*$/.test(entry?.id ?? '')) problems.push(`doneWhen[${index}].id: expected C<number>`);
      else if (seen.has(entry.id)) problems.push(`doneWhen[${index}].id: duplicate ${entry.id}`);
      else seen.add(entry.id);
      if (!isText(entry?.item)) problems.push(`doneWhen[${index}].item: expected non-empty text`);
    });
  }

  checkRows(problems, 'hiddenQuestions', task?.hiddenQuestions, ['question', 'answer']);
  checkRows(problems, 'extraAnswers', task?.extraAnswers, ['question', 'answer', 'firstAskedIn']);

  const check = task?.hiddenCheck;
  if (!isText(check?.intro)) problems.push('hiddenCheck.intro: expected non-empty text');
  if (!Array.isArray(check?.items) || !check.items.length) problems.push('hiddenCheck.items: expected a non-empty array');
  else {
    const known = new Set(Array.isArray(task?.hiddenQuestions) ? task.hiddenQuestions.map(row => row?.id) : []);
    const covered = new Set();
    check.items.forEach((item, index) => {
      if (!known.has(item?.hiddenId)) problems.push(`hiddenCheck.items[${index}].hiddenId: no hidden question ${item?.hiddenId}`);
      else if (covered.has(item.hiddenId)) problems.push(`hiddenCheck.items[${index}].hiddenId: duplicate ${item.hiddenId}`);
      else covered.add(item.hiddenId);
      if (!isText(item?.text) || /\n/.test(item.text)) problems.push(`hiddenCheck.items[${index}].text: expected one line of text`);
    });
    for (const id of known) if (!covered.has(id)) problems.push(`hiddenCheck.items: hidden question ${id} has no check item`);
  }

  if (problems.length) throw new Error(`storage-conditions-task.json is invalid:\n- ${problems.join('\n- ')}`);
  return task;
}

export function loadTask(path = TASK_FILE) {
  let task;
  try {
    task = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new Error(`cannot read ${path}: ${error.message}`);
  }
  return validateTask(task);
}

let cached;
/** The task this case runs. Loaded and validated once per process. */
export function currentTask() {
  return (cached ??= loadTask());
}

/** The same task, after checking that the caller asks for the one this file describes. */
export function taskById(id) {
  const task = currentTask();
  if (task.id !== id) throw new Error(`no task data for "${id}"; ${TASK_FILE} describes "${task.id}"`);
  return task;
}

export const joinLines = lines => lines.join('\n');

function table(columns, rows) {
  return [
    `| ${columns.map(([title]) => title).join(' | ')} |`,
    `| ${columns.map(([, align]) => align).join(' | ')} |`,
    ...rows.map(row => `| ${columns.map(([, , key]) => row[key]).join(' | ')} |`),
  ].join('\n');
}

const HIDDEN_COLUMNS = [['#', '---:', 'id'], ['Question', '---', 'question'], ['Answer', '---', 'answer']];
const EXTRA_COLUMNS = [...HIDDEN_COLUMNS, ['First asked in', '---', 'firstAskedIn']];

export const hiddenTable = task => table(HIDDEN_COLUMNS, task.hiddenQuestions);

/** The judge input omits the "First asked in" column. */
export const extraTable = (task, { firstAskedIn = true } = {}) =>
  table(firstAskedIn ? EXTRA_COLUMNS : HIDDEN_COLUMNS, task.extraAnswers);

/** Reference identifiers the Q&A policy may use: `hidden:<id>` and `extra:<id>`. */
export function questionRows(task) {
  const byId = rows => Object.fromEntries(rows.map(({ id, question, answer }) => [id, { question, answer }]));
  return { hidden: byId(task.hiddenQuestions), extra: byId(task.extraAnswers) };
}

/** The follow-up that asks about hidden questions the agent has not raised yet; null when none remain. */
export function hiddenCheckText(task, askedIds = []) {
  const remaining = task.hiddenCheck.items.filter(item => !askedIds.includes(item.hiddenId));
  if (!remaining.length) return null;
  return [task.hiddenCheck.intro, ...remaining.map(item => `${item.hiddenId}. ${item.text}`)].join('\n');
}
