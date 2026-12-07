---
name: optimize-harness
description: Optimize and prove cost, speed and compliance of Rosetta instructions (workflows, skills, bootstrap, agents) on real coding-agent runs; measure, trace, change surgically, prove.
disable-model-invocation: false
---

# Optimize harness

Goal: lower cost and wall time with same or better output quality; every change proven by run evidence, every non-compliance explained.

## Principles

1. Define first, run second. Write method, controls, metrics, expectations and acceptance BEFORE any run or edit.
2. Prove, do not claim. A change is an improvement only when within-series runs show it. Theory, approval, or one run is not proof.
3. Think negatives on every change: escape hatches, false positives, side effects, was it needed. Ask "what does the model now have permission to skip?"
4. Fix the cause, not the symptom. Trace each effect to its cause class before editing: our instruction · runtime prompt/tooling · model latency · inherent to task.
5. Withdraw wrong claims explicitly in the analysis files. Label facts vs hypotheses.
6. Consult the advisor before each instruction edit, before committing to an explanation, and before the final report.

## Editing rules

1. Keep the requester's meaning and strength. "Not good" is not "never". No added conditions, examples or qualifiers unless shown and approved.
2. Place a line where its reader acts on it. Orchestrator rules go in the orchestrator's process, never inside a prompt template the orchestrator copies to subagents.
3. Surgical: change or append only what is needed. Restore original wording before writing new wording. Never replace a block with a pointer; content lost that way is lost behavior.
4. Before applying, show exact before and after. After applying, audit every removed line vs main: `git diff main -- instructions ':!*README.md' | grep '^-[^-]'`.
5. No em-dashes in instruction text; plain separators (`;` `:` `→`).
6. Track origin per change in a ledger: requirement and who raised it · implementing lines · text beyond the requirement · run evidence · reverted. Never mix these columns.
7. Status vocabulary is behavior. Adding states like deferred/partial gives the model an exit; prefer "skipped only by a workflow condition".
8. Keep READMEs in sync with every runtime change (facts only).
9. Regenerate plugins only when no run is active; runs install from `plugins/`.

## Method (write to `<eval>/METHOD.md`)

- Objective: cost ≤ 0.8 × baseline median, wall ≤ baseline median, quality no regression, every changed line followed or explained.
- Controls: same repo state (reset clean copy per run), same CLI version, prompt, sandbox, root model; plugin build verified on disk AND in the rollout (bootstrap marker, plugin path); runs per arm sized from the measured same-build spread, never judged at n=2; interleave variants; never swap plugin during a run.
- Runs per arm: same-build spread on saleor is about ±9% for cost and about ±25% for wall time. Detecting a 20% effect needs about 4 runs per arm for cost, and many more for wall time.
- Environment drift kills comparisons: compare only within one series. Record skills catalog size, hook trust mode, CLI version per run.
- Final gate: a large real workspace (multi-repo, thousands of files) after small-repo runs pass; small repos hide gains.

## Pre-registration (before each series)

For every changed line: expected observable and where it shows in the logs. Judge each line, not totals.

## Metrics (from rollout JSONL; `assets/metrics.py <run_dir> [workspace]`, `assets/phasecost.py`, `assets/docdiag.py`)

- Cost: `token_usage_record` deduped by `response_id`, per model: uncached, cached, output × prices. Report per agent.
- Turns, wall time per agent and phase; gaps > 60 s (latency vs thinking: check reasoning tokens on the response after the gap).
- Polling: `wait_agent` count and timeouts.
- Context: fork mode per spawn, first-turn input and cached tokens per subagent (first turn of a different model is uncached).
- Reads: tool-output volume per agent split instruction vs project (regex read lists undercount; do not base claims on them).
- Messages mid-task, rework (follow-ups after review), failed calls, spawn timing between dependent phases.
- Quality: blind review by an independent subagent: 15 sampled claims checked against source, coverage of domain areas, navigation tasks, honesty of unknowns, size limits. Mask run identities.

## Diagnosis (OODA, cost first)

1. Observe dollars, not tokens: `assets/phasecost.py` gives cost per workflow phase (root cost split by phase spawn time). Lead every comparison with this table. Cached first-turn size and similar token trivia are noise; do not report them.
2. Orient on the dominant phase (init-workspace-flow: documentation = 55-85% of cost, the top-tier architect). Decompose its agent with `assets/docdiag.py`: read$ (uncached input) · write$ (output) · replay$ (cached × turns) · turns · source/instruction KB · rewrites · nested spawns.
3. Find what varies. Seen: read$ and write$ roughly fixed; replay$ scales with turns. Classify tool calls per turn: messages with parent, waits/listing, separate source reads (unbatched), writes, instruction reads. Withdrawn: "turns follow messages". Turns did not follow messages: one run sent 0 messages and still took 22 turns. What sets turn count is unknown.
4. Decide one change per hypothesis with its expected per-phase effect; consult the advisor; show before/after.
5. Act, then measure the same tables again. Label what the logs cannot show (encrypted messages) as hypotheses.

## Workspace preparation and final checks

