# Subagent Bootstrap: Cross-Runtime Facts

Whether the Rosetta bootstrap reaches subagents, per runtime. Facts only, verified 2026-12-05.

Labels: **live probe** (marker test in a real session), **source** (runtime source code), **official docs** (vendor documentation), **observed logs** (real session logs or rollouts), **community** (third-party report, unverified).

Per-IDE hook I/O contracts: `claude-code.md`, `codex.md`, `copilot.md`, `cursor.md`.

---

## What Rosetta Registers Today

| Runtime | Bootstrap delivery | Subagent-start hook |
|---|---|---|
| Claude Code | `SessionStart` hook, matcher `startup\|clear\|compact` (`plugins/rosetta-claude/hooks/hooks.json`) | none |
| Codex | `SessionStart` hook, matcher `startup\|resume` (`plugins/rosetta-codex/.codex-plugin/hooks.json`) | none |
| Copilot marketplace plugin | camelCase `sessionStart` hook, no matcher, bootstrap `printf` (`plugins/rosetta-copilot/.github/plugin/hooks.json`) | none |
| Copilot standalone | `sessionStart: []`; bootstrap through `.github/instructions/*.instructions.md` with `applyTo: "**"` | none |
| Cursor (plugin and standalone) | no bootstrap hook (`hooks` is `{}`); bootstrap through `rules/*.mdc` with `alwaysApply: true` | none |

---

## Claude Code 2.1.337

- Agent-tool subagents fire `SubagentStart` (matcher = agent type, e.g. `^rosetta:architect$`), not `SessionStart` (official docs).
- `SessionStart` source `fork` is session-level only: `--fork-session`, `/fork`, `/branch`, or a conversation moved to the background (official docs).
- `SubagentStart` `additionalContext` reaches the subagent; the marker appeared as `hook_additional_context` (live probe).
- `hookEventName` must be `"SubagentStart"`. Otherwise the hook fails with `Hook returned incorrect event name: expected 'SubagentStart' but got 'SessionStart'` and nothing is injected (live probe).
- 0 of 22 subagents had the bootstrap across 2 onboarding runs; 0 forks in those runs (observed logs).
- Duplicate behaviour for `subagent_type` `"fork"`: untested.

## Codex 0.174.0

- Spawned threads (`fork_turns` all or none) fire `SubagentStart`, never `SessionStart` (source: `core/src/hook_runtime.rs:141-161`; test `subagent_start_replaces_session_start_and_injects_context`).
- `SessionStart` source `fork` fires only for a root thread with `forked_from_id` (source).
- A `SubagentStart` marker reached both a default-forked child and a `fork_turns=none` child (live probe).
- The forked child inherited the bootstrap through history (1 copy); the `fork_turns=none` child had 0 copies (live probe).
- Codex does not enforce `hookEventName` on this output (live probe).
- 29 fresh children had no bootstrap; 32 forked children had the bootstrap inherited (observed logs, rollouts).

## Copilot

### Copilot CLI 1.0.97

- `subagentStart` exists; its `additionalContext` is prepended to the subagent's first user message (official docs).
- The built-in `general-purpose` agent does not emit `subagentStart` (official docs).
- Custom-agent subagents do not follow repository custom instructions by default; opt in with `include-custom-instructions: true` (official docs).
- A custom-agent subagent had no bootstrap from instructions (live probe).
- In the same probe, hooks did not fire at all, likely because of workspace admission (`trustedFolders` empty). Cause not confirmed (live probe).

### VS Code

- `SubagentStart` `additionalContext` is documented; subagents get "applicable instructions", a term the docs do not define (official docs). Not probed.

### JetBrains

- Hooks support is conflicting/limited (preview: `userPromptSubmitted`, `preToolUse`, `postToolUse`, `errorOccurred`). Provenance not recorded in the source notes. Not probed.

## Cursor 3.30.14

- `subagentStart` fires (live-hook run on Cursor 3.9.16, `cursor.md` Run 4).
- Documented `subagentStart` output is only `permission` and `user_message`; there is no documented context injection (official docs).
- "Subagents start with a clean context" (official docs).
- Subagents do not inherit User Rules (community). Whether `alwaysApply` rules reach a subagent is unverified; no probe.
