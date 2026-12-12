# transcript — Intent

Single source of truth for the `rosettify transcript` command. `U` = user-given (user words, lightly edited). `D` = deduced by the agent, needs user confirmation before it counts as a requirement.

## Purpose

- U: AI uses this command and sees clean and compact information about the entire session. Subagents likely generate their own JSONL files.
- U: Original files are large and AI constantly misses proper reading of them.
- U: Integrated into the `optimize-harness` skill (`.claude/skills/optimize-harness/`). Generic: no hard-coded knowledge like the current scripts' phase names.

## Command

- U: Name `transcript`. Subcommands: `extract`, `dig`, `lookup`, etc.
- U: `lookup` = search inside one session.
- U: Specs first: requirements file approved before code.
- U: All parameters are overridable via optional args.
- D: Exposed on CLI and MCP, as `plan` and `specs` are.

### extract

- U: Inputs: session id and agent. Only 4 agents supported: `codex`, `claude`, `copilot`, `cursor`.
- U: Outputs: information enough to understand the overall session: turns, calls, context consumption, timing, reads/writes, skills, rules, files, tool calls, hooks, uniquely identifiable entries, etc.
- U: Qualitative information for large or potentially large fields, plus pointers/refs (file names, etc.).
- U: AI often reads/writes files using scripts/shells: heuristics extract those artifacts, web requests, etc.

### dig

- U: Inputs: session id, agent, area (list of ranges of entries from extract), level (`truncated`, `full`).
- U: Outputs: more information, with data either truncated (for example 100 words) or full entries (no truncation).

### Engine

- U: extract and dig are the same code at three levels: overview, truncated, full. AI does the first extract at a predefined level.
- U: Works more or less generically: it ENRICHES knowingly (hard-coded types) AND processes large fields (>100 words) dynamically AND has a list of fields to EXCLUDE at each level.
- U: Explicitly reports when something goes wrong (for example entries of a type it does not know how to handle). Each such message is not repeated; usually there is a type field.

## Decisions (user answers, 2026-12-07)

- U: `extract` overview shape: session, thread and turn summaries; runs of similar calls collapsed with ref ranges; files, tools, skills, hooks, web and warnings aggregated with refs; detail via `dig`; a size budget arg (default keeps output under about 25 KB) overridable.
- U: `copilot` covers v1 stores: CLI `~/.copilot/session-state/<id>/events.jsonl` and VS Code `workspaceStorage/<hash>/chatSessions/<id>.jsonl|.json` (mutation log, replayed). Not JetBrains `jb`, not VS Code `transcripts`.
- U: `cursor` reads agent-transcripts JSONL AND Cursor SQLite (`state.vscdb`, read-only) for model, context, timing, tool results.
- U: Tokens only. No cost or prices in the tool.
- U: Large field = over 100 words OR over 1,000 chars (both overridable). Base64 or binary-looking strings: qualitative only, at every level.
- U: Requirements hold the contract (behavior, inputs, outputs, levels, rules). Per-agent known-type tables and exclude lists are data in code; the test loop may tune them without re-approval; each change is listed in the final report.
- U: CLI + MCP frontends.
- U: SQLite via built-in `node:sqlite`, loaded lazily; when absent, Cursor SQLite metrics are reported unavailable with the reason; JSONL part still works. No engines bump.
- U: Any source additional to JSONL is controlled via params, e.g. `--include-sqlite` or similar.
  - D: Sources in scope: SQLite stores (Cursor `state.vscdb`), sidecar files (Claude `subagents/*.meta.json`, `tool-results/*`, Copilot `workspace.yaml`, VS Code `workspace.json`). Default on or off per source: open, ask at spec review.
  - U: By default JSONL is the only source on. Everything else is off by default.
