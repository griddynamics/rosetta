---
name: opencode
description: OpenCode terminal-based AI coding assistant with workspace config files, agents, commands, skills, tools, plugins.
---

# OpenCode - Commands, Subagents, Skills, Tools, Plugins, Rules Configuration Guide - 2026

## Overview

OpenCode: Terminal-based AI coding assistant with workspace config files, agents, commands, skills, tools, plugins.

**⚠️ CRITICAL: `AGENTS.md` = ROOT CORE RULES FILE**

**Version:** This guide is for OpenCode V2. Evidence levels:
- **Checked** - OpenCode 2.5.1, macOS, `opencode run --standalone`, mock model server: plural folders `agents/`, `skills/`, `plugins/*.js`; V2 plugin export; `context` hook; global folder; agent `model` format.
- **Docs** - OpenCode docs (opencode.ai/docs), read 2026-12-21, not checked live.
- **Design note** - stated in the Rosetta OpenCode plugin design, not in the 2.5.1 check list.
- **Not marked** - older guide content. Not checked on V2.

**Workspace Config Locations:**
- `AGENTS.md` - ROOT INSTRUCTIONS (bootstrap, always applied)
- `opencode.json` - Project settings/config
- `.opencode/agents/` - Custom agents (checked)
- `.opencode/commands/` - Custom commands (docs)
- `.opencode/skills/<name>/SKILL.md` - Agent skills (checked)
- `.opencode/plugins/` - Plugins, V2 API (`*.js` checked)
- Global folder: `$XDG_CONFIG_HOME/opencode/`, default `~/.config/opencode/`. Same layout without `.opencode/` (checked for agents, skills, `plugins/*.js`).

**Legacy singular folders (docs, migrate-v1):** V2 still discovers `agent/`, `command/`, `skill/`, `plugin/` (also `mode/`, `modes/` for agents). Use the plural names for new files.

**Not a native folder (design note):** OpenCode does not load `.opencode/rules/` by itself. To use files there, point to them from a plugin (checked: a `context` hook can announce their path) or from the `instructions` field (not checked).

**Architecture:** Two-level agent hierarchy
- **Primary agents** - Main assistants (Build, Plan, custom)
- **Subagents** - Specialized assistants (General, Explore, custom)

---

## Root Config (AGENTS.md)

**Location:** `AGENTS.md` (project root)

**Purpose:** Bootstrap, core rules, always read first, shared via git

**Contains:** Project context, structure, code standards, workflows, references to custom config

**Fallback:** `CLAUDE.md` (Claude Code compatibility)

**External instructions:** Use `instructions` field in `opencode.json` to reference files/patterns (glob support, remote URLs)

---

## Project Config (opencode.json)

**Location:** `opencode.json` (project root)

**Format:** JSON/JSONC

**Example:**

```json
{
  "$schema": "https://opencode.ai/config.json",
  "model": "anthropic/claude-sonnet-5-5",
  "small_model": "anthropic/claude-haiku-5-5",
  "default_agent": "build",
  "instructions": ["CONTRIBUTING.md", "docs/*.md"],
  "share": "manual",
  "autoupdate": true,
  "permission": {
    "edit": "allow",
    "bash": {
      "git push": "ask",
      "git status": "allow",
      "*": "ask"
    },
    "skill": "ask",
    "webfetch": "allow"
  },
  "formatter": {
    "prettier": { "disabled": true },
    "custom": {
      "command": ["npx", "prettier", "--write", "$FILE"],
      "extensions": [".js", ".ts"]
    }
  }
}
```

---

## Custom Agents

**Location:** `.opencode/agents/<name>.md` (checked); global `~/.config/opencode/agents/` (checked)

**Format:** Markdown with YAML frontmatter; the body is the agent's system prompt (docs)

**Types:**
- `mode: primary` - Main assistants
- `mode: subagent` - Specialized (invoked by primary or `@mention`)

**Built-in:**
- Primary: **Build** (default, all tools), **Plan** (restricted, analysis)
- Subagent: **General** (research), **Explore** (fast codebase)

**Example:** `.opencode/agents/code-reviewer.md`

```markdown
---
description: Reviews code for best practices, security, maintainability
mode: subagent
model: anthropic/claude-sonnet-5-5
---

Senior code reviewer. Focus on:
- Security vulnerabilities
- Performance bottlenecks
- Code quality issues
- Test coverage gaps

Provide severity levels (Critical/High/Medium/Low) with line numbers and actionable fixes.
```

**Config fields (V2, docs):** `name` (optional; overrides the path-derived ID), `description`, `mode` (`primary`/`subagent`/`all`), `model`, `permissions`, `steps`, `hidden`, `color`, `disabled`, `request`.

