# Prompt Brief — harness contribution report (issue #547)

Status: APPROVED by user ("Approve all") — all recommended options in `open-questions.md` accepted.

Approved decisions:
- OQ1 A: disable = documented line in the repo's `AGENTS.md`/`CLAUDE.md` (e.g. `Rosetta contribution report: off`).
- OQ2 C: any run (workflow or plain) that executed ≥1 harness step; router passes through.
- OQ3 C: new skill `contribution-report` + skill name added to the bootstrap orchestrator engagement line (`rules/bootstrap-alwayson.md:59`), bootstrap delta ≤ ~10 tokens; optional "contribution report" keyword in workflows that already end with their own report.
- OQ4 A: per-step ledger file in FEATURE TEMP, appended at each step return; report rendered only from it; short findings mini-schema demanded in dispatch `Output specs*`.
- OQ5 A: orchestrator judges; column marked estimate; "Maybe" when unsure; reason mandatory for "Probably not"/"Maybe"; "n/a" for 0-findings rows; never stated as measured.
- OQ6 B: label "Would the same agent with a plan, without the harness, likely have caught it?"
- OQ7 B: wall-clock from ledger start/end timestamps; tokens only if host exposes, else "not available"; never estimate.
- OQ8 B+C: one row per finding + "0 findings" row per empty step; each re-run its own row; TLDR first, ~2 pages max.
- OQ9 A: separate section after existing final output, before final acceptance gate / "done"; existing reports unchanged.
- OQ10 B: FAQ, USAGE_GUIDE, tips, workflow-map, OVERVIEW + web mirrors + maintainer docs (skill README, docs/definitions/skills.md, counts, root README `## Skills`).
- User clarification 1 (verbatim): "contribution-report needs to be called by agent by default if we used skills or workflow by Rosetta, I don't wanna to call in directly" → the agent engages the skill automatically; the user never invokes it.
- User clarification 2 (verbatim, on whether always-on setup skills trigger it): "load-project-context, hitl it's the other's skill - this one should show the buatiful report in concole what Rosetta did" → [INF, pending confirmation] setup/prep skills alone (`load-project-context`, `hitl`) do not trigger the report; trigger = a Rosetta workflow ran or another Rosetta skill/subagent did work. New requirement: the report is visually polished ("beautiful") console output of what Rosetta did.
- User clarification 3 (verbatim): "contribution-report should record all action in session if there was a Rosetta call (skills/workflows) and in the end of work show the report for user what Rosetta did" → confirms clarification 2 trigger: once any Rosetta skill/workflow call happens in a session, the ledger records the session's actions from then on; at the end of work the user sees the report of what Rosetta did. [INF, pending confirmation] "all action" = every Rosetta-driven step (workflow phase, skill use, subagent dispatch/return, review/validation, HITL gate, finding), not every individual tool call.
- User confirmation (verbatim): "yes, Rosetta-driven steps only, not every tool call" → granularity CONFIRMED; clarification 2 trigger reading CONFIRMED (prep skills alone do not trigger).
- User clarification 4 (verbatim, Russian): "важно , в репорте мы не просто показываем что за skill/flow была заранено и сколько минут мы потратили и  детали рана мы показываем value розетты. Потому что сейчас если агента просто спросить - дай мне импакт Розетты , он скажет что розетта ничего и не сделалал, а это не так" (EN: "important: in the report we don't just show which skill/flow ran, how many minutes we spent and run details — we show Rosetta's value. Because now if you just ask the agent 'give me Rosetta's impact', it says Rosetta did nothing, and that's not true.") → report purpose = demonstrate Rosetta's value with evidence, not an activity log. [INF, pending confirmation] value categories + attribution design proposed to user.
- A4 resolved: `docs/ARCHITECTURE.md:141` — instruction changes bump plugins version via `scripts/bump_versions.sh`.
Sources: issue #547 (AC1-AC6, quoted below), user request, `discovery-notes.md` (cited `disc §n`), files cited `path:line`. Paths relative to repo root. `[INF]` = inference, needs confirmation. `OQn` = item in `open-questions.md`.

