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
   - **Development:** use rosetta plugins to develop rosetta. [TESTING-PLUGINS.md](https://github.com/griddynamics/rosetta/blob/main/docs/TESTING-PLUGINS.md) shows how to install/test plugins locally. Plugins allow contributors to see their in-progress instruction changes reflected almost immediately. End users should use plugins built from `main`.
   - **Prompting:** use the [`coding-agents-prompting-flow`](/rosetta/docs/usage-guide/#workflows) with the `coding-agents-prompt-authoring` skill to author, design, refactor, harden, and modernize prompt families (agents, skills, workflows, workflow phases, rules). It understands Rosetta internals. Use it with the Opus 5.6 model.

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

     Include in every prompt-change PR: a prompt brief (goal, non-goals, constraints), before/after behavior examples, and validation evidence (attach to the PR description).

     Automated review pipelines run on prompt-change PRs — **static AI review** (structure, quality, correctness, governance) and **scenario comparison** (runs scenarios with the old and new prompts, then validates the behavioral difference). Both must pass before merge.

3. **Check your output.**
   - [General Review Criteria](/rosetta/docs/review/#general-review-criteria)
   - [Core Principles](/rosetta/docs/review/#core-principles)
   - [Code Review Criteria](/rosetta/docs/review/#code-review-criteria)
   - [Instruction Review Criteria](/rosetta/docs/review/#instruction-review-criteria)

4. **Test locally on a target repo.**
   - Set up [Local Instructions Mode](#local-development-instructions) on **target** repository.
   - Test your prompts against a real codebase.
   - Modify your prompts in `instructions` in **target** repository
   - Restart coding agents or new sessions after changes made
   - Copy back changed files to the Rosetta repository

5. **Open a PR.**
   - Go through the checklist in the [pull request template](https://github.com/griddynamics/rosetta/blob/main/.github/PULL_REQUEST_TEMPLATE.md)
   - GitHub pre-fills the template only in the web UI. From the CLI use `gh pr create --template .github/PULL_REQUEST_TEMPLATE.md`.
   - Prompting: include a prompt brief, before/after examples, and validation evidence
   - Coding: include tests and validation changes
   - All: update documentation, including web site

6. **Pipelines.**
   - Automated pipelines run on your PR: static AI review and scenario comparison (detailed in step 2 above)
   - Both must pass before merge

---

## Repository Layout

```
rosetta/
├── instructions/         ← Prompts: skills, agents, workflows, rules, templates
│   └── r3/               ← Current release
│       └── core/         ← Skills, agents, workflows, rules, templates
├── src/                  ← Solution components (hooks, rosettify, plugins generator, ...)
├── plugins/              ← IDE plugin definitions
├── docs/                 ← Deep documentation (Architecture, Context)
│   └── web/              ← Jekyll website (GitHub Pages)
└── refsrc/               ← Reference sources (read-only, resolves AI stale knowledge)
```

## Prerequisites

- **Python 3.12+**
- **jq** (required by the pre-commit `verify links` check)

---

## Local Development: Instructions

Use this when editing prompts (skills, agents, workflows, rules, templates).

Copy them into a target repository and point your IDE using the local-files-mode.md bootstrap file.

Follow [Offline Installation](/rosetta/docs/installation/#offline-installation), except you copy your new instructions files:

```bash
  cp -r instructions/ /path/to/target-repo/instructions/
```

No server, no API key, no network. Edit instructions, reload, test.

---

## Validation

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

### Regenerate plugins

From the repository root, run the script for the generator you need (the scripts also work when invoked from another directory):

```bash
./scripts/regenerate_plugins_with_npx.sh    # latest published generator
./scripts/regenerate_plugins_with_local.sh  # build and use local generator
```

Both build hooks and regenerate the published `r3` plugin variants with deterministic hooks disabled, matching pre-commit. Use the local script when changing the plugin generator. Additional arguments are passed to the generator, for example `--output /path/to/generated-plugins`. Regeneration does not run the remaining pre-commit checks.

---

## Where to Change What

Instruction sources live in `instructions/r3/core/`. Organization-specific additions go in a customization root, not in this repository. See [Instruction Structure](/rosetta/docs/architecture/#instruction-structure).

| Change type            | Location                                              | Validation                               |
| ---------------------- | ----------------------------------------------------- | ---------------------------------------- |
| New/modified skill     | `instructions/r3/core/skills/<name>/SKILL.md` | Build plugin, install, test|
| New/modified agent     | `instructions/r3/core/agents/<name>.md` | Build plugin, install, test|
| New/modified workflow  | `instructions/r3/core/workflows/<name>.md` | Build plugin, install, test|
| New/modified rule      | `instructions/r3/core/rules/<name>.md` | Build plugin, install, test |
| Organization-specific additions | A customization root, built into the plugin with `--customizations` ([guide](/rosetta/docs/plugins/#build-customized-plugins)) | Build plugin, install, test |
| New top-level folder   | `instructions/r3/<folder>/` plus a `plugins.json` entry | Build plugin, install, test|
| Website                | `docs/web/`                                           | Local Jekyll build                       |
| Documentation          | `docs/`, repo root `.md` files                        | Use AI to check consistency              |

---

## How Documentation Is Organized

The short version:

- **README** — orientation, what and why
- **QUICKSTART** — zero to working setup
- **PLUGINS** — install as a plugin (recommended)
- **OVERVIEW** — mental model, terminology
- **CONTRIBUTING** — PR workflow and contribution rules
- **DEVELOPER_GUIDE** (this doc) — repo navigation, local dev
- **docs/CONTEXT** — business context, target state
- **docs/ARCHITECTURE** — system structure, components, data flow
- **REVIEW** — what reviewers check
- **USAGE_GUIDE** — how to use Rosetta flows
- **TROUBLESHOOTING** — symptom-first diagnosis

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
- [Troubleshooting](/rosetta/docs/troubleshooting/) — symptom-first diagnosis
