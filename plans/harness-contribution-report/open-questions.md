# Open Questions — harness contribution report (issue #547)

Companion to `prompt-brief.md`. Each question: one decision, options, tradeoffs, **Recommended** marked. `[INF]` = inference. Priority order: OQ1-OQ4 block the design; OQ5-OQ10 shape the output contract. Suggested batches: OQ1-OQ5, then OQ6-OQ10.

## OQ1 — Where does the "disable in configuration" setting live? (AC6)

Fact: no per-workspace toggle for any instruction behavior exists (discovery §3F). Bootstrap priority: user explicit > bootstrap > CLAUDE/AGENTS/GEMINI.md > skills/workflows (`instructions/r3/core/rules/bootstrap-alwayson.md:16`).

| Option | Tradeoffs |
|---|---|
| A. A documented line in the repo's `AGENTS.md`/`CLAUDE.md` (e.g. `Rosetta contribution report: off`) | + Persistent per repo, agent-agnostic, no schema change, matches the documented customization path ("Small fix or addition → ... `AGENTS.md`/`CLAUDE.md`", `skills/harness/SKILL.md:24-28` per discovery §3D). − Free text, not a typed key. − Ranks BELOW bootstrap: works if the behavior lives in a skill/workflow; if it lives in bootstrap, the bootstrap line must itself say "unless disabled". |
| B. New key in `gain.json` (e.g. `rosetta.contributionReport: false`) | + Structured; `gain.json` "wins conflicts" (`skills/load-project-context/SKILL.md`). − `gain.json` is SDLC tooling config, no feature keys today; new schema key touches the init template (`workflows/init-workspace-flow-context.md:72-125`). − Not read in every session: `load-project-context` mandates reading only CONTEXT/ARCHITECTURE [INF: plain requests may never see it]. |
| C. Request phrase, like the HITL opt-out (e.g. `No contribution report`) | + Precedent (`skills/hitl/SKILL.md:14`), zero files. − Session-only, not "configuration" — does not meet AC6 literally. |
| D. Org build customization (`--customizations` overwrite of the instruction) | + Org-wide, exists today (`docs/ARCHITECTURE.md:217-222`). − Build-time, not per workspace; heavy for a user. |

**Recommended: A** (persistent, agent-agnostic, no schema change), with C documented as the per-session override only if you want it. Decide also: should D be mentioned in docs for org admins?

## OQ2 — Which runs get the report?

Facts: SMALL coding runs use subagents only for `must-be-subagent` phases (`workflows/coding-flow.md:35`); plain requests take the lean path, no workflow (`references/pa-rosetta.md:15,97`); help-flow output is "a message, no files" (discovery §1); aqa-flow is a router (no phase work).

| Option | Tradeoffs |
|---|---|
| A. Every workflow run + every plain request | + Matches "every harness run" broadly. − Plain no-subagent requests have no harness steps → empty/noise report; needs bootstrap reach. |
| B. Every workflow run (any size), plain requests excluded | + Simple rule. − help-flow/conversational runs get a report with only orchestrator rows. |
| C. Any run (workflow or plain) that executed ≥1 harness step (subagent, review, validation, or planning step) | + Report exists exactly when there is harness cost to explain (AC4 "full cost"). − Plain requests with subagents need reach beyond workflows (bootstrap or orchestration). |
| D. Only workflows with reviewer/validator phases | + Lowest noise. − Misses runs whose overhead is planning/discovery agents; narrower than issue "every harness run". |

**Recommended: C.** Router passes through to the target flow's report.

## OQ3 — Where is the behavior placed? (and new skill name)

Facts: bootstrap is always loaded, `compact="NEVER"` (`rules/bootstrap-alwayson.md:11`); `orchestration` is skipped for SMALL (`workflows/coding-flow.md:23` "all except small"; `skills/orchestration/SKILL.md:3` "unless small task"); 17 workflows + 2 lightweight duplicates (discovery §1, §9.3); new skill name must be approved for `docs/definitions/skills.md` (`pa-rosetta.md:62`).

