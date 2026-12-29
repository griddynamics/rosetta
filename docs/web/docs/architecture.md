---
layout: docs
title: Architecture
permalink: /docs/architecture/
---

# Architecture

**Who is this for?** Contributors who need to understand how Rosetta works before changing it.

**When should I read this?** After [Overview](/rosetta/docs/overview/). Before touching instruction content, plugins, or folder structure.

For terminology (workflow, skill, rule, subagent, bootstrap, etc.), see [Overview — Key Concepts](/rosetta/docs/overview/#key-concepts).

---

## Two Repositories

Rosetta operates across two distinct repository types:

**Instructions repository** (this repo). Where common instructions are defined: skills, agents, workflows, rules, templates. Published for delivery via plugins. Maintained by instruction authors.

**Target repository** (any project). Where Rosetta is applied. The coding agent runs here, receives instructions via a plugin, and maintains workspace files (`docs/CONTEXT.md`, `agents/IMPLEMENTATION.md`, etc.). Maintained by developers using AI coding agents.

The instructions repo defines *how agents should behave*. The target repo is *where agents do the work*.

---

## System Overview

Plugins are the primary delivery mode: instructions are generated once and shipped as files inside the IDE. No server, no live connection at request time.

<img src="{{ '/assets/architecture/system-context.svg' | relative_url }}" alt="Rosetta system context" width="100%"/>

<sub>Arrows show instructions and artifacts moving toward the coding agent. Diagram source: [`docs/web/assets/architecture/system-context.d2`](https://github.com/griddynamics/rosetta/blob/main/docs/web/assets/architecture/system-context.d2).</sub>

Instructions flow at build time: the plugin generator reads the instructions repo and produces IDE-native plugin packages. Once installed, the agent works entirely from local files — Rosetta does not see or process your source code, by design.

Generator internals (model rewriting, per-IDE format, hooks bundling, standalone variants) are in [Development — Plugins](#plugins) below.

---

## Key Principles

**Inversion of control.** Rosetta is designed to not see or process source code or project data. It exposes guardrails, common best practices, and a menu of available instructions. The coding agent selects only what it needs; Rosetta delivers just those — keeping context lean and IP protected.

---

## Command Aliases

Command aliases are used exclusively for Rosetta resources (instructions). Workspace files in the target repository (`docs/CONTEXT.md`, `agents/IMPLEMENTATION.md`, etc.) are read directly from the filesystem. This boundary is intentional: when an agent sees a typed alias (`USE SKILL ...`, `READ RULE ...`), it knows it is loading Rosetta instructions through the active mode; when it reads a file, it knows it is working with target repository files.

Rosetta defines command aliases that work across all IDEs and coding agents. This serves three purposes:

- **Portability.** Same instructions work in Cursor, Claude Code, VS Code, JetBrains, and Codex. Native hook support is IDE-specific and must be validated separately.
- **Decoupling.** Instruction content is independent of how each mode loads files.
- **Authoring.** Workflows, skills, and rules reference each other through aliases, not tool calls.

| Alias                                                              | Semantics                                                                                            |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `USE SKILL <name>` / `READ SKILL <name>`                           | Activate skill (loads `SKILL.md`, acts on it) / load content only                                    |
| `READ SKILL FILE <subpath>` / `APPLY SKILL FILE <subpath>`         | Load / load+execute a file of the CURRENT skill; never names a skill (isolation is grammar-enforced) |
| `USE FLOW <name>.md` / `READ FLOW <name>.md`                       | Invoke a whole workflow / load without executing                                                     |
| `APPLY PHASE <file>.md` / `APPLY PHASE <file>.md STEP <names/ids>` | Load + fully execute the next phase body of a running workflow / execute only the named step blocks  |
| `USE FLOW <flow>.md TO APPLY PHASE <phase>.md`                     | Activate the flow's prerequisites and policy, then execute only that phase                           |
| `INVOKE SUBAGENT <name> to APPLY PHASE <file>.md`                  | Spawn the subagent and have it execute the phase under its assigned identity                         |
| `INVOKE SUBAGENT <name>` / `READ SUBAGENT <name>`                  | Spawn subagent / load its definition only                                                            |
| `READ RULE <file>.md` / `APPLY RULE <file>.md`                     | Load / load+execute a rule                                                                           |
| `LIST <path>`                                                      | Enumerate immediate children of a folder                                                             |
| `/rosetta`                                                         | Engage only the Rosetta flow                                                                         |

Verbs: `READ` = load into context; `APPLY` = load + fully execute; `USE`/`INVOKE` = activate. In plugin mode the typed aliases need NO mapping — they operate natively on the plugin files; the local mode file (`local-files-mode.md`: reads from `instructions/r3`) maps each alias to its mechanism.

## Bootstrap Flow

The runtime footprint is minimal: `bootstrap-alwayson.md` (core policies, `reasonable`, tasks, skill engagement, core files) plus exactly one mode file. The local mode file binds command aliases to its mechanisms; plugin mode needs no mapping because aliases operate natively on plugin files. Everything heavy loads on demand behind skills and workflows:

```
1. Agent starts: plugin or local `bootstrap-alwayson.md` loads

2. Rosetta Prep Steps (bound per mode file, once per session)
   ├── Plugin: USE SKILL load-project-context → USE SKILL hitl (`bootstrap-alwayson.md` auto-loaded)
   └── Local:  read bootstrap-alwayson.md → USE SKILL load-project-context → USE SKILL hitl

3. Routing — the user chooses the entry
   ├── plain request → lean path: `bootstrap-alwayson.md`; skills auto-engage per descriptions
   ├── /rosetta <request> → rosetta skill selects and hands off to the best workflow
   └── /<workflow> <request> → that workflow directly (bypasses rosetta)

4. Agent executes the workflow
   ├── Follows phases (Prepare → Research → Plan → Act → Validate); chains phase files via APPLY PHASE
   ├── Exception: `/coding-flow` sizes first; a SMALL change, and a MEDIUM one, goes word for word to one `engineer` subagent, without prep steps, phases and HITL gates (guardrails stay); for MEDIUM the subagent has an `architect` review its short plan before it writes code
   ├── Uses USE SKILL / INVOKE SUBAGENT / READ|APPLY RULE|TEMPLATE|SKILL FILE to load progressively
   ├── Delegates to subagents, tracks progress via built-in todo tasks
   │   (LARGE work adds the EXECUTION_CONTROLLER plan, backed by `rosettify`)
   └── Applies guardrails and HITL gates throughout
```

How the loaded pieces activate each other once the session is prepared:

<img src="{{ '/assets/architecture/instruction-model.svg' | relative_url }}" alt="Instruction composition at runtime" width="100%"/>

<sub>Arrows mean "loads or delegates to" through command aliases, not file includes. Diagram source: [`docs/web/assets/architecture/instruction-model.d2`](https://github.com/griddynamics/rosetta/blob/main/docs/web/assets/architecture/instruction-model.d2).</sub>

Requests are classified only when the user invokes `/rosetta`; a plain request legitimately runs lean.

---

## Versioning

Each individual solution component follows its own version (except major).

All plugins follow the same version.

Every change bumps each affected component (`src/<component>/**`; `instructions/**` or `plugins/**` → plugins) in the same commit, using `scripts/bump_versions.sh` (covers all components). Prefer patch; minor/major only when warranted. Package publish pipelines fail on an already-published version. A `version-guard` in each component's PR CI fails when the version its release would publish already exists (`.github/actions/version-unpublished`).

---

## Rosettify

Local CLI/MCP utility for AI coding agents and users. Purpose: deterministic local AI coding workflow execution and single entry point for Rosetta tooling in any project. All data and IP stays local — zero network calls during operation.

Published on npm as `rosettify`. Invoked via `npx -y rosettify@latest <command> [subcommand] [args]` or as a local MCP server (`rosettify --mcp`) over stdio.

**Requirements-first:** spec-before-code from `docs/REQUIREMENTS/rosettify/` (authoritative; code follows).

**Key points:**
- **Dual frontend.** One CLI and one MCP server backed by the same run delegates. Identical behavior in both modes.
- **Plan management** (current feature). `npx -y rosettify@latest plan <subcommand> <plan_file>` — create, track, and advance execution plans as local JSON files. Subcommands: `create`, `next`, `update_status`, `show_status`, `query`, `upsert`, `create-with-template`, `upsert-with-template`, `list-templates`, `move`. Work is dropped with the `removed` status (`update_status <step|phase> removed`): removed steps stay in the file, count as done for phase/plan status and `depends_on`, and never appear in `next`; `move` reorders a step or phase before/after another of the same kind.
- **Specs management** (current feature). `npx -y rosettify@latest specs <subcommand> <specs_file>` — author, query, validate, and approve a component's requirements as spec units stored in one JSON document per component. Subcommands: `add`, `get`, `query`, `update`, `delete`, `purge`, `implemented`, `approve`, `deprecate`, `restore`, `reopen`, `validate`, `graph`, `render`, `info`, `migrate`.
- **Transcript reading** (current feature). `npx -y rosettify@latest transcript <subcommand> <agent> <path>` reads one AI coding agent session log and returns a compact, addressable view. Purpose: let an agent or user check what a session did (cost, tools, skills, hooks, interventions) without reading the raw log.
  - Subcommands, in order of use: `stats` (first call: census of the session, one table per category, taken from the records so unknown tools, hooks and record types appear by name; duplicates, waits and what filled the context included), `extract` (summary: threads, turns, tokens, timing, files, tools, skills, hooks, warnings), `dig` (entries of an `area` at level `truncated` or `full`), `lookup` (search entries, refs and snippets; `--what tool|text|file|error|response|...` lists any kind of thing with name, content and time filters and sums; and/or `probes`, a verdict per caller-supplied check: `pass`, `fail`, `not_recorded`).
  - Input: `path` is the full path of the session's main file (a session id is not accepted; a subagent file is refused with the main file named); `agent` is `claude`, `codex`, `copilot` or `cursor` and must match the file format. Entries are addressed `<alias>:<pos>`; refs from `extract` feed `dig` and `lookup` areas.
  - Input: only the session JSONL (and the VS Code `.json` snapshot) is read by default. Other sources are read only with include switches (`include_sqlite`, `include_subagent_meta`, `include_tool_results`, `include_workspace_meta`).
  - `stats` runs the same engine as `extract` with `engine/census/` beside the collectors, so its `totals` equal the counts in the extract section `stats`. Tables that grow with the session (`timeline`, `responses`, `agent_prompts`) come only when `--sections` names them; `--format text` prints rows as lines, JSON stays the default.
  - Three render levels: `extract` overview, `dig --level truncated` (large values cut to `truncate_words`), `dig --level full` (complete values). Large fields are replaced by a descriptor or truncated.
  - Budget: soft `budget_bytes` (stats 20000, extract 25000, dig 28000). `stats` shares it between its tables and names in `more` the options that show the next rows. Over budget, `extract` cuts in a fixed order, lists each cut with the call that shows it, and sets `overflowed` when the uncut part alone is over. Guidance: a whole-session `extract` of a large session is over 30 KB, so call `stats` first, then select `extract` sections.
  - Per-agent dialects: one dialect module per agent under `src/commands/transcript/dialects/`; type lists, aliases, tool kinds, call roles, path classes and shell patterns are data tables under `src/commands/transcript/tables/`. A new type or tool kind is a row edit, not code.
  - Tokens only: usage is reported in tokens (`input`, `cache_read`, `cache_write`, `output`, `reasoning`, `peak_context`); prices and cost are computed by the caller, for which `stats --sections token_classes --context-steps` gives the sums per thread, model and price step. `stats --also` reads several sessions, one row each. A value the format does not record is absent and named in `warnings` (`not_recorded`).
  - Read-only: reads session files, never writes them.
- **Locked write cycle with backup chain.** Every plan write holds a `<file>.lock` directory (atomic `mkdir`) as a cross-process mutex. Inside the lock, a mutation renames the plan file to `<file>.bakNNN` (the rename only makes the backup), then writes the new content. The plan's `previous_version` field tracks the prior backup path. `create` never replaces an existing file: it fails with `plan_already_exists`. Up to 5 backups retained; bounded to 50 retries.
- **Template registry.** Two compiled-in template kinds (`create`, `upsert`) with strict bidirectional placeholder matching. Seed templates ship with the package.
- **Sequential phase enforcement.** `next` returns work from the earliest incomplete phase only; later phases are blocked until all earlier phases are done.
- **Static tool registry.** Each command is a `ToolDef` with name, description, input/output schema, CLI and MCP flags, and a typed run delegate.
- **No network calls.** All data stays local — safe for IP-sensitive projects.

---

## Rosettify Prompts

`rosettify-prompts` (npm; `src/rosettify-prompts/`) — prompt A/B/N bench against the Anthropic API. Runs N conversation variants ×`repetitions` concurrently; compares input/output/thinking tokens, cost, latency, stability. The `optimize` subcommand rewrites prompt/skill files in a single-session, loss-reviewed pipeline of seven steps (inventory & intent → actors, boundaries & contracts → execution & delegation → review, validation & failure hardening → patterns & simulation → aggressive compression → consistency & minimality). Dev/eval tool only — not shipped to end users, not in the runtime path. Config-driven (`evals.json`); needs `ANTHROPIC_API_KEY`.

---

## Curiocity

`curiocity` (npm; `src/curiocity/`) — evals/testing harness that drives interactive coding-agent CLIs (Claude Code, Codex) through a prompt over a real PTY, reads each CLI's native on-disk transcript as the source of truth, auto-answers the agent's genuine questions via LLM, then scores every run with deterministic checks + an LLM judge and gates CI on the aggregate. Used for CI/CD regression of the Rosetta plugin and for benchmarking agents. Case-driven (`--source <dir>` of `prompt.md`/`config.json`/`qna.md`/`evaluation.md`/`src.zip` folders); full design in [`src/curiocity/docs/architecture.md`](https://github.com/griddynamics/rosetta/blob/main/src/curiocity/docs/architecture.md).

---

## Instruction Structure

Instructions live in `/instructions/r3/` in the instructions repository. One top-level folder, `core`, holds everything and ships as the `rosetta` plugin. `plugins.json` declares which folders each plugin bundles. The generator can build several folders into several plugins ("plugin sets"). The catalog currently declares one.

```
/instructions/r3/
└── core/                  ← Skills, agents, workflows, always-on rules
    ├── skills/
    │   └── <name>/
    │       ├── SKILL.md
    │       ├── README.md    ← maintainer doc (never loaded at runtime)
    │       ├── references/
    │       └── assets/
    ├── agents/
    │   └── <name>.md
    ├── workflows/
    │   ├── <name>.md
    │   └── <name>-<phase>.md
    └── rules/
        └── <name>.md
```

A new folder is a new sibling folder here plus a `folders` entry of a set in `src/rosettify-plugins/plugins.json`.

**What `core` carries** (counted on `instructions/r3/`, distinct components after collapsing `~profile-lightweight-only~` variants):

| Set | Skills | Workflows | Workflow files | Rules | Agents |
| --- | ------ | --------- | -------------- | ----- | ------ |
| `core` | 44 | 17 | 68 | 4 | 10 |
| **total (`rosetta`)** | **44** | **17** | **68** | **4** | **10** |

"Workflows" = entry points (front-matter `tags` contains `workflow`); 15 of them are distinct request types. "Workflow files" = every workflow and phase file.

**`core` is a complete solution.** It holds every skill, agent, workflow and always-on rule, plus the bootstrap and guardrail hooks. The `rosetta` plugin bundles it.

**Customization roots.** A team adds or changes instructions without a fork. `--customizations <dir>[,<dir>...]` (repeatable) names customization roots (FR-CUST-0001, FR-CLI-0035). A root has the layout of the main source: `<root>/<release>/<folder>/...`. The generator merges folder into folder, so the result looks like one source. Only `<root>/<release>/` is checked: each directory there must name a declared folder, and loose files there are an error. Other entries under `<root>/` are ignored (FR-CUST-0002).

- **Order key.** Every source file gets the key `<letter>:<path>:<OrderToken>` (FR-ARCH-0026). The letter is `A` for the main source, `B` for the first root, `C` for the second, in the order given. The path is the file path inside its folder without the filename directive. The `OrderToken` is optional (FR-ARCH-0021, FR-ARCH-0022).
- **Sort.** Keys sort as plain strings, so `10` sorts before `2`. Pad with zeros (`001`, `010`) for numeric order.
- **Merge.** A new file is added. A file at an existing path is appended to the earlier contribution. A file with the `overwrite` directive replaces all earlier contributions, and the last overwrite wins. An overwrite with nothing to replace is an error (FR-ARCH-0024).
- **Variants.** Directive suffixes such as `~profile-lightweight-only~` apply to customization files as to main files.
- **Without roots.** Output is byte-identical to a run without the capability (FR-CUST-0001.AC5).

Usage: [Plugins — Build customized plugins](/rosetta/docs/plugins/#build-customized-plugins). Requirements: [FR-CUST](https://github.com/griddynamics/rosetta/blob/main/docs/REQUIREMENTS/plugin-generator/FR-CUST.md).

**Component relationships.** Workflows invoke subagents. Subagents use skills. Templates live inside skills. Guardrails are primarily on-demand skills engaged through always-on actor lists and skill descriptions. See [Overview — Key Concepts](/rosetta/docs/overview/#key-concepts) for definitions.

**Naming.** Lowercase, dash-separated, globally unique filenames. Entry points: `SKILL.md` for skills, `<name>.md` for agents, workflows, and rules.

---

## Workspace Files

Rosetta initializes and maintains a standard file structure in **target repositories**. These files are how the agent tracks project context, implementation state, and execution plans. All are SRP, DRY, MECE, concise, with grep-friendly topical headers.

**Project documentation (`docs/`):**
- `CONTEXT.md` — business context, target state (no technical details, no changelog)
- `ARCHITECTURE.md` — architecture, technical requirements, modules, workspace structure
- `TODO.md` — improvements, feature requests, large TODOs
- `ASSUMPTIONS.md` — assumptions and unknowns
- `TECHSTACK.md` — tech stack of all modules
- `DEPENDENCIES.md` — dependencies of all modules
- `CODEMAP.md` — code map of the workspace
- `REQUIREMENTS/*` — original requirements with `INDEX.md` and `CHANGES.md`

**Agent state (`agents/`):**
- `IMPLEMENTATION.md` — current implementation state (the only changelog)
- `MEMORY.md` — root causes of errors, actions tried, lessons learned

**Execution (`plans/`):**
- `<FEATURE>/<FEATURE>-PLAN.md` — execution plan
- `<FEATURE>/<FEATURE>-SPECS.md` — tech specs
- `<FEATURE>/*` — supporting implementation files

**Other:**
- `gain.json` — general SDLC setup and Rosetta file locations (wins in conflicts)
- `refsrc/*` — reference source code for knowledge only (excluded from SCM except `refsrc/INDEX.md`)
- `agents/TEMP/<FEATURE>` — temporary files during implementation (excluded from SCM)

The `load-project-context` prep action reads `CONTEXT.md` and `ARCHITECTURE.md` from the target repository. The agent updates `IMPLEMENTATION.md` and `MEMORY.md` as it works. See [Installation — Workspace Files Created](/rosetta/docs/installation/#workspace-files-created) for the full list of committed and excluded files.

**State management and recovery.** For medium and large tasks, workflows create plan, spec, and state files in `plans/` and `agents/` (not where `/coding-flow` gives the whole change to one subagent). These files persist execution state to disk, so if a failure occurs (context loss, crash, timeout), the agent or a new session can resume from the last recorded state rather than starting over.

---

## Plugin Delivery Flow

```
Instructions Repo ──► Rosettify-Plugins (generate) ──► Plugin Package ──► Target Repo + IDE
```

<img src="{{ '/assets/architecture/plugin-build.svg' | relative_url }}" alt="Plugin generation pipeline" width="100%"/>

<sub>Stages group the processors in `src/rosettify-plugins/src/plugin-processors/`. One run builds every declared set variant, the `-light` variant included; `scripts/pre_commit.py` passes `--publish rosetta,rosetta-light`. Diagram source: [`docs/web/assets/architecture/plugin-build.d2`](https://github.com/griddynamics/rosetta/blob/main/docs/web/assets/architecture/plugin-build.d2).</sub>

1. **Generate.** The generator reads the folders named by `src/rosettify-plugins/plugins.json` under `instructions/<release>/`, rewrites models per IDE, converts agent/workflow formats, renders templates, and bundles hooks — once, at build time.
2. **Install.** The user installs the generated package from an IDE marketplace or extracts a standalone zip. No server, no credentials, no live connection.
3. **Prepare, route, load, execute.** Identical to every other mode from this point — see [Bootstrap Flow](#bootstrap-flow) above. The agent reads `bootstrap-alwayson.md` locally, then follows the same classification, loading, and execution model as local mode.

---

## Development

### Prerequisites

- Python 3.12 — ONE virtual environment at repo root: `venv/`. MUST be used for ALL Python code in this repo: every `src/*` package, tests, validation scripts, tools, ad-hoc runs. MUST NOT create any other venv (no `.venv`, no per-package venvs).
- `jq` — required by the pre-commit `verify links` check (`scripts/verify/ac_links.sh` exits 2 without it).
- Pre-commit hook exists

### Plugins

Instructions to `plugins` folder content must be regenerated with `venv/bin/python scripts/pre_commit.py` (which calls `npx -y rosettify-plugins@latest --release r3 --deterministic-hooks false` internally).
Pre-commit hook is also created, but we must not rely on it.
Do not directly modify instructions in `plugins` folder instead edit original files in `instructions` and use script to copy/adapt.

Claude Code Plugin: only Anthropic `sonnet`/`opus`/`haiku` models are supported.
Codex Plugin: only OpenAI `gpt-*` models are supported.

Plugins are the primary delivery mechanism for Rosetta. They deliver instructions directly to the user's profile or repository — no server needed. Instructions are copied at install time, so the agent works entirely from local files.

The `rosetta` plugin contains the `core` set (44 skills, 17 workflows, 10 agents, 4 rules).

Plugin folders are named `<plugin>-<ide>`. `plugins.json` declares two published plugins, `rosetta` and `rosetta-light`, both built from `core`. Two plugins times eight IDE targets gives 16 folders. `--publish <name>[,<name>...]` limits writing to the named plugins (FR-CLI-0036). `scripts/pre_commit.py` passes `--publish rosetta,rosetta-light`, so only those 16 folders are written. Catalogs may declare more sets and more folders; the split catalog is in [plugins.split.json](https://github.com/griddynamics/rosetta/blob/main/docs/REQUIREMENTS/plugin-generator/assets/plugins.split.json). The content is identical across IDEs; only the format differs. Users install one plugin.

| Plugin folder prefix | Contains |
| -------------------- | -------- |
| `rosetta-<ide>` | The full plugin: the `core` folder, standard profile. |
| `rosetta-<ide>-light` | The same content, lightweight profile (simpler workflows, smaller models). |

The generator also supports several plugin sets (a catalog with more than one set, built with `--domain`). A split of `core` into several folders is kept as an inactive layout, see `docs/REQUIREMENTS/plugin-generator/assets/plugin-sets-split.md`.

The eight IDE targets and how each is delivered:

| IDE suffix             | IDE                                               | Mode                                                              |
| ---------------------- | ------------------------------------------------- | ----------------------------------------------------------------- |
| `-claude`              | Claude Code                                       | Plugin marketplace                                                |
| `-cursor`              | Cursor                                            | Plugin marketplace                                                |
| `-copilot`             | VS Code Copilot, JetBrains Copilot                | Plugin marketplace                                                |
| `-codex`               | Codex                                             | Plugin marketplace                                                |
| `-antigravity`         | Antigravity 2.0, Antigravity CLI, Antigravity IDE | Direct extraction into plugin folder (`.agents/plugins/rosetta/`) |
| `-cursor-standalone`   | Cursor                                            | Direct extraction into repo (`.cursor/`)                          |
| `-copilot-standalone`  | VS Code Copilot, JetBrains Copilot                | Direct extraction into repo (`.github/`)                          |
| `-opencode`            | OpenCode (v2)                                     | Direct extraction of `.opencode/` into the project or global config (`~/.config/opencode/`) |

Bootstrap and the advisory hooks ship in every plugin.

All plugins are generated from the **release-selected** source tree (`instructions/<release>/`, folders selected per plugin set by `src/rosettify-plugins/plugins.json`) by the plugin generator (`rosettify-plugins`, `npx -y rosettify-plugins@latest`). **Requirements-first:** spec-before-code from `docs/REQUIREMENTS/plugin-generator/` (authoritative FRs/NFRs; code follows). The release is chosen by `--release` (default **r3**); the release descriptor carries its own hook posture (r3: deterministic advisory hooks), but the generator does not use it as the default: the effective value is `--deterministic-hooks true|false` when given, otherwise `false` for every release (FR-CLI-0012; e.g. `--release r3 --deterministic-hooks true` builds r3 with advisory hooks). **Shipped plugins are built with `false`** (FR-CLI-0012): advisory hooks run before and after every tool call, adding per-call overhead, so they are opt-in and enabled progressively. One generator invocation expands sets, variants, and targets into every output folder; `plugins.json` is loaded and validated before anything is written, so a malformed catalog aborts the run. The generator builds main plugins then derives standalone variants. `.tmpl` files are Handlebars templates rendered by the generator.

**Run it standalone:** `npx -y rosettify-plugins@latest [--release r3] [--output DIR] [--source DIR] [--profile NAME] [--profileSource DIR] [--customizations DIR[,DIR]] [--publish NAME[,NAME]]` — `--release` selects the instructions source (default `r3`), `--output` redirects generated plugins (default `<source>/plugins`; the generator owns that folder and each run removes every subfolder the catalog does not declare, so use a folder that holds only generated plugins), `--source` sets the repo root (default: current directory). `--profile` names a build profile by **name only** (never a path; a value carrying a path separator or a `.json` extension is rejected at parse), and `--profileSource` sets the directory profiles resolve from (default `<source>/src/rosettify-plugins/profiles`), derived from `--source` exactly as `--pluginsSource` and the other per-source inputs are. `pre_commit.py` invokes it with `--release r3 --deterministic-hooks false --publish rosetta,rosetta-light`, so the shipped plugins are r3 content with the SessionStart and SubagentStart bootstrap hooks only (Claude, Codex, Copilot marketplace plugins). The generator copies the set's instructions and adapts them for the target coding agent:

- **Model rewriting** — selects the first model from the frontmatter `model:` comma-separated list and normalizes it to the platform's format. Cursor normalizes to short IDs (e.g. `claude-sonnet-5-6`, `gpt-6.1-terra`, `gpt-6-luna`); Copilot to display names (e.g. `Claude Sonnet 5.6`, `GPT-6 Luna`); Claude Code to full model IDs (`claude-sonnet-5-6`, `claude-opus-5-6`, `claude-haiku-5-5`).
- **Agent file format** — converts agent markdown to the IDE's expected format (`.agent.md` for Copilot, `.toml` for Codex)
- **Directory layout** — restructures output to match IDE conventions (`.agents/` and `.codex/` for Codex, runtime configs at root for Copilot). Each target exposes workflows by one of three mechanisms, and reference rewriting differs accordingly:
  - **Manifest pointer (Claude)** — the folder stays `workflows/` on disk; `.claude-plugin/plugin.json` declares `"commands": "./workflows/"`, so Claude Code reads slash commands straight out of it. Nothing is renamed, so no rewrite pair is produced or needed.
  - **Pure folder relocation (Cursor, Copilot)** — Cursor renames `workflows/` → `commands/`; Copilot renames it to `prompts/` with files `*.md` → `*.prompt.md`. Documents keep their identity as one path segment inside the new folder, so both exact references (`workflows/coding-flow.md` → `commands/coding-flow.md`) and bare folder tokens (`workflows/` → `commands/`) are rewritten.
  - **Restructuring into skills (Codex, Antigravity, OpenCode)** — main doc → `<base>/skills/<name>/SKILL.md` (`.agents/skills` for Codex, `skills` for Antigravity, `.opencode/skills` for OpenCode), phase files → `<base>/skills/<name>/phases/<phase>.md` with frontmatter stripped; no `workflows/` folder or index exists for any of them. Because a document lands deeper than one segment, a bare folder token carries no document identity: **only exact document references are rewritten** (`workflows/coding-flow.md` → `skills/coding-flow/SKILL.md`) and bare `workflows/` is left alone (FR-ARCH-0049). Rewriting it would yield a nonexistent path and corrupt prose and glob mentions such as `` WORKFLOW/COMMAND `workflows/*.md` ``.

  All rewriting uses complete boundary-delimited path tokens to avoid accidental partial-word matches.
- **Index generation** — retained in the generator but not wired into any output. Shipped plugins contain no `INDEX.md` files; nothing consumed them.
- **Template processing** — `.tmpl` files render to a sibling file (same path, `.tmpl` suffix removed) with platform placeholders substituted. Cursor and Copilot each ship **two** templates: a plugin-marketplace form (paths resolve under plugin install dir) and a standalone form (paths resolve from a user's project root). Both forms render into the main plugin tree; the standalone generator picks the right one for extraction.
- **Copilot session locking**: none. The Copilot bootstrap entries carry no per-entry session lock. The lock guarded a Copilot-side bug (one registered hook invoked twice per real event) that GitHub has since fixed (per the generator source). Subagent delivery: Claude Code and Codex register `SubagentStart` with matcher `""`. Copilot registers camelCase `subagentStart` with no matcher. Each reuses the session bootstrap entries, so a subagent gets the bootstrap (live probe 2026-12-07: Claude Code 2.1.337, Codex 0.174.0, Copilot CLI 1.0.97; `docs/hooks/subagent-bootstrap.md`). Cursor, Antigravity and OpenCode assemble the subagent payload but register no subagent hook; on OpenCode the `context` hook already adds the bootstrap to subagent requests (FR-VAR-0092; live check on OpenCode 2.5.1 with a mock model server). On Claude Code the `SessionStart` matcher decides when the bootstrap is delivered: it names `startup`, `clear` and `compact`, and leaves `resume` out, because a resumed session already holds the bootstrap from its transcript. The `"once": true` on the entries is kept on both Claude events (`SessionStart` and `SubagentStart`). It does not deduplicate them: Claude Code honors `once` for skills and agents only (`docs/hooks/claude-code.md`), the entries run again on each `/clear` and each compaction, and a second subagent also got the bootstrap (live probe, Claude Code 2.1.337, 2026-12-07). Codex and Cursor use built-in deduplication.

Each standard plugin has a preserved config folder (`.claude-plugin/`, `.cursor-plugin/`, `.github/`, `.codex-plugin/`) holding the IDE manifest (`plugin.json`) and static configs. `hooks/` is also preserved for Claude, Cursor, and Copilot: for Claude and Cursor it carries the plugin-form `hooks.json.tmpl`, while for Copilot it carries the standalone-form one (Copilot's plugin form lives at `.github/plugin/hooks.json.tmpl`). Cursor additionally preserves a root-level `hooks.json.tmpl` (standalone-form). Everything outside preserved paths is wiped and regenerated per sync. Bootstrap payloads are embedded in the Claude, Codex, and Copilot marketplace plugin hook templates, for both the session-start and the subagent-start event (Copilot: sessionStart and subagentStart). Cursor and Copilot standalone rely on rules and instructions instead.

**Standalone plugins** (`<plugin>-cursor-standalone`, `<plugin>-copilot-standalone`) are a second-pass derivative built from the already-synced main plugins (including their hook bundles) and placed entirely under the IDE's expected subfolder (`.cursor/` or `.github/`). Wiped and recreated per sync. Each IDE expects hooks at a different relative path, so the templates and cleanup differ:

| | Cursor standalone | Copilot standalone |
|---|---|---|
| Standalone hooks.json path | `.cursor/hooks.json` (top) | `.github/hooks/hooks.json` (nested) |
| Standalone-form template lives at | `<plugin>/hooks.json.tmpl` (root) | `<plugin>/hooks/hooks.json.tmpl` |
| Bundles after extraction | `.cursor/hooks/*.js` | `.github/hooks/*.js` |
| Path style in hooks.json | `node .cursor/hooks/<file>.js` | `node ".github/hooks/<file>.js"` |
| Bootstrap delivery | Native Cursor rules (`rules/*.mdc`) | Auto-loaded `instructions/*.instructions.md` |

When the source plugin contains a directory whose name matches the standalone's `subfolder` (e.g. cursor's bulk-copy would otherwise produce `.cursor/.cursor/`), the generator merges its contents directly into the subfolder to avoid nesting. Each standalone also runs IDE-specific transforms. Copilot moves `rules/bootstrap-*.md` and `rules/plugin-files-mode.md` to `instructions/*.instructions.md` (auto-loaded via `applyTo: "**"`), renames `commands/` → `prompts/` and `*.md` → `*.prompt.md`, rewrites cross-references by exact-string pass, and strips the plugin-marketplace `hooks.json`/`.mcp.json`/`templates/`. `plugin.json` for each standalone is regenerated with the source plugin's version.

### Hooks Runtime

Hooks are lightweight scripts that run in response to IDE tool calls (PostToolUse, PreToolUse). They inject advisory context into the AI's context window — nothing is displayed directly to the user.

**Hook contracts — source of truth:** `docs/hooks/<ide>.md` (`claude-code`/`codex`/`cursor`/`copilot`/`windsurf`/`antigravity`) — empirically verified per-IDE I/O, exit codes, matchers. (`antigravity` is one combined adapter for all three Google Antigravity surfaces — 2.0/CLI/IDE — verified identical.) Adapters reconcile TO these specs, never the reverse.

Source lives in `src/hooks/` and is compiled per-IDE before sync:

| Folder | Contents |
|---|---|
| `src/hooks/src/` | TypeScript source — adapter, lock, debug-log, hook implementations |
| `src/hooks/tests/` | Vitest unit tests + fixtures, and a log-driven E2E suite (`tests/e2e/`) that replays REAL captured wire payloads (`docs/hooks/<ide>-logs.txt`) through the full pipeline (no adapter mocks) to catch canonical-mapping regressions |
| `src/hooks/scripts/` | esbuild bundler (`build-bundles.mjs`) |
| `src/hooks/dist/bundles/` | Compiled per-IDE bundles (generated, not committed) |

Each hook is bundled separately per IDE via esbuild so each bundle contains only its adapter code. To add a new hook: create the `.ts` source in `src/hooks/src/hooks/`, then add its filename to the `HOOK_SOURCES` array in `src/hooks/scripts/build-bundles.mjs`.

**Active hooks (the bundles available to every plugin and standalone when deterministic hooks are enabled; the shipped plugins are generated with `--deterministic-hooks false`, so they carry the r3 content with the SessionStart and SubagentStart bootstrap hooks only):**

| Hook | Event | Purpose |
|---|---|---|
| `dangerous-actions.js` | PreToolUse | Two policy tiers on dangerous patterns: `advise` (non-blocking notice) and `reconsider` (soft-deny, overridable by re-issuing the call with a `# Rosetta-AI-reviewed` marker). Registered on shell and MCP tool calls only. |
| `loose-files.js` | PostToolUse (Write) | Nudges agent when `.py`/`.js` files are created without a module marker (`__init__.py` / `package.json`) |
| `md-file-advisory.js` | PostToolUse (Write\|Edit) | Advises on markdown formatting/placement after `.md` edits |
| `lint-format-advisory.js` | PostToolUse (Write\|Edit) | Suggests a syntax/type/lint/format check step after code edits |
| `read-once.js` | PreRead / PreToolUse (Read, shell) | Flags a repeated full read of a file whose modification time has not changed since this session last read it. TTL from `READ_ONCE_TTL` (seconds, default 20 min). Advises by default; `READ_ONCE_MODE=deny` soft-denies, a shell retry carrying `# READ-OVERRIDE` bypasses it, `READ_ONCE_DISABLED=1` turns it off. |
| `read-once-reset.js` | PreCompact / PostCompact | Clears the session's read-once state on context compaction so files can be read again. |
| `codemap-refresh.js` | PostToolUse (Write\|Edit) | Refreshes the active code-map backend when source files change. Detects GitNexus (`.gitnexus/` marker, runs `npx -y gitnexus@latest analyze --force`) and Graphify (`graphify-out/graph.json` marker, runs `graphify update .`); no-op when neither is installed. When both are present, each backend gets an independent debounced refresh. Manager must review the GitNexus license before use; Graphify is the MIT-licensed alternative. |

**`hooks.json` locations and forms per plugin variant** (each form references the bundles using paths appropriate to its runtime):

| Plugin/standalone | hooks.json read by IDE at | Form | Path style |
|---|---|---|---|
| `rosetta-claude` (marketplace) | `<plugin>/hooks/hooks.json` (referenced from `plugin.json`) | plugin-form | `node hooks/<file>.js` |
| `rosetta-cursor` (marketplace) | `<plugin>/hooks/hooks.json` (referenced from `plugin.json`) | plugin-form | `node hooks/<file>.js` |
| `rosetta-copilot` (marketplace) | `<plugin>/hooks.json` (root, copied from `.github/plugin/hooks.json` at sync time) | plugin-form | env-var lookup to plugin install root |
| `rosetta-codex` (marketplace) | `<plugin>/.codex-plugin/hooks.json` (also mirrored to `<plugin>/.codex/hooks.json` at sync time) | plugin-form | `node <abs-path>/hooks/<file>.js` via shell lookup |
| `rosetta-cursor-standalone` | `.cursor/hooks.json` (top of extracted subfolder) | standalone-form | `node .cursor/hooks/<file>.js` |
| `rosetta-copilot-standalone` | `.github/hooks/hooks.json` (nested inside extracted subfolder) | standalone-form | `node ".github/hooks/<file>.js"` |


Cursor and Copilot are the only plugins that need two distinct templates because they have distinct standalone distributions. Templates: cursor — `hooks/hooks.json.tmpl` (plugin) + `hooks.json.tmpl` at root (standalone); copilot — `.github/plugin/hooks.json.tmpl` (plugin) + `hooks/hooks.json.tmpl` (standalone). Both are rendered during sync; the standalone generator's bulk-copy lands each at the right path inside the standalone subfolder.

<img src="{{ '/assets/architecture/hooks-runtime.svg' | relative_url }}" alt="Hook execution path" width="100%"/>

<sub>One bundle per hook per IDE; only the entrypoint's adapter is compiled in. Diagram source: [`docs/web/assets/architecture/hooks-runtime.d2`](https://github.com/griddynamics/rosetta/blob/main/docs/web/assets/architecture/hooks-runtime.d2).</sub>

- **IDE normalization** — `src/adapter.ts` detects the IDE (env signature first, then stdin shape: codex > cursor > claude-code > windsurf > antigravity > copilot; Antigravity IDE is a VS Code fork, so its `ANTIGRAVITY_CONVERSATION_ID` env signal is checked before the generic `VSCODE_*` copilot catch-all) and normalizes to a canonical `NormalizedInput`, which MUST be fully mapped: a field is empty only when the value is genuinely absent from the raw input AND not derivable from the event name, another field, or the IDE's documented tool/event vocabulary
- **Per-IDE output** — each adapter's `formatOutput` converts canonical output back to the IDE's expected JSON schema

`scripts/pre_commit.py` runs, in order: the hooks build; the plugin sync (`npx -y rosettify-plugins@latest --release r3 --deterministic-hooks false --publish rosetta,rosetta-light`); the five verify steps `verify structure`, `verify crossrefs`, `verify hooks content`, `verify counts` and `verify links` (`scripts/verify/`, scope and rules in `docs/definitions/live_counts.json`); type validation; and tests. `--only <slug>` runs selected steps. When deterministic hooks are enabled the generator syncs the bundles into each hook-carrying plugin's hooks directory (`plugins/{rosetta,rosetta-light}-{claude,cursor,copilot}/hooks/`, `plugins/{rosetta,rosetta-light}-codex/.codex/hooks/`) before deriving the standalones. Do not edit those bundle locations directly — edit `src/hooks/src/` and re-run the script.

---

## Pipelines

We use `.github/workflows` pipelines to build and release: Publish Instructions, Publish website.
Triggers on push to `main` or manual dispatch. Use actionlint. It lints workflows only, not the composite actions under `.github/actions/`, so those need review by hand.

{% raw %}Website: builds the Jekyll website from `docs/web/`, deploys to GitHub Pages. Original web content is not generated, but adapted and synchronized. Jekyll uses that content to build the website. Two exceptions are generated: `docs/web/user-guide/`, synchronized from `user-guide/` by `scripts/sync_user_guide_web.py` (rewrites relative links to permalinks, `instructions/**` refs to GitHub blob URLs, and wraps mermaid blocks in `{% raw %}` so Liquid does not consume `{{"..."}}` hexagon nodes); and `docs/web/docs/{introduction,first-task,core-skills,workflows,skills}.md`, written word for word from `README.md`, `FIRST_TASK.md`, `CORE_SKILLS.md`, `WORKFLOWS.md` and `SKILLS.md` by `scripts/sync_guides_web.py` (links mapped to site pages; `--check` reports drift).{% endraw %}

**Plugin distribution.** The publish-instructions pipeline zips each plugin folder as `<folder>-<version>-<date>.zip` and attaches the archives to a GitHub Release alongside `instructions.zip`. The generated release body is replaced on every run and lists the zips per IDE in up to 3 blocks: rosetta and rosetta-light; other non-standalone plugins, when a catalog publishes any; then all standalones. Empty blocks are omitted. The Assets panel stays alphabetical. See [Plugins](#plugins) for how plugin files are generated.

---

## Extension Points

Where contributors add or change things:

- **New skill:** Add `instructions/r3/core/skills/<name>/SKILL.md`.
- **New agent:** Add `instructions/r3/core/agents/<name>.md`.
- **New workflow:** Add `instructions/r3/core/workflows/<name>.md` and its phase files.
- **New rule:** Add `instructions/r3/core/rules/<name>.md`.
- **New folder:** Create `instructions/r3/<folder>/` with the same type structure, add it to the `folders` of a set in `src/rosettify-plugins/plugins.json`, then add any new plugin to the four marketplace manifests.
- **Organization-specific instructions:** Keep them in a customization root and build with `--customizations`. No change to this repository.
- **Website:** Edit pages in `docs/web/`

After adding or changing instructions, regenerate plugins with `scripts/pre_commit.py`. See the [Developer Guide — Where to Change What](/rosetta/docs/developer-guide/#where-to-change-what) for the validation steps per change type.

---

## Tradeoffs

- **Release-based versioning over branch-based.** The release folder (`r3`) carries the version. R3 is the final numbered release — changes ship as incremental updates within `r3`.
- **Customization roots over forks.** Organizations extend the library from their own repository with `--customizations`. Folder-into-folder merge keeps one merge model and one path meaning. Cost: the order key and `overwrite` rules must be learned, and an overwrite with nothing to replace fails the build.
- **One folder over subject folders.** `core` holds the whole library, so the full plugin needs no cross-folder requirements. Plugin sets remain available if the library is split again.
- **Command aliases over direct tool calls.** Portable across IDEs. An indirection layer contributors must learn.
- **Native plugin format.** Coding agents expect subagents, skills, and commands in specific formats and locations. Plugins ship those directly in the IDE's own format — no proxy indirection, no staleness risk.

---

## Related Docs

- [Plugins](/rosetta/docs/plugins/) — install and verify a Rosetta plugin
- [Developer Guide](/rosetta/docs/developer-guide/) — repo navigation, where to change what
- [Contributing](/rosetta/docs/contributing/) — fastest path to a merged PR
- [Usage Guide](/rosetta/docs/usage-guide/) — how to use Rosetta flows
- [Troubleshooting](/rosetta/docs/troubleshooting/) — symptom-first diagnosis