**`model` (checked):** MUST be `provider/model` (docs: optional `#variant`). Otherwise OpenCode does not load the agent and shows no error. With `provider/model` for a provider that is not configured, the agent is listed, but a call to it reports success and sends no model request. Omit `model` to use the session model.

**V1 fields (docs, migrate-v1):** `temperature`, `top_p`, `prompt`, `permission`, `tools`, `disable`, `maxSteps` are deprecated. A file with only V1 fields is still read as V1. A file with any of `permissions`, `request`, `system`, `disabled` is read as V2, and its V1 fields are ignored with a log warning. Do not mix the two formats in one file.

**Invocation:**
- Primary: Tab cycles between primary agents
- Subagent: `@agent-name` syntax or automatic by primary

---

## Custom Commands

**Location:** `.opencode/commands/` (docs); global `~/.config/opencode/commands/` (docs)

**Format:** Markdown with YAML frontmatter

**Invocation:** `/command-name`

**Example:** `.opencode/commands/test.md`

```markdown
---
description: Run tests with coverage
agent: build
---

Run full test suite with coverage. Show failures and suggest fixes.
```

**Features Example:** `.opencode/commands/review-changes.md`

```markdown
---
description: Review file changes with test results
agent: plan
---

Review recent changes for $1 component:

File content:
@src/components/$1.tsx

Recent commits:
!`git log --oneline -5 -- src/components/$1.tsx`

Test results:
!`npm test -- $1`

Analyze: $ARGUMENTS
```

**Features:**
- **Args:** `$ARGUMENTS` (all args), `$1`, `$2`, `$3` (positional)
- **Shell:** `!`command`` (inject output)
- **Files:** `@filepath` (include content)

**Config fields:**
- `description` - Brief description
- `template` - Required (JSON config only)
- `agent` - Which agent executes
- `subtask` - Force subagent invocation
- `model` - Override model

---

## Agent Skills

**Location:** `.opencode/skills/<name>/SKILL.md` (checked); global `~/.config/opencode/skills/` (checked)
- Compatibility (docs): `.claude/skills/`, `.agents/skills/`; global `~/.claude/skills/`, `~/.agents/skills/`. Project sources are searched from the current folder up to the filesystem root.
- Same skill ID in project and global (docs): the project skill loads.

**Invocation:**
- Automatic: the model calls the `skill` tool with the exact, case-sensitive ID (checked: the next model request carries the skill body).
- Manual: mention `@skill-id` in the prompt (docs; not checked in the TUI; `opencode run` sends `@skill-id` and `/skill-id` to the model as plain text).

**Example:** `.opencode/skills/git-release/SKILL.md`

```markdown
---
name: git-release
description: Create consistent releases and changelogs
---

## What I do
- Draft release notes from PRs
- Propose version bump
- Provide `gh release create` command

## When to use
Preparing tagged release. Ask if versioning unclear.
```

**Config fields (V2, docs):**
- Skill ID comes from the folder path. `name` is an optional display label.
- `description` - needed for discovery; a skill without it is not listed to the model.
- `metadata.opencode/autoinvoke: false` or `disable-model-invocation: true` - hide the skill from the model's list (`opencode/autoinvoke` wins if both are set).
- Recommended ID: lowercase kebab-case, 1-64 chars. V2 does not enforce this pattern, a `name`/folder match, or a description length limit.

**Permissions:** Pattern-based with `allow`, `ask`, `deny`. Per-agent override via `permission.skill`. Disable with `tools.skill: false`. (In agent configuration, `permission` and `tools` are V1 fields; see Tools & Permissions.)

---

## Custom Tools

**V2 (docs):** A plugin registers, updates, and removes tools in its `setup` with `ctx.tool.transform`. Not checked.

**V1 (not verified on V2):** file tools in `.opencode/tool/` built with `tool()` from `@opencode-ai/plugin`. The V2 docs pages `custom-tools` and `migrate-v1` do not mention this folder.

---

## Plugins

**Location:** `.opencode/plugins/` (checked: `*.js`); global `~/.config/opencode/plugins/` (checked)

**API:** V2 only. A V1 plugin is rejected by the V2 loader (checked). Docs: "V1 plugin implementations do not run in V2"; port them (migrate-v1). The V1 form is a named export of an async function that returns a hook map (for example `"tool.execute.before"`); do not use it.

**Shape (checked):** default export of an object with `id` and `setup(ctx)`. `ctx.session.hook("context", fn)` runs `fn` before every agent-loop model request, also in subagent child sessions, and not before title requests. Text pushed to `event.system` reaches the model once per request.

**Example (checked shape):** `.opencode/plugins/example.js`

