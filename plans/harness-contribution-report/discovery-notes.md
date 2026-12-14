# Discovery Notes — harness contribution report (issue #547)

Root: worktree `feat-547-contribution-report`. Paths below are relative to it. `W/` = `instructions/r3/core/workflows/`, `S/` = `instructions/r3/core/skills/`, `A/` = `instructions/r3/core/agents/`. Fact = quoted/read. Inference = marked `[INF]`. Not read: `plugins/**`, `instructions/r2/**`.

## 1. Run-end points per workflow

Entry files (tags contain `workflow`): 17 per `docs/ARCHITECTURE.md:206-211` ("Workflows ... 17"). Found in `W/`: adhoc, api-aqa, aqa (router), arrange-workspace, code-analysis, coding-agents-prompting, coding, coding-light, external-lib, help, init-workspace, modernization, requirements-authoring, research, security, testgen, ui-aqa = 17. `coding-flow~profile-lightweight-only~overwrite~.md` is a profile overwrite of `coding-flow` (frontmatter `name: coding-flow`, same phases as coding-light-flow; diff = `name:` line + step-7 wording only).

Common fact: NO workflow defines a standard run-end report. Final outputs are per-workflow, mostly "state file marked complete" + artifacts. No workflow says "report cost".

| Workflow | Last phase(s) (file:line) | Subagents in final phases | Final user-facing output (as written) |
|---|---|---|---|
| coding-flow | `<review_tests>` ph12 `W/coding-flow.md:154`; `<final_validation>` ph13 `:164-173` (applies MEDIUM,LARGE, subagent `validator`) | yes: reviewer (must-be-subagent), validator | `:168` "Output: final validation report." SMALL: `:169` "orchestrator confirms build + tests pass." ph10 HITL `:136-142` "Present implementation, review findings, and validation findings." No wrap-up/summary step. ph13 is last; nothing after it. |
| coding-flow (lightweight overwrite) / coding-light-flow | ph7 review_tests `:109`, ph8 final_validation `:119` in both files | yes | same as coding-flow (`W/coding-light-flow.md:123`, `:125` "SMALL: orchestrator confirms build + tests pass."). ph3 gate `:70` "This is the ONLY gate before implementation." |
| adhoc-flow | `<review_and_summarize phase="5">` `W/adhoc-flow.md:101-107` | no subagent attr on ph5 (orchestrator); ph3 reviewer (MEDIUM+) `:84` | `:105` "Summarize to user if completed." — the only explicit "summarize to user" step in any workflow. `:102` "Final review - validate against original intent." |
| research-flow | `<finalize phase="4" subagent="researcher">` `W/research-flow.md:55-61` | researcher | `:58` "Output: finalized research document."; `:59` "Update research-flow-state.md and mark complete." |
| code-analysis-flow | ph8 review `W/code-analysis-flow.md:109`; ph9 HITL user_review `:119`; ph10 finalize `:126-132` (architect) | reviewer, architect | `:121` "Present final artifacts and review findings."; `:127-128` update IMPLEMENTATION.md, "Mark ... state complete with phase evidence and artifact paths." |
| requirements-authoring-flow | ph6 validate (reviewer) `W/requirements-authoring-flow.md:101`; ph7 user_review HITL `:116`; ph8 finalization `:128` (requirements-engineer) | reviewer, requirements-engineer | ph8 "Deliver final approved requirement set ... Mark state as complete" (`:128-140`). ph6 `:109` "HITL: review findings with user as a narrative / story /walk-through". |
| coding-agents-prompting-flow | step 6 simulate `W/coding-agents-prompting-flow.md:79`; step 7 validate `:88-95` (prompt-engineer) | prompt-engineer (all steps) | `:91` "Output: `Final Prompt Set` + `Validation Pack` (`Checklist Results`, `Tests`, `Failure Modes`, `Traceability`...)"; `:93` "HITL final approval required before persistence; small tasks may stay in-memory and be returned in message." Uses `step=` attrs, not `phase=`. This flow's own validation pack is the closest existing "report" contract. |
| help-flow | ph3 guide `W/help-flow.md:110-123`; ph4 handoff optional `:125-131` (orchestrator) | discoverer | `:122` "HITL: present guide; ask if deeper drill-down is needed."; `:84` scale "conversational — output is a message, no files, no state tracking." |
| external-lib-flow | Phase 4 Verification `W/external-lib-flow.md:49-54` | none declared | `:52-53` "Display Learning Flow / Confirm AI onboarded". Not phase-tagged XML; markdown headings. |
| init-workspace-flow | ph9 verification `W/init-workspace-flow.md:114-120` (reviewer); then `<next_steps>` `:128-165` | reviewer | `:116` "Verify all files exist, run validation checklist, suggest next steps."; `:130-131` DEMAND user start new chat. Phase file `init-workspace-flow-verification.md:19` "Output: verification report, next steps, new-chat enforcement". |
| arrange-workspace-flow | ph6 configure_ecosystem `W/arrange-workspace-flow.md:59-63`; `<next_steps>` `:67`, `<completion>` `:110-113` | none declared | `<completion>` "Complete only when every applicable phase passes, skipped phases carry a recorded skip reason, `arrange-state.md` reflects every phase." |
| modernization-flow | Phase 7 Final Review `W/modernization-flow.md:80-85`; Phase 8 Implementation `:86-94` | subagent per phase (`:27` "MUST use best matching available separate subagents for each phase") | Phase 8 ends "MUST LOAD AND USE `coding-flow`" (`W/modernization-flow-implement.md` last line). `modernization-flow-review.md:65` "MUST spawn separate subagent to validate ...". State file `agents/modernization-flow-state.md` (NOT under TEMP — inconsistent with other flows). |
| security-flow | ph7 independent_review `W/security-flow.md:100-107`; ph8 report_and_package `:109-123`; `<completion>` `:146-150` | reviewer, engineer (all declared subagents mandatory `:30-37`) | ph8 `:110` "Builds sanitized review artifacts ... Ends without starting or managing remediation." `:107` reviewer "Expect: acceptance or defects with severity, evidence, required correction." Report template `S/security/templates/security-report.md:8` "P0/P1/P2/P3 counts:". |
| testgen-flow | ph6 test_case_export `W/testgen-flow.md:104-114` | engineer | `:107` export to TMS + "local export receipt at `plans/testgen-{TICKET-KEY}/export-report.md`". `<best_practices>` "On completion: link `requirements.md` + exported cases back to the source ticket". |
| api-aqa-flow | ph7 test_corrections `W/api-aqa-flow.md:117-124` (HITL) | engineer | `:18` "At completion the user has: corrected, passing API test files ...; the per-session artifacts ...; and `agents/TEMP/<FEATURE>/api-aqa-state.md` recording phase completion, metrics, and HITL approvals." |
| ui-aqa-flow | ph8 test_corrections `W/ui-aqa-flow.md:101-109` (HITL); `<workflow_success_criteria>` | engineer | "Overall run complete when every in-scope phase is marked done in `agents/TEMP/<FEATURE>/ui-aqa-state.md` ... and the user accepts the last test outcome or explicitly stops." |
| aqa-flow (router) | routing only `W/aqa-flow.md:16-34` | none | "It performs no phase work itself." Run end = target flow's end. |

