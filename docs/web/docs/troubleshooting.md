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

Use **Sonnet 5.5 medium**, **GPT-6.1-terra-medium**, **GPT-6-luna-high**, **gemini-3.8-flash-high** or newer models. Avoid Auto model selection. Weaker models skip tool calls, hallucinate instructions, or ignore loaded rules entirely.

---

## For Contributors

For full local development setup, see the [Developer Guide](/rosetta/docs/developer-guide/).

---

## Still Stuck?

- Run the `post-mortem` skill (`/post-mortem`) on a failed run — or anything you'd like to work better. It root-causes the behavior, recommends fixes, and can draft a sanitized issue that is submitted only with your explicit approval
- [Open an issue](https://github.com/griddynamics/rosetta/issues)
- [rosetta-support@griddynamics.com](mailto:rosetta-support@griddynamics.com)
