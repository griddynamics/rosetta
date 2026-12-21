---
layout: docs
title: Introduction
permalink: /docs/introduction/
---

<div align="center">
  <img class="intro-logo intro-logo--dark" src="{{ '/assets/brand/rosetta-logo-full-color-white-text.png' | relative_url }}" alt="Rosetta" width="200">
  <img class="intro-logo intro-logo--light" src="{{ '/assets/brand/rosetta-logo-full-color-black-text.png' | relative_url }}" alt="Rosetta" width="200">
  <p><strong>Engineering governance and context for AI coding agents — shared instructions, architecture, standards, workflows, and guardrails in every session.</strong></p>
  <p>
    <a href="https://pypi.org/project/rosetta-mcp/"><img src="https://img.shields.io/pypi/v/rosetta-mcp.svg" alt="PyPI"></a>
    <a href="https://pypi.org/project/rosetta-mcp/"><img src="https://img.shields.io/pypi/dm/rosetta-mcp.svg" alt="Downloads"></a>
    <a href="https://www.python.org/downloads/"><img src="https://img.shields.io/badge/python-3.12+-blue.svg" alt="Python 3.12+"></a>
  </p>
</div>

## What is Rosetta

<table>
  <tr>
    <td width="50%">
      <video src="https://github.com/user-attachments/assets/6df6e217-3e5c-4691-84ed-7440701a87de" controls width="100%"></video>
    </td>
    <td width="50%">
      AI coding agents are powerful, but hard to use consistently across a real team. Rosetta is open-source engineering governance and context for AI coding agents. It works with the tools you already use and loads your team's shared engineering instructions into every session. Everything is versioned in Git and can run inside your perimeter.
    </td>
  </tr>
</table>