Cross-cutting run-end mechanics (facts):
- `S/checklist/SKILL.md:33-53`: step 3 "Before reporting completion, reload the checklist and honestly validate every item"; step 4 "spawn a fresh-eye reviewer subagent ... It must report findings plus a 0–100% confidence score"; step 5 termination criteria. Not referenced by any workflow (grep `SKILL \`checklist\`` in core: no hits outside own skill) `[fact]`; reached by skill description only.
- `S/orchestration/SKILL.md:19` "Integrate checklists: generate overall end-to-end checklist (like DoD) ... make final reviewer & validator to ultimately honestly check it."; `:81` "close flow with a validation task."; `S/orchestration/assets/o-team-manager.md:38` "Close out: validate against the original intent ... Prove it: problem + solution + evidence it actually works; partial → state what remains."
- `S/rosetta/SKILL.md:28` start-of-run user message exists: "tell the user once `Context loaded using Rosetta: [workflow selected + brief summary]`". No end-of-run counterpart.
- `rules/bootstrap-alwayson.md:34` "review = static inspection · validation = run it & manual QA by subagent — gates acceptance · done = ultimately works: usable, correct, real value".
- `S/hitl/SKILL.md:63` gate 8 "Final acceptance on requirement coverage — ALWAYS a gate."; `:73` "Workflows MUST include HITL checkpoints: ... final delivery (coverage before closing)."
- `S/self-learning/SKILL.md:28` / `S/deviation/SKILL.md:20`: "RECOMMEND user USE SKILL `post-mortem` ...; recommendation is required, NEVER run it yourself." (post-mortem is user-invoked, post-hoc, harness-diagnosis; not a run-end report).
- State files per flow (candidate evidence source `[INF]`): `agents/TEMP/<FEATURE>/<flow>-state.md` — coding `W/coding-flow.md:33`, adhoc `W/adhoc-flow.md:31`, security `W/security-flow.md:42`, prompting `W/coding-agents-prompting-flow.md:29`, api-aqa `api-aqa-state.md`, ui-aqa `ui-aqa-state.md`; testgen uses `plans/testgen-{TICKET-KEY}/testgen-state.md`; init `agents/init-workspace-flow-state.md` (file exists at `agents/init-workspace-flow-state.md`); modernization `agents/modernization-flow-state.md`.
- Existing orchestrator todo ledger: `rules/bootstrap-alwayson.md:39` "Tasks = execution ledger ... close on evidence not assumption".

Observation `[INF]`: the single shared "end" for the 3 coding variants is `final_validation` (ph13/ph8); `adhoc-flow` ph5 is the only phase telling the orchestrator to write to the user. All other flows end at a state-file update; the user sees whatever the orchestrator writes. Reviewer/validator phases that must-be-subagent: coding ph5/8/12 (`:86,:114,:154`), adhoc ph3 (`:84`), code-analysis ph8 (`:109`), requirements ph6 (`:101`), security ph7 (`:100`), coding-light/lightweight ph2/5/7 (`W/coding-light-flow.md:58,:88,:109`).

## 2. Subagent output contracts

Dispatch side (orchestrator → subagent):
- `S/orchestration/SKILL.md:93-111` `<subagent_prompt_template>`: fields `Tasks* · Scope* · [Constraints] · References · Checklist* · Skills* · Original request* · Context* · Output specs* · Evidence specs* · [Process Requirements]`. Output specs line `:107`: "message <content + format — unambiguous, so orchestrator can verify> · [files: <high volume → unique path per subagent + format>] · MUST return: results, summary, side effects, anomalies, discoveries, contract changes, deviations, inconsistencies, insights". Evidence specs `:108`: "proofs you demand back — per claim: deep links + line ranges + brief quotes; facts != assumptions; add what honestly was not done entirely or partially".
- `S/orchestration/SKILL.md:16` "Subagent output = input, not truth: judge/reconfirm/fill gaps; spawn focused follow-ups; merge into one grounded result — never blind-accept/discard."; `:15` "user CANNOT see orchestrator<->subagent channel"; `:79` "TEMP folder for coordination + large I/O."; `:85` "Keep subagent and follow up with 'Honestly what was done and what could be done better?'".
- `S/orchestration/README.md`-level invariant (subagent-directives README): template field names are an exact-name contract with `subagent-directives` (`S/subagent-directives/README.md` Invariants: "close out against `orchestration/SKILL.md`'s `<subagent_prompt_template>` field names verbatim ... renaming a template field there breaks the mapping here").

