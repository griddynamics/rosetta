---
layout: docs
title: Your First Task
permalink: /docs/first-task/
---

# Your first task

*[← Start here](/rosetta/docs/introduction/) · Next: [Core skills →](/rosetta/docs/core-skills/)*

**Who is this for?** Someone new to Rosetta who wants to go from nothing to a finished change, once, with every step shown.
**You will end with:** Rosetta installed, your repository initialized, and the skills or workflows picked for your first task.

The outputs below come from real runs on a nine-line sample HTTP service, shortened. Yours will differ in wording and detail.

## Before you start

- Get your manager's and company's approval to use Rosetta.
- Choose a medium model: Sonnet 5.6 medium, GPT-6-luna-high, gemini-4-hydrogen-high, gemini-3.8-flash-high or newer. Avoid Auto model selection.
- Use only one of the overlapping plugins (JUXT, Superpowers, GSD, AI-DevKit, Rosetta). Rosetta ships as two plugins, `rosetta` and `rosetta-light` (the same content with simpler workflows and smaller models). Install one of them, never both. See [Which plugin do I install](/rosetta/docs/plugins/#which-plugin-do-i-install).

## 1. Install

Claude Code:

```sh
claude plugin marketplace add griddynamics/rosetta
claude plugin install rosetta@rosetta
```

Start a new session afterwards. Cursor, GitHub Copilot, Codex, Antigravity and OpenCode have their own steps: [Plugins: Step 1, Install Plugin](/rosetta/docs/plugins/#step-1-install-plugin). When the install is done, come back here and continue with step 2.

## 2. Initialize the repository (once)

Do this before your first task, because it writes the project files that the agent reads at the start of every session. Run:

```text
/rosetta:init-workspace-flow
```

This starts the workflow `init-workspace-flow`. It first reports what it found, then what it plans, then what it needs from you:

> **Detected so far**
> - **Mode:** plugin.
> - **Composite:** no. It isn't a git repo and has no sub-repositories.
> - **Existing Rosetta files:** none.
>
> **Planned phases**
> - Phase 1 writes `agents/init-workspace-flow-state.md` and a draft `gain.json`.
> - Phase 2 (shells) is skipped because this is plugin mode.
> - Phase 3 (discovery) writes `TECHSTACK.md`, `CODEMAP.md` and `DEPENDENCIES.md`.
> - Phase 7 writes `CONTEXT.md`, `ARCHITECTURE.md`, `IMPLEMENTATION.md`, `ASSUMPTIONS.md` and `MEMORY.md`.
> - Phase 8 asks you the gap questions, and Phase 9 verifies everything.
>
> **Questions for you**
> 1. Which coding agents do you use? Options are Claude Code, Codex, Copilot, Cursor, or others.
> 2. Which SDLC tools should go into `gain.json`? These are the issue tracker, wiki, SCM, CI, hosting and test location. Any you skip stay as placeholders.
> 3. Do you want a code-graph or LSP tool in Phase 6, or should I skip it?

**Your job:** answer, then skim `docs/CONTEXT.md` and `docs/ARCHITECTURE.md`; they must match reality. Do not delete the generated files; they are the project's memory.

Add detail after the command when you have it:

- A new repository: `/rosetta:init-workspace-flow this is a new repository, target tech stack: Python and FastAPI, target architecture: modular monolith, business context: internal billing tool`
- Several repositories in one workspace: initialize each first, then `/rosetta:init-workspace-flow this is a composite workspace`
- Known dead code or existing specs: `/rosetta:init-workspace-flow dead code is in legacy/, existing specs are in docs/specs/`
- A repository set up on an earlier release: `/rosetta:init-workspace-flow upgrade this repository from Rosetta R2 to R3`

**Then start a new chat session.** The agent reads these files only at session start.

## 3. Ask which skills or workflows fit your task

Run this in the context of your repository, so the agent can see your code. In the new chat session, ask:

```text
I need to do XYZ. Advise which Rosetta skills or workflows I should use to work more efficiently.
```

Mention Rosetta in the request, as in the line above. Replace `XYZ` with your task, for example `I need to add a password reset feature to my web app`. This is a plain request. Nothing starts: the agent only advises.

**Good:** the agent returns a list of the skills or workflows that fit your task best. Read it. If it fits, say that you agree with this plan, for example `I agree with this plan`, and continue the work on your task.

**Bad:** it answers like a generic assistant and never mentions Rosetta workflows or skills. See [Troubleshooting](/rosetta/docs/troubleshooting/).

## Next

See when and why to use each of the twelve core skills: [Core skills →](/rosetta/docs/core-skills/).

## Sources
The initialization report comes from a real run of `rosetta@rosetta` 3.1.34 on a sample service (2026-12-08); `QUICKSTART.md`. The request in step 3 was tried in two test runs (2026-12-14).
