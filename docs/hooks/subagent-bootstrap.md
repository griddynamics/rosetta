# Subagent Bootstrap: Cross-Runtime Facts

Whether the Rosetta bootstrap reaches subagents, per runtime. Facts only, verified 2026-12-05; live probes re-run 2026-12-07 (Claude Code 2.1.337, Codex 0.174.0, Copilot CLI 1.0.97).

Labels: **live probe** (marker test in a real session), **source** (runtime source code), **official docs** (vendor documentation), **observed logs** (real session logs or rollouts), **community** (third-party report, unverified).

Per-IDE hook I/O contracts: `claude-code.md`, `codex.md`, `copilot.md`, `cursor.md`.

---

## What Rosetta Registers Today

| Runtime | Bootstrap delivery | Subagent-start hook |
|---|---|---|
| Claude Code | `SessionStart` hook, matcher `startup\|clear\|compact` (`plugins/rosetta-claude/hooks/hooks.json`) | `SubagentStart`, matcher `""`; same three entries as `SessionStart`, `once` kept (`plugins/rosetta-claude/hooks/hooks.json`) |
| Codex | `SessionStart` hook, matcher `startup\|clear\|compact` (`plugins/rosetta-codex/.codex-plugin/hooks.json`) | `SubagentStart`, matcher `""` (`plugins/rosetta-codex/.codex-plugin/hooks.json`) |
| Copilot marketplace plugin | camelCase `sessionStart` hook, no matcher, bootstrap `printf` (`plugins/rosetta-copilot/.github/plugin/hooks.json`) | camelCase `subagentStart`, no matcher (`plugins/rosetta-copilot/.github/plugin/hooks.json`) |
| Copilot standalone | `sessionStart: []`; bootstrap through `.github/instructions/*.instructions.md` with `applyTo: "**"` | none |
| Cursor (plugin and standalone) | no bootstrap hook (`hooks` is `{}`); bootstrap through `rules/*.mdc` with `alwaysApply: true` | none (payload assembled by the generator, not registered) |
| Antigravity | no change in `hooks.json` | none (payload assembled by the generator, not registered) |

---

## Claude Code 2.1.337

- Agent-tool subagents fire `SubagentStart` (matcher = agent type, e.g. `^rosetta:architect$`), not `SessionStart` (official docs).
- `SessionStart` source `fork` is session-level only: `--fork-session`, `/fork`, `/branch`, or a conversation moved to the background (official docs).
- `SubagentStart` `additionalContext` reaches the subagent; the marker appeared as `hook_additional_context` (live probe).
- `hookEventName` must be `"SubagentStart"`. Otherwise the hook fails with `Hook returned incorrect event name: expected 'SubagentStart' but got 'SessionStart'` and nothing is injected (live probe).
- Before Rosetta registered `SubagentStart`: 0 of 22 subagents had the bootstrap across 2 onboarding runs; 0 forks in those runs (observed logs, history).
- Rosetta plugin run, 2026-12-07 (live probe, Claude Code 2.1.337, `--plugin-dir plugins/rosetta-claude`, 4 subagents: `rosetta:discoverer`, 2 `general-purpose`, 1 `fork`): the parent got 1 `hook_additional_context` (`SessionStart`); each of the 4 subagents got 1 (`SubagentStart`).
- The second `general-purpose` subagent also got the bootstrap: `once` does not deduplicate across subagents (live probe, 2026-12-07).
- `fork` subagent: the `SubagentStart` hook ran and injected 1 copy. The transcript shows no inherited `SessionStart` attachment, so whether the model context also holds an inherited copy is not visible (live probe, 2026-12-07).
- `grep -c "incorrect event name"` on the debug log: 0 (live probe, 2026-12-07).

## Codex 0.174.0

- Spawned threads (`fork_turns` all or none) fire `SubagentStart`, never `SessionStart` (source: `core/src/hook_runtime.rs:141-161`; test `subagent_start_replaces_session_start_and_injects_context`).
- `SessionStart` source `fork` fires only for a root thread with `forked_from_id` (source).
- A `SubagentStart` marker reached both a default-forked child and a `fork_turns=none` child (live probe).
- The forked child inherited the bootstrap through history (1 copy); the `fork_turns=none` child had 0 copies (live probe).
- Codex does not enforce `hookEventName` on this output (live probe).
- Before Rosetta registered `SubagentStart`: 29 fresh children had no bootstrap; 32 forked children had the bootstrap inherited (observed logs, rollouts, history).
- Rosetta plugin hooks, 2026-12-07 (live probe, Codex 0.174.0, `codex exec --trust`, generated `.codex/hooks.json`): parent 1 copy; default-forked child 2 copies (history + `SubagentStart`); `fork_turns=none` child 1 copy (`SubagentStart`).
- `SubagentStart` firing is inferred from the extra copy in the `fork_turns=none` child; the `statusMessage` is not recorded in the rollouts (live probe, 2026-12-07).
- Earlier run with the hooks passed inline as `-c hooks.SubagentStart=[...]`: `SubagentStart` did not fire, cause unknown. The `--trust` run shows a loading-route artifact, not a plugin defect (live probe, 2026-12-07).

## Copilot

### Copilot CLI 1.0.97

- `subagentStart` exists; its `additionalContext` is prepended to the subagent's first user message (official docs).
- The built-in `general-purpose` agent does not emit `subagentStart` (official docs).
- Custom-agent subagents do not follow repository custom instructions by default; opt in with `include-custom-instructions: true` (official docs).
- A custom-agent subagent had no bootstrap from instructions (live probe, 2026-12-05).
- In the same probe, hooks did not fire at all, likely because of workspace admission (`trustedFolders` empty). Cause not confirmed (live probe, 2026-12-05).
- With `--plugin-dir plugins/rosetta-copilot`, hooks fired (live probe, 2026-12-07): `sessionStart` (1 copy in the parent), `subagent.started` for `rosetta:discoverer`, then `subagentStart` success with the bootstrap `additionalContext`; the subagent's first user message held `<rosetta:bootstrap_alwayson ` once.
- Not probed: the built-in `general-purpose` agent (documented not to emit `subagentStart`).

### VS Code

- `SubagentStart` `additionalContext` is documented; subagents get "applicable instructions", a term the docs do not define (official docs). Not probed.

### JetBrains

- Hooks support is conflicting/limited (preview: `userPromptSubmitted`, `preToolUse`, `postToolUse`, `errorOccurred`). Provenance not recorded in the source notes. Not probed.

## Cursor 3.30.14

- `subagentStart` fires (live-hook run on Cursor 3.9.16, `cursor.md` Run 4).
- Documented `subagentStart` output is only `permission` and `user_message`; there is no documented context injection (official docs).
- "Subagents start with a clean context" (official docs).
- Subagents do not inherit User Rules (community). Whether `alwaysApply` rules reach a subagent is unverified; no probe.