Receive side (subagent):
- `S/subagent-directives/SKILL.md:18-20`: "Close out against the prompt's Checklist; report honestly: deviations, assumptions, open items (coded ≠ done)." / "Return EXACTLY per Output specs — nothing missing, nothing extra." / "Provide proofs per Evidence specs".
- So findings format is NOT fixed by Rosetta; it is whatever the dispatching orchestrator writes into `Output specs*`. `[INF]` a per-finding schema (source step, severity, changed-result) can only reach the orchestrator if the dispatch prompt (or a workflow phase) demands it.

Agent files (no output formats defined):
- `A/reviewer.md:24` "producing findings and recommendations. Parent makes final decisions."; `:22` validation "Every recommendation traces to a specific contract or intent element"; `:42-43` "Report findings and recommendations to parent." No severity, no format. Pitfalls `:49-51` advisory-only, no fixes.
- `A/validator.md:21` "Every finding must be backed by execution evidence, not assumption."; `:39` "Report findings with evidence and pass/fail determination to parent."; pitfall `:46` "Reporting assumptions as findings without execution evidence". No severity, no format.
- `A/executor.md:20` "Input, output, and context are all to be defined by caller. MUST STOP and LET PARENT decide if execution fails or scope is unclear."
- `A/discoverer.md` (the role of this task) similar "Return structured discovery notes to parent".
- Lightweight profile variants exist for every agent (`A/*~profile-lightweight-only~overwrite~.md`; reviewer variant differs only in `model:`/`effort: high`, `A/reviewer~profile-lightweight-only~overwrite~.md:5-6`). Any agent-file change needs both variants `[INF]`.
- Workflow phases: only phase text defines "Output: review findings and recommendations" (coding-flow `:89,:117,:157`) / "validation findings" (`:129`) / "final validation report" (`:168`). No fields.

Existing finding/severity conventions elsewhere (facts):
- `S/checklist/SKILL.md:15` "Limited only by medium+ findings ... Calibrates severity from impact, risk, and consequences of omission/failure."; `:44-46` "Any new medium+ finding must be added to the checklist"; confidence score 0–100 `:43`.
- `S/post-mortem/SKILL.md:22` "Severity: P0 unsafe/false/unusable · P1 quality/reliability/cost/token consumption/privacy risk · P2 friction/duplication/variance · P3 nice-to-have."; report template `:79-101` (Layer, Trigger, Source, Expected vs actual, Root cause, Reasons, Frequency, Confidence). Mentions "handoff quality (per subagent if multi-agent)" `:32`.
- `S/security/SKILL.md:98` "Recommend P0-P3 contextually"; `W/security-flow.md:107` reviewer "Expect: acceptance or defects with severity, evidence, required correction."; `W/security-flow-independent-review.md:35` "Return defects with severity, evidence, and required correction." and `:46` checklist "Reviewer identity differs from producers."
- `S/backlog/assets/story-validator.md:34-66` `<severity>` classes (start blocker / completion hold / advisory), "classified in this context and not in a dispatch" (`:26`) — precedent for orchestrator-side severity classification and a "report contract".
- `S/coding-agents-prompt-authoring/assets/pa-validation-report.md` (66 lines; not opened in detail — see Gaps) = prompt-authoring validation report template.

## 3. Config / opt-out mechanisms (exhaustive for r3/core + docs; "none found" where stated)

A. HITL opt-out phrase (the only user-facing behavior switch in instructions).
- `S/hitl/SKILL.md:3` description "MANDATORY unless user requested EXACTLY `fully autonomous` or `No HITL`."; `:14` "THE ONLY opt-out: user DIRECTLY EXPLICITLY says EXACTLY `fully autonomous` or `No HITL` — disables HITL for that session only; `dangerous-actions`/`sensitive-data` guardrails stay."
- Workflows repeat with different casing: `W/coding-flow.md:23`, `W/coding-light-flow.md:24`, `W/coding-flow~...overwrite~.md:24`, `W/security-flow.md:21` "`hitl` (all, unless `No HITL` or `Fully Autonomous`)"; mandated template text `docs/schemas/workflow.md:38` and `S/coding-agents-prompt-authoring/references/pa-rosetta.md:21`.
- User docs: `FAQ.md:104` "Include the literal phrase `fully autonomous` or `no HITL` in your request. This is the only accepted opt-out; ambiguous phrasing won't disable HITL by design."; `user-guide/05-tips-and-troubleshooting.md:64`; `user-guide/scenarios/coding.md:70`; `docs/web/docs/faq.md:110`.
- Inconsistency (fact): three casings across hitl skill / workflows / FAQ ("No HITL"/"Fully Autonomous"/"fully autonomous"/"no HITL"). Scope: session-only, request-text, natural-language.
- Memory constraint on reuse: `agents/MEMORY.md:25` "HITL Applies At Workflow Gates ..."; `MEMORY.md:40` "A HITL gate must surface the capability and let the USER choose".

B. `gain.json` (repo root; also exists in this repo, `gain.json:1-30`). It is SDLC/tooling config, NOT a behavior-flag file.
- `S/load-project-context/SKILL.md:25` "`gain.json` — SDLC setup + Rosetta file locations; wins conflicts".
- Schema template `W/init-workspace-flow-context.md:72-125`: keys `description`, `servicesDescription`, `codingAgents`, `sdlc.*` (issue_tracker, wiki, test_management, scm, build_management, ux, infrastructure, iac, hosting, monitoring, logging, security, unit_tests, integration_tests, e2e_tests, performance_tests, testing_harness, code_graph ...), `vocabulary`, `versions.rosetta`.
- `W/init-workspace-flow-context.md:44` "`gain.json` is the single source of truth for SDLC tooling; it wins in conflicts with other files"; `:61` "If `gain.json` already exists: read it, ask only about gaps and placeholders; never overwrite confirmed values". QA flows read it: `W/ui-aqa-flow-data-collection.md:22`, `S/qa-structure/SKILL.md:24`, `S/data-collection/SKILL.md:37`.
- No feature-toggle key exists. Adding one would be a NEW schema key `[INF]`; it would touch the init template above (`W/init-workspace-flow-context.md:72-125`), `gain.json` here, and `init-workspace-flow-state` handling ("never overwrite confirmed values").