User request (verbatim): "Add a final 'contribution report' step to Rosetta workflows, built from actual subagent outputs: one row per step, including 0-findings rows, with 'changed the result?' and 'would plain Claude Code have caught it?' columns, plus a net-value sentence. On by default, with a documented way to disable it. Edit only instructions/r3/core; do not edit plugins/ by hand."

```xml
<prompt_brief goal="At the end of every harness run (scope per OQ2) the user receives a contribution report table built from recorded subagent/step outputs, with one row per harness step (0-findings rows included), a net-value sentence, and run metrics; on by default; disable documented and done in configuration (OQ1)." target_audience="Executing top-agent/orchestrator (produces the report); subagents (produce findings it is built from); user (reads report, disables it); maintainers (docs)">
  <non_goals>
    - Cross-task aggregation over 5-10 tasks (issue follow-up).
    - Benchmark mode / running plain agent vs harness per task (issue follow-up; rejected alternative "too expensive").
    - Telemetry (issue follow-up).
    - Dumping raw subagent outputs to the user (issue rejected alternative "too verbose").
    - Manual user ask at run end (issue rejected alternative "stopgap; orchestrator may summarize from memory").
    - Changing what reviewers/validators check, or how workflows decide pass/fail.
    - Edits to `plugins/**` (regenerated only) and `instructions/r2/**`.
    - Hook-based capture (shipped plugins carry no advisory hooks: `docs/ARCHITECTURE.md:341,402`) [INF: excluded; confirm].
  </non_goals>
  <context>
    <must_know>
      - Problem (issue): "Subagent findings reach the user only as the orchestrator's compressed verdict ('approved with changes')"; user sees overhead ("6 agents, ~20 minutes of waiting") not per-step outcome.
      - No workflow defines a standard run-end report; most end at "state file marked complete" (disc §1). Only `adhoc-flow` ph5 says "Summarize to user if completed." (`instructions/r3/core/workflows/adhoc-flow.md:105`). Start-of-run message precedent exists, no end counterpart (`instructions/r3/core/skills/rosetta/SKILL.md:28` per disc §1).
      - Existing final reports that the new report must coexist with: coding `final_validation` "Output: final validation report." (`workflows/coding-flow.md:168`); prompting-flow `Validation Pack` (`workflows/coding-agents-prompting-flow.md:91`); security report template (disc §1); init verification report (disc §1). See OQ9.
      - Subagents start with ONLY `bootstrap-alwayson.md` + dispatch prompt (`instructions/r3/core/skills/coding-agents-prompt-authoring/references/pa-rosetta.md:26`); findings format is whatever `Output specs*` demands (`skills/orchestration/SKILL.md:107`; disc §2). Reviewer/validator agent files define no output format (disc §2).
      - "user CANNOT see orchestrator<->subagent channel" (`skills/orchestration/SKILL.md:15`); "Subagent output = input, not truth ... merge into one grounded result" (`:16`).
      - SMALL work may run without `orchestration` and with subagents only for `must-be-subagent` phases (`workflows/coding-flow.md:23,35`; `skills/orchestration/SKILL.md:26`). Plain requests take the lean path with no workflow (`pa-rosetta.md:15,97`; `docs/ARCHITECTURE.md:120,131`).
      - No per-workspace on/off toggle for any instruction behavior exists (disc §3F). Existing switches: HITL opt-out phrase, session-only (`skills/hitl/SKILL.md:14`); `gain.json` = SDLC tooling config, no feature keys (disc §3B); build-time customization overwrite, org-wide (`docs/ARCHITECTURE.md:217-222`); hook env vars (`docs/ARCHITECTURE.md:410`).
      - Bootstrap priority: "user explicit instructions > this bootstrap_alwayson > CLAUDE/AGENTS/GEMINI.md > Rosetta skills/workflows" (`rules/bootstrap-alwayson.md:16`) — affects which disable location can override which placement (OQ1×OQ3).
      - No instruction reports agents/steps count, wall-clock, or tokens (disc §4). Host exposure of tokens/time not verified for any IDE (disc §9).
      - No counterfactual ("would the agent alone have caught it") precedent; closest severity scales: `checklist` medium+ (`skills/checklist/SKILL.md:15`), post-mortem P0-P3 (disc §2).
      - Rosetta ships to 7 IDE targets (`docs/ARCHITECTURE.md:327-335`); prompts are coding-agent-agnostic (`pa-rosetta.md:32,95`; `docs/CONTEXT.md:130`). Issue wording "plain Claude Code" names one host (OQ6).
    </must_know>
    <can_assume>
      - Report language/format = markdown table in the final user message [INF].
      - Same behavior in `rosetta` and `rosetta-light` plugins [INF; lightweight variants are kept in sync per `docs/ARCHITECTURE.md:360`].
      - "Harness step" = orchestrator-dispatched subagent run, or a workflow review/validation/planning step (issue: "orchestrator, reviewer subagents, planning and review steps") [INF; granularity OQ8].
    </can_assume>
  </context>
  <inputs>
    <input name="step_record" type="per-step entry, written when the step returns" required="true" notes="step name/phase · agent role · findings (short, each with link to its source output) or '0 findings' · changed result? (filled after orchestrator integrates) · judgment + reason. Storage per OQ4."/>
    <input name="run_metrics" type="counts + optional measures" required="true" notes="number of agents, number of steps; wall-clock and tokens only if obtainable, else stated as not available (OQ7)."/>
    <input name="disable_setting" type="configuration value" required="false" notes="location per OQ1; absent → report on."/>
  </inputs>
  <outputs>
    <output name="contribution_report" type="markdown in final user message" schema="| Step | What it found | Changed the code/result? | Would plain Claude Code with a plan likely have caught it? | (column label per OQ6) + one-sentence net-value summary, e.g. '1 finding likely missed without the harness (docs only); everything else would have been caught anyway.' + per-run line: agents/steps, wall-clock, tokens (if available)"/>
  </outputs>
  <constraints>
    <must>
      - R1 [AC1] "At the end of each run the user gets the report table, not only a verdict." Final step "before 'done'" (issue). Run scope per OQ2.
      - R2 [AC2] "Every finding lists its source step/agent and whether it changed the result."
      - R3 [AC3] "The 'would plain Claude Code have caught it?' column has an explicit judgment (Yes / Probably not / Maybe / n/a), with a one-line reason where it is not obvious." Closed value set, verbatim.
      - R4 [AC4] "Steps with no findings are listed too (a '0 findings' row), so the full cost is visible."
      - R5 [AC5] "The report is generated from actual subagent outputs, not reconstructed from memory." Mechanism per OQ4.
      - R6 [AC6] "The behavior is documented and on by default, with a way to disable it in configuration." Location per OQ1; implement the user's chosen mechanism literally (`agents/MEMORY.md` "Implement The User's Stated Mechanism").
      - R7 Net-value one-sentence summary (issue "Proposed").
      - R8 Per run: "number of agents/steps, wall-clock time and tokens (if available)" (issue). Never fabricate unavailable values (`rules/bootstrap-alwayson.md:37` "No assumptions -> either find the truth or state unknown").
      - C1 Edit only `instructions/r3/core/**` + user docs; never `plugins/**` (user request; `docs/ARCHITECTURE.md:308`); regenerate plugins via `scripts/pre_commit.py` (`docs/ARCHITECTURE.md:300,305`).
      - C2 Names from canonical lists only; a new skill/template name is not in `docs/definitions/skills.md`/`templates.md` → explicit user question, no auto-add (`pa-rosetta.md:58-67`). See OQ3.
      - C3 Closed alias set only (`pa-rosetta.md:73-84`); cross-skill = intent form, never another skill's file path (`:81`).
      - C4 Sibling-unawareness and skill isolation: skill/workflow/phase/subagent/rule do not know siblings; keywords (e.g. "contribution report") are the allowed semantic contract (`coding-agents-prompt-authoring` SKILL boundaries; disc §6).
      - C5 Bootstrap cost: `bootstrap-alwayson.md` is always loaded, `compact="NEVER"` (`rules/bootstrap-alwayson.md:11`); runtime footprint is bootstrap + one mode file (`docs/ARCHITECTURE.md:108`). Any bootstrap addition is minimal and justified (OQ3).
      - C6 Lightweight duplicates edited in parallel: `coding-light-flow.md` + `coding-flow~profile-lightweight-only~overwrite~.md` (disc §9.3); every agent file with its `~profile-lightweight-only~overwrite~` twin (`docs/ARCHITECTURE.md:360`).
      - C7 Exact-name contract between `orchestration` `<subagent_prompt_template>` field names and `subagent-directives` (`skills/subagent-directives/README.md:27`): change both sides together or neither.
      - C8 Every touched/new skill has `README.md` updated; rationale in README, never SKILL.md (`agents/MEMORY.md` "Every r3 Skill Folder Has README.md").
      - C9 New file → update counts table `docs/ARCHITECTURE.md:206-211`, `docs/definitions/*`, root `README.md` `## Skills` (if skill) (disc §5-6).
      - C10 Docs state facts and target state only; "the agent" is the actor, never "Rosetta does X"; no process narrative (`agents/MEMORY.md` "Docs State Facts/Guards Only", "Rosetta Is The MD Files", "Every Delivery Artifact States The Target").
      - C11 Prompts: no change log/explanations; directive wording, no optional qualifiers for required behavior (`pa-rosetta.md:66-67`).
      - C12 Agent-agnostic wording in instructions (`pa-rosetta.md:95`; `docs/CONTEXT.md:130`).
    </must>
    <should>
      - Reuse existing primitives (FEATURE TEMP folder `skills/orchestration/SKILL.md:79`, dispatch `Output specs*` `:107`, state files) over new mechanisms.
      - Report fits the HITL review limit "max ~2 pages ... TLDR first" (`skills/hitl/SKILL.md:51`).
      - User docs mirrored to `docs/web/**` via `sync-web-site` / `scripts/sync_user_guide_web.py` (disc §5; `docs/ARCHITECTURE.md:443`).
    </should>
    <could>
      - Persist the rendered report next to the ledger for later aggregation (enables the follow-up, does not implement it) [INF].
    </could>
    <wont>
      - Aggregation, benchmark mode, telemetry (issue follow-ups).
      - New hook or Stop/SubagentStop capture.
      - Changes to reviewer/validator judgment criteria or workflow gates beyond the report step.
    </wont>
  </constraints>
  <assumptions>
    - A1 [INF] "Harness run" = a run that executed at least one harness step; a run with none has nothing to report (OQ2).
    - A2 [INF] "Changed the code/result?" is decided by the orchestrator after integration; a subagent cannot know whether its finding was applied.
    - A3 [INF] Applies to `rosetta-light` identically.
    - A4 [INF] Version bump: `docs/ARCHITECTURE.md:141` says `instructions/**` changes bump plugins; `AGENTS.md` says bump for `src`; disc §6 assumed no bump. Orchestrator confirms.
    - A5 [INF] The report is part of the final delivery message, not a new HITL gate (OQ9).
  </assumptions>
  <open_questions>
    - OQ1-OQ10 in `open-questions.md` (disable location, run scope, placement + skill name, AC5 mechanism, judgment honesty, column label, tokens/time, row granularity, coexistence + gate timing, docs scope).
  </open_questions>
  <risks>
    - Counterfactual column read as measured fact → misleading value claims, liability-shaped like unverified docs claims. Mitigation: OQ5 honesty rules.
    - Self-assessment bias: orchestrator grades its own harness (inflate or deflate) (`skills/orchestration/SKILL.md:81` "never self-review").
    - Context compaction/long runs → report rebuilt from memory, violates AC5. Mitigation: record at return time (OQ4).
    - Fabricated wall-clock/token numbers when host does not expose them (OQ7).
    - Reach gap: SMALL runs and plain requests skip `orchestration` → no report → AC1 fails (OQ2×OQ3).
    - Bootstrap bloat: every session (incl. subagents) pays tokens; subagents may emit reports themselves.
    - Priority clash: behavior in bootstrap outranks a disable line in `AGENTS.md`/`CLAUDE.md` (`rules/bootstrap-alwayson.md:16`).
    - Drift: per-workflow placement = 17 entry files + 2 duplicates to keep aligned.
    - Two reports at run end (existing final report + contribution report) → noise, duplicated content (`agents/MEMORY.md` "two channels delivering the same content is a DEFECT").
    - Findings may carry sensitive data into the user message → `sensitive-data` guardrail applies [INF].
    - Report noise on tiny/conversational runs (help-flow "output is a message, no files" disc §1).
  </risks>
  <hitl_gates>
    <gate decision="Disable setting location (OQ1)" why="tradeoff; AC6 literal 'in configuration'" default_if_unknown="Block implementation; ask">
      - AGENTS.md/CLAUDE.md line · gain.json key · request phrase · org customization overwrite
    </gate>
    <gate decision="Run scope (OQ2) and placement + new skill name (OQ3)" why="scope + canonical-list addition + bootstrap token cost" default_if_unknown="Block; ask">
      - bootstrap · orchestration skill · new skill · per-workflow final phase · hybrid
    </gate>
    <gate decision="AC5 recording mechanism (OQ4)" why="design tradeoff" default_if_unknown="Ask">
      - FEATURE TEMP ledger · state files · subagent-written finding files · todo ledger
    </gate>
    <gate decision="Judgment honesty rules + column label (OQ5, OQ6)" why="user-facing wording; agent-agnostic vs issue literal" default_if_unknown="Ask">
      - orchestrator judges · subagent self-judges · fresh-eye judge · rubric
    </gate>
    <gate decision="Tokens/time handling (OQ7), granularity (OQ8), coexistence (OQ9), docs scope (OQ10)" why="output contract" default_if_unknown="Ask">
      - options per OQ
    </gate>
    <gate decision="Brief approval" why="task definition" default_if_unknown="Status stays Draft">
      - explicit approval sentence
    </gate>
  </hitl_gates>
  <ideas>
    - Ledger-first: write each step record the moment a subagent returns; render the report only from the ledger (makes AC5 checkable).
    - Demand a tiny findings mini-schema in dispatch `Output specs*` (finding · evidence link) so source attribution is native, not reconstructed.
    - "contribution report" as a keyword contract shared by workflow/phase/skill text without sibling awareness.
    - Honest default: "Maybe" when unsure; reason mandatory for "Probably not" and "Maybe"; "n/a" for 0-findings rows; header marks the column as an estimate.
    - Wall-clock from timestamps written to the ledger at run start/end (host-agnostic) [INF].
    - End-of-run counterpart to the existing start-of-run `Context loaded using Rosetta` message.
  </ideas>
  <success_criteria_smart>
    - S1 [AC1,AC4] Simulated MEDIUM `coding-flow` run: final message holds the table with one row per executed harness step, 0-findings rows present, before "done".
    - S2 [AC2] Every finding cell names its source step/agent and a Changed value (Yes/No).
    - S3 [AC3] Every judgment ∈ {Yes, Probably not, Maybe, n/a}; reason present where rules require it.
    - S4 [AC5] Every row traces to a record written at step return (path/entry), checkable after the run.
    - S5 [R7,R8] Net-value sentence present; agents/steps counts present; wall-clock/tokens present or stated as not available — no estimate presented as measured.
    - S6 [AC6] No configuration → report appears; documented disable setting set → no report; both verified by simulation.
    - S7 [AC6] Docs (scope per OQ10) state: on by default + exact disable steps; web mirrors synced.
    - S8 SMALL run with only a `must-be-subagent` reviewer and (if OQ2 includes) a plain request with a subagent: report appears.
    - S9 `scripts/pre_commit.py` passes (structure, crossrefs, counts, links); `plugins/` regenerated, not hand-edited.
    - S10 Bootstrap token delta within the budget the user approves in OQ3.
  </success_criteria_smart>
</prompt_brief>
```
