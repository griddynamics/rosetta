// Report-editing helpers: a faithful Node port of bench-run.py's report-editing functions
// (`Run.row`/`flush_rows`, `set_fields`, `get_field`, `write_hidden_table`, `write_usage`,
// `add_note`, `usage_totals`). Shared by `controller.mjs` (timeline rows as they happen,
// §6/plan row 24) and the `save`/`report` evaluators (the rest of bench-run.py's
// `finish_report`, plan row 26). NOTE (S6b): these report-writing rules now exist twice —
// here, and in bench-run.py (rosetta-light, rosetta-skills still use it) — until bench-run.py
// retires (BENCHMARKS.md section 5 note; `checks/*.md` stay shared either way).
//
// No dependencies (D6).
import { readFileSync, writeFileSync } from 'node:fs';

function esc(x) {
  return String(x).replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

function hhmm(d = new Date()) {
  return d.toTimeString().slice(0, 5);
}

/** Port of bench-run.py's `Run.row` + `flush_rows`: append one timeline row, then
 *  renumber the whole table (the operator check adds its own rows out of band). `at`
 *  (S6 fix round item 2): an explicit Date/epoch-ms for the row's time, for a row written
 *  well after the moment it describes (the T0 row, built from `elapsedMs` on the
 *  controller's first call) — defaults to now. */
export function addRow(reportPath, { kind, what, text = '', tag = '', at }) {
  const code = text ? (text.includes('`') ? `\`\` ${esc(text)} \`\`` : `\`${esc(text)}\``) : '';
  const row = `| 0 | ${hhmm(at !== undefined ? new Date(at) : undefined)} | ${kind} | ${esc(what)} | ${code} | ${esc(tag)} |`;
  flushRows(reportPath, [row]);
}

export function flushRows(reportPath, pending) {
  const lines = readFileSync(reportPath, 'utf8').split('\n');
  const h = lines.findIndex((l) => l.startsWith('| # | Time | Type |'));
  if (h === -1) throw new Error(`${reportPath}: no timeline table header`);
  let end = h + 2;
  while (end < lines.length && lines[end].startsWith('|')) end++;
  const body = lines
    .slice(h + 2, end)
    .filter((l) => !/^\| (1 \| `<HH:MM>`|2 \| \| \|)/.test(l))
    .concat(pending)
    .map((l, i) => l.replace(/^\| [^|]* \|/, `| ${i + 1} |`));
  lines.splice(h + 2, end - (h + 2), ...body);
  writeFileSync(reportPath, lines.join('\n') + '\n');
}

/** Port of `set_fields`: rewrite `key: value` lines in the YAML-ish data block (before the
 *  first `\n---\n`). */
export function setFields(reportPath, fields) {
  const text = readFileSync(reportPath, 'utf8');
  const sepIdx = text.indexOf('\n---\n');
  if (sepIdx === -1) throw new Error(`${reportPath}: no data-block separator`);
  let head = text.slice(0, sepIdx);
  const rest = text.slice(sepIdx);
  for (const [k, v] of Object.entries(fields)) {
    const re = new RegExp(`^${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:.*$`, 'm');
    head = head.replace(re, `${k}: ${v}`);
  }
  writeFileSync(reportPath, head + rest);
}

/** Port of `get_field`. */
export function getField(reportPath, key) {
  const text = readFileSync(reportPath, 'utf8');
  const re = new RegExp(`^${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:\\s*([^#\\n]*)`, 'm');
  const m = re.exec(text);
  return m ? m[1].trim() : '';
}

/** Port of `write_hidden_table`: fill the section-3 hidden-question table's Mark/Matches/
 *  Evidence columns from the grader's marks (`{row: {mark, matches, evidence}}`). */
export function writeHiddenTable(reportPath, marks) {
  const lines = readFileSync(reportPath, 'utf8').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = /^\| (\d+) \| ([^|]+) \| *\| *\| *\|$/.exec(lines[i]);
    if (m && marks[Number(m[1])] && lines.slice(Math.max(0, i - 15), i).join('\n').includes('## 3.')) {
      const g = marks[Number(m[1])];
      const ev = esc(g.evidence);
      lines[i] = `| ${m[1]} | ${m[2].trim()} | ${g.mark} | ${g.matches} | ${ev} |`;
    }
  }
  writeFileSync(reportPath, lines.join('\n') + '\n');
}

/** Port of `usage_totals`: sum the `modelUsage` map of one `/usage`-equivalent snapshot. */
export function usageTotals(usage) {
  const mu = usage.modelUsage || {};
  const sum = (k) => Object.values(mu).reduce((a, m) => a + Number(m[k] || 0), 0);
  return {
    input: sum('inputTokens'),
    output: sum('outputTokens'),
    cache_read: sum('cacheReadInputTokens'),
    cache_write: sum('cacheCreationInputTokens'),
    cost: Math.round((Number(usage.total_cost_usd) || 0) * 100) / 100,
  };
}

/** Port of `write_usage`: the per-model usage table + the T1/T2 Appendix A blocks. */
export function writeUsage(reportPath, usageT1, usageT2, mainModel) {
  let text = readFileSync(reportPath, 'utf8');
  const rows = [];
  for (const [model, u] of Object.entries(usageT2.modelUsage || {})) {
    const role = model === mainModel ? 'main' : 'subagent / runner-internal';
    rows.push(
      `| ${model} | ${role} | ${u.inputTokens || 0} | ${u.outputTokens || 0} | ` +
        `${u.cacheReadInputTokens || 0} | ${u.cacheCreationInputTokens || 0} | ${Math.round((u.costUSD || 0) * 100) / 100} |`,
    );
  }
  text = text.replace(
    '| --- | --- | ---: | ---: | ---: | ---: | ---: |\n| | | | | | | |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: |\n' + rows.join('\n'),
  );
  const pick = (u) =>
    JSON.stringify(
      {
        total_cost_usd: u.total_cost_usd,
        modelUsage: u.modelUsage,
        num_turns: u.num_turns,
        session_id: u.session_id,
      },
      null,
      1,
    );
  text = text.replace(
    '## T1\n<paste>',
    `## T1 (curiocity S-CC-06: typed \`/usage\` screen at T1, cumulative for the session)\n${pick(usageT1)}`,
  );
  text = text.replace(
    '## T2\n<paste>',
    `## T2 (curiocity S-CC-06: typed \`/usage\` screen at T2, cumulative for the session)\n${pick(usageT2)}`,
  );
  writeFileSync(reportPath, text);
}

/** Port of `add_note`: append one bullet under "## 8. Notes". */
export function addNote(reportPath, line) {
  const text = readFileSync(reportPath, 'utf8');
  let out;
  if (text.includes('## 8. Notes\n\n- ')) {
    out = text.replace('## 8. Notes\n\n', `## 8. Notes\n\n- ${line}\n`);
  } else {
    out = text.replace('## 8. Notes\n', `## 8. Notes\n\n- ${line}`);
  }
  writeFileSync(reportPath, out);
}