C. Hook env vars (runtime scripts, not instruction behavior): `docs/ARCHITECTURE.md:410` read-once hook: "TTL from `READ_ONCE_TTL` (seconds, default 20 min). Advises by default; `READ_ONCE_MODE=deny` soft-denies, a shell retry carrying `# READ-OVERRIDE` bypasses it, `READ_ONCE_DISABLED=1` turns it off." Only hook with an off switch found. `docs/ARCHITECTURE.md:406` dangerous-actions: "overridable by re-issuing the call with a `# Rosetta-AI-reviewed` marker". Plugins currently ship SessionStart bootstrap only: `docs/ARCHITECTURE.md:402` "the shipped plugins are currently generated with `--deterministic-hooks false`". Hooks "inject advisory context ... nothing is displayed directly to the user" (`docs/ARCHITECTURE.md:387`). No Stop/SubagentStop hook exists in `src/hooks/src/hooks/` (list: codemap-refresh, dangerous-actions, lint-format-advisory, loose-files, md-file-advisory, read-once, read-once-reset) — fact; `docs/hooks/claude-code.md:40-41,60-61,133-136` document `Stop`/`SubagentStop`/`SessionEnd` events as verified wire events (hooks could in principle observe; none do).

D. Plugin/build level toggles: plugin variants `rosetta` vs `rosetta-light` (`PLUGINS.md:26`; `docs/ARCHITECTURE.md:322,339`); profile directive filenames `~profile-<name>-only~` and `~overwrite~` (`docs/ARCHITECTURE.md:358-367`: "`profile-<name>-only` includes the file only while that profile is active. With no active profile every profile-scoped file is excluded."); customization roots `--customizations` (`docs/ARCHITECTURE.md:217-222`: "A file at an existing path is appended to the earlier contribution. A file with the `overwrite` directive replaces all earlier contributions"). `PLUGINS.md:218` "`coding-flow~profile-lightweight-only~.md` appends only in `rosetta-light`." `[INF]` An org can already disable/override any instruction by shipping an overwrite customization; that is a build-time, org-wide mechanism, not a per-workspace config.
- `S/harness/SKILL.md:24-28` how users customize what a plugin provides: "Skill, subagent, workflow, command → copy into the repository, then customize there ... Rule → never copy. Write a new rule. Hook → user disables the plugin's ... Small fix or addition → `CONTEXT.md` ..., `ARCHITECTURE.md` ..., or `AGENTS.md`/`CLAUDE.md`. Terse and minimal, always." (This is the existing documented user-side customization path for instruction behavior.)
- Workflow-level: `W/init-workspace-flow.md:72` `<rules ... optional="true" permanently-disabled ...>`, `:76` `<patterns ... optional="true" default="false" ...>` `:78` "DISABLED by default. Execute only if user directly requests patterns." (phase-level on/off precedent, request-driven.) `W/coding-flow.md:30` `/goal`, `:13` TDD "If context already contains request for TDD" — request-text conditions. `docs/definitions/workflows.md` lists user-enabled `/goal`, `/advisor`, `graphify` (do not clean up; `MEMORY.md:13`).
- `CONFIGURATION.md` (root; mirrored `docs/web/docs/configuration.md`) = workspace setup (CONTEXT/ARCHITECTURE/refsrc/patterns/ecosystem), headers `:9,:17,:24,:28,:56,:86,:111,:115,:166,:376`. No settings keys.

E. MCP/CLI env vars `ROSETTA_*` (`ROSETTA_SERVER_URL`, `ROSETTA_API_KEY`, `ROSETTA_MODE`, `ROSETTA_DEBUG`, ...; e.g. `docs/MCP-ARCHITECTURE.md`, `INSTALLATION.md`) — server/CLI connection config only; unrelated to workflow behavior (fact from grep of `ROSETTA_` in md).

F. None found: no workspace file, plugin setting, or env var that toggles a Rosetta instruction behavior on/off per workspace. `grep -rEi "opt.?out|disable"` over `instructions/r3/core` returned only phase-level `permanently-disabled`/`DISABLED by default` (init-workspace) and unrelated Solr hits. Claude Code `.claude/settings.json` exists in repo (`.claude/settings.json`), not read; it is the repo's own settings, not a Rosetta feature `[not verified]`.

## 4. Cost / telemetry reporting

Fact: no instruction asks the agent to report number of agents/steps, wall-clock time, or tokens at run end.
- grep (`wall.?clock|elapsed|duration|token (usage|count|consum|cost)|number of (agents|subagents|steps)|metrics`) in `instructions/r3/core` found only: `W/testgen-flow-project-config-loading.md:139-143` `## Metrics` (domain counts "P1 ticket-fields:[n]/wiki:[n] · P2 contradictions:[n]..."; `W/testgen-flow.md:29` SELF-CHECK uses it); `W/testgen-flow-gap-and-contradiction-analysis.md:99` template field "- **Analysis Duration**: [Time spent]"; `W/api-aqa-flow.md:18` state file "recording phase completion, metrics, and HITL approvals"; `W/arrange-workspace-flow-configure-ecosystem.md:34-45` token-saving tips (`rtk`, "Save cost — add the line below to your workspace AGENTS.md/CLAUDE.md to cut model output tokens"); `S/design/assets/*` (cost as design topic, unrelated).
- Token guidance exists but as sizing, not reporting: `S/orchestration/SKILL.md:36` "Request sizing point is to keep all agents/subagents context under 250K tokens ... Once above 200K the price is doubled."; model tiers `:42-62`.
- User-side token tips: `user-guide/05-tips-and-troubleshooting.md:24` "### Lowering your token bill".
- Platform side `[INF]`: counts of subagents are derivable from the orchestrator's own spawn calls/todo ledger; wall-clock and tokens depend on host agent exposure (not verified for any IDE). Claude Code exposes `Stop`/`SubagentStop` hook events (`docs/hooks/claude-code.md:40-41`); payload fields for tokens/time not checked.
- External Claude Code tooling (outside Rosetta) in this session exposes session usage (`get_usage`), not Rosetta-defined.

