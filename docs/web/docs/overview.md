---
layout: docs
title: Overview
permalink: /docs/overview/
---

# Overview

**Who is this for?** Engineers, leads, and architects who want to understand how Rosetta works before contributing or evaluating it.

**When should I read this?** After the [Introduction](/rosetta/docs/introduction/), before diving into [Architecture](/rosetta/docs/architecture/) or [Contributing](/rosetta/docs/contributing/).

---

## Problem Rosetta Solves

- AI coding agents miss conventions, constraints, and business rules. Rejection rates are high.
- Writing effective instructions is hard. Keeping them current across evolving tools and models is harder.
- Reusable instructions across different IDEs and AI agents barely exist.
- Knowledge stays siloed. No way to share proven patterns across projects or enforce consistent behavior at scale.

## Core Mental Model

Rosetta is **open-source engineering governance and context** for AI coding agents. It provides structured context — rules, skills, workflows, and sub-agents — guiding AI systems to operate with a deep understanding of system architecture, domain constraints, and engineering standards. Rosetta also accelerates project onboarding by reverse-engineering architecture and domain context, improving the reliability and consistency of AI-generated code.

Design principles:

**Agent-agnostic.** Works across Cursor, Claude Code, VS Code, Windsurf, JetBrains (Copilot, Junie), GitHub Copilot, Codex, Antigravity, OpenCode, and any MCP-compatible IDE — via a plugin where supported, via MCP otherwise. Adopts agent-specific features where available; native hooks remain IDE-specific and require per-IDE validation.

