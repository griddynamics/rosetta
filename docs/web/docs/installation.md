---
layout: docs
title: Installation
permalink: /docs/installation/
---

# Installation

**Who is this for?** Complete setup reference for all installation modes.
**When should I read this?** When you need the full picture: plugins or offline. For the fastest path, see [Quick Start](/rosetta/docs/quickstart/).

> [!WARNING]
> You must receive prior approval from your manager and company to use Rosetta.

> [!WARNING]
> Use **Sonnet 5.6 medium**, **GPT-6.1-terra-medium**, **GPT-6-luna-high**, **gemini-4-hydrogen-high**, **gemini-3.8-flash-high** or newer models. Avoid Auto model selection.

> [!NOTE]
> There will be conflict if you have similar plugins installed: JUXT, Superpowers, GSD, AI-DevKit. Use the ones you have the most experience with.

---

## Choose Your Mode

|                    | Plugin                               | Offline                                      |
| ------------------ | ------------------------------------ | -------------------------------------------- |
| Setup              | IDE-specific install or extract zip  | Download zip, copy files                     |
| Local dependencies | None                                 | None                                         |
| Network            | Download only                        | No network needed (with local models)        |
| Best for           | Most users — recommended             | Very rarely needed — developing Rosetta itself, or a plugin genuinely unavailable |

## Step 1: Install

Pick one mode and follow its section. Start with Plugin.

### Plugin-Based Installation

Rosetta publishes plugins for supported IDEs. Each plugin installs the full Rosetta instruction set locally. Every plugin supports two installation methods:

- **Marketplace** — managed install from a plugin marketplace. Easier; preferred when available.
- **Standalone** — manual zip extraction into your repo. For agents without a marketplace path, or environments that block external marketplaces.

