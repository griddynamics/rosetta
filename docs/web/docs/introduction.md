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
    <a href="https://pypi.org/project/rosetta-mcp/"><img src="https://img.shields.io/pypi/v/rosetta-mcp.svg" alt="MCP"></a>
    <a href="https://pypi.org/project/rosetta-cli/"><img src="https://img.shields.io/pypi/v/rosetta-cli.svg" alt="CLI"></a>
    <a href="https://github.com/griddynamics/rosetta/actions/workflows/publish-instructions.yml"><img src="https://github.com/griddynamics/rosetta/actions/workflows/publish-instructions.yml/badge.svg" alt="Instructions"></a>
    <a href="https://github.com/griddynamics/rosetta/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue.svg" alt="License: Apache-2.0"></a>
  </p>
</div>

## What is Rosetta

<video src="https://github.com/user-attachments/assets/6df6e217-3e5c-4691-84ed-7440701a87de" controls width="100%"></video>

AI coding agents are great — until you try to use them across a real team. Everyone builds their own prompts and instructions, knowledge stays in silos, and the agent — not knowing your architecture or constraints — guesses from a few open files and confidently does the wrong thing.

That's why we built Rosetta — open-source engineering governance and context for AI coding agents. It's not another proprietary agent; it works with the tools you already use (Claude Code, Cursor, Copilot, Codex, and other MCP-compatible agents) and loads your team's shared engineering instructions into every session. Everything is versioned in Git and can run inside your perimeter.

**Teach agents how to think, not what to do.** The model already knows Python and React; what it lacks is your engineering discipline. That's what Rosetta encodes.

This page is the only one you need to start and to work. Every other page goes deeper and is linked from here.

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

## Start in four steps

**1. Install the plugin.** In Claude Code:

```sh
claude plugin marketplace add griddynamics/rosetta
claude plugin install rosetta@rosetta
```

Start a new session afterwards. Other IDEs (Cursor, Copilot, Codex, Antigravity, OpenCode): [install steps](/rosetta/docs/plugins/#step-1-install-plugin). Use a medium model (Sonnet 5.6 medium, GPT-6-luna-high, gemini-4-hydrogen-high, gemini-3.8-flash-high or newer) and get your manager's approval first.

**2. Initialize once per repository.** Run `/rosetta:init-workspace-flow`, answer its questions, then start a new chat session.

**3. Pick skills or workflows.** In the new session, ask `I need to do XYZ. Advise which Rosetta skills or workflows I should use to work more efficiently.` with your task in place of `XYZ`. The agent should name Rosetta workflows and skills for it.

**4. Do a task.** Small and clear: `/rosetta:coding-light-flow <what to change>`. Large, risky or unclear: `/rosetta:coding-flow <what to build>`.

Steps 1 to 3 with what you will see and be asked: **[Your first task](/rosetta/docs/first-task/)**. Real runs of steps like step 4: **[Workflow cheat sheet](/rosetta/docs/workflows/#change-code)**.

## Where to go next

- **I am new and want to be walked through.** [Your first task](/rosetta/docs/first-task/).
- **I use Rosetta daily and need the right workflow.** [Workflow cheat sheet](/rosetta/docs/workflows/).
- **I wonder which skill does what.** [Skills guide](/rosetta/docs/skills/).
- **I install for a team, customize for my organization, or connect over MCP.** [Installation](/rosetta/docs/installation/), [Plugins](/rosetta/docs/plugins/), [Customized plugins](/rosetta/docs/plugins/#build-customized-plugins), [MCP](/rosetta/docs/mcps/), [Configuration](/rosetta/docs/configuration/).
- **I am stuck.** [Troubleshooting](/rosetta/docs/troubleshooting/), [FAQ](/rosetta/docs/faq/).
- **I am an AI agent reading this repository.** [llms-full.txt](https://griddynamics.github.io/rosetta/llms-full.txt).
- **I change Rosetta itself.** [Developer guide](/rosetta/docs/developer-guide/), [Architecture](/rosetta/docs/architecture/), [Contributing](/rosetta/docs/contributing/).

Also: [Overview](/rosetta/docs/overview/), [Usage guide](/rosetta/docs/usage-guide/), [Changelog](https://github.com/griddynamics/rosetta/blob/main/CHANGELOG.md), [Security](https://github.com/griddynamics/rosetta/blob/main/SECURITY.md), [Website](https://griddynamics.github.io/rosetta/), [rosetta-support@griddynamics.com](mailto:rosetta-support@griddynamics.com).

## What you will notice

You ask your agent: *"Add rate limiting to the checkout API."*

- **Without Rosetta** it starts editing the handler right away. It misses the shared middleware and duplicates the Redis client. There is no plan and no checkpoint, and it ships without running the tests.
- **With Rosetta** it reads `ARCHITECTURE.md` and your conventions first, and reuses the shared rate limiter and Redis layer. It proposes a plan and asks for your approval. Then it runs the integration tests, and a fresh-context reviewer validates the result.

## See it work

Init and coding:

<video src="https://github.com/user-attachments/assets/fc0ef06a-2f9c-49fa-bc05-68001dadd286" controls width="100%"></video>

Frontend migration:

<video src="https://github.com/user-attachments/assets/8a48ce2e-a8f6-4d80-a208-4e808ab502df" controls width="100%"></video>

## Notice

> [!WARNING]
> Rosetta is intended for legitimate software engineering workflows. Users are responsible for ensuring their use complies with applicable laws, regulations, and contractual obligations.

Rosetta provides a menu of instructions and the agent picks what it needs. No code transfers to Rosetta servers. Plugins that overlap with it (JUXT, Superpowers, GSD, AI-DevKit) can conflict; use the one you know best.

License: [Apache-2.0](https://github.com/griddynamics/rosetta/blob/main/LICENSE).