**Progressive disclosure.** Instructions load in stages (bootstrap, classification, workflow-specific, sub-instructions) to [prevent context overflow](/rosetta/docs/mcp-architecture/#context-overflow-prevention). The agent gets only what it needs for the current task.

**Classification-first.** Every request is auto-classified into a [workflow type](/rosetta/docs/usage-guide/#workflows) before any work begins. Classification drives which instructions, skills, and rules load. Provided workflows are used as templates.

**Release-based versioning.** Instructions are organized by release (r1, r2, r3). R3 is the final numbered release and evolves through incremental updates, without breaking agents on it. Rollback is always possible. See [Architecture — Tradeoffs](/rosetta/docs/architecture/#tradeoffs) for rationale.

**Rules-as-code.** AI behavior is authored, versioned, reviewed, and approved through standard engineering workflows. Same rigor as application code. See [Contributing — Prompt Changes](/rosetta/docs/contributing/#prompt-changes) for the authoring process.

**Security by design.** No source code transfer. Works with limited internet access. Runs inside the organization's perimeter. See [Context — Design Philosophy](/rosetta/docs/context/#design-philosophy) for the full set.

**Inversion of control.** Rosetta is designed to not see or process source code or project data. It exposes guardrails, common best practices, and a menu of available instructions. The coding agent selects only what it needs; Rosetta delivers just those — keeping context lean and IP protected.

**Batteries included.** Ships proven defaults from real-world projects. Makes the right thing the easy thing.

## Key Concepts

These terms are defined here and referenced everywhere else.


| Term               | Definition                                                                                                                                  |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **Bootstrap**      | Critical universal policies (core, execution, hitl, guardrails) loaded at agent startup.                                                    |
| **Classification** | Auto-detection of request type (coding, testing, research, init, etc.) that routes to a specific workflow.                                  |
| **Workflow**       | Multi-phase pipeline coordinating subagents for a specific request type. Defines phases, steps, and approval gates. Alias **Command**       |
| **Skill**          | Reusable unit of work loaded into agents on demand. Skills define *how* to accomplish a specific task.                                      |
| **Rule**           | Persistent constraint applied globally or by path pattern. Defines best practices, guardrails, guidelines.                                  |
| **Subagent**       | Delegated specialist with fresh context and its own system prompt. Alias: **Agent**. Examples: orchestrator, planner, executor, and others. |
| **Template**       | Parameterized prompt with variables and validated placeholders.                                                                             |
| **Release**        | Versioned instruction set (r1, r2, r3). R3 is the final numbered release; updates land incrementally within it.                             |
| **Customization** | Organization-owned instructions merged on top of the library at build time with `--customizations`. No fork needed. |
| **Guardrails**     | Safety measures: scope limits, data protection, transparency rules, approval gates, risk assessment.                                        |
| **HITL**           | Human-in-the-loop. Approval gates at critical decision points (specs, plans, risky actions).                                                |
| **Meta-prompting** | Rosetta consults the AI agent on what should be done and how using meta-prompts.                                                            |
| **Rosetta**        | Instruction Management System for AI coding agents, delivered primarily as IDE plugins; MCP and CLI are optional delivery modes.             |
| **Prompt**         | Skill, Rule, Workflow, Command, Subagent, Agent, Template, or any generic prompt. **Rosetta prompt** prompt for Rosetta.                    |
| **Shells**         | Small prompt proxies with proper fronmatters created during onboarding so that coding agents are aware of skill, agents, commands.          |


## How Rosetta Fits into Your Workflow

Your IDE and coding agent ask Rosetta for instructions on each request.

**Request types.** Seventeen workflows cover the SDLC: coding, requirements documentation authoring, security review, automated QA, test generation, research, initialization, arrangement, modernization, external library onboarding, code analysis, coding agents prompting, help, and ad-hoc. See the [Usage Guide — Workflows](/rosetta/docs/usage-guide/#workflows) for details on each.

**Standard pattern (P-RPA-V).** Every workflow follows Prepare (onboarding), Research (discovery), Plan (SDD), Act (implement), Validate (actually run or use an AI harness to verify the result works). Each phase can involve subagents, skills, and HITL approval gates.

**Prepare** is executed once during repository initialization and maintained automatically by AI. It reverse-engineers business context, architecture, tech stack, and coding patterns into workspace files that every subsequent workflow uses. See [Usage Guide — Init Workspace](/rosetta/docs/usage-guide/#workflows) for the full phase breakdown.

**Scaling by size:**

- Small: lightweight planning, tech-specs skill
- Medium: full planning, tech-specs, subagents
- Large: extensive planning, tech-specs, heavy subagent delegation

## Session Lifecycle

Read more about the [bootstrap flow](/rosetta/docs/architecture/#bootstrap-flow) in the Architecture doc.

```
1. Start       Agent starts, loads rules/skills/commands
                ↓
2. Bootstrap   Agent receives universal policies and guardrails
                ↓
3. Classify    Request type auto-detected from your input
                ↓
4. Load        Workflow-specific instructions, skills, and rules load progressively
                ↓
5. Execute     Plan, approve (HITL gate), execute with subagents, validate, loop
                ↓
6. Report      At run end, before you accept: Rosetta report of what Rosetta contributed, with evidence (on by default)
                ↓
7. Evolve      Updates ship incrementally to the current release; rollback if needed
```

## Instruction Library and Customization

All instructions live in one folder, `instructions/<release>/core`: skills, subagents, workflows, always-on rules, bootstrap, templates. Filenames are unique across the tree. The `rosetta` plugin ships all of it.

A team that wants its own instructions keeps them in its own repository with the same layout (`<root>/<release>/core/...`) and builds with `--customizations <root>`. Files are added, appended to existing files, or overwritten, in a defined order. See [Plugins — Build customized plugins](/rosetta/docs/plugins/#build-customized-plugins).

Your project's own context (`docs/CONTEXT.md`, `docs/ARCHITECTURE.md`, `gain.json` and friends) sits on top of the installed plugin. See [Architecture](/rosetta/docs/architecture/#instruction-structure) for component details and data flow.

## What Rosetta Does Not Do

- **Not a code executor.** Rosetta guides coding agents. Coding agents plan and modify code.
- **Not real-time monitoring.** No continuous observation of agent behavior during execution.
- **Not a project manager.** No scheduling, assignment, or progress tracking.
- **Not for non-SDLC work.** Guardrails enforce this.
- **Not a replacement for thinking.** HITL gates exist because human judgment matters at critical points.

## Related Docs

- [Quick Start](/rosetta/docs/quickstart/) — zero to working setup
- [Usage Guide](/rosetta/docs/usage-guide/) — how to use Rosetta flows
- [Contributing](/rosetta/docs/contributing/) — fastest path to a merged PR
- [Architecture](/rosetta/docs/architecture/) — system structure, components, data flow
- [Developer Guide](/rosetta/docs/developer-guide/) — repo navigation, where to change what
- [Troubleshooting](/rosetta/docs/troubleshooting/) — symptom-first diagnosis