Rosetta ships as two plugins: `rosetta` and its lightweight twin `rosetta-light`. The steps below install `rosetta`, which is what most people want. Install one of them, never both. See [Plugins](/rosetta/docs/plugins/#which-plugin-do-i-install) for the choice. To add your organization's instructions, see [Build customized plugins](/rosetta/docs/plugins/#build-customized-plugins).

<details markdown="1">
<summary><b>Claude Code</b></summary>

### Claude Code

#### Marketplace

```sh
claude plugin marketplace add griddynamics/rosetta
claude plugin install rosetta@rosetta
```

</details>

<details markdown="1">
<summary><b>Cursor</b></summary>

### Cursor

#### Marketplace

> [!NOTE]
> To add the plugin you need to have the appropriate Cursor plans, such as Teams and Enterprise.

To import the Rosetta GitHub repository to your team/company internal marketplace:

* Use the following repository: https://github.com/griddynamics/rosetta

For detailed setup instructions, see the Cursor documentation:

* https://cursor.com/docs/plugins#team-marketplaces

**ALTERNATIVE**: Plugins installed in Claude Code are automatically available in Cursor.

> [!WARNING]
> Cursor automatically detects and uses Claude Code plugins. To avoid duplicate tools, commands, and context, do not install the same plugin separately in both Claude Code and Cursor. If you don't want Cursor to pick up Claude Code plugins at all, go to **Cursor Settings → Rules, Skills, Subagents** and turn off **Include third-party Plugins, Skills, and other configs**.

#### Standalone

1. Download `rosetta-cursor-standalone-<version>-<date>.zip` from the [latest release](https://github.com/griddynamics/rosetta/releases/latest).
2. Extract the archive contents into your repository.
3. Verify you can see a file `.cursor/agents/architect.md`. Ensure there are no `.cursor/.cursor` folders.

</details>

<details markdown="1">
<summary><b>GitHub Copilot</b></summary>

### GitHub Copilot

GitHub Copilot runs in VS Code and JetBrains. Use **Marketplace** install when available; **Standalone** is a fallback for either IDE.

#### Marketplace (VS Code and JetBrains)

1. In VS Code settings, add `https://github.com/griddynamics/rosetta` to `chat.plugins.marketplaces`. In JetBrains, add the same URL under the GitHub Copilot plugin's marketplace setting (menu path may vary by IDE version).
2. Open the Copilot chat panel, click the settings gear icon to open agent customizations.
3. Click **Browse Marketplaces**, then **install** for `rosetta`.

<img src="/rosetta/assets/images/vscode-add-marketplaces.png" alt="Add marketplaces to VS Code" width="710"/>

<img src="/rosetta/assets/images/vscode-open-customizations.png" alt="Open agent customizations" width="710"/>

<img src="/rosetta/assets/images/vscode-install-plugins.png" alt="Install plugins" width="710"/>

#### Standalone (VS Code and JetBrains) — fallback

Use when your Marketplace/plugin catalog isn't available, or to avoid a live registry dependency.

> [!NOTE]
> The standalone installation is also detected by VS Code, so installing Rosetta through the standalone and marketplace methods will result in duplicate tools, commands, and context.

1. Download `rosetta-copilot-standalone-<version>-<date>.zip` from the [latest release](https://github.com/griddynamics/rosetta/releases/latest).
2. Extract the archive contents into your repository.
3. Verify you can see a file `.github/agents/architect.agent.md`. Ensure there are no `.github/.github` folders.

</details>

<details markdown="1">
<summary><b>Codex</b></summary>

### Codex

> [!NOTE]
> Codex plugins currently support hooks, MCPs, and skills only (as of April 2026).

#### Standalone

1. Download `rosetta-codex-<version>-<date>.zip` from the [latest release](https://github.com/griddynamics/rosetta/releases/latest).
2. Extract the archive contents into your repository.
3. Enable hooks:

   ```sh
   codex features enable hooks
   ```

</details>

<details markdown="1">
<summary><b>Antigravity</b></summary>

### Antigravity

One plugin serves Antigravity 2.0, Antigravity CLI, and Antigravity IDE.

#### Standalone

1. Download `rosetta-antigravity-<version>-<date>.zip` from the [latest release](https://github.com/griddynamics/rosetta/releases/latest).
2. Create the folder `.agents/plugins/rosetta/` at your workspace root.
3. Extract the archive contents into it.
4. Verify you can see a file `.agents/plugins/rosetta/plugin.json`. Ensure there are no `.agents/plugins/rosetta/rosetta-antigravity` folders.

For all workspaces instead of one, extract into `~/.gemini/config/plugins/rosetta/` — same contents.

</details>

<details markdown="1">
<summary><b>OpenCode</b></summary>

### OpenCode

Requires OpenCode v2 (the plugin uses the v2 plugin API; checked on 2.5.1).

#### Standalone

1. Download `rosetta-opencode-<version>-<date>.zip` from the [latest release](https://github.com/griddynamics/rosetta/releases/latest).
2. Extract it to a temporary folder.
3. Copy its `.opencode/` folder into your project root. If the project already has `.opencode/`, merge the folders.
4. Verify you can see a file `.opencode/plugins/rosetta.js`, then restart OpenCode.

For all projects instead of one, copy the contents of `.opencode/` into `~/.config/opencode/` (or `$XDG_CONFIG_HOME/opencode/`). Install in one place only. With both copies, our check on 2.5.1 showed the bootstrap once, with the global path. The OpenCode docs say a project skill replaces a global skill with the same name, so two different Rosetta versions can mix.

Start a workflow by naming its skill in the prompt, for example `@coding-flow add password reset`. On OpenCode the Rosetta workflows are skills (`.opencode/skills/*-flow/`), so there are no `/` commands. The OpenCode skills docs say that mentioning `@skill-id` in the prompt loads that skill.

To update or uninstall, first delete the files of the installed version: `.opencode/plugins/rosetta.js`, `.opencode/rules/`, and the Rosetta folders in `.opencode/skills/` and files in `.opencode/agents/`. The release zip lists them (`unzip -l rosetta-opencode-<version>-<date>.zip`). Then copy the new version. If you copy a new version over an old one, files that the new release removed stay, and OpenCode still loads them.

</details>

### Offline Installation

Very rarely needed today — plugins cover the same "no server, no live connection" need for virtually everyone. Mainly used when developing Rosetta itself, or in the rare case a plugin genuinely isn't available for your IDE.

1. Download `instructions.zip` from the [latest release](https://github.com/griddynamics/rosetta/releases/latest)
2. Extract to `instructions/` in your repository or workspace
3. Copy the contents of [local-files-mode.md](https://github.com/griddynamics/rosetta/blob/main/instructions/r3/core/rules/local-files-mode.md?plain=1) into your IDE's instruction file (keep frontmatter!):

| IDE                        | Destination                           |
| -------------------------- | ------------------------------------- |
| Cursor                     | `.cursor/rules/local-files-mode.mdc`  |
| Claude Code                | `.claude/claude.md`                   |
| Windsurf                   | `.windsurf/rules/local-files-mode.md` |
| VS Code / GitHub Copilot   | `.github/copilot-instructions.md`     |
| GitHub Copilot (JetBrains) | `.github/copilot-instructions.md`     |
| JetBrains Junie            | `.junie/guidelines.md`                |
| Antigravity                | `.agents/rules/local-files-mode.md`   |
| OpenCode                   | `AGENTS.md`                           |

For full version: download additional enterprise instructions from respective repositories.

## Step 2: Verify

Ask the agent:

```
What can you do, Rosetta?
```

The agent should follow Rosetta's prompts and list its workflows:

<img src="/rosetta/assets/images/Rosetta-ProperResponse.png" alt="Rosetta proper response" width="355"/> <img src="/rosetta/assets/images/Rosetta-ProperResponse-Copilot.png" alt="Rosetta proper response" width="300"/>

## Step 3: Initialize Repository

Run once per repository after installation:

**Greenfield (new repository):**
```
Initialize this repository using the respective Rosetta workflow, this is a new repository, target tech stack: ..., target architecture: ..., business context: ...
```

**Brownfield (existing repository):**

Ask the agent to initialize the repository:

```
Initialize this repository using the respective Rosetta workflow
```

Optionally, add details to that same request. If your workspace contains multiple repositories:

```
Initialize this repository using the respective Rosetta workflow, this is a composite workspace
```

To tell the agent where dead code or existing specs live:

```
Initialize this repository using the respective Rosetta workflow, dead code is in <path>, existing specs are in <path>
```

The agent runs a six-phase workflow (see [Usage Guide — Init Workspace](/rosetta/docs/usage-guide/#workflows) for details):

1. **Context** — detect workspace mode and build file inventory
2. **Discovery** — produce TECHSTACK.md, CODEMAP.md, DEPENDENCIES.md
3. **Code graph**: choose a code navigation backend (built-in CODEMAP.md, LSPs, Graphify, or GitNexus)
4. **Documentation** — create CONTEXT.md, ARCHITECTURE.md, IMPLEMENTATION.md, ASSUMPTIONS.md
5. **Questions** — clarifying questions about gaps and assumptions
6. **Verification** — completeness check and catch-up for missed artifacts

> [!NOTE]
> **Composite workspaces:** init each repository separately, then init at the workspace level with "This is composite workspace" appended.
> **Dead code or existing specs:** mention their location in the prompt to save time.

### Workspace Files Created

After initialization, Rosetta maintains these files in your repository. Read more about their purpose in [Architecture — Workspace Files](/rosetta/docs/architecture/#workspace-files).

**Committed to SCM:**

- `gain.json` - SDLC setup and Rosetta file locations
- `docs/CONTEXT.md` - business context (no technical details)
- `docs/ARCHITECTURE.md` - architecture and technical requirements
- `docs/TECHSTACK.md` - tech stack of all modules
- `docs/DEPENDENCIES.md` - dependencies of all modules
- `docs/CODEMAP.md` - code map of workspace
- `docs/TODO.md` - improvements, feature requests, TODOs (created when needed)
- `docs/ASSUMPTIONS.md` - assumptions and unknowns (created when needed)
- `docs/REQUIREMENTS/*` - original requirements with INDEX.md (optional)
- `agents/IMPLEMENTATION.md` - current implementation state (the only changelog)
- `agents/MEMORY.md` - root causes of errors and lessons learned
- `plans/<FEATURE>/<FEATURE>-PLAN.md` - execution plans
- `plans/<FEATURE>/<FEATURE>-SPECS.md` - tech specs
- `refsrc/INDEX.md` - index of reference documentation (only refsrc file committed)

**Excluded from SCM:**

- `refsrc/*` (except INDEX.md) - reference knowledge files
- `agents/TEMP/<FEATURE>` - temporary implementation files

## Upgrading

- **Plugins (marketplace):** Usually upgrade automatically. For Claude Code:

  ```sh
  claude plugin marketplace update rosetta
  claude plugin update rosetta@rosetta
  ```

- **Plugins (standalone):** Redownload the zip from [releases](https://github.com/griddynamics/rosetta/releases/latest) and replace the extracted files (install again).
- **Offline:** Download the latest `instructions.zip` from [releases](https://github.com/griddynamics/rosetta/releases/latest) and replace the contents of `instructions/`.

**Coming from the Rosetta MCP server:**

1. Disable the Rosetta MCP entry in your IDE.
2. Remove the `mcp-files-mode` rule, or its content, from your IDE's instruction file.
3. Install the [plugin](#plugin-based-installation), or use [Offline Installation](#offline-installation).

**Coming from R2 offline files:** also replace the `local-files-mode.md` content you copied into your IDE's instruction file with the current file (step 3 of [Offline Installation](#offline-installation)). The old content points to `instructions/r2/`.

**Still building R2 plugins:** use `npx -y rosettify-plugins@3.5.11 --release r2` on a checkout of the `mcp-final` tag. Later generator versions do not accept `r2`.

## Uninstalling

**Plugins:**

- **Claude Code:** `claude plugin uninstall rosetta@rosetta`
- **Cursor (marketplace):** Remove the Rosetta plugin from your Cursor team/company marketplace install.
- **Cursor (standalone):** Delete the extracted `.cursor/` plugin files from the repository.
- **VS Code / GitHub Copilot (marketplace):** Remove the Copilot agent plugin.
- **VS Code / JetBrains / GitHub Copilot (standalone):** Delete the extracted `.github/` plugin files from the repository.
- **Codex:** Delete the extracted plugin files from the repository

**Offline:**

- Delete the `instructions/` directory and the IDE instruction file content you added

## Related Docs

- [Plugins](/rosetta/docs/plugins/) - plugin contents and capabilities
- [Quick Start](/rosetta/docs/quickstart/) - fastest path to a working setup
- [Overview](/rosetta/docs/overview/) - mental model and terminology
- [Troubleshooting](/rosetta/docs/troubleshooting/) - common issues and fixes