## 5. Docs to update (if every harness run ends with a contribution report)

Facts on layout: user-guide/ is mirrored at `docs/web/user-guide/` (files: configure, index, initialize, install, scenarios, tips, what-is-rosetta, workflow-map); root `*.md` mirrored at `docs/web/docs/*.md`; skill `sync-web-site` (`.claude/skills/sync-web-site/SKILL.md`: "To synchronize web site with changes made to local *.md files"). Per-flow pages `docs/web/docs/<flow>.md` share sections: `## Workflow At A Glance`, `## Workflow Overview`, `## Interaction Flow`, `## How To Review Results`, `## Artifacts You Will Get`, `## Source Files` (not all pages have all; see below).

| Path | Section affected | Why |
|---|---|---|
| `docs/web/docs/coding-flow.md` | `## TL;DR` (:13), `### 13. Final validation` (:405-421, "last validator gate"), `## How To Review Results` (:422), `## Artifacts You Will Get` (:443) | run end |
| `docs/web/docs/coding-light-flow.md` | `## Workflow Overview` (:64), `## Artifacts You Will Get` (:128) (no Interaction Flow / How To Review) | run end |
| `docs/web/docs/adhoc-flow.md` | `## Workflow Overview` (:87), `## Interaction Flow` (:111), `## How To Review Results` (:259), `## Artifacts You Will Get` (:295) | ph5 "Summarize to user" |
| `docs/web/docs/{research,code-analysis,requirements-authoring,coding-agents-prompting,security,testgen,api-aqa,ui-aqa,modernization,init-workspace,arrange-workspace,external-lib,help}-flow.md` | `## How To Review Results` + `## Artifacts You Will Get` (line numbers: research :215/:251; code-analysis :259/:292; requirements :248/:281; prompting :314/:333; security :251/:286; testgen :324/:349; api-aqa :288/:306; ui-aqa :295/:311; modernization :272/:290; init :348/:376; arrange :200/:216; external-lib :255/:284; help :217/:237) | only if report applies to these flows |
| `docs/web/docs/aqa-flow.md` | none expected (router; only `## Source Files` :39) | router |
| `USAGE_GUIDE.md` (mirror `docs/web/docs/usage-guide.md`) | `## How Rosetta Works` (:11-20), per-workflow `<details>` blocks under `## Workflows` (:22-430; e.g. Init Workspace block shows **Phases:** / **Expect:**), `### Always Active` (:430), `## Customization` (:438; sub: Project Context Files :442, Custom Rules :452, Customize Rosetta :466), `## Best Practices` (:688) | where "on by default, how to disable" must be stated |
| `OVERVIEW.md` (mirror `docs/web/docs/overview.md`, `docs/web/overview.md`) | `## Session Lifecycle` (:76), `## Key Concepts` (:36) | run lifecycle / subagents |
| `FAQ.md` (mirror `docs/web/docs/faq.md`) | HITL opt-out Q (:94-104; opt-out at :102-104) — add sibling Q for report on/off | existing opt-out doc location |
| `CONFIGURATION.md` (mirror `docs/web/docs/configuration.md`) | none today (workspace setup only); candidate if setting lives in workspace files | config home |
| `user-guide/scenarios/*.md` (mirror `docs/web/user-guide/scenarios/`) | per scenario `## What you'll be asked to do`, `## What it creates` (coding.md :63,:72). Scenarios: adhoc-task, analyze-a-codebase, author-agent-prompts, automate-api-tests, automate-ui-tests, coding, generate-test-cases, get-help, modernize, onboard-a-library, requirements, research, security-review | end-of-run output |
| `user-guide/05-tips-and-troubleshooting.md` (mirror `docs/web/user-guide/tips.md`) | `### Lowering your token bill` (:24), `## Common questions` (:56; HITL opt-out :64), `### Run a post-mortem ...` (:86) | disable how-to; cost |
| `user-guide/workflow-map.md` / `user-guide/README.md` / `01-what-is-rosetta.md` | optional "shape every scenario shares" text in workflow-map | shared shape |
| `docs/ARCHITECTURE.md` | `## Instruction Structure` counts table (:206-211: Skills 43, Workflows 17, Workflow files 70, Rules 5, Agents 10) if any skill/workflow/rule/agent file is added; `## Hooks Runtime` (:385) if a hook is used; `## Pipelines`/`## Extension Points` unlikely | counts verified by `scripts/verify` (`ac_counts.py`; scope in `docs/definitions/live_counts.json`) |
| `docs/CONTEXT.md` | not read in full by me (see Gaps); AGENTS.md says it holds "Value Delivery" and "Design Philosophy" | possible value/behavior statement |
| `docs/definitions/{skills,workflows,agents,rules,templates}.md` | add the name only if a new skill/template is created | canonical list |
| Skill `README.md` of every touched skill (`S/<name>/README.md`) | maintainer doc, "Invariants" | `MEMORY.md:242` |
| Root `README.md` `## Skills` one-liners | only if new skill (`MEMORY.md:254`) | mirrored |
| `CHANGELOG.md`, `agents/IMPLEMENTATION.md` (`### Instructions and Skills` :141, `### Workflows and Automation` :193 — latter is CI-pipeline content), `agents/MEMORY.md` | per repo conventions | `AGENTS.md` / `IMPLEMENTATION.md:285-291` "Keep this file under roughly 150 lines" (currently 291 lines) |
| `plugins/**` | generated; DO NOT edit (`MEMORY.md:85`); regenerated by `scripts/pre_commit.py` | |

## 6. Canonical-list and authoring constraints

