// Port of bench-run.py's `isolation_problems` (step 3 check on isolation.txt), extended per
// the plan (S6a) with an explicit "no MCP servers" check: bench-run.py's own version never
// checked that (it only re-verified it via the headless session's `init` event, which this
// PTY-based case has no equivalent of), so setup.mjs checks it directly on isolation.txt.
import { REPOS } from './shell.mjs';

/** @returns {string[]} problems; empty = isolation check passed. */
export function isolationProblems(text, section, startTag, plugin, allowVersion) {
  const problems = [];
  const ver = /Claude Code (\d+\.\d+\.\d+) and Node/.exec(section);
  if (ver && !text.includes(`${ver[1]} (Claude Code)`) && !allowVersion) {
    problems.push(`Claude Code is not ${ver[1]} (the method's pin); use --allow-version to run anyway`);
  }
  for (const bad of ['user-level:', 'DIFFERS', 'managed settings present']) {
    if (text.includes(bad)) problems.push(`isolation output has '${bad}'`);
  }
  if (!text.includes('"sandbox": { "enabled": false }')) problems.push('sandbox is not off');
  for (const r of REPOS) {
    const m = new RegExp(`^${r}: ((?:[\\w.-]+ ?)+)$`, 'm').exec(text);
    if (!m || !m[1].trim().split(/\s+/).includes(startTag)) problems.push(`${r}: not on ${startTag}`);
  }
  if (/^(?:\?\?|[MADRCU][ MADRCU]|[ MADRCU][MADRCU]) \S/m.test(text)) problems.push('a repo has uncommitted changes');
  if (!text.includes(`${plugin}@`)) problems.push(`plugin ${plugin} is not installed`);
  // S6a addition (not in bench-run.py): the method config dir's `claude mcp list` output
  // must show no MCP servers. bench-run.py relied on the headless session's `init` event for
  // this (init_problems); the PTY case has no such event before launch, so it is checked here
  // on isolation.txt instead, against the CLI's known "no servers" message.
  if (!/No MCP servers/i.test(text)) {
    problems.push("isolation output does not show 'No MCP servers' from `claude mcp list` (unexpected MCP server, or an unrecognized CLI message format)");
  }
  return problems;
}
