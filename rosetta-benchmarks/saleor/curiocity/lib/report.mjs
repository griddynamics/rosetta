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
    head = head.replace(re, () => `${k}: ${v}`);
  }
  writeFileSync(reportPath, head + rest);
}

/** Port of `get_field`. */
export function getField(reportPath, key) {
  const text = readFileSync(reportPath, 'utf8');
  const re = new RegExp(`^${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:[ \\t]*([^#\\r\\n]*)`, 'm');
  const m = re.exec(text.split('\n---\n', 1)[0]);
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
  const models = Object.values(mu);
  const sum = (k) => models.length && models.every((m) => Number.isFinite(m[k]))
    ? models.reduce((total, m) => total + m[k], 0) : '';
  return {
    input: sum('inputTokens'),
    output: sum('outputTokens'),
    cache_read: sum('cacheReadInputTokens'),
    cache_write: sum('cacheCreationInputTokens'),
    cost: Number.isFinite(usage.total_cost_usd) ? Math.round(usage.total_cost_usd * 100) / 100 : '',
  };
}

/** Port of `write_usage`: the per-model usage table + the T1/T2 Appendix A blocks. */
export function writeUsage(reportPath, usageT1, usageT2, mainModel) {
  let text = readFileSync(reportPath, 'utf8');
  const rows = [];
  // Either snapshot may be missing (not taken, or its screen unparseable): that side is left
  // out, never replaced by the other one.
  for (const [model, u] of Object.entries((usageT2 && usageT2.modelUsage) || {})) {
    const role = model === mainModel ? 'main' : 'subagent / runner-internal';
    rows.push(
      `| ${model} | ${role} | ${u.inputTokens ?? ''} | ${u.outputTokens ?? ''} | ` +
        `${u.cacheReadInputTokens ?? ''} | ${u.cacheCreationInputTokens ?? ''} | ${Number.isFinite(u.costUSD) ? Math.round(u.costUSD * 100) / 100 : ''} |`,
    );
  }
  text = text.replace(
    '| --- | --- | ---: | ---: | ---: | ---: | ---: |\n| | | | | | | |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: |\n' + rows.join('\n'),
  );
  const pick = (u) =>
    !u || (!Number.isFinite(u.total_cost_usd) && !Object.keys(u.modelUsage || {}).length)
      ? '(not measured: no parseable /usage per-model row)'
      : JSON.stringify(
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

/** L1 + L4 (restored operator duties): paste the isolation-check output into report
 *  section 1, tick the pre-flight boxes that are deterministically true, and fill the
 *  Result/Cause/in-session lines -- all WITHOUT running `claude` (the automated run has no
 *  interactive session to query before T0). Checks this function cannot verify (the method
 *  being active, and BENCHMARKS.md section 4 "open", which describes a human operator's own
 *  editor state) are left unticked with an explicit reason, per the rule "list any check you
 *  cannot do and why" -- never silently ticked, never silently dropped.
 *
 *  `opts`:
 *  - isolationText: the full pasted isolation.txt content
 *  - pass: boolean -- isolationProblems() returned no problems
 *  - problems: string[] -- the exact isolationProblems() output (cause, if FAIL)
 *  - healthOk: boolean -- `bench.sh health` returned 0 before this check ran
 *  - modelEffortOk: boolean -- settings.json's `model`/`effortLevel` are both set and not "auto"
 *  - fullAccessOk: boolean -- the agent's launch profile (curiocity.json) includes
 *    `--dangerously-skip-permissions`
 *  - sandboxOff: boolean | null -- settings.json's `sandbox.enabled === false` (null when the
 *    field itself could not be read) */
export function fillPreflight(reportPath, opts) {
  const { isolationText, pass, problems = [], healthOk, modelEffortOk, fullAccessOk, sandboxOff } = opts;
  let text = readFileSync(reportPath, 'utf8');

  const tick = (line, ok, reason) => {
    const checked = line.replace('- [ ] ', ok ? '- [x] ' : '- [ ] ');
    return ok || !reason ? checked : `${checked} \u2014 NOT independently verified by automation: ${reason}`;
  };

  const notQueriedBeforeT0 = 'requires asking the agent in-session and reading its reply; this automated run sends no message before T0, so there is nothing to query yet';
  const editorStateNA = 'describes a human operator own editor state; this automated run has no operator or editor -- the controller reads section 4 programmatically instead (lib/bench-source.mjs taskTables())';
  const modelEffortReason = 'the method config dir settings.json model/effortLevel were missing or literally "auto"';

  const checklist = [
    ['- [ ] `bench.sh reset <TAG>` \u2192 `start` \u2192 `health`: all three OK', healthOk, 'health check did not return OK before this step'],
    ['- [ ] New agent session (no earlier chat or memory for this workspace)', true, null],
    ['- [ ] Isolation check passed: only the method under test (output below)', pass, 'isolationProblems() reported: ' + problems.join('; ')],
    ["- [ ] All 3 repos on the method's tag and clean (`git status --porcelain` empty), after `start`", pass, 'covered by the isolation check above, which failed'],
    ['- [ ] Model and effort checked in the runner (not "auto")', modelEffortOk, modelEffortReason],
    [
      '- [ ] Full-access mode on (Claude Code `--dangerously-skip-permissions` / Copilot CLI `--allow-all`). Baseline: plan mode on (Claude Code: full access picked at plan approval; Copilot CLI: `--plan` with `--allow-all`; methods/baseline.md)',
      fullAccessOk,
      'curiocity.json claude-code profile args do not include --dangerously-skip-permissions',
    ],
    ['- [ ] Method is active (its command is listed / it shows its workflow)', false, notQueriedBeforeT0],
    ['- [ ] BENCHMARKS.md section 4 open: hidden questions + extra answers', false, editorStateNA],
  ];
  for (const [line, ok, reason] of checklist) {
    if (!text.includes(line)) continue; // template wording drifted; do not guess a replacement
    text = text.replace(line, tick(line, ok, reason));
  }

  text = text.replace('- Result: `<PASS / FAIL>`', `- Result: \`${pass ? 'PASS' : 'FAIL'}\``);
  text = text.replace('- Cause, if FAIL: `<...>`', `- Cause, if FAIL: \`${pass ? '' : problems.join('; ')}\``);
  text = text.replace(
    "- In-session `/skills` (Claude Code): `<only the method's skills / list>`",
    '- In-session `/skills` (Claude Code): `<not independently queried; L4 -- no claude session runs before T0 to ask this>`',
  );
  const sandboxText = sandboxOff === true ? 'off' : sandboxOff === false ? 'on' : 'unknown';
  text = text.replace(
    '- In-session `/sandbox` (both runners): `<sandboxing off / on>` (on = the run must not start)',
    `- In-session \`/sandbox\` (both runners): \`${sandboxText} (from the method config dir settings.json; not independently re-queried via an in-session /sandbox command, L4)\``,
  );
  const pasteBlock = '<details><summary>Isolation check output</summary>\n\n```text\n<paste>\n```';
  const filledBlock = `<details><summary>Isolation check output</summary>\n\n\`\`\`text\n${isolationText}\`\`\``;
  text = text.replace(pasteBlock, filledBlock);

  writeFileSync(reportPath, text);
}

/** Port of `add_note`: append one bullet under "## 8. Notes". */
export function addNote(reportPath, line) {
  const text = readFileSync(reportPath, 'utf8');
  if (text.split('\n').includes(`- ${line}`)) return;
  let out;
  if (text.includes('## 8. Notes\n\n- ')) {
    out = text.replace('## 8. Notes\n\n', () => `## 8. Notes\n\n- ${line}\n`);
  } else {
    out = text.replace('## 8. Notes\n', () => `## 8. Notes\n\n- ${line}`);
  }
  writeFileSync(reportPath, out);
}

/** Replace a single benchmark-owned note when more recent evidence becomes available. */
export function replaceNote(reportPath, label, detail, separator = ': ') {
  const text = readFileSync(reportPath, 'utf8');
  const prefix = '- ' + label + separator;
  const lines = text.split('\n').filter(line => !line.startsWith(prefix));
  writeFileSync(reportPath, lines.join('\n'));
  if (detail) addNote(reportPath, label + separator + detail);
}
