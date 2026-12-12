// T2 — FR-HOOK-0007 AC5/AC7: plugin-root commands take the event as a value. For SESSION_START_EVENT
// the result is byte-identical to the pre-change constants (literals below are the former text).
import { describe, it, expect } from 'vitest';
import {
  CLAUDE_PLUGIN_ROOT_COMMAND,
  CODEX_PLUGIN_ROOT_COMMAND,
  COPILOT_PLUGIN_ROOT_BASH,
  COPILOT_PLUGIN_ROOT_POWERSHELL,
} from '../../../src/spec/bootstrap-manifest.js';
import { SESSION_START_EVENT, SUBAGENT_START_EVENT } from '../../../src/spec/hook-events.js';
import { decodeBashPayload } from '../../helpers/decode-bootstrap-entry.js';

const CLAUDE_BEFORE = `printf '%s' "{\\"hookSpecificOutput\\":{\\"hookEventName\\":\\"SessionStart\\",\\"additionalContext\\":\\"Rosetta Plugin Path: \${CLAUDE_PLUGIN_ROOT}\\"}}"`;
const CODEX_BEFORE =
  `workspace_root="$PWD"; ` +
  `while [ "$workspace_root" != "/" ] && [ ! -f "$workspace_root/.agents/rules/plugin-files-mode.md" ]; do ` +
  `workspace_root="$(dirname "$workspace_root")"; ` +
  `done; ` +
  `if [ -f "$workspace_root/.agents/rules/plugin-files-mode.md" ]; then ` +
  `printf '%s' "{\\"hookSpecificOutput\\":{\\"hookEventName\\":\\"SessionStart\\",\\"additionalContext\\":\\"Rosetta Plugin Path: $workspace_root/.agents\\"}}"; ` +
  `fi`;
const COPILOT_BASH_BEFORE =
  `for base in "$HOME/.vscode/agent-plugins" "$HOME/.local/share/Code/agentPlugins"; ` +
  `do root="$base/github.com/griddynamics/rosetta/plugins/core-copilot"; ` +
  `if [ -f "$root/.github/plugin/plugin.json" ]; then ` +
  `printf '%s' "{\\"additionalContext\\":\\"Rosetta Plugin Path: $root\\",\\"hookSpecificOutput\\":{\\"hookEventName\\":\\"SessionStart\\",\\"additionalContext\\":\\"Rosetta Plugin Path: $root\\"}}"; ` +
  `break; ` +
  `fi; ` +
  `done`;
const COPILOT_PS_BEFORE =
  `$root = "$env:LOCALAPPDATA\\Code\\agentPlugins\\github.com\\griddynamics\\rosetta\\plugins\\core-copilot"; ` +
  `if (Test-Path "$root\\.github\\plugin\\plugin.json") { ` +
  `Write-Output ('{"additionalContext":"Rosetta Plugin Path: ' + $root + '","hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"Rosetta Plugin Path: ' + $root + '"}}') ` +
  `}`;

describe('plugin-root commands — event as a value (T2, FR-HOOK-0007)', () => {
  it('SESSION_START_EVENT reproduces the pre-change bytes', () => {
    expect(CLAUDE_PLUGIN_ROOT_COMMAND(SESSION_START_EVENT)).toBe(CLAUDE_BEFORE);
    expect(CODEX_PLUGIN_ROOT_COMMAND(SESSION_START_EVENT)).toBe(CODEX_BEFORE);
    expect(COPILOT_PLUGIN_ROOT_BASH('core-copilot', SESSION_START_EVENT)).toBe(COPILOT_BASH_BEFORE);
    expect(COPILOT_PLUGIN_ROOT_POWERSHELL('core-copilot', SESSION_START_EVENT)).toBe(COPILOT_PS_BEFORE);
  });

  it('SUBAGENT_START_EVENT differs from the session text only in the event name', () => {
    const swap = (s: string) => s.replace('SessionStart', 'SubagentStart');
    expect(CLAUDE_PLUGIN_ROOT_COMMAND(SUBAGENT_START_EVENT)).toBe(swap(CLAUDE_BEFORE));
    expect(CODEX_PLUGIN_ROOT_COMMAND(SUBAGENT_START_EVENT)).toBe(swap(CODEX_BEFORE));
    expect(COPILOT_PLUGIN_ROOT_BASH('core-copilot', SUBAGENT_START_EVENT)).toBe(swap(COPILOT_BASH_BEFORE));
    expect(COPILOT_PLUGIN_ROOT_POWERSHELL('core-copilot', SUBAGENT_START_EVENT)).toBe(swap(COPILOT_PS_BEFORE));
  });

  it('decoded root payload carries the passed event; Copilot top-level has no event', () => {
    for (const [fn, ev] of [
      [CLAUDE_PLUGIN_ROOT_COMMAND, SESSION_START_EVENT],
      [CLAUDE_PLUGIN_ROOT_COMMAND, SUBAGENT_START_EVENT],
      [CODEX_PLUGIN_ROOT_COMMAND, SUBAGENT_START_EVENT],
      [(e: typeof ev) => COPILOT_PLUGIN_ROOT_BASH('core-copilot', e), SUBAGENT_START_EVENT],
    ] as const) {
      const p = decodeBashPayload(fn(ev));
      expect(p.hookSpecificOutput?.hookEventName).toBe(ev);
      expect('hookEventName' in p).toBe(false);
    }
  });
});