- U (spec review 1): overview budget is a SOFT target: cut by priority order down to an always-shown uncut part, even when that part exceeds the budget; output says it overflowed.
- U: VS Code `.json` snapshot is the session's main transcript (read by default) when no `.jsonl` twin exists; `.jsonl` wins when both exist.
- U: Amend FR-ARCH-0016: content read from the user's own files (session text, paths, ids) is data, not a leak; rosettify's own help/error strings stay clean.
- U: Cursor with include_sqlite: session-level values now (model, context %, timing, tool-result counts and errors); the test loop researches the bubble-to-line mapping; per-entry linking only if a reliable key is found and the user approves.
- U (spec review batch 1): "make AI to give you full path to the main session file, not sessionid. sessionid goes away unless needed."
  - U: `agent` stays required; the tool checks the file matches the agent and errors on mismatch.
  - U: Codex subagent rollouts are found by scanning the store above the main file (derive the sessions root from the file location; match by parent_thread_id / session_id; first line only).
  - D: No case needs `session_id` as input (id read from the file; subagents found from the file's location; eval run folder = pass the main rollout inside it, the folder is scanned). Proposed: no `session_id` input at all. Pending user confirmation in batch 1 re-review.
- U (design review): raw records win over rendered values for counts/aggregates (FR-TRNS-0030 reworded); SQLite opened readOnly, NFR-TRNS-0001 amended to allow the read-only shared lock; CLI `transcript <sub> <agent> <path> [area|query]` + kebab flags; rosettify version 3.4.0.
- U (after plan review): "Please complete fully autonomously." → HITL off for this session; guardrails stay; no commit/push without an explicit request (AGENTS.md). Orchestrator decisions at former gates (D, recorded):
  - G-perf: fix the approach within approved requirements; never amend an approved unit silently; if impossible, stop that item and report at the end.
  - G-loop: exit = ≥95% of oracle questions within tolerance, 0 invented numbers, stop after 2 iterations without gain, max 6.
  - H1/H-review: accept on clean review + validation; apply recommendations that stay inside approved requirements; list the rest for the user.
  - H-limits: record local measurements with runner spec in NFR-TRNS-0002 implementationNotes; limits in the statement need user approval → left for the user.
  - H-cursor: no per-entry SQLite linking (needs user approval per FR-TRNS-0021); report research only.
  - U: "in the end it should be easy and clear to diagnose harness issues with this tool (if not - reiterate and improve). Also your task is to fully integrate into the skill and to drop old python code as well."
    - H-scripts: delete `optimize-harness/assets/*.py`; the skill fully uses `rosettify transcript`; dollars computed by the skill from transcript tokens × prices recorded in the run METHOD.md (tool stays tokens-only).
    - Exit criterion: a fresh agent diagnoses harness issues easily and clearly with the tool (S12 job trial); if not, iterate tool and skill.
  - U: "use advisor to validate your decisions instead of my input." Advisor validates orchestrator decisions.
  - Approved unit contradicted by real data: code follows the raw file; the unit is amended, set to Draft (approved_by empty), logged in CHANGES.md, listed for the user.
- U: "extract sub-command should provide facets (like with web searches with counts) and stats: how many tool calls by type, user inputs, file reads, turns, etc." → FR-TRNS-0074.
- U: "Once you complete your stuff fully, commited and pushed, let it know your work is done, and user work is also done for it to review, fix and wrap up on its own." → at the end: commit own paths + push this branch; then message main session <main-session-id> that this work is done and ready for its review/fix/wrap-up.
- D: "Tokens only" = the tool computes no cost; cost fields recorded inside sessions are data like any other field (exclude lists apply).
- D (measured): largest Claude session `<claude-largest>` = 91 files, 376 prompts, 6,933 model calls, 6,932 tool calls; one row per entry ≈ 1 MB. Harness moves tool output over ~32 KB to a file with a 2 KB preview.

## Process (user-given)

1. Work, think, advisor.
2. Look up and sample actual session files at their usual locations.
3. Implement, then test on real sessions (small and large).
4. Improve and loop. The test-and-improve loop is done by a subagent.
5. AI review: is this info enough, what is missing to do the work right; check and improve the methodology. Last time AI optimized minimally but lost compliance.

## Constraints

- U: Work continues on branch `fix/orchestration-efficiency`; others also work on this branch.
- D: Rosettify rules apply: JSON-only output, no network calls, no internal ids in output, run delegates do no direct stdio.
- D: Session content can hold secrets and PII: samples and test fixtures stay out of the repo unless synthetic.
