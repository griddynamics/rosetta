# METHOD: orchestration optimization

Written and frozen before the first run (2026-12-24). Later changes are listed in "Changes to the method", with the reason.

## Goal

The user's goal: optimize two setups of `coding-flow` + `orchestration`: one that uses an exception for small work, one without an exception where small work gets a very light orchestration. They may converge into one, or one may replace the other. Both are compared with the plain tool. The basis is a review of the skill, which found that the orchestrator does the actual work instead of being the process orchestrator and subagent coordinator.

**Objective** (the user's words, added after run 6): "10x lower and 10x faster and 10x less tokens, etc.", and "10x better quality, 10x fewer defects and missed requirements". Both are reported per setup: the quality score (rubric) and the count of defects and missed requirements (blind grading). "No regression" is only the floor. Compared with the current text (B0) and with the plain tool (A). Cost at or below 0.8 x baseline is only the floor for accepting a change, never the target. An idea that can give only a few percent is dropped or postponed. What the runs show is reported whatever its size.

Mode: **Experiments**. Open questions:

- Q1. On small work, what does the exemption (B) or no exemption (C) cost against the plain tool (A), in cost, wall time and quality?
- Q2. When the skill says to orchestrate, does the orchestrator stop reading and editing target files?
- Q3. On medium work, is it better to delegate the work (C) or to let the main agent do it (current text)?
- Q4. Does the honest-report follow-up find gaps, and what does it cost?
- Q5. What in `coding-flow`, not in `orchestration`, drives the cost?

Methods: Read-First (before any run), Small-To-Large, Controlled-Series, Compare-Good-Bad, Check-Ask-Trace.

## Setups

| | What | Prompt |
|---|---|---|
| A | plain tool, no Rosetta | task + working conditions |
| B | `coding-flow` + `orchestration`, small work exempt. B0 = current text (3.1.46) | call line + the same text |
| C | the same, no exemption: small work is orchestrated, very lightly. C0 = first draft | call line + the same text |

- The call line is: call of `coding-flow`, then ``MUST USE SKILL `orchestration`.`` Everything after it is byte-identical in all setups of one task (`tasks/`).
- Every setup gets the sentence that no user is present ("fully autonomous, No HITL").

## Tasks

- **small**: deep health checks in a small Spring Boot + React app (`test-library/spring-boot-react-mysql-initialized.zip`).
- **medium**: the "Task 1 (small)" starter prompt of the Saleor benchmark, word for word, in a composite workspace of three repositories (`saleor-initialized-root.zip` + `saleor-initialized-repos.zip` from branch `benchmarks/saleor-v2`). The benchmark's other rules are not used.

## Settings and controls

- Claude Code 2.1.358 `claude-sonnet-5-6` medium; Codex CLI 0.178.0 `gpt-6.1-terra` medium (fixed by the user). Subagent models come from the agent definitions of the plugin (part of the product).
- Isolation Claude: `--setting-sources project,local --strict-mcp-config` with an empty MCP list, no claude.ai MCP servers, no auto memory, no advisor, plugin from a frozen build with `--plugin-dir`. Isolation Codex: `--ignore-user-config`, plugin files in the run copy, apps, plugins, browser and computer use off. Permissions fully bypassed (allowed by the user). Clean environment variables. What was really loaded is checked in every transcript.
- Each run has its own fresh copy, own ports, and (medium) its own PostgreSQL cluster.
- Docker is not available on this machine (sign-in enforced by the organization). This is the same for all runs. A private PostgreSQL 15 binary replaces the database container for the medium task, so tests, API and code generation really run.
- Setups are interleaved. At most one Claude and one Codex run of the same task in parallel, at most 3 runs in total.
- Builds: published generator 3.5.13. The build of the unchanged copy is identical to `plugins/` (checked file by file).

## Budget

At most 40 headless sessions, failed and void ones included.

| Phase | Runs | Purpose |
|---|---|---|
| 1 small | A, B0, C0 x 2 tools x 2 | baseline and first look: 12 |
| 2 small | B1, C1 (and more if needed) x 2 tools | iterate: 4 to 10 |
| 3 medium | A, B0, B*, C* x 2 tools x 1 to 2 | only after small is right: 8 to 14 |
| reserve | | void runs: 4 |

Different from the option in the user's answer (full matrix, 16 to iterate, full matrix): the first medium matrix is delayed until the small task is right, because a medium run costs many times more and would test texts known to be wrong.

Stop: budget used, or both variants are not worse than the current text on cost and wall time with no quality loss and a further change has no clear hypothesis.

## Metrics, always together

- Cost in dollars = tokens x price per model, per thread. Prices per 1M (input / cache read / cache write 5m, 1h / output), read 2026-12-24 from the vendors' pricing pages: Opus 5.6 4 / 0.20 / 5, 8 / 20; Sonnet 5.6 2 / 0.10 / 2.50, 4 / 10; Haiku 5.5 0.10 / 0.01 / 0.125, 0.20 / 0.50 (5x above 100K prompt); gpt-6.2-sol 2 / 0.10 / 2.50 / 10; gpt-6.1-terra 1 / 0.05 / 1.25 / 5; gpt-6-luna 0.10 / 0.01 / 0.125 / 0.50 (OpenAI: higher rates above 272K input).
- Tokens per class, wall time, quality (`quality` checks below), split main / subagents.
- Dollars are compared only inside one tool.

## Quality

A subagent that never saw a run wrote the checks (see change 1 for the timing): a rubric with core and secondary items, scripted black-box checks (for the small task: the packaged app runs against a database that is then killed), and a blind grader prompt. The scripts were tested on the untouched copy (must fail), a correct solution (must pass) and a trap solution that always says UP (must fail).

## Validity (decided before the runs)

Void: rate limit or API outage message that ends the run or stalls it for more than 5 minutes; CLI crash; wrong or missing plugin; another plugin, skill set or MCP server loaded than intended; the run read files of the experiment outside its own folder; more than 120 minutes (then recorded as "timeout"). A bad result is NOT void.

## Probes

`probes.json`. The verdict per changed line is in `LEDGER.md`.

Main observables: which files main reads and edits (target files or not), number and type of subagents, size line, honest follow-up sent before other checks, state and plan files written, skills loaded.

## What the numbers can and cannot show

With 1 to 3 runs per cell only large effects (about 30% cost and more) are visible. Everything smaller is reported as "not determined".

## Changes to the method

1. **Quality checks were not finished before the first runs.** The first runs started while the quality subagent was still building. It worked blind (it was told not to look at runs, and it got only the tasks and the untouched copies). The checks were frozen before anything was graded.
2. **After run 6: Claude is the main tool, Codex only confirms** (user's words: "ask optimizer agent to use claude as main one, cause codex is paid -> so we better to use codex for confirmations"). Runs done until then: r01 A, r03 B0, r05 C0 on Claude; r02 B0, r04 C0, r06 A on Codex, all small. From here on: exploring, iterating and repeats on Claude; one Codex pass of the final setups at the end. This replaces the equal split between the tools.
3. **After run 6: aim for 10x** (user's request, new rule in the skill). The ideas below were written before any new variant.

4. **After round 2 (r09): a second scorer for the small task** (`v2`: frozen database, recovery, missing table, overlapping polls), because the frozen checks were at their ceiling. Applied to every small run.
5. **Runs per phase changed.** The text was changed after nearly every run instead of in planned series, so most cells have one run. Reason: each run showed a cause that made the next run of the same text pointless. Price: little is proven by repetition.
6. **Void runs: none.** r17, r21 and r26 lost work because the orchestrator ended its turn (see FINDINGS, fact 6). This is behaviour of the setup, not an outage, so they count.
7. **Scoring overlapped with runs** from r10 on, although the plan was to keep them apart. Wall times are affected.
8. **`probes.json` was written but not used for the verdicts.** They come from the transcripts, the per-thread token tables and the scorers.
9. **Haiku above 100K tokens of prompt costs five times more.** The cost script was corrected after r07 and prices every response alone; its totals equal the CLI's own figures.

## 10x ideas (written after run 6, before the next variant)

What the first runs show: on the small task the plain tool pays mostly for context growth (cache write) and output of a Tactician model. The instruction text itself is cheap: `coding-flow` + `orchestration` are about 6K tokens, about $0.03 per session. What costs is the behaviour they cause: extra skills, artifacts, repeated reads, repeated checks, a heavier brief.

| # | Idea | Why it could be 10x | Risk |
|---|---|---|---|
| I1 | **Cheap workers.** The orchestrator (session model) only briefs and gates. ALL reading, editing, building and running is done by an Implementer model (Haiku 5.5 high, GPT 6 Luna xhigh) | the price per token is 20 times lower on Claude and 10 times lower on OpenAI. This is the only lever that moves the work itself, not the overhead. It exists only when the main agent does NOT do the work, so it needs setup C | the small model makes mistakes; one bounded review by a Tactician must catch them |
| I2 | **Relay, not re-authoring.** The orchestrator passes the request word for word plus 3 to 7 acceptance lines; no design phase, no spec, no plan, no state file for small and medium work: 4 to 6 orchestrator turns in total | removes nearly all orchestrator output and the amplification of the task seen in r05 (a checklist of "consider and decide on each" made the engineer build a TCP proxy and privilege tests) | important details get lost; the word-for-word request must carry them |
| I3 | **One proof instead of three validations.** The worker returns one command that proves the acceptance lines on the running app; the reviewer attacks only what the proof does not cover. Phases 8, 9, 12, 13 become one pass | review was 24% of the cost and 55% of the wall time in r03 | self-written proof; the reviewer must judge the proof first |
| I4 | **Parallel owners by contract** (medium). Fix the cross-repo contract in a few lines, then one worker per repository at the same time | wall time is the slowest repository, not the sum | wrong contract is copied three times |
| I5 | **No workflow for small work.** The exit path loads nothing else and works like the plain tool, plus one review | overhead over A close to one review | can never be cheaper than A |
| I6 | **Smaller bootstrap and skill list for subagents** | paid again in every subagent | by the prices above it is cents; not a 10x lever on cost. Not tested |

Strongest: I1 + I2 + I3 together (setup C1). I5 is the best the exemption can reach (setup B1). If C1 keeps the quality, the exemption has no reason to exist: B is replaced by C.

Possible effect of each idea, estimated from r01, r03 and the prices (an estimate, not a result):

| Idea | Cost | Wall time | Tokens |
|---|---|---|---|
| I1 cheap workers | large: work tokens 20x cheaper | none to 2x (small models answer faster, may need more turns) | none |
| I2 relay | 2x to 3x of the overhead | 2x of the overhead | 2x to 3x |
| I3 one proof | up to 24% of B0 | up to 55% of B0 | about 25% |
| I4 parallel owners (medium) | none | up to 3x | slightly more |
| I5 no workflow for small | up to the level of A | up to the level of A | up to the level of A |
| I6 smaller bootstrap | a few percent: postponed | - | a few percent |

Ideas that aim at quality (added with the quality objective, before any variant of round 2 was graded):

| # | Idea | Why it could give far fewer defects | Cost |
|---|---|---|---|
| I7 | **Sibling trace.** Before coding, the worker picks the nearest existing thing of the same kind (another product text field, another endpoint) and lists every place where it appears; each place gets "done" or "not needed, because". | missed requirements in cross-layer work are places nobody looked at; the code base already knows them all | cheap: a search by a small model |
| I8 | **Several cheap refuters with different lenses** instead of one general reviewer: missing requirement, failure behaviour, consistency between parts | one reviewer finds what it thinks of first; small models cost 20x less, so three lenses cost less than one Tactician review | less than one review on Claude |

Defect scorer (version 2, added now, applied to every run): number of blocker, major and minor defects and missed secondary requirements from the blind grader. Weighted: blocker 5, major 3, minor 1.

---

# Round 2 (second optimizer)

Written before the first run of this round (2026-12-24). At most 40 more runs, both tools together.

## Questions

1. Is the final text of round 1 really better than the current text, on tasks that nobody tuned it for?
2. What to do with Codex on medium work?
3. Is there something much better: ideas that round 1 did not look at?

## Baseline

The baseline **B** is the text of the repository at `15d31562` (plugins 3.1.47), because this is what users get today. It includes the rules that were added to the skill after round 1 (intent before action, no invented demands, questions from context only). The B0 of round 1 (3.1.46) is history: its runs are never put into one median with runs of this round. **A** is the plain tool.

## What is different from round 1

- Trials run with `scripts/trial.py`: neutral folder names, scoring never beside a timed run, same-seed runs one after another, fixed validity rules, blind packets.
- `claude -p` waits for background subagents without a limit, as it does with a person. Round 1 cut them after 600 s, which could flatter setups without background work.
- The seed of the medium task no longer contains paths of the first experiment.
- **Two held-out tasks**, each made by a subagent that saw neither runs nor texts, with orders not to tell the optimizer what the task is: `smallfix` (a problem report whose explanation is partly wrong; a small change at the right place is the best answer, so sweeping and extending is wrong) and `shopfeature` (a business rule in another application, one repository with backend and frontend). The optimizer knows the type, not the content, until the text is frozen.

## Plan of the 40 runs

- **Explore: at most 16.** One run per idea on the known tasks; a second run only when the first one looks better than what we have. Kill an idea when its result is worse on quality and not at least 3 times cheaper, or after 2 runs.
- **Freeze.** Then no change of the text.
- **Confirm: at least 24**, interleaved, frozen text F against B (and A where the budget allows): held-out tasks first, 3 or more per cell on Claude, then the known medium task, then Codex.

## Acceptance (fixed now)

F is **proven better** on a task when, in medians of the confirming runs: cost at most 0.8 x B, wall time not above B, items passed not more than 1 below B, and not more blockers plus majors than B. **Refuted** when quality is worse by more than that, or cost is not lower. Everything else is "not determined". The target stays 10x; the floor is only the floor.

Validity: the status rules of `trial.py` (void = rate limit, sign-in, foreign plugin or skill, plugin not loaded, changed seed, agent saw the experiment folder). `incomplete` and `timeout` count against the setup.

Grading: blind packets, one fresh subagent of the same model for each run; at least 4 runs are graded twice to see the spread between graders.

## 10x ideas (written before the first run of this round)

| # | Frontier | Idea | Why it could be 10x | Test |
|---|---|---|---|---|
| J1 | runtime | The runtime relays, not a model: `context: fork` + `agent:` in the frontmatter of the workflow. The request goes word for word into a fresh worker; main makes no call | main is 25% of the cost of a small run, and its fixed start is the floor under every cheap worker | K1, small, Claude |
| J2 | who does the work | Small-model workers for the parts of medium work, now with the checks of their own repository and a MUST for sibling places, one stronger finisher | three such workers cost $0.11 together in r30; the finisher paid for what they left out | G2, medium, Claude |
| J3 | who does the work | Codex: more effort, stronger finisher (GPT 6.2 Sol). The Codex workers of round 1 stopped with a test still running | shallow work is a matter of effort and of a finish condition that can be checked, not of more phases | G1, medium, Codex |
| J4 | checks | Finish condition instead of review rounds: "done = you saw the finished result" | review rounds were 55% of the time of the current text | in G1, G2 |
| J5 | who does the work | Orchestrator and finisher are one agent in a forked context: it writes the contract, starts cheap workers, then judges with fresh eyes on the code, because it wrote none of it | removes one full reading of the request, the reports and the diff | after J1 and J2 |
| J6 | scripts | A shipped script that starts the product, asks it, breaks a part and stops everything | every worker writes this script again, 2 to 6 calls each | count first, build only if it is a large part |
| J7 | loading | Workers without the lists of skills and agents: about 6K of the first 19K tokens of each worker | a tenth of a small run. Not 10x; and the guardrail skills need the list | not tested, computed |

## Changes to the text before the first run of this round (G1)

Compared with the final text of round 1: merged onto the current text · guardrail skills stay available to workers ("no other skill" had switched them off: a mistake of round 1) · questions to a user only for high impact, high risk or key questions, with trade-offs · words that were fitted to the two tasks removed (10-second limit, port and service details) · a rule for repairs (reproduce, root cause, leave alone what works) and for changed rules, because the text only knew additions · "done = you saw the finished result" · Codex: more effort for workers, GPT 6.2 Sol as finisher.

## Confirming series (written after the 9th run, before the first confirming run)

Frozen text: **F** = `variants/F.patch`, base `15d31562`. No change of the text after this point. The optimizer reads the held-out tasks only after the last held-out run is scored.

| Task | Tool | A | B | F |
|---|---|---|---|---|
| `smallfix` (held out) | Claude | 2 | 3 | 3 |
| `shopfeature` (held out) | Claude | 2 | 3 | 3 |
| `medium` (known) | Claude | - | 2 | 2 |
| `small` (known) | Claude | - | 2 | 2 |
| `shopfeature` (held out) | Codex | - | 2 | 2 |

28 runs, 1 to 3 in reserve for void runs. Interleaved. Up to two runs of different workspaces at the same time: the load is then alike for both setups; times stay less exact than costs. The medium task of the first round had a plain-tool run at $1.85 and 2173 s; it is not repeated, because the question is F against B.

Every run is scored, then graded blind by a fresh subagent of one model (Opus). Verdicts per task by the acceptance rules above.

### Change of the plan during the confirming series (after run 24)

- **F did not hold on the held-out medium task**: 13 of 18 scripted items in both runs with small-model drafters (one with a Sonnet, one with a Haiku finisher) against 17 of 18 for B. The freeze is therefore broken on purpose for MEDIUM work inside one repository. The new text **S** changes one rule: one repository = ONE strong worker, drafters only across several repositories. The optimizer decided this from the counts, costs and context sizes, without reading the task or its rubric (names of failed items were visible in the event lines, and the word "sale" in a tool call of a run). `shopfeature` is from now on only half held out.
- The SMALL path of F and S is word for word the same worker, so the `smallfix` and `small` results count for both.
- H = F with a Haiku finisher (`claude-haiku-5-5-high`), added for the medium tasks.
- After run 30, a bolder simplification: **ONE** = one strong worker for every SMALL and MEDIUM request, also across repositories; no drafters, no finisher, no contract. Reason: SM (S with `medium` effort) reached the quality of B on the held-out medium task, and the split with small-model drafters brought a major defect or false claims in most graded runs of the known medium task. The rest of the runs goes to ONE against B: Claude `medium`, `smallfix`, `shopfeature`; Codex `medium`, `shopfeature`. The worker file of ONE differs from SM by one line about the order of repositories.
- After run 39: the scripted items of the held-out medium task show one worker 1 to 2 items behind B (17, 15, 15 against 17, 17). **TWO** = ONE plus one fresh `finisher` for MEDIUM work, written before the optimizer read the task. The last run of the budget. Expectation: 17 items at about $3 or less. One run proves nothing; it decides only whether the next round should start there.