`docs/definitions/*` (fact):
- `workflows.md:1-18` lists 16 names (includes `aqa-flow (router: ui-aqa / api-aqa / testgen)`; does NOT list `coding-light-flow` — present as an entry file in `W/` and excluded from request-type counts via `live_counts.json` `request_type_exclusions`: "aqa-flow: router", "coding-light-flow: variant of coding-flow"). `:20-26` "User-enabled features referenced by workflows ... intentionally not defined anywhere in this repository" (`/goal`, `/advisor`, `graphify`).
- `skills.md` lists 55 bullets incl. 11 "(not yet)"/TBD names (backward-compatibility, context-engineering, data-generation, documentation, large-file-handling, prompt-diagnosis, review, simulation, technical-summarization, template-execution) and all 43 existing skill folders (diff verified). A prospective "report"/"review" name: `review (not yet)` exists at `skills.md:17`. `checklist`, `post-mortem`, `self-learning`, `harness`, `orchestration`, `subagent-directives`, `hitl` are listed.
- `agents.md`: lightweight = discoverer, executor; full = researcher, requirements-engineer, planner, architect, engineer, reviewer, validator, prompt-engineer; "orchestrator ... it is top agent (no agents file for it!)". Line: "reviewer - logically reviewing result vs intent (output maybe wrong)"; "validator - actually runs sample or real tasks locally (this provides great insights, rarely wrong)". 10 agent files in `A/` = 2 lightweight + 8 full.
- `rules.md`: 7 conceptual bullets (core principles, behavior rules, guardrails, recursive rules, research/coding/prompting best practices) vs 5 actual rule files in core (bootstrap-alwayson, local/mcp/plugin-files-mode, speckit-integration-policy).
- `templates.md`: includes `checklist`, `planning`, `validation`, `state-tracking`, `workflow-instance`, `workflow-phase-instance` ... no `report`/`contribution` template. Core `templates/` holds only `shell-schemas/`.
- `folder-structure.md:44` "Set Scope — `core` - composable skills, always-on rules, bootstrap, templates, workspace and help workflows. No agents." — stale vs reality (core has 10 agents, `docs/ARCHITECTURE.md:206-211`) [inconsistency].

`pa-rosetta.md` (read in full, 102 lines):
- `:58-67` "Rosetta definitions policy: ... Use names from `docs/definitions/*.md` · Missing name: ask explicit user question · Do not auto-add out-of-list items · Reference prompts by logical name only · Do not explain referenced prompt internals · Use mandatory wording for required behavior · Avoid optional qualifiers for required behavior."
- `:18-24` workflows "AT LEAST MUST declare in prerequisite phase 0" the 4-line block (prep steps; `load-project-context`, `orchestration (medium+)`, `hitl (all, unless No HITL or Fully Autonomous)`; todo ledger; JIT load).
- `:26` "Spawned subagents do NOT run this startup chain: they start with only `bootstrap-alwayson.md` + the orchestrator's dispatch prompt, MUST USE SKILL `subagent-directives`, and load `load-project-context` or other skills only when the prompt requires them." → subagents do not know of the report unless the dispatch prompt says so.
- `:73-84` closed alias set: `USE SKILL`, `USE FLOW <name>.md`, `INVOKE SUBAGENT`, `APPLY PHASE <file>.md`, `READ/APPLY RULE`, `READ TEMPLATE`, `READ/APPLY SKILL FILE <subpath>` (never carries a skill name; cross-skill = intent form), `LIST`. "`APPLY PHASES` forbidden — phases are one-at-a-time." "The set below is CLOSED — never invent aliases".
- `:12-17` entry model: plain request → lean path (no workflow); `/rosetta` → route; `/<workflow>` → direct. Implication `[INF]`: "every harness run" in the issue includes plain-request sessions that never load a workflow; only always-on bootstrap (`rules/bootstrap-alwayson.md`, always loaded) or a skill reaches those.
- `:86-100` principles: "Progressive Disclosure", "Process Enforcement", "Tell How to think, not what to do", "Evidence-Based", "Scope control".

`coding-agents-prompt-authoring/SKILL.md` boundaries (`:74-85`): "Workflow/Phase/Subagent/Skill/Rule do not know about their siblings (skill can't call skill, phase can't call phase)"; "Workflow does not know which rules subagents use"; "Rule is completely unaware of everything"; "Exception: frontmatters (coding agent contract) and keywords (example: "validation report", "specification")"; `:70-72` "Do not cross skills folder isolation". `:34` "No change log or change explanations in the prompt". `:42` every skill folder has `README.md` (spec `references/pa-schemas.md` `<skill_authoring>`). `:134-142` read the five canonical lists when target is Rosetta.

Schemas (`docs/schemas/*.md`): skill `description` budget "all skills share ~1K tokens — keep ≤ ~25 tokens and dense" (`skill.md:4`); agent/rule/workflow description "< ~15 tokens" (`agent.md:4`, `rule.md:4`, `workflow.md:3`); workflow schema: phase attrs `subagent`, `role`, `subagent_required_model`, `must-be-subagent` (`workflow.md:45-47`), "workflows ... must be small and short, skills already define how things work" (`:14`). `MEMORY.md:23`: "A line repeated verbatim across many files is a convention, not a defect — `All Rosetta prep steps MUST be FULLY completed, ...` is mandated by all three schemas and `skills/coding/README.md` forbids rewording it locally." `bootstrap-alwayson.md` header `compact="NEVER" summarize="AS-IS"`; every added bootstrap line costs always-loaded tokens (`agents/IMPLEMENTATION.md:151` r3 bootstrap-reduction: "runtime footprint is `bootstrap-alwayson.md` plus exactly one mode file").
- Build constraints: `docs/ARCHITECTURE.md:227` "Filenames stay unique across the tree"; filenames lowercase-dash (`folder-structure.md`); new skill = `S/<name>/SKILL.md` + `README.md`; counts table + `verify counts` (`docs/ARCHITECTURE.md:434` pre_commit order); phase files named `<flow>-<phase>.md`; profile variants `~profile-lightweight-only~overwrite~` need parallel edits if a lightweight overwrite exists (coding-flow lightweight overwrite and coding-light-flow are near-identical duplicates).
- Version bump: `AGENTS.md` "Bump versions for changes in `src` folder" — instruction-only change does not require bump `[INF; confirm]`; plugins regenerated via `scripts/pre_commit.py`.

