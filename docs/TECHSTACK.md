Tech stack of all modules in this Rosetta repository.

## src/rosetta-mcp-server — Rosetta MCP Server

| Layer | Technology |
|---|---|
| Language | Python 3.10+ (3.12 recommended) |
| Framework | FastMCP v3 (>=3.1.0,<4) |
| MCP SDK | mcp >=1.26.0,<2.0.0 |
| Knowledge backend | RAGFlow SDK >=0.25.1,<0.26.0 |
| Auth | OAuth 2.1 via FastMCP OAuthProxy; OIDC or introspection modes |
| Session store | Redis (optional, via py-key-value-aio[redis] >=0.4.4) |
| Response cache | cachetools >=5.5.0,<6.0.0 (in-process TTL) |
| Token encryption | cryptography >=43.0.0 (Fernet) |
| Analytics | PostHog >=7.0.0,<8.0.0 |
| Transport | Streamable HTTP (default, port 8000) or STDIO |
| Container | Docker multi-stage, python:3.12-slim base |
| Build | setuptools >=61.0 + wheel |
| Type checking | mypy (strict, via src/validate-types.sh) |
| Tests | pytest >=7.0.0 + pytest-asyncio >=0.23.0 |
| Entry point | `rosetta-mcp` → `rosetta_mcp.server:main` |

## src/rosetta-cli — Rosetta CLI Publisher

| Layer | Technology |
|---|---|
| Language | Python 3.12+ |
| HTTP client | requests >=2.31.0,<3.0.0 |
| Env config | python-dotenv >=1.0.0,<2.0.0 |
| Frontmatter | python-frontmatter >=1.1.0,<2.0.0 |
| Knowledge backend | RAGFlow SDK >=0.25.1,<0.26.0 |
| Progress UI | tqdm >=4.67.0,<5.0.0 |
| Build | setuptools >=61.0 + wheel |
| Type checking | mypy (strict, shared mypy.ini) |
| Tests | pytest >=7.0.0 |
| Entry point | `rosetta-cli` → `rosetta_cli.cli:main` |

## src/ims-mcp-server — Thin Re-export Package

| Layer | Technology |
|---|---|
| Language | Python 3.10+ |
| Dependency | rosetta-mcp, exact pin on the matching release (in repo) |
| Entry point | `ims-mcp` → `rosetta_mcp.server:main` (legacy alias command) |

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
| Distribution | Rosetta CLI publish → RAGFlow; or via plugin trees |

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
| Type checking | mypy >=2.1.0,<2.2 (strict, via mypy.ini) |
| Pre-commit hook | scripts/pre_commit.py + .githooks/ |
| CI/CD | GitHub Actions (.github/workflows/) |
| Change detection | MD5 hash per file (CLI incremental publish) |