- The user may provide a prepared workspace: clean it up IN that location (agent instructions, prior Rosetta outputs, READMEs), then copy from it for every run. Do not create backups or other noise there.
- Composite workspace (several repos, no root git): say so in the prompt ("It is a composite workspace") and add `--skip-git-repo-check`.
- Small repos hide gains; the large workspace is the final gate after small runs pass.
- Ultimate check: a second runtime (Claude Code, `claude -p --model claude-sonnet-5-5 --effort high --permission-mode bypassPermissions --plugin-dir <local plugin> --settings '{"enabledPlugins":{"rosetta@rosetta":false}}'`) onboarding both the small and the large workspace; confirm from its transcript which plugin loaded.
- Subagent bootstrap: before `rosettify-plugins` 3.5.7, Claude Code subagents got no Rosetta bootstrap (0 of 22 seen) and Codex subagents started without parent history got none, because Rosetta registered it only on `SessionStart`. Since 3.5.7 the Claude, Codex and Copilot marketplace plugins register `SubagentStart` (Copilot: `subagentStart`) with the session entries; live probe 2026-12-07: every subagent got 1 copy, a Codex default-forked child 2 (history + hook). Cursor and Antigravity register none. Runs on older builds lack it: compare only within one build. Facts: `docs/hooks/subagent-bootstrap.md`.

## Run-series scripts

- Use unique local variable names inside helper functions (`local D=...`); a function that assigns a global like `A` silently replaces the plugin path and leaves the profile empty.
- Check the build string after every install; abort the series on failure.
- Interleave variants; one series per environment; record start/end and copy rollouts per run.

## Codex runtime facts (verified on CLI 0.174.0)

- Plugin test install: copy `plugins/rosetta-codex/{.agents,.codex/agents,.codex/hooks.json}` into the user profile (`~/.agents`, `~/.codex`). Workspace must sit under the home folder for the plugin-path hook.
- Headless: `codex exec --dangerously-bypass-hook-trust [--skip-git-repo-check] -C <vetted clone> -s workspace-write --json -o last.md '<prompt>' < /dev/null`. Use only on vetted temp copies with no `.codex/`.
- Rollouts: `~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`, one per agent; copy all (filter by cwd and `originator: codex_exec`) BEFORE any resume.
- Inter-agent messages (spawn/send/followup `message`) are encrypted server-side in V2. `-c features.multi_agent_v2.non_code_mode_only=false` makes them plaintext `input_text` but changes agent behaviour (seen: one run had 0 architect messages, another spawned no subagents). Not usable for diagnosis.
- `spawn_agent` `fork_turns` defaults to `all`. `SessionStart` hooks do not fire for subagent threads; `SubagentStart` does. Builds before 3.5.7 register no `SubagentStart` hook, so their subagents without parent history get NO bootstrap: they re-orient by reading many instruction files, may load orchestrator-only skills, and cost more. From 3.5.7, `fork_turns=none` children get 1 copy from the hook and default-forked children 2 (history + hook). A project-local `.codex/hooks.json` runs only after `codex exec --trust` (writes a `[projects."<path>"]` entry to `~/.codex/config.toml`; back it up and restore); inline `-c hooks.SubagentStart=[...]` did not fire in the 2026-12-07 probe.
- Predefined roles fix model and effort; workflow model lists cannot override them.
- The root tends to poll `wait_agent` every 10-20 s regardless of the runtime's own "prefer minutes" guidance.
- `codex exec` exposes no todo tool; ledger rules must work in-context.

## Process

1. Load context: `docs/CONTEXT.md`, `docs/ARCHITECTURE.md`; read the instruction files involved in full.
2. Write METHOD.md, ledger, pre-registration.
3. Baseline: current `main` plugin, runs per arm sized from the measured spread (never n=2), same series as the candidate.
4. Candidate runs; extract metrics; read every agent trace (files read, actions, messages, gaps).
5. Per changed line: expected → observed → verdict (followed · not followed · not exercised · unverifiable) with log pointer.
6. Per inefficiency: cause class + evidence; negative-side review; then decide a change with expected effect and risk.
7. Isolate a suspected cause with a variant that differs by one change; interleave with the base.
8. Report: decided · verified from logs · hypotheses · proposals not applied · untested areas · environment state (installed plugin, leftover copies). Prices are third-party unless verified.
9. Commit with plugin regeneration and pre-commit passing; PR from `.github/PULL_REQUEST_TEMPLATE.md` as draft with the evidence tables.

## Pitfalls seen

- Turning a requirement into a broader rule ("pass known facts in prompt") that drives the opposite behavior (full-history forks).
- Replacing a detailed recipe with "USE SKILL x" and losing the guidance the skill does not carry.
- Removing a fallback (built-in cheap subagent when no predefined roles exist).
- Escape hatch via conditions: "only when", "else", "heavy", "verbose", "deferred", "partial".
- Attributing an effect to the last edit without checking the same behavior in the baseline.
- Comparing runs across environment drift; single samples; totals instead of per-line evidence.
- Asking the user what the logs or a quick search can answer (prices, file locations).
- Reporting token trivia instead of cost per phase; optimizing phases that cost cents while the dominant phase is untouched.
- Guessing causes from totals instead of decomposing the dominant agent turn by turn.
- Removing a mandate ("MUST use subagents") or a must-assign line without proof it was needed; it can turn off cheap delegation that saves top-tier reads.
- Sorting changes by who typed the words instead of by whose requirement they serve.

If you learned something new which is reusable, there are process efficiency improvements, you can prevent future failures, update `## Lessons learned` below for self-improvement.

## Lessons learned (self-improvement, keep updating, first line is template, keep template, follow "<instructions>", high confidence only):

- **<key action item, less then 7 words>** <concise/terse: what happened, why, root cause, reasoning, less then 25 words>.