| Option | Reach | Token cost | Other tradeoffs |
|---|---|---|---|
| A. Full behavior in `bootstrap-alwayson.md` | All sessions, incl. SMALL and plain | Highest: every session and every subagent pays | Subagents see it (may emit reports); outranks an `AGENTS.md` disable line (OQ1-A). |
| B. `orchestration` skill (record at each subagent return + render at flow close) | Medium/large workflow runs; plain requests that spawn subagents via the skill | Zero bootstrap | Misses SMALL runs (AC1 gap). Dispatch template already there for a findings mini-schema (C7 exact-name contract). |
| C. New skill (format, ledger, judgment rules) + a one-line trigger (skill name added to the bootstrap orchestrator engagement line `rules/bootstrap-alwayson.md:59`, ~5 tokens) | All orchestrator sessions incl. SMALL and plain | ~5 bootstrap tokens + skill description (~25 tokens, shared ~1K budget, `docs/schemas/skill.md:4`) | SRP, one source; needs name approval, README, counts 43→44. Relies on description-triggering at first dispatch, which is less deterministic than workflow text [INF]. |
| D. Each workflow's final phase | Workflow runs only | Zero bootstrap | 19 files to keep aligned; misses plain requests; recording-at-return still needs a home. |

**Recommended: C**, with optional one-line keyword ("contribution report") in workflows that already end with their own report (see OQ9) — no per-workflow logic. Name candidates (pick one or give another): `contribution-report`, `harness-report`, `run-report`. Bootstrap budget: approve ≤ ~10 tokens [INF].

## OQ4 — How is AC5 "generated from actual subagent outputs, not reconstructed from memory" ensured?

| Option | Tradeoffs |
|---|---|
| A. Orchestrator appends one record per step to a ledger file in the FEATURE TEMP folder the moment each subagent/step returns (step · agent · findings short + link to source output · changed? filled after integration); report rendered only from the ledger | + Survives compaction, checkable, agent-agnostic, uses existing TEMP convention (`skills/orchestration/SKILL.md:79`). − One extra write per step; TEMP is SCM-excluded (lost after cleanup). |
| B. Same records in each workflow's existing state file | + No new file. − Not all flows have one; locations differ (`agents/modernization-flow-state.md` vs `agents/TEMP/...` vs `plans/testgen-*`, discovery §9.5); plain requests have none. |
| C. Each subagent writes its own findings file (unique path per subagent, `skills/orchestration/SKILL.md:107`); report links them | + Subagent's own words, strongest provenance. − Every dispatch prompt must demand it (`pa-rosetta.md:26`); more files; orchestrator-run steps still need A. |
| D. Todo-task ledger entries (`rules/bootstrap-alwayson.md:39`) | + Already mandatory. − Host-specific tooling, not built to hold content. |

**Recommended: A**, plus a short findings mini-schema demanded in dispatch `Output specs*` so each record copies the subagent's own finding text.

## OQ5 — Who makes the "would plain agent have caught it?" judgment, and under which honesty rules? (AC3)

Fact: no counterfactual precedent; `agents/MEMORY.md` forbids presenting unverified claims as fact (discovery §9.11).

| Option | Tradeoffs |
|---|---|
| A. Orchestrator judges each finding with the closed set + rules: column marked as an estimate; "Maybe" when unsure; one-line reason mandatory for "Probably not" and "Maybe"; "n/a" for 0-findings rows; never state as measured | + Cheap, one place. − Self-assessment bias. |
| B. The finding subagent self-judges at return | + Closest to the evidence. − Bias toward its own value [INF]; subagent lacks whole-run view. |
| C. Separate fresh-eye subagent judges all findings at run end | + Independent (`skills/orchestration/SKILL.md:81` "never self-review"). − One more agent per run — adds the cost the report measures. |
| D. Fixed rubric (e.g. build/test failure → Yes; cross-file spec gap → Probably not) | + Consistent. − Encodes AI-side heuristics; brittle across domains. |

