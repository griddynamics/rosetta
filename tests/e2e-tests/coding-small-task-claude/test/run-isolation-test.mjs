#!/usr/bin/env node
// Offline tests for lib/isolation.mjs: isolationProblems() and parsePluginList(), covering
// I2 ("only rosetta@rosetta" must also flag any OTHER enabled plugin) and L2 (ai-file: lines
// restored operator duty, only CLAUDE.md / .github/copilot-instructions.md allowed). No
// dependencies, no network side effects: pure-function tests on crafted
// isolation.txt text (plus a run of scripts/isolation-check.sh against a stub `claude` in a
// temp folder), modeled on the real rosetta-flow sample at
// saleor/runs/small-storage-conditions/claude-code/rosetta-flow/isolation.txt.
//
// Usage: node test/run-isolation-test.mjs
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isolationProblems, parsePluginList } from '../lib/isolation.mjs';
import { runScript } from '../lib/shell.mjs';

let failures = 0;
function check(label, cond, detail) {
  if (cond) console.log(`ok - ${label}`);
  else {
    failures++;
    console.log(`NOT OK - ${label}${detail ? ': ' + detail : ''}`);
  }
}

const VERSION = '2.1.305';

function cleanIsolationText({ extraPlugin = '', extraAiFile = '' } = {}) {
  return (
    'CLAUDE_CONFIG_DIR=/Users/x/saleor-benchmark/envs/rosetta/claude\n' +
    '2.1.305 (Claude Code)\n' +
    'v24.22.2\n' +
    '{\n  "sandbox": { "enabled": false }\n}\n' +
    'Installed plugins:\n\n' +
    '  ❯ rosetta@rosetta\n    Version: 3.1.17\n    Scope: user\n    Status: ✔ enabled\n\n' +
    extraPlugin +
    'No MCP servers configured. Use `claude mcp add` to add a server.\n' +
    '"sandbox": { "enabled": false }\n' +
    'saleor: CLAUDE.md = baseline rules\n' +
    'saleor: copilot-instructions.md = baseline rules\n' +
    'saleor: ai-file: .github/copilot-instructions.md\n' +
    'saleor: ai-file: CLAUDE.md\n' +
    extraAiFile +
    'saleor: rosetta-v1 \n' +
    'saleor-dashboard: rosetta-v1 \n' +
    'react-storefront: rosetta-v1 \n'
  );
}

// ================= 1. parsePluginList =================
{
  const text = cleanIsolationText();
  const plugins = parsePluginList(text);
  check('1.1 finds the one installed plugin', Array.isArray(plugins) && plugins.length === 1, JSON.stringify(plugins));
  check('1.2 plugin name parsed correctly', plugins[0].name === 'rosetta@rosetta', JSON.stringify(plugins));
  check('1.3 plugin marked enabled', plugins[0].enabled === true, JSON.stringify(plugins));
  check('1.4 no "Installed plugins:" section -> null', parsePluginList('nothing here') === null);
}

{
  const path = '/fixture/.runtime/pinned';
  const plugin = '  ❯ rosetta@inline\n    Version: 3.1.17\n    Path: ' + path + '\n    Status: ✔ loaded\n\n';
  const installed = cleanIsolationText().replace('✔ enabled', '✘ disabled');
  const native = installed.replace('No MCP servers', 'Session-only plugins (--plugin-dir / --plugin-url):\n\n' + plugin + 'No MCP servers');
  const verify = text => isolationProblems(text, VERSION, 'rosetta-v1', 'rosetta', false, path);
  check('native scope loads exactly the pinned session plugin', verify(native).length === 0);
  check('a second loaded session plugin fails isolation', verify(native.replace(plugin, plugin + plugin.replace('rosetta@inline', 'other@inline'))).length > 0);
  check('a stale version or path fails isolation', verify(native.replace(path, '/wrong')).length > 0 && verify(native.replace('Version: 3.1.17\n    Path', 'Version: 3.1.16\n    Path')).length > 0);
  check('an enabled marketplace copy fails isolation', verify(native.replace('✘ disabled', '✔ enabled')).length > 0);
}

{
  // The pinned LangSmith tracing plugin is allowed next to Rosetta; nothing else is.
  const path = '/fixture/.runtime/pinned';
  const ls = { name: 'langsmith-tracing', version: '0.7.1', path: '/fixture/.runtime/langsmith-tracing-0.7.1' };
  const entry = (name, version, p) => `  ❯ ${name}@inline\n    Version: ${version}\n    Path: ${p}\n    Status: ✔ loaded\n\n`;
  const rosetta = entry('rosetta', '3.1.17', path);
  const installed = cleanIsolationText().replace('✔ enabled', '✘ disabled');
  const withSession = sessions => installed.replace('No MCP servers', 'Session-only plugins (--plugin-dir / --plugin-url):\n\n' + sessions + 'No MCP servers');
  const verify = (text, extra = [ls]) => isolationProblems(text, VERSION, 'rosetta-v1', 'rosetta', false, path, extra);
  check('3a.1 pinned LangSmith plugin next to Rosetta passes', verify(withSession(rosetta + entry(ls.name, ls.version, ls.path))).length === 0);
  check('3a.2 a missing allowed plugin fails', verify(withSession(rosetta)).length > 0);
  check('3a.3 a LangSmith plugin of another version or path fails',
    verify(withSession(rosetta + entry(ls.name, '0.7.2', ls.path))).length > 0 && verify(withSession(rosetta + entry(ls.name, ls.version, '/elsewhere'))).length > 0);
  check('3a.4 an unlisted extra plugin still fails', verify(withSession(rosetta + entry(ls.name, ls.version, ls.path) + entry('other', '1.0.0', '/x'))).length > 0);
  check('3a.5 without an allow-list the LangSmith plugin fails', verify(withSession(rosetta + entry(ls.name, ls.version, ls.path)), []).length > 0);
}

