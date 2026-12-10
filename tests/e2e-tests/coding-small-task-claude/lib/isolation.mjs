// Check the method's isolation.txt before the S-CC-06 agent starts.
import { REPOS } from './shell.mjs';

/** Parses the `claude plugin list` output pasted into isolation.txt under its
 *  "Installed plugins:" heading (e.g. "  \u276f rosetta@rosetta\n    Version: 3.1.17\n    ...\n
 *  Status: \u2714 enabled\n") into `{ name, enabled }` entries. Returns `null` when the
 *  section itself is missing (isolation output from an older/different command shape), so
 *  callers can tell "no plugins" apart from "could not find the section at all". */
export function parsePluginList(text) {
  const start = text.indexOf('Installed plugins:');
  if (start === -1) return null;
  const rest = text.slice(start + 'Installed plugins:'.length);
  const endM = /\n(?:No MCP servers|Connected MCP servers|\(no skills dir\))/.exec(rest);
  const block = endM ? rest.slice(0, endM.index) : rest;
  return block
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean)
    .map((b) => {
      const nameM = /([\w.-]+@[\w.-]+)/.exec(b);
      const statusM = /Status:\s*(.*)/.exec(b);
      return { name: nameM ? nameM[1] : null, enabled: statusM ? /enabled/i.test(statusM[1]) : false };
    })
    .filter((p) => p.name);
}

/** Session plugins are listed separately from installed marketplace plugins. */
export function parseSessionPlugins(text) {
  const block = text.split('Session-only plugins')[1]?.split(/\n(?:No MCP servers|Connected MCP servers)/)[0] || '';
  return block.split(/^\s*❯ /m).slice(1).map(entry => ({
    name: entry.split(/\s/)[0],
    version: /^\s*Version:\s*(.+)$/m.exec(entry)?.[1]?.trim(),
    path: /^\s*Path:\s*(.+)$/m.exec(entry)?.[1]?.trim(),
    loaded: /^\s*Status:.*?\bloaded\s*$/m.test(entry),
  }));
}

/** The Claude Code version every run of this benchmark uses (methods/rosetta-flow.md, part 1). */
export const CLAUDE_CODE_VERSION = '2.1.305';

/** @returns {string[]} problems; empty = isolation check passed. */
export function isolationProblems(text, version, startTag, plugin, allowVersion, pluginDir) {
  const problems = [];
  if (!text.includes(`${version} (Claude Code)`) && !allowVersion) {
    problems.push(`Claude Code is not ${version} (the method's pin); set ALLOW_VERSION=1 to accept a different version`);
  }
  for (const bad of ['user-level:', 'DIFFERS', 'managed settings present']) {
    if (text.includes(bad)) problems.push(`isolation output has '${bad}'`);
  }
  if (!/"sandbox":\s*\{\s*"enabled":\s*false\s*\}/.test(text)) problems.push('sandbox is not off');
  for (const r of REPOS) {
    const m = new RegExp(`^${r}: ((?:[\\w.-]+ ?)+)$`, 'm').exec(text);
    if (!m || !m[1].trim().split(/\s+/).includes(startTag)) problems.push(`${r}: not on ${startTag}`);
  }
  if (/^(?:\?\?|[MADRCU][ MADRCU]|[ MADRCU][MADRCU]) \S/m.test(text)) problems.push('a repo has uncommitted changes');
  // I2: "only `<plugin>@<plugin>`" (BENCHMARKS.md 3.5 "Expected: only `rosetta@rosetta`") means
  // both that it IS enabled and that no OTHER plugin is enabled next to it. The plain
  // substring check only proved the former; parse the `claude plugin list` block itself for
  // the latter (built-in plugins such as `cc-plugin-*@builtin` never appear in that listing,
  // so they are not and must not be flagged here -- only entries this section actually lists).
  const wanted = `${plugin}@${plugin}`;
  const [installed] = text.split('Session-only plugins');
  const plugins = parsePluginList(installed);
  if (pluginDir) {
    if (plugins?.some((p) => p.enabled)) problems.push('unexpected installed plugin enabled alongside the session plugin');
    const loaded = parseSessionPlugins(text).filter(p => p.loaded);
    if (loaded.length !== 1 || loaded[0].name !== plugin + '@inline' || loaded[0].version !== '3.1.17' || loaded[0].path !== pluginDir) {
      problems.push('expected the staged Rosetta 3.1.17 session plugin to be loaded from ' + pluginDir);
    }
  } else if (!plugins) {
    problems.push(`plugin ${plugin} is not installed`);
  } else {
    const enabled = plugins.filter((p) => p.enabled);
    if (!enabled.some((p) => p.name === wanted)) problems.push(`plugin ${plugin} is not installed`);
    const extra = enabled.filter((p) => p.name !== wanted);
    if (extra.length) problems.push(`other plugin(s) enabled besides ${wanted}: ${extra.map((p) => p.name).join(', ')}`);
  }
  // The method's `claude mcp list` output must confirm that no servers are configured.
  if (!/No MCP servers/i.test(text)) {
    problems.push("isolation output does not show 'No MCP servers' from `claude mcp list` (unexpected MCP server, or an unrecognized CLI message format)");
  }
  // L2 (restored operator duty, method file step 2 / isolation gate): "ai-file:" lines must
  // exist only for CLAUDE.md and .github/copilot-instructions.md, plus the method's own files
  // at its tag. The Curiocity case only ever runs rosetta-flow (full Rosetta, no extra
  // method-added rules files), so any other `ai-file:` line is always a leak here.
  const aiFileRe = /^(\S+): ai-file: (.+)$/gm;
  let aiFileM;
  while ((aiFileM = aiFileRe.exec(text))) {
    const file = aiFileM[2].trim();
    if (file !== 'CLAUDE.md' && file !== '.github/copilot-instructions.md') {
      problems.push(`${aiFileM[1]}: unexpected ai-file: ${file}`);
    }
  }
  return problems;
}