**Recommended: A** with those rules. Confirm the rule set wording.

## OQ6 — Column label: issue literal or IDE-neutral?

Fact: Rosetta prompts are agent-agnostic, 7 IDE targets (`pa-rosetta.md:32,95`; `docs/ARCHITECTURE.md:327-335`). Issue label: "Would plain Claude Code with a plan likely have caught it?"

| Option | Tradeoffs |
|---|---|
| A. Literal issue label | + User's words. − Wrong on Cursor/Codex/Copilot/Antigravity. |
| B. Neutral: "Would the same agent with a plan, without the harness, likely have caught it?" | + Correct on all hosts, same meaning. − Longer. |
| C. Agent fills its own host name ("Would plain <host> with a plan ...") | + Concrete. − Agent may misname the host. |

**Recommended: B** (meaning unchanged, host-neutral).

## OQ7 — Tokens and wall-clock when the host does not expose them

| Option | Tradeoffs |
|---|---|
| A. Write "not available" for any unexposed value | + Honest. − Often empty. |
| B. Wall-clock from timestamps recorded in the ledger at run start/end (shell date) + tokens only if the host exposes them, else "not available" | + Wall-clock on every host [INF]. − Needs a start record. |
| C. Omit the line when unavailable | + Clean. − Hides cost; issue asks for it. |
| D. Estimate tokens (e.g. chars/4), labeled "estimate" | − Fabrication risk; contradicts "state unknown" (`rules/bootstrap-alwayson.md:37`). |

**Recommended: B.**

## OQ8 — Row granularity

| Option | Tradeoffs |
|---|---|
| A. One row per executed step; multiple findings listed inside the cell, each with its own Changed/judgment | + Matches issue "one row per harness step". − Dense cells. |
| B. One row per finding, plus one "0 findings" row per empty step | + Clean AC2/AC3 per finding. − Long tables on big runs. |
| C. One row per step; review loops (re-runs) as separate rows | + Shows repeat cost. − Combine with A or B. |

**Recommended: B + C** (per finding, each re-run its own step name), capped by the HITL ~2-page limit with TLDR first (`skills/hitl/SKILL.md:51`).

## OQ9 — Coexistence with existing final outputs and the final HITL gate

Facts: coding "final validation report" (`workflows/coding-flow.md:168`), prompting `Validation Pack` (`workflows/coding-agents-prompting-flow.md:91`), security report, adhoc "Summarize to user" (`workflows/adhoc-flow.md:105`); hitl gate 8 "Final acceptance ... ALWAYS a gate" (`skills/hitl/SKILL.md:63`).

| Option | Tradeoffs |
|---|---|
| A. Separate section after the existing final output, shown before the final acceptance gate / "done"; existing reports unchanged | + No change to existing contracts; user sees cost before accepting. − Two blocks at the end. |
| B. Merge into the existing final report | + One block. − Changes every flow's report contract. |
| C. After "done" | − Issue says "before 'done'". |

**Recommended: A.**

## OQ10 — Docs scope

| Option | Tradeoffs |
|---|---|
| A. Minimal: `FAQ.md` (new Q next to the HITL opt-out Q, `FAQ.md:94-104`), `USAGE_GUIDE.md` `## How Rosetta Works`/`## Customization`, `user-guide/05-tips-and-troubleshooting.md`, `CONFIGURATION.md` if OQ1 = B; + web mirrors | + Covers "documented, on by default, how to disable". − Per-flow pages silent. |
| B. A + `user-guide/workflow-map.md` shared-shape line + `OVERVIEW.md` `## Session Lifecycle` | + Visible in mental model. − More files. |
| C. B + every per-flow web page `## How To Review Results` (16 pages) | + Complete. − Large diff, drift risk. |

**Recommended: B.** Plus maintainer docs required by constraints (skill README, `docs/definitions/skills.md`, counts table, root `README.md` `## Skills` if a new skill).