// ================= 2. isolationProblems: clean fixture -> no problems =================
{
  const problems = isolationProblems(cleanIsolationText(), VERSION, 'rosetta-v1', 'rosetta', false);
  check('2.1 clean fixture has no problems', problems.length === 0, JSON.stringify(problems));
}

// ================= 3. I2: a second ENABLED plugin is a problem =================
{
  const text = cleanIsolationText({
    extraPlugin: '  ❯ mattpocock-skills@claude-plugins-official\n    Version: 1.3.1\n    Scope: user\n    Status: ✔ enabled\n\n',
  });
  const problems = isolationProblems(text, VERSION, 'rosetta-v1', 'rosetta', false);
  check(
    '3.1 a second enabled plugin is flagged',
    problems.some((p) => p.includes('other plugin(s) enabled') && p.includes('mattpocock-skills@claude-plugins-official')),
    JSON.stringify(problems),
  );
}

// ================= 4. I2: a second plugin that is DISABLED is not a problem =================
{
  const text = cleanIsolationText({
    extraPlugin: '  ❯ mattpocock-skills@claude-plugins-official\n    Version: 1.3.1\n    Scope: user\n    Status: ✘ disabled\n\n',
  });
  const problems = isolationProblems(text, VERSION, 'rosetta-v1', 'rosetta', false);
  check('4.1 a disabled second plugin is not flagged', !problems.some((p) => p.includes('other plugin(s) enabled')), JSON.stringify(problems));
}

// ================= 5. I2: the wanted plugin missing/disabled is still flagged (unchanged) =================
{
  const text = cleanIsolationText().replace('Status: ✔ enabled', 'Status: ✘ disabled');
  const problems = isolationProblems(text, VERSION, 'rosetta-v1', 'rosetta', false);
  check('5.1 wanted plugin disabled -> "is not installed"', problems.some((p) => p === 'plugin rosetta is not installed'), JSON.stringify(problems));
}

// ================= 6. L2: an unexpected ai-file: line is a problem =================
{
  const text = cleanIsolationText({ extraAiFile: 'saleor: ai-file: AGENTS.md\n' });
  const problems = isolationProblems(text, VERSION, 'rosetta-v1', 'rosetta', false);
  check('6.1 unexpected ai-file is flagged', problems.some((p) => p.includes('unexpected ai-file: AGENTS.md')), JSON.stringify(problems));
}

// ================= 7. L2: the two expected ai-file lines alone are not flagged =================
{
  const problems = isolationProblems(cleanIsolationText(), VERSION, 'rosetta-v1', 'rosetta', false);
  check('7.1 the two expected ai-file lines are not flagged', !problems.some((p) => p.includes('ai-file')), JSON.stringify(problems));
}

// ================= 8. scripts/isolation-check.sh loads the staged session plugin =================
{
  const dir = mkdtempSync(join(tmpdir(), 'isolation-script-'));
  try {
    const bin = join(dir, 'bin');
    const config = join(dir, 'config');
    mkdirSync(bin);
    mkdirSync(config);
    writeFileSync(join(config, 'settings.json'), '{ "sandbox": { "enabled": false } }\n');
    writeFileSync(join(bin, 'claude'), '#!/bin/sh\necho "claude $*"\n');
    chmodSync(join(bin, 'claude'), 0o755);
    const result = runScript('isolation-check.sh', {
      PATH: `${bin}:${process.env.PATH}`, CLAUDE_CONFIG_DIR: config, BENCH_DIR: dir, SB: dir, PLUGIN_DIR: '/staged/plugin',
    }, { cwd: dir, capture: true, check: false });
    const out = result.stdout;
    // The folder is not a Git repository, so the last `git status` fails; only the output matters here.
    check('8.1 the script prints the config dir', out.includes(`CLAUDE_CONFIG_DIR=${config}`), result.stderr);
    check('8.2 `claude plugin list` gets --plugin-dir from $PLUGIN_DIR', out.includes('claude --plugin-dir /staged/plugin plugin list'), out);
    check('8.3 the sandbox setting is reported', out.includes('"sandbox": { "enabled": false }'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