## 7. Memory lessons (agents/MEMORY.md and IMPLEMENTATION.md)

Applicable rules (line numbers in `agents/MEMORY.md`):
- :22-23 Prescriptive schemas outrank observed patterns; verbatim-repeated lines are convention.
- :25-26 HITL applies at workflow gates, not every internal mechanic.
- :40-41 HITL gate presents capabilities, user decides; do not turn user rationale into AI-side heuristics (relevant to who decides default/disable).
- :43-44 Docs state facts/guards only; no narrated reasoning; no unverified tool data-flow claims (relevant to wording "tokens if available").
- :46-47 Read every file you cite; "Don't Dress Up Native Agent Mechanics As Rosetta Design".
- :49-50 Do not constrain verification subagents' sources/actions.
- :58-59 Do not manufacture approval questions for unrequested details.
- :61-62 Emitted recommendations directive, no "optionally"/internal qualifiers; also pa-rosetta `:66-67`.
- :85-86 Never edit `plugins/`; edit `instructions/r3/core` then run `scripts/pre_commit.py`.
- :88-89 Complete all prep steps (CONTEXT + ARCHITECTURE in full).
- :94-97 Load and execute matching workflow before implementation; even SMALL tasks run reviewer phase (applies=ALL).
- :114-115 Implement user's stated mechanism literally (issue AC (6) says "way to disable it in configuration" — do not substitute own abstraction without approval).
- :117-118 Don't surface internal implementation findings to non-code stakeholders (relevant: report is user-facing; what findings qualify).
- :141-142 Plan contradictions go back to original author. :144-145 zero-hint investigation prompts (relevant to how reviewers/validators are dispatched; a report must not prime them).
- :159-160 Requirement IDs/internal refs only in comments, never user-facing strings.
- :219-220 A finding contradicting an approved requirement is probably a misreading; two channels delivering the same content is a defect (bootstrap vs skill duplication).
- :222-223 Delivery artifacts state the target, never the path taken; :225-226 target-state only.
- :230-231 Workflows reach each target by three mechanisms (Claude manifest pointer; Cursor/Copilot relocation; Codex/Antigravity restructure into skills) — a new workflow behavior must survive all (relevant to wording of cross-refs).
- :239-240 closed alias vocabulary, plugin has no mapping. :242-243 every skill has README.md; rationale belongs in README, never SKILL.md. :245-246 reference sweeps include bare filenames. :248-249 never write "Rosetta drives/does/runs X" — the agent is the actor. :254-255 skill descriptions: purpose first, not README paraphrase; README `## Skills` mirrored.
`agents/IMPLEMENTATION.md`:
- `:141-154` Instructions and Skills: r3 bootstrap-reduction ("`subagent-directives` replaces `subagent-contract`; `orchestration` replaces `orchestrator-contract`"), skills carry no `context/agent/model/metadata` frontmatter keys (`:143`).
- `:193-212` Workflows and Automation = CI/GitHub Actions content, not Rosetta workflows; `repo-triage` instruction-quality path `:198` "use `orchestration`, dispatch a `coding-agents-prompt-authoring` subagent, and load Rosetta intro/patterns/hardening/schemas references."
- `:262-269` Documentation and Public Surface: "Usage guides describe workflow phases, expected subagents/artifacts, HITL gates, and user responsibilities".
- `:285-291` Maintenance Rules: "Keep this file under roughly 150 lines", "Do not add per-day implementation logs here." (file is already 291 lines — pre-existing inconsistency).

## 8. Reference Set (files authoring phases must read)

Must read in full:
1. `docs/CONTEXT.md`, `docs/ARCHITECTURE.md` (AGENTS.md requirement; I read ARCHITECTURE sections `:180-234`, `:385-467` only).
2. `instructions/r3/core/rules/bootstrap-alwayson.md` (64 lines) — always-on; any run-wide behavior either lives here or in a skill named in its `skill_engagement_rules` (`:55-62`).
3. `instructions/r3/core/skills/orchestration/SKILL.md` (117) — dispatch template + "Subagent output = input" (`:16`), exact-name coupling with subagent-directives.
4. `instructions/r3/core/skills/subagent-directives/SKILL.md` (33) + `README.md` (invariants).
5. `instructions/r3/core/skills/hitl/SKILL.md` (92) — opt-out phrase semantics.
6. `instructions/r3/core/skills/coding-agents-prompt-authoring/SKILL.md`, `references/pa-rosetta.md`, `references/pa-schemas.md` (skill/agent/workflow schemas, `<skill_authoring>`), `assets/pa-validation-report.md`, `assets/pa-change-log.md`.
7. `docs/definitions/{workflows,skills,agents,rules,templates}.md`, `docs/definitions/folder-structure.md`.
8. `docs/schemas/{skill,agent,workflow,phase,rule}.md` as applicable to what is authored.

