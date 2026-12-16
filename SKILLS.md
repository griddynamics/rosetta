# Skills guide

*[← Start here](README.md)*

This page lists all 44 skills in one table, in alphabetical order. The 12 core skills are described in [Core skills](CORE_SKILLS.md). Here they have a short line and a link to that page.

You can call a skill yourself, in the form shown in the [README](README.md#the-idea-in-three-words). You choose the skills and their order, and the result is yours. Use skills for small or medium tasks. A workflow (a name that ends in `-flow`) covers all the work and costs more. See the [Workflow cheat sheet](WORKFLOWS.md).

A skill marked "No" cannot be called with a command. The agent loads it itself when the work needs it.

| Skill | What it gives you | You can call it | Details |
|---|---|---|---|
| `backlog` | Turns a thin ticket into a buildable one: gaps found, questions posed, facts written back. Also produces a WBS for people. | Yes | [README](instructions/r3/core/skills/backlog/README.md) |
| `checklist` | A session checklist that keeps long work from drifting or falsely appearing complete. It is not a plan, and it is verified at the end. | Yes | No README yet |
| `codemap` | Gives the AI a structural map of the repo to navigate by. Uses your LSP or code-graph tooling when available. | No. The agent loads it | [README](instructions/r3/core/skills/codemap/README.md) |
| `coding` | Write the change, only the change | Yes | [README](instructions/r3/core/skills/coding/README.md) |
| `coding-agents-farm` | Runs Claude, Codex, Copilot, Gemini and others in parallel on isolated git worktrees, for throughput or cross-model validation. Burns money fast, so it is gated behind explicit consent. | Yes | [README](instructions/r3/core/skills/coding-agents-farm/README.md) |
| `coding-agents-hooks-authoring` | Author, register, and debug hooks that fire on agent actions across every supported IDE. | Yes | [README](instructions/r3/core/skills/coding-agents-hooks-authoring/README.md) |
| `coding-agents-prompt-authoring` | Write, review, harden, and port your own skills, subagents, workflows, and rules, including between different IDEs and agents. | Yes | [README](instructions/r3/core/skills/coding-agents-prompt-authoring/README.md) |
| `dangerous-actions` | Before anything irreversible: blast radius first, safer alternatives offered, explicit approval required. Higher environments are off limits. | No. The agent loads it | [README](instructions/r3/core/skills/dangerous-actions/README.md) |
| `data-collection` | Read-only pull from issue tracker, test management, wiki, and the codebase. A ticket gets recorded, not acted on. Gaps and permission walls recorded, never guessed. | No. The agent loads it | [README](instructions/r3/core/skills/data-collection/README.md) |
| `debugging` | Root cause before fix | Yes | [README](instructions/r3/core/skills/debugging/README.md) |
| `design` | What to build | Yes | [README](instructions/r3/core/skills/design/README.md) |
| `deviation` | Stops the moment work no longer matches what you asked, or the AI cannot stand behind its own solution. Escalates instead of pressing on. | No. The agent loads it | [README](instructions/r3/core/skills/deviation/README.md) |
| `discovery` | What is already there | Yes | [README](instructions/r3/core/skills/discovery/README.md) |
| `harness` | Builds what the AI needs to run and check your system: command-line and MCP actions, dev containers, skills, subagents, workflows, hooks, and unattended automation. Encoded once, proved on every run. | Yes | [README](instructions/r3/core/skills/harness/README.md) |
| `hitl` | You stay in control | Yes | [README](instructions/r3/core/skills/hitl/README.md) |
| `large-workspace-handling` | Use when a repository is too big to handle at once. Splits into non-overlapping scopes, one subagent each, then a second wave verifies the work. | Yes | [README](instructions/r3/core/skills/large-workspace-handling/README.md) |
| `load-project-context` | Gives the AI your project's business context, architecture, and past decisions before any work starts. | No. The agent loads it | [README](instructions/r3/core/skills/load-project-context/README.md) |
| `natural-writing` | Strips AI giveaways: hype words, em-dashes, rhetorical questions, fake engagement. For docs, emails, posts, release notes. | Yes | [README](instructions/r3/core/skills/natural-writing/README.md) |
| `orchestration` | Who does the work | Yes | [README](instructions/r3/core/skills/orchestration/README.md) |
| `planning` | A plan the agent can follow | Yes | [README](instructions/r3/core/skills/planning/README.md) |
| `post-mortem` | Diagnoses why a session went wrong across your prompt, workspace docs, local config, Rosetta instructions, and tooling. Can file a sanitized issue when Rosetta is at fault. | Yes | [README](instructions/r3/core/skills/post-mortem/README.md) |
| `qa-knowledge` | QA engineering end to end: sources into requirements, gap analysis, Given-When-Then specs, TMS export, runnable API and UI tests, failure triage. Every case is implemented or recorded as a gap, never dropped. | Yes | [README](instructions/r3/core/skills/qa-knowledge/README.md) |
| `qa-structure` | Canonical paths, slugs, and state files for QA runs. Each session in its own folder, so parallel runs never collide and a long flow knows which phase is done. | No. The agent loads it | [README](instructions/r3/core/skills/qa-structure/README.md) |
| `questioning` | Ask before guessing | Yes | [README](instructions/r3/core/skills/questioning/README.md) |
| `reasoning` | Think harder on a hard choice | Yes | [README](instructions/r3/core/skills/reasoning/README.md) |
| `requirements-authoring` | Precise and atomic requirement units: EARS acceptance criteria, rationale, alternatives, dependencies, traceability. You combine them into stories or features. | Yes | [README](instructions/r3/core/skills/requirements-authoring/README.md) |
| `requirements-use` | Plans and builds from approved requirements. Every task, test, and result traces back to a requirement ID. | Yes | [README](instructions/r3/core/skills/requirements-use/README.md) |
| `research` | Researches any question grounded in your project, with real sources. Compares options and validates its own conclusions. | Yes | [README](instructions/r3/core/skills/research/README.md) |
| `reverse-engineering` | Recovers domain rules and intent from code into business specs. | Yes | [README](instructions/r3/core/skills/reverse-engineering/README.md) |
| `risk-assessment` | Checks what the AI can actually reach, such as databases, cloud accounts, and production servers. Rates the risk and blocks outright when it is critical. | No. The agent loads it | [README](instructions/r3/core/skills/risk-assessment/README.md) |
| `rosetta` | You want Rosetta to handle it itself. Classifies your request, picks the matching workflow, and runs it end to end. | Yes | [README](instructions/r3/core/skills/rosetta/README.md) |
| `security` | Review with evidence | Yes | [README](instructions/r3/core/skills/security/README.md) |
| `self-learning` | After a failure or a wrong result, stops and finds the cause, then records a reusable rule in the repo's memory so it does not repeat. | No. The agent loads it | [README](instructions/r3/core/skills/self-learning/README.md) |
| `self-organization` | Keeps work organized as it grows: splits oversized tasks and files, clears stale content, flags when a session should restart. Announces before it reorganizes. | No. The agent loads it | [README](instructions/r3/core/skills/self-organization/README.md) |
| `sensitive-data` | Secrets, keys, PII, PHI, and payment data never get read, printed, logged, or committed. Masked on sight, and the same care applies to the code it writes. | No. The agent loads it | [README](instructions/r3/core/skills/sensitive-data/README.md) |
| `solr-extending` | Custom Apache Solr plugins: SearchComponent, DocTransformer, QParser, update processors, function queries, and their solrconfig wiring. | Yes | [README](instructions/r3/core/skills/solr-extending/README.md) |
| `solr-query` | Apache Solr queries that return what you meant: eDisMax, block join, JSON facets, kNN, explain output, relevancy tuning. | Yes | [README](instructions/r3/core/skills/solr-query/README.md) |
| `solr-schema` | Apache Solr schema and solrconfig, audit or design: field types, analyzer symmetry, docValues, synonyms, commit strategy. | Yes | [README](instructions/r3/core/skills/solr-schema/README.md) |
| `solr-semantic-search` | Phrase-tagging semantic search on Solr: concept tagging, taxonomy, graph paths, ambiguity resolution. Lexical, not vector. | Yes | [README](instructions/r3/core/skills/solr-semantic-search/README.md) |
| `specflow-use` | Connects your workspace to Grid Dynamics SpecFlow through its MCP. | Yes | [README](instructions/r3/core/skills/specflow-use/README.md) |
| `subagent-directives` | Requested automatically by the orchestrator for every subagent: stay in scope, stop and report when blocked rather than improvise, prove each claim with links and line ranges. | No. The agent loads it | [README](instructions/r3/core/skills/subagent-directives/README.md) |
| `tech-specs` | What the result must satisfy | Yes | [README](instructions/r3/core/skills/tech-specs/README.md) |
| `testing` | Tests you can trust | Yes | [README](instructions/r3/core/skills/testing/README.md) |
| `tutorial` | Practice any workflow, skill, or rule on a real task from your repo. The AI runs it in simulation and writes nothing, stops wherever you would step in, and critiques each reply you give. | Yes | [README](instructions/r3/core/skills/tutorial/README.md) |

## Sources
The catalog above is the skills list previously in the README, with paths rewritten to `instructions/r3/core/skills/<name>/README.md`.
