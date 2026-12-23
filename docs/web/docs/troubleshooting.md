---
layout: docs
title: Troubleshooting
permalink: /docs/troubleshooting/
---

# Troubleshooting

**Who is this for?** Anyone blocked while using or developing Rosetta.

**When should I read this?** When something isn't working and you need a quick fix.

Most sections below are MCP-specific (connection, OAuth, server issues) — if you installed via a plugin, these don't apply to you; skip to [Agent Not Using Rosetta](#agent-not-using-rosetta).

---

## Connection & Authentication (MCP)

**OAuth prompt does not appear**
- Restart your IDE and retry the connection
- Confirm your IDE supports HTTP MCP transport (see [Quick Start](/rosetta/docs/quickstart/))
- Some IDEs require manually triggering auth (Claude Code: `/mcp` > select Rosetta > Authenticate)

**MCP server shows as disconnected**
- Open your IDE's MCP settings and verify the Rosetta server entry exists
- Check that the endpoint URL is exactly `https://mcp.rosetta.griddynamics.net/mcp`
- Restart the IDE. Some IDEs need a full restart after config changes

**Agent suddenly stops following Rosetta rules**
- MCP OAuth tokens expire. When this happens, the MCP connection silently degrades: tools still appear but the agent stops receiving instructions
- Re-authenticate: trigger the OAuth flow again through your IDE's MCP settings
- In Claude Code: `/mcp` > select Rosetta > Authenticate
- `codex mcp login Rosetta`

## Agent Not Using Rosetta

**If you installed via a plugin:**
- Check for a conflicting plugin installed alongside Rosetta (JUXT, Superpowers, GSD, AI-DevKit) — see [Plugins](/rosetta/docs/plugins/)
- Verify the plugin is actually installed and enabled in your IDE's plugin/marketplace settings
- Reinstall: standalone plugins need a fresh zip extraction on upgrade, they don't auto-update

**If you installed via MCP (agent ignores Rosetta tools entirely):**
- Confirm the MCP server shows as connected in your IDE's MCP settings
- Add a [bootstrap rule](/rosetta/docs/installation/) to your project. This is the universal fallback for any IDE or agent that doesn't reliably read MCP server prompts
- Download [mcp-files-mode.md](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/rules/mcp-files-mode.md?plain=1) and place it in your IDE's instruction file (see [MCPs Installation](/rosetta/docs/mcps/#step-2-add-bootstrap-rule) Step 2 for paths)

**Agent used Rosetta before but stopped (MCP)**
- Check re-authentication (see above)
- Verify the model hasn't changed. Auto model selection often picks models that don't follow MCP instructions well
- Re-add the bootstrap rule if it was removed

**Untested IDE or agent**
- Not every IDE/agent has been validated with Rosetta. If yours isn't listed in [Quick Start](/rosetta/docs/quickstart/), it may not invoke MCP tools reliably
- The bootstrap rule works as a fallback for any agent that reads project-level instruction files
- If neither MCP nor bootstrap works, your IDE/agent may not support the required capabilities. Open an [issue](https://github.com/griddynamics/rosetta/issues)

## Model Selection

**Wrong model causes poor or inconsistent results**

Use **Sonnet 5.6 medium**, **GPT-6.1-terra-medium**, **GPT-6-luna-high**, **gemini-4-hydrogen-high**, **gemini-3.8-flash-high** or newer models. Avoid Auto model selection. Weaker models skip tool calls, hallucinate instructions, or ignore loaded rules entirely (plugin or MCP).

**Claude Code: agents that use Opus fail with a 400 error**

Claude Opus 5.6 requires 30-day data retention. In a zero-data-retention organization without Anthropic's authorization, the API rejects it.

Build the plugins with Opus 5.5 instead, as in [Build customized plugins: Replace models](/rosetta/docs/plugins/#replace-models). Put this block in the profile file of both `rosetta` and `rosetta-light`:

```json
{ "modelOverrides": { "claude": { "opus": "claude-opus-5-5", "sonnet": "claude-sonnet-5-6", "haiku": "claude-haiku-5-5" } } }
```

The block changes the agent and subagent models. The text of `adhoc-flow` and the `coding-agents-farm` skill still names Opus 5.6.

## Slow or Empty Responses (MCP)

- Check your network can reach your Rosetta MCP host
- Rosetta Server (RAGFlow) may be temporarily unavailable. Retry after a few minutes
- Large repositories take longer on first initialization. This is expected

---

## For Contributors

For full local development setup, see the [Developer Guide](/rosetta/docs/developer-guide/).

### Local Development Setup

**"OPENAI_API_KEY not set" or missing environment variables**
- Copy the dev environment file: `cp .env.dev .env`
- Edit `.env` and fill in your API keys

**"Port is already in use"**
- Find what's using it: `lsof -i :<port>`
- Kill the process: `kill <PID>`

### Publishing

Read more about CLI commands and change detection in [MCP Architecture — Rosetta CLI](/rosetta/docs/mcp-architecture/#rosetta-cli).

**"No changes detected"**
- Files are unchanged since last publish. This is working as intended
- Use `--force` flag to republish all files

**"Connection refused" or "Authentication failed"**
- Verify Rosetta Server (RAGFlow) is running
- Check that `.env` has the correct server URL and credentials (`cp .env.dev .env` if starting fresh)
- Run: `uvx rosetta-cli@latest verify` to test connectivity

### Parser Failures

Documents can fail parsing during ingestion. To diagnose:

1. Open RAGFlow UI
2. Navigate to the dataset, then the specific file
3. Look for a small green or red dot next to the file
4. Click the dot to see the parsing error details

Common causes: unsupported file format, oversized documents, malformed markdown.

---

## Still Stuck?

- Run the `post-mortem` skill (`/post-mortem`) on a failed run — or anything you'd like to work better. It root-causes the behavior, recommends fixes, and can draft a sanitized issue that is submitted only with your explicit approval
- [Open an issue](https://github.com/griddynamics/rosetta/issues)
- [rosetta-support@griddynamics.com](mailto:rosetta-support@griddynamics.com)
