// Shared reader for the method file and BENCHMARKS.md. Faithful Node port of the regex-based
// helpers in rosetta-benchmarks/saleor/scripts/bench-run.py (run_section, step_block,
// md_table_after, task_tables, hidden_rows). Used by both build-case.mjs (to generate
// prompt.md/qna.md at case-authoring time) and controller.mjs (to read the same tables at
// run time, so both paths are driven by the one source of truth: the method file and
// BENCHMARKS.md). No dependencies (D6).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
// rosetta-benchmarks/saleor/curiocity/lib -> rosetta-benchmarks/saleor
export const SB = join(__dirname, '..', '..');
export const REPO = join(SB, '..', '..'); // the rosetta checkout
export const BENCHMARKS_MD = join(SB, '..', 'BENCHMARKS.md');
export const AUTO = join(SB, 'checks', 'auto');
export const EXECUTE = join(SB, 'checks', 'execute', 'small-task-execute.md');
export const TEMPLATES = join(SB, 'templates');

export const RUNNER_LABEL = { 'claude-code': 'Claude Code', copilot: 'Copilot' };
export const TASK_TITLE = { small: 'Task 1 (small)', large: 'Task 2 (large)' };

/** methods/<method>.md -> the "## N. Run <id>: <task> task: ..., <runner label>" section body. */
export function runSection(method, runner, task) {
  const text = readFileSync(join(SB, 'methods', `${method}.md`), 'utf8');
  const label = RUNNER_LABEL[runner];
  const re = new RegExp(`^## \\d+\\. Run (\\S+): ${task} task: [^\\n]*, ${label}\\n([\\s\\S]*?)(?=\\n## |$(?![\\s\\S]))`, 'm');
  const m = re.exec(text);
  if (!m) throw new Error(`no '${task} task, ${label}' run in methods/${method}.md`);
  return { runId: m[1], section: m[2] };
}

/** `**Step N. ...` followed by a fenced ```<lang> block, inside `section`. */
export function stepBlock(section, n, lang) {
  const re = new RegExp('\\*\\*Step ' + n + '\\.[\\s\\S]*?```' + lang + '\\n([\\s\\S]*?)```', 'm');
  const m = re.exec(section);
  if (!m) throw new Error(`step ${n}: no \`\`\`${lang} block in the method file`);
  return m[1];
}

/** The first Markdown table (contiguous `|` lines) after the line containing `marker`. */
export function mdTableAfter(text, marker) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(marker));
  if (start === -1) throw new Error(`marker not found: ${marker}`);
  const rows = [];
  let inside = false;
  for (const l of lines.slice(start + 1)) {
    if (l.startsWith('|')) {
      inside = true;
      rows.push(l);
    } else if (inside) {
      break;
    }
  }
  return rows.join('\n');
}

/** BENCHMARKS.md section 4: the shared rules + this task's hidden-question and extra-answers tables. */
export function taskTables(task) {
  const text = readFileSync(BENCHMARKS_MD, 'utf8');
  const title = TASK_TITLE[task];
  const rulesStart = text.indexOf('### Questions that are not in the tables');
  const rulesEnd = text.indexOf('**Task 1 (small): extra answers**');
  if (rulesStart === -1 || rulesEnd === -1) throw new Error('BENCHMARKS.md markers not found (rules)');
  const rules = text.slice(rulesStart, rulesEnd).trim();
  const hidden = mdTableAfter(text, `### ${title}`);
  const extra = mdTableAfter(text, `**${title}: extra answers**`);
  return { rules, hidden, extra };
}

/** Hidden-question table -> { rowNumber: { question, answer } }. */
export function hiddenRows(hiddenTable) {
  const rows = {};
  const lines = hiddenTable.split('\n').slice(2); // drop header + separator
  for (const l of lines) {
    const cells = l
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => c.trim());
    rows[Number(cells[0])] = { question: cells[1], answer: cells[2] };
  }
  return rows;
}