Read as relevant to the target:
- `W/coding-flow.md` (ph5/8/9/12/13 `:86,:114,:125,:154,:164`), `W/coding-light-flow.md`, `W/coding-flow~profile-lightweight-only~overwrite~.md`, `W/adhoc-flow.md:101-107`, `W/security-flow.md` + `security-flow-independent-review.md` (existing reviewer return format with severity), `W/coding-agents-prompting-flow.md:88-95` (Validation Pack), `W/research-flow.md:55`, `W/code-analysis-flow.md:109-132`, `W/requirements-authoring-flow.md:101-140`.
- `A/reviewer.md`, `A/validator.md`, `A/executor.md` and their `~profile-lightweight-only~overwrite~` variants (output contracts absent).
- `S/checklist/SKILL.md` (53), `S/planning/SKILL.md` (99), `S/self-learning/SKILL.md` (43), `S/post-mortem/SKILL.md` (132; severity P0-P3 + report template; user-invoked), `S/deviation/SKILL.md`, `S/orchestration/assets/o-team-manager.md:35-38` (close-out), `S/orchestration/assets/o-session-execution-controller.md`, `S/subagent-directives/assets/s-session-execution-controller.md` (subagent reporting through `rosettify plan` CLI statuses `open|in_progress|complete|blocked|failed|removed`).
- `S/rosetta/SKILL.md` (start-of-run message precedent `:28`), `S/harness/SKILL.md:24-28` (customization path), `S/load-project-context/SKILL.md` (file roster; `gain.json`).
- `W/init-workspace-flow-context.md:72-125` (gain.json template) if a gain.json key is chosen.
- `docs/ARCHITECTURE.md:206-211` counts + `docs/definitions/live_counts.json` + `scripts/verify/ac_counts.py` if any file is added.
- User docs listed in section 5; `FAQ.md:94-112`; `.claude/skills/sync-web-site/SKILL.md`.
- `agents/MEMORY.md` rules listed in section 7.
- Issue #547 text (`gh issue view 547`), AC (1)-(6) (user-supplied copy matches).

## 9. Gaps / unknowns / anomalies

Gaps (not covered or only partly):
- `docs/CONTEXT.md` not read; `docs/ARCHITECTURE.md` read only sections `:180-234`, `:385-467`. Orchestrator must read both in full per AGENTS.md.
- Phase files of workflows (e.g. `modernization-flow-*.md`, `security-flow-*.md` other than independent-review, `testgen-flow-*`, `ui/api-aqa-*`, `init-workspace-flow-*`, `arrange-workspace-flow-*`) were grepped/partially sampled, not read in full; final-phase "Output" text for those comes from entry files.
- `assets/pa-validation-report.md`, `pa-change-log.md`, `references/pa-schemas.md`, `docs/schemas/*` read only via grep for limits; not read in full.
- `mcp-files-mode.md`, `local-files-mode.md`, `speckit-integration-policy.md` only grepped (no config/opt-out hits).
- `src/hooks` Stop/SubagentStop payload fields (tokens/time) not checked; IDE exposure of tokens/wall-clock per agent not verified for any of the six IDEs (Claude Code, Codex, Cursor, Copilot, Windsurf, Antigravity).
- `.claude/settings.json` not read.
- `scripts/verify/ac_counts.py` logic not read; counts rules inferred from `docs/definitions/live_counts.json` head only (banned patterns, "request_type_exclusions").
- Docs web mirrors (`docs/web/docs/*.md`, `docs/web/user-guide/*`) assumed to mirror root files; mirror process owned by `.claude/skills/sync-web-site` (not read in full).
- `docs/web/index.md`, `docs/web/overview.md`, `docs/web/roadmap.md`, `docs/web/contribute.md` not checked.

Anomalies / inconsistencies (facts):
1. HITL opt-out casing differs: hitl skill "EXACTLY `fully autonomous` or `No HITL`" (`S/hitl/SKILL.md:14`), workflows "`No HITL` or `Fully Autonomous`" (`W/coding-flow.md:23`), FAQ "`fully autonomous` or `no HITL`" (`FAQ.md:104`).
2. Workflows' orchestration scope differs: `W/coding-flow.md:23` "`orchestration` (all except small)" vs schema `docs/schemas/workflow.md:38` "(all except trivial)" vs pa-rosetta `:21` "(medium+)" vs `W/security-flow.md:21` "(medium+)". SMALL work may run no orchestrator/subagents (`S/orchestration/SKILL.md:26` "SMALL → handle it by yourself ... subagents are only for fresh-eye review"; `W/coding-flow.md:35` "Small uses subagents only for `must-be-subagent`"), so a "one row per harness step" report must handle runs with 0-2 subagents.
3. `coding-light-flow.md` (`name: coding-light-flow`) and the lightweight overwrite of `coding-flow` are duplicate texts (step 7 wording differs) — any edit to coding phases must be made in 3 files.
4. `docs/definitions/workflows.md` omits `coding-light-flow`; `folder-structure.md:44` says core has "No agents".
5. State file locations inconsistent: `agents/modernization-flow-state.md` vs `agents/TEMP/<FEATURE>/...` vs `plans/testgen-{TICKET-KEY}/testgen-state.md`.
6. `agents/IMPLEMENTATION.md` is 291 lines vs its own "roughly 150 lines" rule.
7. Workflow-phase attribute inconsistency: prompting-flow uses `step=`; research/requirements/help use `phase="0", applies=` with a comma (e.g. `W/research-flow.md:16`).
8. `agents/TEMP/harness-contribution-report/coding-agents-prompting-flow-state.md` exists (orchestrator's state; mentions open question "Where does the 'disable in configuration' setting live?"). Not edited by me.
9. `checklist` skill has no inbound reference from any workflow; end-of-run reviewer step in coding-flow is `final_validation` (validator) which already reads "review findings" as input (`W/coding-flow.md:168`) — reviewers' findings are available to the orchestrator in-context but not persisted in a mandated file (state-file update lines say only "Update `coding-flow-state.md`").
10. Subagent isolation: subagents "CANNOT see user" and orchestrator↔subagent channel is invisible to user (`S/orchestration/SKILL.md:15`); per AC (5) ("generated from actual subagent outputs") the only existing persistence primitives are TEMP files (`:79`), state files, the todo ledger, and `rosettify plan` CLI statuses `[INF]`.
11. "Would plain Claude Code have caught it" judgment: no instruction defines any such comparison; closest existing judgment concepts are `checklist` "medium+" severity and post-mortem P0–P3; no counterfactual precedent. `MEMORY.md:40-41` warns against encoding user rationale as AI-side heuristics; `MEMORY.md:43-44` warns docs must not assert unverifiable claims `[INF: relevant to the judgment column wording]`.
