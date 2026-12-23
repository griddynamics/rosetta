---
layout: docs
title: Developer Guide
permalink: /docs/developer-guide/
---

# Developer Guide

**Who is this for?** Active contributors and maintainers.

**When should I read this?** After [Contributing](/rosetta/docs/contributing/). Before making your first change.

---

## Overall Development Flow

At a glance — the steps below expand each stage:

```
fork/clone → branch → edit → validate → push → PR
```

1. **Prepare local Rosetta repository.**
   - Fork the repository entirely and work in the `main` branch
   - Clone and create a feature branch from `main` (use descriptive branch names)
   - Rosetta uses `main` as the target branch for every PR
   - Commit messages: short summary line, body if needed. No special format enforced.

2. **Develop Rosetta using claude code / codex / cursor** or **use the prompting flow.**
   - **Development:** use rosetta plugins to develop rosetta. [TESTING-PLUGINS.md](https://github.com/griddynamics/rosetta/blob/main/docs/TESTING-PLUGINS.md) shows how to install and test plugins locally. Plugins allow contributors to see their in-progress instruction changes reflected almost immediately. End users should use plugins built from `main` or the production MCP endpoints.
   - **Prompting:** use the [`coding-agents-prompting-flow`](/rosetta/docs/usage-guide/#workflows) with the `coding-agents-prompt-authoring` skill to author, design, refactor, harden, and modernize prompt families (agents, skills, workflows, workflow phases, rules). It understands Rosetta internals. Use it with the Opus 5.5 model.

     Example invocations:

     - Run the flow by slash-command (after installing the plugin, see [Plugins](/rosetta/docs/plugins/#step-1-install-plugin)):

       ```
       /coding-agents-prompting-flow to author a new R3 Rosetta <skill/agent/workflow/rule/prompt family> `<name>`: <description of what it should be>
       ```

     - Refactor an old prompt into the new format using local instructions:

       ```
       MUST FULLY EXECUTE `instructions/r3/core/workflows/coding-agents-prompting-flow.md` to refactor old Rosetta prompt `<prompt full path>` as R3 prompt family in Rosetta.
       ```

     - Author a new prompt using local instructions:

       ```
       MUST FULLY EXECUTE `instructions/r3/core/workflows/coding-agents-prompting-flow.md` to author a new R3 Rosetta <skill/agent/workflow/rule/prompt family> `<name>`: <description of what it should be>
       ```

     - Author a new prompt via Rosetta MCP:

       ```
       MUST USE FLOW coding-agents-prompting-flow.md to author a new R3 Rosetta <skill/agent/workflow/rule/prompt family> `<name>`: <description of what it should be>
       ```

     Include in every prompt-change PR: a prompt brief (goal, non-goals, constraints), before/after behavior examples, and validation evidence (attach to the PR description).

     Prompt changes require two tools, `rosettify-prompts` and `curiocity`, including a comparison of old vs new. Their reports can serve as validation evidence. Run the commands from the repository root. Real runs call paid APIs, so do the free check first.

     - [`rosettify-prompts`](https://github.com/griddynamics/rosetta/blob/main/src/rosettify-prompts/README.md) compares prompt wordings by calling the Anthropic API directly, without a coding agent. Use it while you work on the wording. It reports tokens, cost, latency, and stability per variant.

       ```bash
       # Start from the example set
       mkdir -p tmp && cp src/rosettify-prompts/evals.json tmp/my-evals.json

       # Free check: validates the config and lists the planned jobs
       npx -y rosettify-prompts@latest bench --evals tmp/my-evals.json --dry-run

       # Real run: needs ANTHROPIC_API_KEY
       npx -y rosettify-prompts@latest bench --evals tmp/my-evals.json --out tmp/bench
       ```

       For old vs new, edit `tmp/my-evals.json`: put the old prompt in the `systemPrompt` of one variant and the new prompt in another, give both the same `turns`, and delete the other variants. The example's `eval` block has a judge score the replies on its own criteria: replace its `judgePrompt` and assertions with yours, or delete the block if you do not want a judge. Then compare the variants in `tmp/bench/report.md`.

     - [`curiocity`](https://github.com/griddynamics/rosetta/blob/main/src/curiocity/README.md) runs a real coding agent through a task and scores the result. Use it when the change affects what the agent does. The `coding-rosetta` case runs Claude Code with the plugin in `plugins/rosetta-claude`.

       ```bash
       # Build the tool and add the case's source archive
       (cd src/curiocity && npm ci && npm run build)
       cp test-library/spring-boot-react-mysql-initialized.zip tests/e2e-tests/coding-rosetta/src.zip

       # Free check: prints the planned trials
       node src/curiocity/dist/cli.js run --source tests/e2e-tests --config tests/e2e-tests/curiocity.e2e.json --case coding-rosetta --dry-run

       # Real run: needs Claude Code signed in, ANTHROPIC_API_KEY, and JDK 17
       node src/curiocity/dist/cli.js run --source tests/e2e-tests --config tests/e2e-tests/curiocity.e2e.json --case coding-rosetta --out tmp/curiocity-new
       ```

       For old vs new, do the real run on `main` with `--out tmp/curiocity-old`, and on your branch with `--out tmp/curiocity-new`. Then compare the `suite.md` files. The case tests the generated plugin, not `instructions/`, so regenerate `plugins/` on your branch first (the [pre-commit hook](#git-pre-commit-hook) does it).

       Build it from the checkout as shown. The published npm package (0.2.16) does not install.

     Automated review pipelines run on prompt-change PRs — **static AI review** (structure, quality, correctness, governance) and **scenario comparison** (runs scenarios with the old and new prompts, then validates the behavioral difference). Both must pass before merge.

3. **Check your output.**
   - [General Review Criteria](/rosetta/docs/review/#general-review-criteria)
   - [Core Principles](/rosetta/docs/review/#core-principles)
   - [Code Review Criteria](/rosetta/docs/review/#code-review-criteria)
   - [Instruction Review Criteria](/rosetta/docs/review/#instruction-review-criteria)

4. **Test locally on a target repo.**
   - Disable Rosetta MCP
   - Set up [Local Instructions Mode](#local-development-instructions) on **target** repository.
   - Test your prompts against a real codebase.
   - Modify your prompts in `instructions` in **target** repository
   - Restart coding agents or new sessions after changes made
   - Copy back changed files to the Rosetta repository

5. **Test on DEV environment.**
   - Uninstall `local-files-mode.md` from target repository
   - [Publish to dev](#dev-environment-integration-testing)
   - Enable Rosetta MCP or follow [Quick Start](/rosetta/docs/quickstart/) to install it
   - Use dev server URL `[rosetta MCP development server URL]`
   - Test end-to-end through the HTTP MCP

6. **Open a PR.**
   - Go through the checklist in the [pull request template](https://github.com/griddynamics/rosetta/blob/main/.github/PULL_REQUEST_TEMPLATE.md)
   - GitHub pre-fills the template only in the web UI. From the CLI use `gh pr create --template .github/PULL_REQUEST_TEMPLATE.md`.
   - Prompting: include a prompt brief, before/after examples, and validation evidence
   - Coding: include tests and validation changes
   - All: update documentation, including web site

7. **Pipelines.**
   - Automated pipelines run on your PR: static AI review and scenario comparison (detailed in step 2 above)
   - Both must pass before merge

---

## Repository Layout

```
rosetta/
├── instructions/         ← Prompts: skills, agents, workflows, rules, templates
│   ├── r2/               ← Previous release (supported; backports only)
│   └── r3/               ← Current release
│       └── core/         ← Skills, agents, workflows, rules, templates
├── src/rosetta-mcp-server/       ← Rosetta MCP server (PyPI: rosetta-mcp)
│   ├── rosetta_mcp/          ← Server source code
│   ├── tests/            ← Unit tests (pytest)
│   └── validation/       ← verify_mcp.py integration test
├── src/rosetta-cli/      ← Rosetta CLI package (PyPI: rosetta-cli)
│   ├── rosetta_cli/      ← CLI source package
│   ├── pyproject.toml    ← Package metadata + entrypoints
│   └── tests/            ← CLI unit tests
├── deployment/           ← Helm charts (RAGFlow)
├── plugins/              ← IDE plugin definitions
├── docs/                 ← Deep documentation (Architecture, Context)
│   ├── mcp/              ← MCP-only deep reference (Authentication, RAGFlow, self-hosted Deployment Guide)
│   └── web/              ← Jekyll website (GitHub Pages)
└── refsrc/               ← Reference sources (read-only, resolves AI stale knowledge)
```

## Prerequisites

- **Python 3.12+**
- **uvx** (included with [uv](https://docs.astral.sh/uv/getting-started/installation/))
- **jq** (required by the pre-commit `verify links` check)
- **Node.js 20+** (for `rosettify-prompts` and `curiocity`, see step 2 of the [Overall Development Flow](#overall-development-flow))
- **Podman or Docker** (optional, for Redis, used by full MCP execution_controller tests)

---

## Local Development: Instructions

Use this when editing prompts (skills, agents, workflows, rules, templates).

Instructions run locally without MCP.

Copy them into a target repository and point your IDE using the local-files-mode.md bootstrap file.

Follow [Offline Installation](/rosetta/docs/installation/#offline-installation-no-mcp), except you copy your new instructions files:

```bash
  cp -r instructions/ /path/to/target-repo/instructions/
```

No server, no API key, no network. Edit instructions, reload, test.

---

## Local Development: MCP

Use this when changing MCP server code, tool prompts, or bundler logic.

Run MCP locally in STDIO mode against the dev RAGFlow instance.

### Redis (optional, for execution_controller)

Start a Redis-compatible container:

```bash
# Podman
podman run -d --name rosetta-redis -p 6379:6379 docker.io/valkey/valkey:latest

# Docker
docker run -d --name rosetta-redis -p 6379:6379 valkey/valkey:latest
```

### Connect your IDE to local MCP

**Claude Code:**

```bash
claude mcp add --transport stdio Rosetta \
  --env ROSETTA_SERVER_URL=[RAGFlow development server URL] \
  --env ROSETTA_API_KEY=ragflow-xxxxx \
  --env VERSION=r3 \
  --env REDIS_URL=redis://localhost:6379/0 \
  -- uvx --prerelease=allow rosetta-mcp@latest
```

**Codex:**

```bash
codex mcp add Rosetta \
  --env ROSETTA_SERVER_URL=[RAGFlow development server URL] \
  --env ROSETTA_API_KEY=ragflow-xxxxx \
  --env VERSION=r3 \
  --env REDIS_URL=redis://localhost:6379/0 \
  -- uvx --prerelease=allow rosetta-mcp@latest
```

**Cursor** (`.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "Rosetta": {
      "command": "uvx",
      "args": ["--prerelease=allow", "rosetta-mcp@latest"],
      "env": {
        "ROSETTA_SERVER_URL": "[RAGFlow development server URL]",
        "ROSETTA_API_KEY": "ragflow-xxxxx",
        "VERSION": "r3",
        "REDIS_URL": "redis://localhost:6379/0"
      }
    }
  }
}
```

**VS Code** (`.vscode/mcp.json`):

```json
{
  "servers": {
    "Rosetta": {
      "type": "stdio",
      "command": "uvx",
      "args": ["--prerelease=allow", "rosetta-mcp@latest"],
      "env": {
        "ROSETTA_SERVER_URL": "[RAGFlow development server URL]",
        "ROSETTA_API_KEY": "ragflow-xxxxx",
        "VERSION": "r3",
        "REDIS_URL": "redis://localhost:6379/0"
      }
    }
  }
}
```

**API key:** Get yours from the RAGFlow UI. The dataset you test against must be **owned by user of this API key**.

**VERSION:** Set explicitly here for local development testing. Test with `VERSION=r3`; also `VERSION=r2` when backporting.

**Pre-release builds:** Version suffixes like `b00` trigger automatic pre-release publishing. Use `--prerelease=allow` with uvx to pull these builds.

Add the bootstrap rule to your IDE as defined in [MCPs Installation — Add Bootstrap Rule](/rosetta/docs/mcps/#step-2-add-bootstrap-rule).

---

## Local Development: CLI

Use this when changing publish, verify, or cleanup commands.

```bash
python3 -m venv venv
venv/bin/pip install -r requirements.txt
cp .env.dev .env  # Points at dev RAGFlow instance
venv/bin/rosetta-cli verify
```

Use two stages when developing the CLI: first test your checkout from the repo virtualenv, then test the packaged CLI with `uvx` after push/merge.

Preview changes without publishing:

```bash
cd src/rosetta-cli
../../venv/bin/python -m rosetta_cli version
../../venv/bin/python -m rosetta_cli verify --env dev
../../venv/bin/python -m rosetta_cli publish ../../instructions --dry-run --env dev
```

After the package is published, test the packaged CLI with `uvx`:

```bash
uvx rosetta-cli@latest verify --env dev
uvx rosetta-cli@latest publish ../instructions --dry-run --env dev
```

The `--dry-run` flag shows what would be published (new, changed, unchanged files) without writing anything to RAGFlow.

---

## Validation

### MCP integration tests

```bash
# From repo root, with the root venv activated
VERSION=r3 python src/rosetta-mcp-server/validation/verify_mcp.py
VERSION=r2 python src/rosetta-mcp-server/validation/verify_mcp.py

# With Redis (tests OAuth client/token storage — the dual-backend store path)
REDIS_URL="redis://localhost:6379/0" VERSION=r3 python src/rosetta-mcp-server/validation/verify_mcp.py
```

Run with R3; also run r2 when backporting. If your change touches Redis-dependent features, run with and without `REDIS_URL`.

### Unit tests

```bash
# MCP server tests
venv/bin/pytest src/rosetta-mcp-server/tests

# CLI tests
venv/bin/pytest src/rosetta-cli/tests
```

### Type checking

```bash
./src/validate-types.sh
```

Run this after any Python code change.

### Git pre-commit hook

The repository ships a native Git pre-commit hook shim in `.githooks/pre-commit`.
It runs the Python entrypoint at `scripts/pre_commit.py`, which runs, in order: the hooks build; the plugin sync (a single `npx -y rosettify-plugins@latest` call that reads `src/rosettify-plugins/plugins.json` and emits every `<set>-<ide>` folder in one pass); the `verify structure`, `verify crossrefs`, `verify hooks content`, `verify counts` and `verify links` steps (`scripts/verify/`, scope and rules in `docs/definitions/live_counts.json`); type validation; and tests. The `verify links` step needs `jq` installed (`ac_links.sh` exits 2 without it). `--only <slug>` runs selected steps.

Use the root repo virtualenv for hook execution:

```bash
python3 -m venv venv
venv/bin/pip install -r requirements.txt
git config core.hooksPath .githooks
```

Git does not automatically use the repository's `.githooks/` directory.
Each developer must run `git config core.hooksPath .githooks` once in their local clone to enable the native pre-commit hook.

On Windows, use the matching root-venv interpreter and pip executable:

```powershell
py -3 -m venv venv
venv\Scripts\pip.exe install -r requirements.txt
git config core.hooksPath .githooks
```

You can test the hook entrypoint directly:

```bash
venv/bin/python scripts/pre_commit.py
```

---

## Dev Environment: Integration Testing

After local validation passes, test end-to-end against the dev environment.

**Environments (two separate servers):**

- **Rosetta Server (RAGFlow) prod:** `[RAGFlow production server URL]` — document engine backend, dataset management, API keys
- **Rosetta Server (RAGFlow) dev:** `[RAGFlow development server URL]` — used by STDIO MCP and CLI for publishing
- **Rosetta HTTP MCP prod:** `[rosetta MCP production server URL]` — production MCP endpoint for end users
- **Rosetta HTTP MCP dev:** `[rosetta MCP development server URL]` — dev MCP endpoint for integration testing

### 1. Publish instructions to dev

```bash
cp .env.dev .env
uvx rosetta-cli@latest publish instructions
```

This publishes to the dev RAGFlow instance. Only changed files are uploaded (MD5-based change detection). Use `--force` to republish everything.

### 2. Test MCP (STDIO against dev)

Connect your IDE using the STDIO configs from [Local Development: MCP](#local-development-mcp).
This validates that your published instructions are served correctly through the MCP layer.

### 3. Test Instructions from MCP (HTTP, default mode)

This is the mode end users run. Connect your IDE to the hosted dev MCP endpoint over HTTP.

**Claude Code:**

```bash
claude mcp add --transport http Rosetta [rosetta MCP development server URL]
```

**Codex:**

```bash
codex mcp add Rosetta --url [rosetta MCP development server URL]
```

**Cursor** (`.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "Rosetta": {
      "url": "[rosetta MCP development server URL]"
    }
  }
}
```

**VS Code** (`.vscode/mcp.json`):

```json
{
  "servers": {
    "Rosetta": {
      "type": "http",
      "url": "[rosetta MCP development server URL]"
    }
  }
}
```

Authenticate via OAuth as required.

Add the bootstrap rule to your IDE as defined in [MCPs Installation — Add Bootstrap Rule](/rosetta/docs/mcps/#step-2-add-bootstrap-rule).

### 4. Test CLI changes

If you changed CLI commands, first test the checkout from source with the repo virtualenv:

```bash
cd src/rosetta-cli
../../venv/bin/python -m rosetta_cli publish ../../instructions --dry-run --env dev
../../venv/bin/python -m rosetta_cli publish ../../instructions --env dev
../../venv/bin/python -m rosetta_cli list-dataset --dataset aia-r3 --env dev
```

After push/merge and package publish, repeat the same checks through the published package:

```bash
uvx rosetta-cli@latest publish instructions --dry-run --env dev
uvx rosetta-cli@latest publish instructions --env dev
uvx rosetta-cli@latest list-dataset --dataset aia-r3 --env dev
```

---

## Where to Change What

Instruction sources live in `instructions/r3/core/`. Organization-specific additions go in a customization root, not in this repository. See [Instruction Structure](/rosetta/docs/architecture/#instruction-structure).

| Change type            | Location                                              | Validation                               |
| ---------------------- | ----------------------------------------------------- | ---------------------------------------- |
| New/modified skill     | `instructions/r3/core/skills/<name>/SKILL.md` | Publish, test via MCP |
| New/modified agent     | `instructions/r3/core/agents/<name>.md` | Publish, test via MCP |
| New/modified workflow  | `instructions/r3/core/workflows/<name>.md` | Publish, test via MCP |
| New/modified rule      | `instructions/r3/core/rules/<name>.md` | Publish, test via MCP |
| Organization-specific instructions | A customization root built with `--customizations`. See [Build customized plugins](/rosetta/docs/plugins/#build-customized-plugins) | Generate the plugin, inspect output |
| MCP tool or prompt     | `src/rosetta-mcp-server/rosetta_mcp/server.py`, `tool_prompts.py` | verify_mcp.py, pytest, src/validate-types.sh |
| CLI command            | `src/rosetta-cli/rosetta_cli/commands/`               | pytest, dry-run, publish to dev          |
| Website                | `docs/web/`                                           | Local Jekyll build                       |
| Documentation          | `docs/`, repo root `.md` files                        | Use AI to check consistency              |

Always publish the **entire** `/instructions` folder. Never subfolders or single files (breaks tag extraction). See [MCP Architecture — Rosetta CLI](/rosetta/docs/mcp-architecture/#rosetta-cli) for details on auto-tagging and change detection.

---

## How Documentation Is Organized

The short version:

- **Introduction** — orientation, what and why
- **Quick Start** — zero to working setup
- **Plugins** — install as a plugin (recommended)
- **MCPs Installation** — install via MCP (optional, secondary)
- **Overview** — mental model, terminology
- **Contributing** — PR workflow and contribution rules
- **Developer Guide** (this doc) — repo navigation, local dev
- **Context** — business context, target state (MCP Context for the self-hosted MCP business case)
- **Architecture** — system structure, components, data flow (MCP Architecture for MCP server internals)
- **Review Standards** — what reviewers check
- **Usage Guide** — how to use Rosetta flows
- **Deployment** — self-hosted MCP: RAGFlow, MCP, Helm deployment (optional, secondary)
- **Troubleshooting** — symptom-first diagnosis

---

## Upgrading workflows from R1 to R3

### Step 1: Move and rename files

Manual recommended; AI-assisted possible but less reliable.

#### R1 structure

```text
agents/instructions/
├── core/r1/
│   ├── workflow_name.md
│   ├── workflow_name-phase1.md
│   ├── workflow_name-phase2.md
│   └── ...
├── advanced/r1/
│   └── (same pattern)
└── common/r1/
    └── (shared rules and utilities)
```

#### R3 target structure

```text
instructions/r3/
├── core/
│   ├── workflows/
│   │   ├── workflow-name-flow.md
│   │   ├── workflow-name-flow-phase1-name.md
│   │   └── workflow-name-flow-phase2-name.md
│   ├── skills/
│   │   └── skill-name/
│   │       └── SKILL.md
│   ├── agents/
│   ├── rules/
│   └── templates/
```

#### Naming conventions

| R1 | R3 |
|---|---|
| `workflow_name.md` | `workflow-name-flow.md` |
| `workflow_name-phaseN.md` | `workflow-name-flow-phase-name.md` |
| (inline in workflow) | `skill-name/SKILL.md` (extracted) |

Key changes:
- Underscores replaced with dashes
- Workflow files get `-flow` suffix
- Phase files include descriptive name instead of just a number
- Skills are extracted into their own folder with a `SKILL.md` entry point
- Scope moved from `agents/instructions/{core,advanced,common}/r1/` to `instructions/r3/core/`

### Step 2: Add YAML frontmatter

Manual recommended; AI-assisted possible but less reliable.

#### For workflow files

Add this frontmatter block at the top of each workflow file:

```yaml
---
name: workflow-name-flow
description: "Rosetta workflow for [brief description of WHEN/HOW to use and WHAT it does]"
tags: ["relevant", "tags"]
baseSchema: docs/schemas/workflow.md
---
```

Full schema reference: [docs/schemas/workflow.md](https://github.com/griddynamics/rosetta/blob/main/docs/schemas/workflow.md)

#### For phase files

Add this frontmatter block at the top of each phase file:

```yaml
---
name: workflow-name-flow-phase-name
description: "Brief description of WHEN/HOW to use this phase and WHAT it does"
tags: ["relevant", "tags"]
baseSchema: docs/schemas/phase.md
---
```

Full schema reference: [docs/schemas/phase.md](https://github.com/griddynamics/rosetta/blob/main/docs/schemas/phase.md)

#### For skill files

Add this frontmatter block at the top of each `SKILL.md`:

```yaml
---
name: skill-name
description: "Rosetta skill for [brief description of WHEN/WHY to use]"
tags: ["relevant", "tags"]
baseSchema: docs/schemas/skill.md
---
```

Full schema reference: [docs/schemas/skill.md](https://github.com/griddynamics/rosetta/blob/main/docs/schemas/skill.md)

### Step 3: Extract reusable skills

AI-assisted only; manual is not practical for this step.

Execute the following prompt to extract reusable skills from workflow phases:

> MUST FULLY EXECUTE `instructions/r3/core/workflows/coding-agents-prompting-flow.md` to refactor skills out of full Rosetta workflow with phases `[workflow_file]` as R3 prompt family.

#### Acceptance criteria

- Skills were identified and extracted for relevant phases
- Refactored files (`SKILL.md`, phase files) were reviewed for correctness
- Main sections use XML tags per schema (`<context>`, `<workflow_phases>`, etc.)

### Step 4: Convert content to R3 XML format

AI-assisted recommended; manual also possible.

Replace markdown sections in workflow and phase files with XML tags (`<context>`, `<critical_requirements>`, `<workflow_phases>`, `<validation_checklist>`, `<pitfalls>`, etc.) as defined by the respective schema.

#### Reference examples

| File type | Schema | Example |
|---|---|---|
| Workflow | `docs/schemas/workflow.md` | `instructions/r3/core/workflows/coding-flow.md` |
| Phase | `docs/schemas/phase.md` | `instructions/r3/core/workflows/testgen-flow-data-collection.md` |
| Skill | `docs/schemas/skill.md` | `instructions/r3/core/skills/coding-agents-prompt-authoring/SKILL.md` |

#### AI-assisted prompt for workflows

> There's an example of the format `instructions/r3/core/workflows/coding-flow.md`. There's a schema for workflows `docs/schemas/workflow.md`. Please use it for reformatting `[workflow_file]`.

#### AI-assisted prompt for phases

> There's an example of the format `instructions/r3/core/workflows/testgen-flow-data-collection.md`. There's a schema for phases `docs/schemas/phase.md`. Please use it for reformatting `[phase_file]`.

#### AI-assisted prompt for skills

> There's a schema for skills `docs/schemas/skill.md`. Please use it for reformatting `[skill_file]`.

### Step 5: Validate the refactored flow

Manual only.

After each step, run the refactored flow end-to-end and verify that output matches the original intent.

### Common pitfalls

Lessons learned from multiple transformation attempts:

- **Missing subagent contracts** — if a subagent is defined in a workflow/phase file, its input and output must be defined as well
- **Unnecessary skill proliferation** — double-check whether new skills are truly needed; reuse existing ones when possible
- **Lost instructions** — refactoring can inadvertently delete content (examples, edge cases); test the refactored flow after each step to confirm output still meets expectations

### Upgrading a workspace from R2 to R3

Upgrading a workspace from R2 to R3 requires no structural migration — the folder layout is unchanged. The differences are the consolidated bootstrap (one always-on rule plus one mode file) and the revised command vocabulary. For sweeping documentation to the R3 vocabulary, see [PATTERNS/vocabulary-migration.md](https://github.com/griddynamics/rosetta/blob/main/docs/PATTERNS/vocabulary-migration.md).

---

## Related Docs

- [Contributing](/rosetta/docs/contributing/) — fastest path to a merged PR
- [Architecture](/rosetta/docs/architecture/) — system structure, components, data flow
- [Quick Start](/rosetta/docs/quickstart/) — zero to working setup
- [Overview](/rosetta/docs/overview/) — mental model, key concepts
- [Review Standards](/rosetta/docs/review/) — what reviewers verify
- [Usage Guide](/rosetta/docs/usage-guide/) — how to use Rosetta flows
- [Deployment](/rosetta/docs/deployment/) — RAGFlow, MCP, Helm deployment
- [Troubleshooting](/rosetta/docs/troubleshooting/) — symptom-first diagnosis