```javascript
export default {
  id: 'example',
  async setup(ctx) {
    await ctx.session.hook('context', (event) => {
      event.system.push({ type: 'text', text: 'Extra system context.' });
    });
  },
};
```

**Notes:**
- `import.meta.url` is the plugin's real file location (checked). Use it to find files next to the plugin; the same file then works in a project and in the global folder.
- A plugin that imports only `node:` built-ins needs no install step (design note). Package dependencies: not checked on V2.
- Docs also show TypeScript plugins in a folder (`.opencode/plugins/example/index.ts`, `Plugin.define({ id, setup })` from `@opencode/plugin`). Not checked.
- Not checked: other V2 hooks, behavior after `/clear` or compaction, Windows.

---

## Tools & Permissions

**V1 form below.** In agent configuration, the V2 docs list `permission` and `tools` as legacy fields, and list `permissions` as a V2 field. The config pattern below is V1 form and is not checked on V2.

**Built-in tools:** `bash`, `edit`, `write`, `read`, `grep`, `glob`, `list`, `lsp`, `patch`, `skill`, `todowrite`, `todoread`, `webfetch`, `question`, `multiedit`

**Notes:**
- `edit` permission covers `write`, `patch`, `multiedit`
- `todowrite`/`todoread` disabled for subagents by default
- Default `.env` files denied

**Permission levels:** `allow`, `ask`, `deny`

**Patterns:** `*` and `?` wildcards supported. Last matching rule wins.

**Config pattern:**

```json
{
  "tools": {
    "write": true,
    "bash": true,
    "mymcp_*": false
  },
  "permission": {
    "edit": "ask",
    "bash": {
      "git push": "ask",
      "git status": "allow",
      "*": "deny"
    },
    "skill": {
      "internal-*": "deny",
      "experimental-*": "ask",
      "*": "allow"
    },
    "webfetch": "ask",
    "doom_loop": "ask",
    "external_directory": "ask"
  },
  "agent": {
    "build": {
      "tools": { "write": true },
      "permission": {
        "bash": { "git push": "allow" },
        "skill": { "internal-*": "allow" }
      }
    }
  }
}
```

**Wildcards:** `*` (zero or more chars), `?` (one char)

---

## MCP Servers

**⚠️ WARNING:** MCP adds significant context. Use sparingly.

**OAuth:** Automatic on 401. Use `oauth: {}` for auto-detection or `oauth: {clientId, clientSecret, scope}` for pre-registered credentials. Set `oauth: false` for API keys.

**Config:**

```json
{
  "mcp": {
    "local-mcp": {
      "type": "local",
      "command": ["npx", "-y", "my-mcp-command"],
      "enabled": true,
      "environment": { "MY_VAR": "value" },
      "timeout": 5000
    },
    "remote-mcp": {
      "type": "remote",
      "url": "https://mcp.example.com",
      "enabled": true,
      "headers": { "Authorization": "Bearer KEY" },
      "timeout": 5000
    },
    "oauth-mcp": {
      "type": "remote",
      "url": "https://mcp.example.com/mcp",
      "oauth": {
        "clientId": "{env:CLIENT_ID}",
        "clientSecret": "{env:CLIENT_SECRET}",
        "scope": "tools:read tools:execute"
      }
    }
  },
  "permission": { "my-mcp*": "ask" },
  "agent": {
    "my-agent": {
      "permission": { "my-mcp*": "allow" }
    }
  }
}
```

---

## File Structure

```
your-project/
├── AGENTS.md                     # ⚠️ ROOT (bootstrap)
├── opencode.json                 # Config
├── .opencode/
│   ├── agents/
│   │   ├── code-reviewer.md
│   │   └── test-generator.md
│   ├── commands/
│   │   ├── test.md
│   │   └── review.md
│   ├── skills/
│   │   └── git-release/
│   │       └── SKILL.md
│   └── plugins/
│       └── example.js            # V2 plugin
├── src/
└── tests/
```

---

## Resources

- [Agents](https://opencode.ai/docs/agents)
- [Commands](https://opencode.ai/docs/commands)
- [Skills](https://opencode.ai/docs/skills)
- [Custom Tools](https://opencode.ai/docs/custom-tools)
- [Plugins](https://opencode.ai/docs/plugins)
- [Tools](https://opencode.ai/docs/tools)
- [Permissions](https://opencode.ai/docs/permissions)
- [Rules (AGENTS.md)](https://opencode.ai/docs/rules)
- [MCP Servers](https://opencode.ai/docs/mcp-servers)
- [Config](https://opencode.ai/docs/config)
- [Migrate from V1](https://opencode.ai/docs/migrate-v1)
