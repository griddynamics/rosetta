// Paths into the published Saleor benchmark folder, and the two method shell blocks
// (isolation step 3, artifact save step 10) that still run straight from methods/*.md.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

export const CASE_DIR = dirname(dirname(fileURLToPath(import.meta.url)));
export const REPO = resolve(CASE_DIR, '../../..');
export const SB = join(REPO, 'rosetta-benchmarks', 'saleor');
export const PLUGIN_COMMIT = '6215332c67c8dfe95ec24ddf16279c249e664dcf';
export const PLUGIN_DIR = join(CASE_DIR, '..', '.runtime', 'saleor-rosetta-6215332c');
export const BENCHMARKS_MD = join(SB, '..', 'BENCHMARKS.md');
export const AUTO = join(SB, 'checks', 'auto');
export const EXECUTE = join(SB, 'checks', 'execute', 'small-task-execute.md');

const RUNNER_LABEL = { 'claude-code': 'Claude Code', copilot: 'Copilot' };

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
