Tech stack of all modules in this Rosetta repository.

## docs/web — Public Website

| Layer | Technology |
|---|---|
| Generator | Jekyll ~> 4.4 |
| Ruby extras | csv, webrick |
| Hosting | GitHub Pages |
| Styles | Custom CSS (`assets/styles.css`) |

## instructions/r3/core — Prompt Library

| Layer | Technology |
|---|---|
| Format | Markdown with YAML frontmatter |
| Categories | skills, agents, workflows, rules, templates |
| Distribution | plugin trees |

## plugins — IDE Plugin Definitions

| Layer | Technology |
|---|---|
| `<set>-claude` | Claude Code; `.claude-plugin/plugin.json` with `"commands": "./workflows/"` |
| `<set>-cursor` | Cursor, plugin-marketplace form; `.cursor-plugin/plugin.json` |
| `<set>-cursor-standalone` | Cursor, project-root form; everything under `.cursor/` |
| `<set>-copilot` | GitHub Copilot; `.github/plugin/plugin.json`, agents as `.agent.md` |
| `<set>-copilot-standalone` | Copilot, project-root form; everything under `.github/` |
| `<set>-codex` | Codex; `.codex-plugin/plugin.json`, agents as `.codex/agents/*.toml` |
| `<set>-antigravity` | Antigravity; `plugin.json` at root, no model vocabulary |
| `<set>-opencode` | OpenCode v2; everything under `.opencode/`, bootstrap via `.opencode/plugins/rosetta.js`, no model vocabulary |
| Sets | `rosetta` (all five domain folders, the full plugin), `core`, `workflows`, `qe`, `search`, `modernization` |
| Profile variants | the `rosetta` set also builds `rosetta-*-light`; the five split sets are lightweight-profile builds under their plain names |
| Generator | `npx -y rosettify-plugins@latest`, run twice by `scripts/pre_commit.py` (standard, then `--profile lightweight`) |

## Shared / Repo-Wide

| Layer | Technology |
|---|---|
| Runtime environment | Python venv at repo root (`venv/`) |
| Pre-commit hook | scripts/pre_commit.py + .githooks/ |
| CI/CD | GitHub Actions (.github/workflows/) |