Rosetta-guided work follows five phases: **Prepare** (load guardrails and context), **Research** (gather relevant knowledge), **Plan** (produce a reviewable plan), **Act** (execute with full context), and **Validate** (verify with real execution evidence). Read more in the [Usage Guide](/rosetta/docs/usage-guide/#workflows).

## The idea in three words

Rosetta gives your agent a **route**, **tools** and **gates**.

- **Route.** A workflow: ordered phases for one kind of work.
- **Tools.** Skills: a phase picks one up when it needs it, for example to write a spec. You can also call a skill yourself.
- **Gates.** Points where you decide. The agent stops until you reply with an explicit approval sentence; "ok" is never approval.

**Two ways to start.** Name a workflow or a skill as a command, then write your request.

- **A workflow:** ordered phases for a whole job, with your approval along the way. It covers all the work, so it costs more. Use it for large tasks: a whole feature, or several related ones.
- **A skill:** one piece of know-how. You choose the skills and their order, and the result is yours. Use skills for small or medium tasks, or when you need only specific steps.

How to type the command depends on the tool:

| Form | Where |
|---|---|
| `/<name> <request>` | Most tools. In Claude Code the plugin name comes first: `/rosetta:<name> <request>` |
| `$<name> <request>` | Codex |
| `<request> /<skill1> /<skill2> ...` | To use several skills in one request |

The examples in these pages use the Claude Code form. A name that ends in `-flow` is a workflow. A name without it is a skill. If you are not sure which workflow fits, `/rosetta:rosetta <request>` sorts a request into one of fifteen request types and picks the matching workflow.

The size of the task picks the route. A small, clear change takes the light route with one approval gate before code. A large or unclear one takes the full route: you approve the design and the plan before code, and the implementation after it. On a large task these are three separate gates. On a small or medium task you approve the design and the plan together. A real run of each, step by step, is in the **[Workflow cheat sheet](/rosetta/docs/workflows/#change-code)**.

## Why not just use IDE rules?

IDE rules stay local to one tool, one repo, or one developer. Rosetta makes them layered, versioned, and portable, and adds the workflows and approval gates flat rules files lack. [Full answer in the FAQ](/rosetta/docs/faq/#concepts).

## Why use it

| For builders | For organizations |
| --- | --- |
| **Deep project context** — reads your architecture and conventions, not a few open files | **One standard** across every team, tool, model, and repo |
| **Plain-language tasks** — a slash command, no prompt scaffolding or new syntax | **No vendor lock-in** — one instruction set across Claude Code, Cursor, Copilot, Codex; engineers keep their IDEs |
| **Ready-made flows** — coding, testing, AQA, research, and more | **Versioned control** — review, approve, and roll back instructions in Git |
| **Plans and approval gates** before code, not after the damage | **Knowledge captured once** — out of senior engineers' heads |
| **Fresh-context review** and execution-backed validation | **Cross-repository intelligence** — agents see the system, not just one repo |
| **Less babysitting** — fewer wrong turns to catch and re-prompt | **Runs inside your perimeter** — works with limited internet access; no source code leaves |

See [how Rosetta fits your workflow](/rosetta/docs/overview/#how-rosetta-fits-into-your-workflow) and [how it protects you](/rosetta/docs/usage-guide/#how-rosetta-protects-you).

## How it works

Your IDE loads Rosetta as a plugin — the default, with no server and no live connection needed — or connects to the Rosetta MCP server if your IDE has no plugin or you need centrally-managed instructions. Either way, Rosetta exposes guardrails and common best practices, and provides a menu of available instructions — workflows and coding conventions. The coding agent selects only what it needs for the current task; Rosetta delivers just those, keeping the agent's context lean. By design, no source code or project data reaches Rosetta.

Rosetta is designed to not see your source code or IP. It only serves knowledge and instructions to the agent. The agent loads only what it needs per request (progressive disclosure) and follows your organization's workflows.

## Get Started

| Option                              | Best for                                                                       |
| ----------------------------------- | ------------------------------------------------------------------------------ |
| **[Plugins](/rosetta/docs/plugins/)** — recommended | Everyone with a supported IDE (Claude Code · Cursor · Copilot · Codex · Antigravity). Files install locally — no server, no live connection needed. |
| **[Hosted MCP](/rosetta/docs/mcps/)** — evaluation only | Try Rosetta with zero setup, or use any other MCP-compatible agent (Devin/Windsurf · Junie · OpenCode). Public demo endpoint — do not point production or sensitive repos at it. |
| **[Self-hosted MCP](/rosetta/docs/deployment/)** — optional | MCP in production: your own MCP server and RAGFlow inside your perimeter. Only needed if you specifically require centrally-managed, always-fresh instructions with nothing copied into repos — most teams don't. |

After installation, ask:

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

STDIO transport is available for environments with limited internet access. [All IDEs and detailed setup](/rosetta/docs/installation/). Read more in the [Quick Start](/rosetta/docs/quickstart/).

## Tech Demo: Init and Coding

<video src="https://github.com/user-attachments/assets/fc0ef06a-2f9c-49fa-bc05-68001dadd286" controls width="100%"></video>

## Tech Demo: Frontend Migration

<video src="https://github.com/user-attachments/assets/8a48ce2e-a8f6-4d80-a208-4e808ab502df" controls width="100%"></video>

## Supported IDEs and Agents

- Cursor
- Claude Code
- VS Code / GitHub Copilot
- JetBrains (Copilot, Junie)
- Windsurf
- Codex
- Antigravity
- OpenCode

Works with any other IDE too — via a plugin where supported, via MCP otherwise.

## Documentation

| I want to... | Read |
|---|---|
| Use Rosetta day to day | [User Guide](/rosetta/user-guide/) |
| Do my first task, with every step shown | [Your First Task](/rosetta/docs/first-task/) |
| Pick the right workflow | [Workflow Cheat Sheet](/rosetta/docs/workflows/) |
| Pick the right skill | [Core Skills](/rosetta/docs/core-skills/), [Skills Guide](/rosetta/docs/skills/) |
| Set up Rosetta | [Quick Start](/rosetta/docs/quickstart/) |
| Install as a plugin (recommended) | [Plugins](/rosetta/docs/plugins/) |
| Customize Rosetta for your organization | [Build customized plugins](/rosetta/docs/plugins/#build-customized-plugins) |
| Connect over MCP (optional, secondary) | [MCPs](/rosetta/docs/mcps/) |
| Configure your coding-agent workspace | [Configuration](/rosetta/docs/configuration/) |
| Understand what Rosetta is and how to think about it | [Overview](/rosetta/docs/overview/) |
| Learn how to use Rosetta flows | [Usage Guide](/rosetta/docs/usage-guide/) |
| Understand the system architecture | [Architecture](/rosetta/docs/architecture/) |
| Navigate the codebase | [Developer Guide](/rosetta/docs/developer-guide/) |
| Contribute a change | [Contributing](/rosetta/docs/contributing/) |
| Debug a problem | [Troubleshooting](/rosetta/docs/troubleshooting/) |
| See release history | [Changelog](https://github.com/griddynamics/rosetta/blob/main/CHANGELOG.md) |
| Security Policy | [Security](https://github.com/griddynamics/rosetta/blob/main/SECURITY.md) |
| Self-host MCP for my organization (optional, rare) | [Deployment](/rosetta/docs/deployment/) |

## Contributing

Use Rosetta plugins to develop Rosetta.

Contributions welcome. See [Contributing](/rosetta/docs/contributing/) for workflow and expectations.

## Community

- [rosetta-support@griddynamics.com](mailto:rosetta-support@griddynamics.com)

## License

See [LICENSE](https://github.com/griddynamics/rosetta/blob/main/LICENSE) for details.
