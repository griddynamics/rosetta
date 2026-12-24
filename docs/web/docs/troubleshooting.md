---
layout: docs
title: Troubleshooting
permalink: /docs/troubleshooting/
---

# Troubleshooting

**Who is this for?** Anyone blocked while using or developing Rosetta.

**When should I read this?** When something isn't working and you need a quick fix.


## Agent Not Using Rosetta

- Check for a conflicting plugin installed alongside Rosetta (JUXT, Superpowers, GSD, AI-DevKit) — see [PLUGINS.md](/rosetta/docs/plugins/)
- Verify the plugin is actually installed and enabled in your IDE's plugin/marketplace settings
- Reinstall: standalone plugins need a fresh zip extraction on upgrade, they don't auto-update

**Untested IDE or agent**
- Not every IDE/agent has been validated with Rosetta. If yours isn't listed in [QUICKSTART.md](/rosetta/docs/quickstart/), it may not load Rosetta reliably
- The bootstrap rule ([INSTALLATION.md](/rosetta/docs/installation/)) works as a fallback for any agent that reads project-level instruction files
- If neither the plugin nor the bootstrap rule works, your IDE/agent may not support the required capabilities. Open an [issue](https://github.com/griddynamics/rosetta/issues)

## Model Selection

**Wrong model causes poor or inconsistent results**

Use **Sonnet 5.6 medium**, **GPT-6.1-terra-medium**, **GPT-6-luna-high**, **gemini-4-hydrogen-high**, **gemini-3.8-flash-high** or newer models. Avoid Auto model selection. Weaker models skip tool calls, hallucinate instructions, or ignore loaded rules entirely.

**Claude Code: agents that use Opus fail with a 400 error**

Claude Opus 5.6 requires 30-day data retention. In a zero-data-retention organization without Anthropic's authorization, the API rejects it.

Build the plugins with Opus 5.5 instead, as in [Build customized plugins: Replace models](/rosetta/docs/plugins/#replace-models). Put this block in the profile file of both `rosetta` and `rosetta-light`:

```json
{ "modelOverrides": { "claude": { "opus": "claude-opus-5-5", "sonnet": "claude-sonnet-5-6", "haiku": "claude-haiku-5-5" } } }
```

The block changes the agent and subagent models. The text of `adhoc-flow` and the `coding-agents-farm` skill still names Opus 5.6.

---

## For Contributors

For full local development setup, see the [Developer Guide](/rosetta/docs/developer-guide/).

---

## Still Stuck?

- Run the `post-mortem` skill (`/post-mortem`) on a failed run — or anything you'd like to work better. It root-causes the behavior, recommends fixes, and can draft a sanitized issue that is submitted only with your explicit approval
- [Open an issue](https://github.com/griddynamics/rosetta/issues)
- [rosetta-support@griddynamics.com](mailto:rosetta-support@griddynamics.com)
