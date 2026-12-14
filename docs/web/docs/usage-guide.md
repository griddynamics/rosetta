---
layout: docs
title: Usage Guide
permalink: /docs/usage-guide/
---

# Usage Guide

**Who is this for?** Engineers, leads, and architects using Rosetta in their daily work.

**When should I read this?** After [Quick Start](/rosetta/docs/quickstart/). When you want to understand what Rosetta offers and how to use each flow.

For terminology and mental model, see [Overview](/rosetta/docs/overview/). For setup, see [Quick Start](/rosetta/docs/quickstart/) or [Installation](/rosetta/docs/installation/).

---

## How Rosetta Works

Use the slash command for the respective workflow and type your request naturally. The workflow guides AI and you along the way.

1. Your AI coding agent loads Rosetta's [bootstrap rules](/rosetta/docs/architecture/#bootstrap-flow) automatically
2. You use the slash command for the respective workflow (e.g. `/coding-flow`, `/research-flow`)
3. The matching workflow, skills, and guardrails load into context
4. The agent executes with the right instructions, approval gates, and safety constraints
5. At the end of the run, the agent shows a Rosetta report: what Rosetta contributed, with evidence, and what each step found. It is on by default ([turn it off](#turn-off-the-rosetta-report))

[Progressive disclosure](/rosetta/docs/overview/#core-mental-model) keeps context clean: only what the current task needs gets loaded.

## Workflows

Each workflow is invoked with its slash command. Use the slash command, add your request, and the workflow guides AI and you along the way. Each workflow defines phases, produces traceable artifacts, and enforces approval gates where decisions matter.

<details markdown="1">
<summary><b>Init Workspace</b></summary>

Sets up a repository so AI coding agents can work with Rosetta context from the first real task. Use it for fresh repositories, upgrades, plugin-based setups, and composite workspaces that need a top-level documentation registry.

**Use when:** initialize or upgrade a repo, generate IDE/agent shell files, create workspace documentation, extract patterns, or inspect an existing codebase before feature work.

**Phases:**
1. Context — detect fresh, upgrade, plugin, or composite mode; inventory existing Rosetta files and create `agents/init-workspace-flow-state.md`
2. Shells — generate shell files for skills, agents, and workflows unless plugin mode makes local shells unnecessary
3. Discovery — analyze project structure and produce `docs/TECHSTACK.md`, `docs/CODEMAP.md`, and `docs/DEPENDENCIES.md`
4. Rules — optional local rule configuration; present in the workflow but disabled by default
5. Patterns — optional, disabled by default; runs only if you ask: extract reusable coding and architecture patterns into `docs/PATTERNS/`
6. Documentation — create or update `docs/CONTEXT.md`, `docs/ARCHITECTURE.md`, `agents/IMPLEMENTATION.md`, `docs/ASSUMPTIONS.md`, and memory
7. Questions — ask targeted gap questions and update affected docs through subagents
8. Verification — validate completeness, report remediation, and require a new chat session

**Expect:** built-in subagents for mode detection, discovery, pattern extraction, documentation, gap filling, and verification. Your responsibility is to answer domain and architecture questions, review generated docs, and restart the chat after initialization so new shell/context files are loaded.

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

**Upgrade an existing workspace:**

```
Upgrade this repository from Rosetta R2 to R3
```

**Initialize subagents and workflows:**

```
Initialize subagents and workflows
```

For composite workspaces, init each repository separately, then init at workspace level. The rules phase exists but is disabled by default.

Read full workflow: [Init Workspace Flow](/rosetta/docs/init-workspace-flow/)

</details>

<details markdown="1">
<summary><b>Arrange Workspace</b></summary>

Arranges an already-initialized workspace: picks a layout for multi-repo work, onboards read-only reference code, interviews you about missing business and technical context, captures modernization goals if applicable, and shows ecosystem tooling recommendations. Distinct from Init Workspace, which handles shells, discovery, and patterns — this flow assumes Rosetta setup is already done.

**Use when:** deciding between a single-repo or composite workspace layout, bringing in reference codebases the agent cannot otherwise see, documenting missing business or technical context, setting up a modernization project, or getting guidance on recommended MCPs/CLIs/plugins.

**Phases:**
1. Choose workspace layout — present Single Repo, Composite with Submodules, or Composite with gitignore options and guide the chosen layout's setup actions
2. Reference source code — for Single Repo Workspace only, onboard read-only external codebases into `refsrc/` and keep `refsrc/INDEX.md` current
3. Business context — interview you about what's missing in `docs/CONTEXT.md` using starter topics; confirmed answers go to CONTEXT.md, inferences to ASSUMPTIONS.md
4. Technical context — interview you about what's missing in `docs/ARCHITECTURE.md` using starter topics; confirmed answers go to ARCHITECTURE.md, inferences to ASSUMPTIONS.md
5. Modernization — only when the goal is modernization; capture goals and process in `docs/CONTEXT.md`, target pattern in `docs/ARCHITECTURE.md`, and old-to-new mapping in `docs/PATTERNS/`; recommend cloning old code into `refsrc/`
6. Configure ecosystem — show MCP/CLI/plugin recommendations verbatim; guide installation only if you decide to

**Expect:** a single-agent sequential flow. The agent loads one phase at a time (JIT), executes it with you, updates `arrange-state.md`, then proceeds. Your responsibility is to pick a layout, answer interview questions about missing context, confirm or decline a modernization goal, and decide whether to guide of how to install any recommended tooling. After completion, the flow demands you start a new chat session and review slash-command examples for your next steps (coding, requirements, modernization).

```
/arrange-workspace-flow Arrange this workspace, I have reference code in another repo
/arrange-workspace-flow Help me document missing business and technical context
/arrange-workspace-flow This is a modernization project, help me set it up
```

</details>

<details markdown="1">
<summary><b>Help</b></summary>

Explains what Rosetta can do and how to use it in the current workspace. It is a conversational discovery workflow, not an implementation workflow, but it can hand off to a real workflow when you decide to act.

**Use when:** you want available workflows, help choosing the right workflow, an explanation of a Rosetta capability, or a handoff from guidance into execution.

**Phases:**
1. List capabilities — catalog available workflows, skills, and agents
2. Match and acquire — match your question to relevant Rosetta capabilities and load their descriptions
3. Guide — explain when to use each matched capability, required inputs, artifacts, and approval gates
4. Handoff — optionally switch into the selected workflow if you explicitly ask to proceed

**Expect:** no persistent files. A discoverer subagent may prepare the catalog and matching. Your responsibility is to state the outcome you want and explicitly approve any handoff into execution.

```
/help-flow What workflows are available?
/help-flow How do I use the research flow?
/help-flow What can Rosetta help me with?
```

Read full workflow: [Help Workflow](/rosetta/docs/help-flow/)

</details>

<details markdown="1">
<summary><b>Coding</b></summary>

Use this for implementation work after you know what needs to change. Rosetta turns the request into specs, a plan, code, reviews, validation, and tests, with human approval before implementation and before test work continues.

**Use when:** add, change, or fix application code; inspect the repo before implementation; or require specs, review, validation, and explicit approvals instead of one-pass coding.

**Phases:**
1. Discovery — gather affected code, dependencies, constraints, and requirements when the request is unclear or has gaps
2. Design — architect derives architecture requirements, compares 3 options, and records `architecture-notes.md`
3. User review design — you approve the design (small tasks: combined with the plan review)
4. Tech plan — architect writes specs and an implementation plan; small tasks may receive these in chat
5. Review plan — reviewer checks specs and plan against intent for medium/large tasks
6. User review plan — you approve the plan before implementation
7. Implementation — engineer implements only the approved scope; build must succeed, tests are separate
8. Review code — reviewer inspects implementation against approved specs
9. Implementation validation — validator checks diff, coverage of specs, gaps, and execution evidence for medium/large tasks
10. User review implementation — you approve implementation before tests continue (small tasks: combined with final validation)
11. Tests — engineer writes and runs isolated, idempotent tests
12. Review tests — reviewer checks scenario coverage and mocking quality for medium/large tasks
13. Final validation — validator performs final end-to-end verification for medium/large tasks

Want fewer stops? `/coding-light-flow` does discovery, design, specs, and plan in one architect pass with a single approval gate. In `rosetta-light`, `/coding-flow` runs that light variant. See [Coding Light Flow](/rosetta/docs/coding-light-flow/).

**Expect:** discoverer, architect, engineer, executor, reviewer, and validator subagents. Artifacts can include discovery notes, architecture notes, specs, plans, review findings, validation findings, tests, and concise Rosetta doc updates. Your responsibility is to provide acceptance criteria, review plans before approving, and call out scope changes before implementation starts.

```
/coding-flow Add password reset functionality to the auth service
/coding-flow Identify and fix the race condition in payment processing
/coding-flow Implement the notification service
```

Read full workflow: [Coding Flow](/rosetta/docs/coding-flow/)

</details>

<details markdown="1">
<summary><b>Requirements Documentation Authoring</b></summary>

Use this before building when expected behavior is unclear, high impact, or needs traceability. Rosetta captures intent first, then drafts atomic requirements in small batches with explicit approval for each requirement unit.

**Use when:** create, improve, review, or validate requirements for a feature, workflow, interface, or non-functional concern.

**Phases:**
1. Discovery — collect existing requirements, glossary terms, assumptions, constraints, affected files, and scope signals
2. Research — gather standards, prior decisions, and reusable requirement patterns when local context is not enough
3. Intent capture — restate intent, list assumptions and questions, then wait for approval before structure or drafting
4. Outline — propose MECE requirement areas, file mapping, ID strategy, and traceability plan
5. Draft — author atomic requirement units in small batches, using EARS for functional requirements and measurable NFR thresholds
6. Validate — check correctness, conflicts, gaps, contradictions, and source-to-goal-to-requirement-to-test traceability
7. Finalization — deliver approved requirements, validation pack, traceability matrix, index updates, and change log

**Expect:** requirements-engineer and requirements-reviewer subagents. HITL gates approve intent, structure, each requirement unit, and validation findings. Your responsibility is to define actors, goals, scope boundaries, non-goals, priorities, measurable thresholds, and approval decisions.

```
/requirements-authoring-flow Define requirements for the checkout flow covering discount codes, tax, and retries
/requirements-authoring-flow Write requirements for the user onboarding experience
```

Read full workflow: [Requirements Documentation Authoring Flow](/rosetta/docs/requirements-authoring-flow/)

</details>

<details markdown="1">
<summary><b>Security Review</b></summary>

Runs an authorized, evidence-preserving security review and prepares concise remediation inputs for a later coding session. It does not fix findings or start `coding-flow`.

**Use when:** review an application, repository, infrastructure definition, platform, interface, host, or AI system for security risk; threat-model a system; run an approved full review; or turn accepted findings into traceable remediation-task inputs.

**Phases:**

1. Readiness — inventory limited metadata and available tools, then run a filename-only secret gate before any target content enters model context
2. Authorize — recommend scope, environment, exclusions, activities, tools, data flows, limits, and stop conditions for explicit approval
3. Deterministic gates — for development, change, PR, and pipeline reviews, run approved local gates and preserve their source records unchanged
4. Model and select — build a threat model and map every applicable, available, authorized activity and tool to planned evidence
5. Inspect and test — inspect coherent security-area bundles and run only approved activities; active testing is bounded to pre-production
6. Normalize and triage — convert findings losslessly, correlate without deleting source records, verify material findings, and group related fixes by shared strategy
7. Independent review — a fresh reviewer challenges coverage, evidence, safety, certainty, and prioritization
8. Report and package — sanitize the report and findings, obtain approval for the task index, and emit concise later-coding inputs

**Expect:** eight canonical-subagent phases after prerequisites. The orchestrating agent reads only `security-flow.md`; it dispatches each applicable phase with the exact `INVOKE SUBAGENT <name>` to `APPLY PHASE <file>.md` contract, scoping repeated dispatches with `STEP`, while detailed phase files remain assigned-subagent-only. Every declared subagent is mandatory, and full agents run their own approved tools rather than routing them through a bounded mechanical role.

The secret gate returns filenames only, never matches or values. Candidate files in DEV/QA envs require explicit approval after recommended exclusions. Candidate files from above-QA or ambiguous environments stop the review and cannot be overridden. Active testing is permitted only on explicitly approved pre-production targets; production active testing is prohibited.

With storage approval, sanitized artifacts are written under `docs/security/<run-id>/`. Task files are grouped by remediation area plus shared root cause or fix strategy, not by repository location. They are concise inputs for a later user-invoked coding flow; the security capability never invokes, coordinates, monitors, or validates remediation.

```
/security-flow Review this service and its infrastructure for security issues. Recommend a safe full-review scope and wait for approval before inspection.
/security-flow Threat-model the checkout API and run all applicable, available, authorized read-only checks.
/security-flow Review this pre-production web application. Propose explicit active-test bounds and stop conditions before testing.
```

Read full workflow: [Security Flow](/rosetta/docs/security-flow/)

</details>

<details markdown="1">
<summary><b>Ad-hoc</b></summary>

Builds a custom workflow when no fixed Rosetta workflow fits the request. It composes building blocks such as discovery, requirements capture, reasoning, planning, execution, review, validation, HITL gates, and memory updates.

**Use when:** the task is small or unusual, spans several concerns, needs adaptive planning, or requires lightweight structure without forcing a specialized workflow.

**Phases:**
1. Prep and classify — complete Rosetta prep, classify task size, and choose building blocks such as discover, requirements, reasoning, plan, execute, review, validate, simulate, or HITL
2. Build plan — create a plan-manager plan with sequenced steps, roles, models, dependencies, and expected outputs
3. Review plan — for medium/large tasks, reviewer checks completeness, sequencing, dependencies, and prompt clarity; you approve before execution
4. Execute plan — loop through plan-manager steps, delegate to subagents or execute directly, and update status after each step
5. Review and summarize — validate against original intent, update memory when needed, and summarize outcomes

**Expect:** a tailored plan rather than a fixed artifact set. Depending on selected blocks, outputs may include a plan, specs, requirements notes, validation results, code changes, or memory updates. Your responsibility is to keep intent clear, approve or reject the plan, and decide when discoveries should change scope.

```
/adhoc-flow Write a quick script to parse these CSV files
/adhoc-flow Refactor logging across the payments, orders, and billing services
```

Read full workflow: [Ad-hoc Flow](/rosetta/docs/adhoc-flow/)

</details>

<details markdown="1">
<summary><b>Code Analysis</b></summary>

Reverse-engineers an existing codebase into grounded architecture documentation before planning, refactoring, testing, onboarding, or modernization. The workflow scales from a single focused analysis document to parallel per-module analysis with a cross-module summary.

**Use when:** analyze a repository, module, feature, or API; explain component responsibilities; document data flow and integrations; create an architecture baseline; or extract requirements from existing code when explicitly requested.

**Phases:**
1. Context load — read project context and identify entry points such as APIs, webhooks, CLIs, and cron jobs
2. Scope and classify — classify SMALL vs LARGE, record paths, boundaries, non-goals, and module list when needed
3. Clarify unknowns — ask only critical/high questions that affect analysis accuracy; persist resolved and unresolved assumptions
4. Requirements branch — only when requested, extract SMART/MECE/EARS requirements into `docs/<feature>/REQUIREMENTS/`
5. Analyze small — for SMALL scope, produce one `docs/<feature>/analysis.md` with components, data models, flows, edge cases, dependencies, and diagrams
6. Analyze large parallel — for LARGE scope, partition modules and produce `docs/<feature>/module-<module>.md` files in parallel
7. Summarize — for LARGE scope, combine modules into `docs/<feature>/summary.md`
8. Review — check groundedness, scope coverage, assumptions, diagrams, and absence of implementation suggestions
9. User review — you approve with "Yes, I reviewed the analysis" or provide feedback
10. Finalize — update state and add a brief pointer to produced artifacts

**Expect:** discoverer, architect, and reviewer subagents. Every claim should trace to code/docs; diagrams must be readable in light and dark themes; generated code and refactor suggestions are out of scope. Your responsibility is to define scope, answer high-impact questions, and review whether the explanation matches real system intent.

```
/code-analysis-flow Explain how the authentication system works
/code-analysis-flow Document the architecture of the payment module
/code-analysis-flow Analyze the REST API architecture and write the result to analysis.md
/code-analysis-flow Reverse-engineer requirements from the billing module
```

Read full workflow: [Code Analysis Flow](/rosetta/docs/code-analysis-flow/)

</details>

<details markdown="1">
<summary><b>Research</b></summary>

Use this for project-related research, investigation, or technical comparison that needs systematic exploration and grounded references. Rosetta first turns the request into a focused research prompt, then runs the approved prompt through a dedicated research pass.

**Use when:** you need deep investigation before choosing an approach, research tied to current project context, or a documented answer rather than a quick opinion.

**Phases:**
1. Context load — researcher reads project context, architecture, and implementation state
2. Prompt craft — researcher creates `research-prompt.md` in the feature plan folder; you approve the research direction
3. Execute research — dedicated researcher executes the approved prompt using the research skill
4. Finalize — produce `docs/<feature>-research.md` and mark `research-flow-state.md` complete

**Expect:** a researcher subagent, a prompt artifact before the research runs, and grounded final analysis. Your responsibility is to review the prompt because it controls what the research will and will not answer.

```
/research-flow Research best practices for microservices authentication for our stack
/research-flow Investigate OAuth 2.0 implementation options for our stack
/research-flow Compare event sourcing vs CRUD for our order service
```

Read full workflow: [Research Flow](/rosetta/docs/research-flow/)

</details>

<details markdown="1">
<summary><b>Automated QA</b></summary>

Two test-automation workflows plus a compatibility router. `ui-aqa-flow` takes a test case from your Test Management System (TestRail, qTest) and produces a working automated UI test: it gathers context from your code and ticket system, clarifies assertions, analyzes existing tests and Page Objects, identifies selectors without guessing, implements the test, then waits for execution results and helps fix the test until it passes. `api-aqa-flow` automates backend API tests: it loads a project config, collects test cases and docs, extracts endpoint contracts from Swagger/OpenAPI or code, writes Given-When-Then specs for your approval, implements them with shared utilities, and triages your execution results. `/aqa-flow` remains as a router that dispatches to the right flow (or to Test Case Generation) and asks when the request is unclear.

**Use when:** automate a test case from your test management system (UI or API), reuse existing Page Objects and helpers, avoid guessed selectors or invented endpoint schemas, or fix a failing automated test.

**UI AQA phases:**
1. Data Collection — collect the test case, ticket/Confluence context, and project instructions, and create `plans/ui-aqa-<test-name>/test-plan.md`
2. Requirements Clarification — ask assertion and behavior questions; wait for answers before code analysis
3. Code Analysis — inspect frontend code, Page Objects, existing tests, utilities, and project conventions
4. Selector Identification — map steps to UI elements; request page source only when selectors cannot be found
5. Selector Implementation — add or update selectors in Page Objects using project conventions
6. Test Implementation — implement the automated test and stop so you can run it
7. Test Report Analysis — read test report output, categorize failures, and identify root causes
8. Test Corrections — prepare fixes and require approval before applying changes

**API AQA phases:** 0. Project Config Loading → 1. Data Collection → 2. API Spec Analysis → 3. Gap & Requirements Clarification → 4. Test Case Specification (approval gate) → 5. Test Implementation (you execute) → 6. Execution & Report Analysis → 7. Test Corrections (approval gate); artifacts under `plans/api-aqa-{IDENTIFIER}/`.

**Expect:** sequential state-driven execution (state under `agents/TEMP/<FEATURE>/`). Your responsibility is to provide the test case and context, answers, page HTML when requested, spec/fix approvals, run the tests, and provide the reports.

```
/ui-aqa-flow Automate the test case for the user registration flow
/api-aqa-flow Implement automation for the API regression suite test cases
/ui-aqa-flow Fix the failing automated test for the checkout flow
```

Read full workflows: [UI AQA Flow](/rosetta/docs/ui-aqa-flow/) · [API AQA Flow](/rosetta/docs/api-aqa-flow/) · [AQA router](/rosetta/docs/aqa-flow/)

</details>

<details markdown="1">
<summary><b>Test Case Generation</b></summary>

Generates structured requirements and TestRail-ready test cases from Jira and Confluence. The workflow collects source material, identifies contradictions and gaps, asks targeted clarification questions, creates a requirements document, generates optimized test scenarios, and can export them to TestRail.

**Use when:** a Jira ticket, epic, or story needs QA scenarios; requirements need traceability to Jira and Confluence; or gaps and contradictions must be resolved before tests are written.

**Phases:**
0. Project Config Loading — load/create project test generation config and initialize `plans/testgen-{TICKET-KEY}/`
1. Data Collection — retrieve Jira fields, comments, linked docs, Confluence pages, and child pages into `raw-data.md`
2. Gap and Contradiction Analysis — identify contradictions, gaps, ambiguities, risks, and source conflicts in `analysis.md`
3. Question Generation and User Input — generate `questions.md`, wait for answers, and save `answers.md`
4. Requirements Document Generation — produce `requirements.md` with stories, FRs, NFRs, constraints, assumptions, glossary, and traceability
5. Test Case Generation — produce `test-scenarios.md` with priorities, steps, expected results, test data, and coverage matrix
6. Test Case Export — optionally export to TestRail after you provide project, suite, and section details

**Expect:** one phase at a time with `testgen-state.md` updated after each phase. The required HITL gate is phase 3 before requirements generation. Your responsibility is to provide Jira input, Confluence links when auto-search is insufficient, answers, review decisions, and TestRail destination details for export.

```
/testgen-flow Generate test cases for PROJ-123
/testgen-flow Create test scenarios from EPIC-789 and export to TestRail
```

Read full workflow: [Test Case Generation Flow](/rosetta/docs/testgen-flow/)

</details>

<details markdown="1">
<summary><b>Modernization</b></summary>

Large migration workflow for code conversions, platform upgrades, framework upgrades, containerization, Linux enablement, and rearchitecture. Rosetta documents what exists, validates behavior with evidence, maps the target design, gets approval, then implements from approved specs.

**Use when:** migrating C++ to Java, .NET Framework to modern .NET, Java 8 to Java 21, Windows services to Linux containers, monolith to services, SQL-centric code to a new persistence model, or any change where skipping analysis risks lost behavior.

**Phases:**
1. Existing Library Analysis — inspect reusable target-state libraries and create `docs/reference-code-specs-<lib/project>.md`
2. Old Code Analysis — document legacy behavior, tests, dependencies, public contracts, edge cases, and database usage in `docs/original-code-specs-<lib/project>.md`
3. Test Coverage — optional; measure and fill original behavior coverage in `docs/original-test-coverage-<lib/project>.md`
4. Class Group Analysis — identify bounded contexts, dependency chains, tightly coupled classes, and cross-group flows
5. Cross-Project Analysis — compare projects, detect shared flows and inconsistencies, and create `docs/cross-project-analysis.md`
6. Implementation Mapping — choose target approach and create `docs/target-code-specs-<lib/project>.md`
7. Final Review — review all specs for consistency, unresolved unknowns, dependencies, and readiness
8. Implementation — after explicit approval, implement one project at a time from approved specs and validate behavior

**Expect:** heavy subagent use, often one focused subagent per phase or project. HITL confirms applicable phases, phase transitions, target-spec approval, public API changes, and implementation start. Your responsibility is to provide source/target expectations, compatibility requirements, test expectations, deployment constraints, and careful spec review.

```
/modernization-flow Re-architect monolith to microservices
/modernization-flow Migrate the billing module from Java 8 to Java 21, one phase at a time
```

Read full workflow: [Modernization Flow](/rosetta/docs/modernization-flow/). For principles, red flags, process, and start prompt templates: [Modernization Guide](/rosetta/docs/modernization/).

</details>

<details markdown="1">
<summary><b>External Library</b></summary>

Onboards an external or private codebase so AI agents can use it in the current project without direct source access during later work. Rosetta packages the external project, extracts a compact learning flow, publishes reference material, and verifies that agents can find it.

**Use when:** agents need to understand an internal SDK, shared library, external service client, or source outside the current workspace.

**Phases:**
1. Discovery — ask for project path, validate access, detect project name, version, and tech stack
2. Analysis — package codebase with compressed Repomix XML, read README, identify entry points, and generate a short learning flow
3. Publishing — publish `{project-name}.xml` and `{project-name}-onboarding.md`, update `docs/ARCHITECTURE.md` with the required `refsrc` usage rule, confirm document IDs, and clean temporary files
4. Verification — search by project name, verify tags, display the learning flow, and confirm onboarding

**Expect:** sequential orchestration rather than named subagents. Artifacts include compressed XML for AI consumption, a short onboarding document, and a required `docs/ARCHITECTURE.md` rule telling later agents to use the onboarded `refsrc` artifacts with search. Your responsibility is to provide an accessible path and correct detected metadata if needed.

```
/external-lib-flow Teach AI about our internal authentication library at <path>
/external-lib-flow Document the shared utilities package
```

Read full workflow: [External Library Flow](/rosetta/docs/external-lib-flow/)

</details>

<details markdown="1">
<summary><b>Coding Agents Prompting</b></summary>

Authors or adapts prompts for AI coding agents. Rosetta keeps orchestration thin, records state after every phase, carries an approved Prompt Brief through the work, and validates that the final prompt set traces back to the original intent.

**Use when:** creating prompts, rules, or instruction sets for coding agents; adapting a prompt from one IDE or agent to another; or validating prompt quality before persistence.

**Phases:**
1. Discover — collect local context, prompt-family artifacts, and required references; produce Discovery Notes and Reference Set
2. Extract and Intake — extract source-prompt requirements, ask clarifications, and produce a Prompt Brief plus Open Questions
3. Blueprint — design structure, actors, contracts, and boundaries for the target prompt set
4. Draft Loop — draft target prompts from the approved Prompt Brief and Blueprint
5. Hardening and Edit Loop — review and edit each target prompt until pass criteria or HITL decision
6. Simulate — run realistic execution traces and check context/cognitive load across the prompt chain
7. Validate — produce Final Prompt Set and Validation Pack with checklist results, tests, failure modes, and traceability

**Expect:** discoverer and prompt-engineer subagents. Required artifacts include state, Discovery Notes, Reference Set, Prompt Brief, Blueprint, Draft Prompt Set, Prompt Set, Simulation Notes, and Validation Pack. HITL gates include Prompt Brief approval, ambiguous blueprint tradeoffs, stalled loops, major simulation risk, and final approval before persistence.

```
/coding-agents-prompting-flow Create a coding workflow prompt for our internal AI agent
/coding-agents-prompting-flow Adapt this Claude prompt for Cursor
/coding-agents-prompting-flow Write prompts for our onboarding automation agent
```

Read full workflow: [Coding Agents Prompting Flow](/rosetta/docs/coding-agents-prompting-flow/)

</details>

### Always Active

Every request benefits from these regardless of workflow.

- **Execution policies** enforce plan-driven work, incremental validation, and memory-based self-learning. The agent consults `agents/MEMORY.md` during planning and records lessons learned. See [Architecture — Workspace Files](/rosetta/docs/architecture/#workspace-files) for the full file list.
- **HITL and questioning rules** govern how the agent interacts with you. Questions are batched (5-10 per round), prioritized by impact, each targeting a single decision. If something is unclear, Rosetta stops and asks.
- **[Subagent orchestration](/rosetta/docs/architecture/#bootstrap-flow)** defines how work gets delegated. Subagents start with fresh context, receive explicit scope boundaries, and return concise results. Independent work runs in parallel.

## Customization

Custom overrides work in all installation modes. You do not need to modify any Rosetta files.

### Project Context Files

The single most effective way to improve AI output. These files tell the AI what your project is, how it works, and what matters. Run initialization to generate them, then customize.

- **`docs/CONTEXT.md`** (the why) — purpose, business context, design principles, key workflows, constraints
- **`docs/ARCHITECTURE.md`** (the how) — system structure, component relationships, data flow, deployment
- **`docs/TECHSTACK.md`** (the what) — technologies, frameworks, tools, and reasoning behind each choice

The more your team invests in these three files, the fewer follow-up questions Rosetta asks and the better the output gets. See [Installation — Workspace Files Created](/rosetta/docs/installation/#workspace-files-created) for the full list of files Rosetta manages.

### Custom Rules

Add project-specific rules alongside Rosetta without touching its files.

| IDE / Agent | Core rules file | Additional rules |
|-------------|----------------|-----------------|
| Cursor | `.cursor/rules/agents.mdc` | `.cursor/rules/*.mdc` |
| Claude Code | `CLAUDE.md` | `.claude/rules/*.md` |
| GitHub Copilot | `.github/copilot-instructions.md` | `.github/instructions/*.instructions.md` |
| Windsurf | `.windsurf/rules/*.md` | All `.md` files auto-load |
| JetBrains (Junie + AI Assistant) | `.aiassistant/rules/agents.md` | `.junie/guidelines.md` |
| Antigravity / Google IDX | `.agents/rules/agents.md` | `.agents/rules/*.md` |
| OpenCode | `AGENTS.md` | `.opencode/agent/*.md` |

### Turn Off the Rosetta Report

The Rosetta report is on by default. To turn it off for a repository, add this line to the repo-root `AGENTS.md`, `CLAUDE.md`, or `GEMINI.md`:

```
Rosetta contribution report: off
```

Delete the line to turn it back on. To turn it off for the current session only, ask the agent in chat.

The agent reads this line only from these three files. IDE rule files, such as `.cursor/rules/*`, are not read for this setting.

### Customize Rosetta

To add your organization's skills, rules, and workflows, or adjust Rosetta's, without forking, keep them in a customization root that mirrors `instructions/` (for example `acme-rosetta/r3/core/skills/acme-deploy/SKILL.md`) and build your own plugin:

```sh
npx -y rosettify-plugins@latest --source <rosetta checkout> --customizations acme-rosetta \
  --publish rosetta,rosetta-light --output <dir>
```

`<dir>` must hold only generated plugins: each run removes every subfolder that the plugin catalog does not declare.

- A new path adds a file.
- The same path as a Rosetta file appends your body to it.
- `name~overwrite~.md` replaces the file.
- A leading OrderToken (`name~001~.md`) orders several files at one path. It sorts as plain text, so pad it with zeros.

Details, scoping tokens, and install steps: [Build customized plugins](/rosetta/docs/plugins/#build-customized-plugins).

### Recommended MCP Servers

MCPs give the AI eyes and hands beyond the codebase.

- **[Context7](https://github.com/upstash/context7)** — up-to-date library documentation
- **[Playwright MCP](https://github.com/microsoft/playwright-mcp)** — interact with web pages through structured accessibility snapshots
- **[Chrome DevTools](https://github.com/ChromeDevTools/chrome-devtools-mcp)** — full browser control with console, network tab, snapshots
- **[GitNexus](https://github.com/abhigyanpatwari/GitNexus)** — indexes any codebase into a knowledge graph. Third-party tool will have access to IP. Review license and policy with your manager. Free for non-commercial or personal use; PAID for commercial or business use — see [GitNexus Enterprise Licensing](https://github.com/abhigyanpatwari/GitNexus?tab=readme-ov-file#enterprise).
- **[Graphify](https://github.com/safishamsi/graphify)** — MIT-licensed alternative that turns a project into a queryable knowledge graph. Third-party tool will have access to IP. Review license and policy with your manager.
- [Figma MCP](https://github.com/GLips/Figma-Context-MCP) — Figma integration so AI can see designs directly
- [Jira & Confluence MCP](https://www.atlassian.com/platform/remote-mcp-server) — tickets, comments, and documentation
- [Fetch](https://github.com/modelcontextprotocol/servers/tree/main/src/fetch) — retrieve and process content from APIs and web pages
- [Repomix MCP](https://repomix.com/guide/mcp-server) — documentation for AI to use existing client libraries
- [DeepWiki](https://docs.devin.ai/work-with-devin/deepwiki-mcp) — up-to-date documentation
- [Database MCPs](https://glama.ai/mcp/servers?attributes=category%3Adatabases) — read schema, read data

Bold entries are strongly recommended. The rest depend on your project needs.

<details markdown="1">
<summary><b>Skills</b></summary>

Reusable units of work that workflows and subagents invoke. Each skill focuses on one type of task.

| Skill | What it does |
|-------|-------------|
| **Coding** | Implementation with KISS/SOLID/DRY principles, multi-environment awareness, systematic validation |
| **Testing** | Thorough, isolated, idempotent tests with 80% minimum coverage and scenario-driven testing |
| **Tech Specs** | Clear, testable specifications defining target state architecture, contracts, and interfaces |
| **Planning** | Execution-ready plans from approved specs using sequenced WBS and HITL checkpoints |
| **Reasoning** | Structured meta-cognitive reasoning using canonical 7D for complex problems |
| **Questioning** | Targeted clarification questions when high-impact unknowns block safe execution |
| **Debugging** | Root cause investigation before attempting fixes for errors, test failures, unexpected behavior |
| **Load Context** | Fast, automated loading of current project context for planning and understanding user intent |
| **Reverse Engineering** | Extract what a system does and why from source files, stripped of implementation details |
| **Requirements Documentation Authoring** | Atomic requirement units with EARS format, explicit user approval, and traceability |
| **Requirements Use** | Consume approved requirements to drive planning, implementation, and validation |
| **Coding Agents Prompt Adaptation** | Adapt prompts from one coding agent/IDE to another while preserving intent and strategy |
| **Large Workspace Handling** | Partition large workspaces (100+ files) into scoped subagent tasks |
| **Init Workspace Context** | Classify initialization mode and build existing file inventory |
| **Init Workspace Discovery** | Produce TECHSTACK.md, CODEMAP.md, DEPENDENCIES.md from workspace analysis |
| **Init Workspace Documentation** | Create CONTEXT.md, ARCHITECTURE.md, IMPLEMENTATION.md, ASSUMPTIONS.md, MEMORY.md |
| **Init Workspace Patterns** | Extract recurring coding and architectural patterns into reusable templates |
| **Init Workspace Rules** | Create local cached agent rules configured for IDE/OS/project context |
| **Init Workspace Shells** | Generate IDE/CodingAgent shell files from Rosetta schemas |
| **Init Workspace Verification** | Verify initialization completeness and run catch-up for missed artifacts |
| **Backward Compatibility** | Ensure changes preserve backward compatibility |
| **Code Review** | Structured code review against standards and intent |
| **Context Engineering** | Advanced context construction and optimization |
| **Data Generation** | Generate test data and synthetic datasets |
| **Design** | System and API design patterns |
| **Discovery** | Deep codebase and domain discovery |
| **Documentation** | Technical documentation authoring |
| **Git** | Git operations and workflow management |
| **Large File Handling** | Process files too large for single-pass context |
| **Plan Review** | Review execution plans for completeness and risk |
| **Prompt Diagnosis** | Diagnose and fix underperforming prompts |
| **Research** | Systematic deep research using meta-prompting with grounded references and self-validation |
| **Scenarios Generation** | Generate test scenarios from requirements |
| **Security** | Authorized security review with secret-first gates, bounded pre-production testing, lossless evidence, independent review, and later-remediation task inputs |
| **Simulation** | Simulate prompt execution for validation |
| **Technical Summarization** | Concise technical summaries of complex content |
| **Template Execution** | Execute parameterized prompt templates |
| **Coding Agents Prompt Authoring** | Author, update, and validate prompts for AI coding agents with analytics artifacts |
| **Coding Agents Farm** | Orchestrate multiple coding agents in parallel on isolated git worktrees |
| **Natural Writing** | Clear, human-sounding text without AI cliches or marketing hype |

</details>

<details markdown="1">
<summary><b>Agents</b></summary>

Workflows delegate phases to specialized subagents. Each has a focused role, its own context window, and access to relevant skills. The orchestrator coordinates sequence, state, and approvals.

| Agent | Role |
|-------|------|
| **Discoverer** | Lightweight. Gathers context from codebase and external sources before any work begins |
| **Executor** | Lightweight. Runs simple commands and summarizes results to prevent context overflow |
| **Planner** | Produces sequenced execution plans scaled to request size with quality gates |
| **Architect** | Transforms requirements into technical specifications and architecture decisions |
| **Engineer** | Executes implementation and testing tasks |
| **Reviewer** | Inspects artifacts against intent and contracts, provides recommendations |
| **Validator** | Verifies implementation through actual execution and evidence-based validation |
| **Analyst** | Business and technical requirements analysis |
| **Orchestrator** | Manages a team of subagents, owns delegation quality end-to-end |
| **Researcher** | Deep research with grounded references and systematic exploration |
| **Prompt Engineer** | Authors and adapts prompt artifacts under explicit HITL approvals |

</details>

<details markdown="1">
<summary><b>In Practice</b></summary>

### Feature Development

```
You: /coding-flow Add password reset functionality

What happens:
1. Rosetta loads the coding workflow
2. Agent reads CONTEXT.md and ARCHITECTURE.md
3. Agent discovers existing auth code and email service
4. Creates tech spec in plans/PASSWORD-RESET/
5. Creates implementation plan
6. Waits for your approval
7. Implements the feature
8. Separate reviewer inspects the code
9. Writes tests (80%+ coverage)
10. Validator verifies against specs
```

### Requirements Before Building

```
You: /requirements-authoring-flow Define requirements for the checkout flow

What happens:
1. Rosetta loads the requirements workflow
2. Agent researches your codebase and asks clarifying questions
3. Drafts atomic requirements in EARS format
4. You approve each requirement individually
5. Validates for conflicts, gaps, and contradictions
6. Delivers to docs/REQUIREMENTS/ with traceability matrix
```

### Project Initialization

**Greenfield (new repository):**
```
You: "Initialize this repository using the respective Rosetta workflow, this is a new repository, target tech stack: ..., target architecture: ..., business context: ..."

What happens:
1. Agent scans your tech stack, dependencies, and project structure
2. Generates TECHSTACK.md, CODEMAP.md, DEPENDENCIES.md
3. Creates CONTEXT.md and ARCHITECTURE.md
4. Asks clarifying questions about your project
5. Verifies all generated docs
```

**Brownfield (existing repository):**
```
You: "Initialize this repository using the respective Rosetta workflow"

What happens:
1. Agent scans your tech stack, dependencies, and project structure
2. Generates TECHSTACK.md, CODEMAP.md, DEPENDENCIES.md
3. Creates CONTEXT.md and ARCHITECTURE.md
4. Asks clarifying questions about your project
5. Verifies all generated docs
```

The command above works on its own. You can add details to the same request. If your workspace contains multiple repositories:

```
Initialize this repository using the respective Rosetta workflow, this is a composite workspace
```

To tell the agent where dead code or existing specs live:

```
Initialize this repository using the respective Rosetta workflow, dead code is in <path>, existing specs are in <path>
```

### Research

```
You: /research-flow Investigate OAuth 2.0 options for our stack

What happens:
1. Rosetta loads the research workflow
2. Agent reads your project context
3. Crafts an optimized research prompt
4. You approve the research direction
5. Dedicated subagent runs the investigation
6. Delivers documented analysis with grounded references
```

</details>

<a id="how-rosetta-protects-you"></a>

<details markdown="1">
<summary><b>How Rosetta Protects You</b></summary>

These rules are always active. They cannot be turned off.

| Rule | What it means |
|------|---------------|
| **Approval before action** | Produces a plan and waits for your explicit approval before making changes |
| **No data deletion** | Never deletes data from servers or generates scripts that do so |
| **Sensitive data protection** | Personal, financial, and regulated data is masked and never shared or logged |
| **Bounded scope** | Tasks kept to a manageable size (up to 2 hours of work, 15 files, spec files under 350 lines) |
| **Tracks assumptions** | When something is unclear, asks rather than guesses |
| **Risk assessment** | Checks for access to dangerous tools (databases, cloud, S3) and assigns a risk level. High risk requires confirmation. Critical risk blocks execution |
| **SDLC only** | All requests must be development-related. No personal or private chats |
| **Context monitoring** | Warns at 65% context usage and escalates at 75% to prevent degraded output |

</details>

## Plugins

Rosetta is distributed as a single plugin for supported IDEs. The plugin bundles the full Rosetta instruction set locally, including workflows, skills, agents, rules, templates, and bootstrap guardrails.

See [Plugins](/rosetta/docs/plugins/) for install commands. A lightweight variant, `rosetta-light`, is also available. To add your own instructions, see [Build customized plugins](/rosetta/docs/plugins/#build-customized-plugins).

## Best Practices

- **Use slash commands.** Once initialized, use the slash command for the respective workflow and type your request naturally — the workflow guides AI and you along the way. See [Workflows](#workflows) for the full list.
- **Be specific.** More context means better output and fewer questions. `/requirements-authoring-flow Define requirements for the checkout flow covering discount codes, tax calculation, and payment retries` beats `/requirements-authoring-flow Write requirements for checkout.`
- **Read plans before approving.** The plan is your last checkpoint before work begins. Check scope, approach, and what will change.
- **Answer questions fully.** When Rosetta asks, it targets a specific gap. Short answers lead to incomplete solutions.
- **Write requirements first.** The requirements workflow prevents scope creep and gives you a clear acceptance baseline.
- **Invest in context files.** CONTEXT.md and ARCHITECTURE.md benefit every developer on the project.
- **Point Rosetta at existing specs.** Reference requirements, API contracts, or design documents in CONTEXT.md. Rosetta uses them as constraints instead of generating assumptions.
- **Clean up dead code before onboarding.** Unused code confuses AI the same way it confuses new developers.
- **Do not approve plans you have not read.** The approval gate only protects you if you use it.
- **Do not delete files in `docs/`.** They are Rosetta's project knowledge. Deleting them means starting over.
- **Switch sessions at 65% context.** Monitor context usage. If it goes above 65%, queue the message or wait for the earliest ability to switch over to a new session:

  `Please save execution state, workflow state, findings, decisions, intent with clarifications, honest concerns, failure modes, improvements, and tasks left to do as concise hand-off "agents/TEMP/execution-state.md" so that I can start a fresh new session and continue execution where you left it off. Also record work protocol, useful skills, processes.`

  Once file saved, start the new session with the same original slash command:

  `/<original-command> Please resume execution saved in "agents/TEMP/execution-state.md" according to flow instructions`

- **If AI gets stuck.** Monitor AI if it tries to solve the same problem but gets stuck, going in loops, or diverges. You should provide inputs on how to exactly solve it or ways to tackle the problem. You can also ask AI to spawn a smarter, focused subagent to solve that problem only by filling in this template:

  `Spawn subagent using <Claude Opus 5.5 | GPT-6.1-sol> with high reasoning model to figure out the <problem/issue/task/bug> itself. Do not provide your thinking, only provide context, the problem definition, expected behavior and allowed tradeoffs/alternatives (the ultimate end goal), do not limit its decisions or reasoning.`

- **Run a post-mortem on anything you want improved.** Not just failures — whenever a run disappointed you, fought you, or simply could have gone better, invoke the `post-mortem` skill (`/post-mortem`). It root-causes the behavior across your prompt, workspace files, local config, and Rosetta instructions, and recommends concrete fixes. If a defect is in Rosetta itself, it can also file sanitized feedback as a [Rosetta issue](https://github.com/griddynamics/rosetta/issues) — only with your explicit approval of the exact draft. Nothing is submitted without your sanction; no private code or data leaves your repository.
- Save cost — add the line below to your workspace AGENTS.md/CLAUDE.md to cut model output tokens:

  `MUST ALWAYS think, reason, plan, chat, document in compressed/terse/unicode chars/terms/always/no hieroglyphs; Exclude final artifacts, any tool calls, all code, etc.`

## Compaction

It is **NOT** recommended to perform compaction, but if there is reason and you cannot leave session, use `/compact` with a prompt like this:

```text
/compact
Compact context by high fidelity lossless token compression using:
- terms, patterns, unicode characters, and terse phrases
- remove non-essential formatting, duplicates, wrong decisions, wrong thinking,
  incorrect information, and non-relevant information you are sure 100%
- keep regulation, policies, HITL, and catalogs compressed
- keep user intent and Q&A mostly verbatim
- keep reasoning, decisions, key points, tasks, and workflows mostly verbatim
- keep still-relevant files as-is and tool calls compressed

Main goal:
- fully continue execution without noise
- keep it factual, exact, specific, and actionable
- avoid general summarization that loses value
```

## Video Tutorials

**Setup:**
- [Install without MCP](https://vimeo.com/1174124213/c50179147c?fl=ml&fe=ec) (2 min)
- [Install Using MCP](https://vimeo.com/1174124251/f38e017d8d?fl=ml&fe=ec) (3 min)
- [Initialize Repo](https://vimeo.com/1174124165/8f5fbd7775?fl=ml&fe=ec) (4 min)

**Configuration:**
- [Subagents, Skills, Commands, and Workflows in Claude Code](https://vimeo.com/1174124272/96056d5cc5?fl=ml&fe=ec)

**Workflows:**
- [Code, Validate, QA, Integration Testing, E2E testing](https://vimeo.com/1174123935/07e3dd6e97?fl=ml&fe=ec)
- [Code Comprehension](https://vimeo.com/1174124062/972091d57c?fl=ml&fe=ec)
- [Help, Research, and Modernization](https://vimeo.com/1174124096/b928f43fcf?fl=ml&fe=ec)

These videos were recorded in different IDEs to show that Rosetta works everywhere.

## Getting Help

- Run `/post-mortem` after a run that failed — or one you'd simply like to improve. It diagnoses the root cause, recommends fixes, and can draft a sanitized GitHub issue that is submitted only with your explicit approval
- [Website](https://griddynamics.github.io/rosetta/)
- [rosetta-support@griddynamics.com](mailto:rosetta-support@griddynamics.com)

## Related Docs

- [Overview](/rosetta/docs/overview/) — mental model and terminology
- [Quick Start](/rosetta/docs/quickstart/) — zero to working setup
- [Installation](/rosetta/docs/installation/) — all setup modes and environment variables
- [Architecture](/rosetta/docs/architecture/) — system structure, components, data flow
- [Contributing](/rosetta/docs/contributing/) — fastest path to a merged PR
- [Troubleshooting](/rosetta/docs/troubleshooting/) — symptom-first diagnosis
- [Deployment](/rosetta/docs/deployment/) — self-hosted MCP (optional, rarely needed)

---
