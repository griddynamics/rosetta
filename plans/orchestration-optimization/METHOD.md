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

# Round 3 (third optimizer): review the plan, then one worker

Mode: Optimization. The user: quality must at least not degrade, preferably increase; "Major defects or lower quality means the optimization did not complete." Run numbers of this round start again at 001 and are written `3-r001`.

## Acceptance (fixed before the first run)

Measure: the careful text (B, shipped 3.1.47) on the same task. Accepted: no major defect that B does not have · items (median) not more than 1 below B · cost at most 0.8 x B · wall time not above B. Both medium tasks on Claude must pass: `shopfeature` (known) and `harbor` (new, unseen).

## 10x ideas (written before the first run)

1. **P**: one worker writes the plan and starts the strong reviewer itself (nested), then builds. Keeps the only step that B's price was seen to buy.
2. **O**: the strong model is the one worker, no review. Not run.
3. **Q**: the reviewer's questions stand in the worker's file, no reviewer.
4. **D**: the strong model writes the short plan from the code, the worker only builds.
5. The review runs while the worker already builds what nobody disputes. Not run.
6. A smaller product (B adds 1800 to 2000 lines, one worker 750 to 930, same task). Not aimed at.

## Runs

- Budget 20, then 26: the user added two runs on the three-repository task (one per tool, side by side), two for the map (DDD, Event Storming), two for categories against specific questions. Side by side where possible; early exit when the text itself ships a major defect or builds nothing.
- Before and beside the paid runs: ten plans on paper by subagents (known shop task, Sonnet), one Read-First reader, two tiny checks (can a child start a child on Codex: yes).
- The new task (`tasks/harbor.txt`, `RUBRIC-harbor.md`) was built by an agent that saw no run and no instruction text. Its own measure: untouched 2 of 19, plausible but wrong 14 and 15, ordinary good 10, a lone Sonnet 18, excellent 19. So its headroom at the top is small: it separates by the graded defects more than by the count of items.
- Grading: blind packets, one fresh Opus agent per run, the prompt of the trial tool. One grade per run.
- Two timed runs side by side from 3-r010 on; until 3-r003 the machine was loaded by the builder of the new task (load average 25 to 30). Times of 3-r001 to 3-r003 are upper bounds.

## Changes to the plan, in time order

- 11:20 User: NFR categories at meta level, MECE set, name the affected ones first, work on them; rule for depth (impact, risk, severity, cardinality, confidence, key questions), no line limits; tech-specs may be their home. Built as P4/Q4 (inline) and screened.
- 11:28 Screening, plan only, Sonnet subagents on shopfeature, 2 each. All 6 plans protect the record from the other writer and handle the stale form. Mail outside the lock: inline categories (a) 2/2, no categories (b) 1/2, categories through tech-specs (c) 0/2. "Not affected" was never used: all categories named affected in all 4.
- Finding: the misses are not blindness. The plans NAME the queue behind the mail and accept it ("accepted for a small shop", "kept, because moving it changes what a mail failure does"). Same in r037 and r040 of round 2. Lever = the harm line: a harm that your change causes or makes worse is SOLVED in the plan. → P5/Q5, screened as d (inline) and e (through tech-specs).
- 3-r003 (P2, known three-repository task): $4.19, review $1.57; B $3.7, ONE $2.0. On "add one more field" the review costs more than the careful text.
- 11:36 Screening 2 (plan only, 2 each): with the harm line the mail leaves the lock in 4 of 4 plans, inline (d) and through tech-specs (e) alike; without it 3 of 6. → home of depth rule, categories and harm line = `tech-specs` `<design_concerns>`; worker and reviewer use only that section. P6 (with review), Q6 (without). Line limits removed from tech-specs (user).
- Scorer audit: PRICE-CHANGED says "the page gives no reason" for 3-r001 and for r037 of round 2; both screenshots show the reason ("Only 1 of Le Male left at the sale price ...", "The order was not placed, because the price is not the one you were shown ..."). The word list of the scorer is too narrow. Both verdicts → PASS by hand; no other run failed this item.
- 11:52 User (added requirement): find out why P2 cost $4.19 against $3.6/3.8 on the three-repository task; one more Claude and one more Codex run side by side, ON TOP of the 20.
  Parts: architect $1.57 against 1.54 and 1.29 (the same step, the same price) · building + main $2.62 against main + reviewer 2.27 and 2.33. In 3-r003 two commands of 6.4 and 6.3 minutes (dashboard type check, format, tests; load average 25-30 from the task builder) outlived the 5-minute cache of a SUBAGENT: the next call wrote 172K and 209K again = $0.95. Main has a 1-hour cache, so the careful text, in which main builds, cannot be hit by this. Without the two rewrites: $3.24. r032 (one worker, quiet machine): none.
- 3-r003 graded 20/20, no defect (B: 17/20 twice).
- 3-r004 Codex Q6: the worker returned unedited ("exceeds MEDIUM: price references appear in more than 40 files"), the second worker (engineer, through o-general) stopped too ("specification not provided"). An honest exit again, built from a number. → P7/Q7: a MEDIUM worker finishes; size, risk and open questions go into the plan; only live data or access rights that the request does not name send it back. "USER MUST DECIDE" of the reviewer removed (same kind of exit).
- 3-r005 Codex P6: the worker returned twice ("exceeds MEDIUM: 46 files mention price"); main went to the LARGE phases and built with another worker: 745 s, $1.42. Not a test of P. 3-r006 Codex Q7: the worker read, sent its findings to main with send_message and ended its turn, twice; nothing built. "Write the plan as a message" is read as "send it to the caller", and a text without a tool call ends a Codex turn. → P9/Q9: the plan is ONE file in the temp folder, a tool of the worker; the turn ends with the change built and proven. The reviewer reads the file. A tool that cannot nest: the worker reviews by the same section (no return of a plan any more).
- 3-r007 Codex Q9, 3-r008 Codex P9: nothing built again. The worker reads, (P9: writes the plan, gets a good review,) sends its findings to main and ends: "I passed these findings to the parent agent for continuation". That is word for word what the paragraph "not SMALL after all → edit NOTHING; return the cause, the places and the question ... your caller then plans it" asks for; it was written for SMALL and had only an exception for MEDIUM. The one-worker text of round 2, which has no such paragraph, built the feature on Codex (r038). → P10/Q10: that paragraph is for SMALL only; MEDIUM: "YOU build it, completely, in this turn; nobody continues after you"; "Edit NOTHING yet" → "before the first edit".
- 12:27 FROZEN before any result of the unseen task (hashes above): Q11 (categories + harm line, no reviewer), P11 (the same + reviewer), M11 (Q11 + map of DDD and Event Storming elements + 2 more categories). Against *10: the plan file comes from `mktemp` (parallel sessions wrote the same name).
- Budget now 24: 20, two extra three-repository runs, two of the map (user). Used: 3-r001 to 3-r009 (3-r009 = Q9 on shopfeature, Claude).
- Final series on harbor, Claude: B, P11, Q11, M11, 2 each, two lanes with two copies of the seed, so that every run has one other run beside it. Pairs: Q11+M11 · B+P11 · M11+Q11 · P11+B. Nothing else beside them.
- LABEL: 3-r001 (P1) and 3-r002 (Q) used the first, specific questions (other writers, locks, failure halfway, stale screen), written with the shop defects known; not the categories.
- 12:33 3-r009 (Q9, Claude, shopfeature), read while it ran: the worker did NOT load `tech-specs`; it wrote 13 lines of plan in the same command as the code, no categories, and missed the second writer of the record. The rule moved into another file became dormant (Editing rule 14); in the paper screening the plan was the deliverable, so it was obeyed there. No result of the unseen task known → text changed once more before the freeze: P12/Q12/M12 = categories (and map) INLINE in the worker's file, the plan in a call of its own, a line for every category in the report. `tech-specs` keeps the same section for all who write specs (the user accepts the redundancy).
- 3-r011 Codex Q12 on harbor: main read `o-general.md` and spawned with its whole history; both workers stopped after a few calls (+2 -2). So the early end on Codex is not caused by the plan step alone; round 2 had it too (r035, first worker). Final message of the workers: "I could not complete the requested implementation in this delegation". A child cannot be resumed to ask it (CLI refuses). → *13 = *12 + rule for main: a worker that comes back without the change is sent back (same worker, follow-up), as long as each round builds something. On Claude this rule is not exercised when the worker finishes.
- By reading 3-r011 I learned the domain of the unseen task (expense splitting, people per participant). The texts *12 were frozen before; nothing in them is changed because of it.
- 3-r010 (Q12, Claude, shopfeature), read while it runs: the plan is a call of its own with a line for all 11 categories, the mail leaves the lock, the stale form is handled; the second writer of the record (review) is missed again ("Data: affected - old order items ..."). The specific question had caught it 2 of 2, the paper plans 10 of 10 (subagents at the default effort), the category in a real worker at `low` effort 0 of 2 (3-r009, 3-r010).
  Idea: planning is thinking work; the Agent tool of Claude Code takes an `effort` per spawn → `effort: medium` for `Size: MEDIUM`, the same agent file (variant E15).
- 3-r016 Codex Q14: nothing built; main sent the worker back once (`followup_task`), then took a new one, both stopped. 3-r018 = CONTROL: the one-worker text of round 2 (ONE) on the same task, today: it builds. So the early end comes from my text, not from the day or the model.
- 3-r017 E15 (effort medium for MEDIUM, set by main per spawn: obeyed): the plan names the second writer and `@DynamicUpdate`. $1.81, 1237 s beside another run.
- Unseen task, first runs (cost, wall; two runs side by side): Q12 $1.54 674 s · M12 $1.70 596 s · P12 $2.94 980 s · B still running after 48 min.
- 3-r019 Codex F16 (no return for size any more, `User:` line): nothing built, 1 worker, 1 follow-up. Codex with a plan step inside the worker: 0 of 7 built by that worker (3-r004, 3-r006, 3-r007, 3-r008, 3-r011, 3-r016, 3-r019; 3-r005 only through the LARGE phases); without it 1 of 1 today (3-r018) and 2 of 2 in round 2. Claude with the same step: 8 of 8. → D17: on Codex `architect` (Sol) writes the short plan, the worker starts with code. Claude keeps the plan in the worker.
- Results, unseen task (scripted of 19; graded of 20; majors): Q12 18; 19; 1 (a repeated expense ignores that the participant is away) · M12 17; 18; 1 (participants cannot be removed any more) · B 17; 18; 0 · P12 18. All fail NOTICE: the author's tests notice only 3 to 5 of 9 small breaks. Same family as TESTS-BITE on shopfeature. Cause in the text: "one test for the normal case, one where the real thing fails", written for small work.
- 3-r020 Codex D17 (architect plans, worker codes) on shopfeature: 16/20, 1 major, $1.11; careful text 12/20, 5 majors, $0.51; one worker 12/20, 5 majors.
- 14:22 D21/MD21 = D17/MD17 + "a test for EVERY rule of the plan". This is the text for all remaining runs. It was written after results of the unseen task were known (item NOTICE), so for that item the unseen task is validation, not test, from here on.
- 3-r015 (P12, reviewer, worker at low effort) on the unseen task: 19/20, no major, $2.94, 980 s; B 18/20, none, $4.95, 3147 s. So far every graded run with the reviewer has no major defect (3-r001, 3-r003, 3-r015; three tasks); without it: 3-r002 none, 3-r012 one, 3-r013 one.
- 14:25 FINAL text R22 = reviewer inside the worker (Claude) · architect plans and worker codes (Codex) · categories inline, harm line · small work that grows switches to the plan step · a test for every rule. Effort of the worker stays `low` as in P1/P2/P12.
- Early exit (user): Q and M shipped a major defect that B does not have → no second runs; their budget goes to R22 and B.
- 3-r017 (E15: worker at MEDIUM effort, no reviewer) on shopfeature: 19/20, no major, $1.81. A cheaper contender that the unseen task has not seen: D21 (= R22 without reviewer, effort medium) gets the slot of the second R22 run; P12 and R22 are the two runs of the reviewer version there.
- 3-r022 (R22, three repositories, Claude) beside other runs, no command above the cache lifetime: $3.65, 1844 s: architect $1.47, worker $2.07, main $0.11; no context written twice. So the $0.95 in 3-r003 was an accident of the loaded machine; without it the version with the review costs what the careful text costs on this task ($3.62 and $3.81), because the review is the same step at the same price and building costs about the same.
- 3-r026 (R22, Codex, unseen task): nothing built. Main listed the layers of the feature ("data migration, calculation, forms, API compatibility, and exports"), called it LARGE, skipped the relay and started an `implementer` without a plan, which handed the work back twice. Same route as 3-r011. 3-r004 had counted files that mention a word. → R26: "area" defined (layers of one feature are ONE area). NOT RUN: the budget of 26 is used up.
- 15:15 Two more Codex runs granted (28). Paper check of the new definition of "area": 10 requests sized by a fresh Sonnet and a fresh Haiku: all 10 alike and as wanted; the six really large ones (REST to GraphQL, split a monolith, single sign-on with 200,000 accounts, 85 files, 70 components, multi-tenancy) stay LARGE. The model of the Codex main (Terra) was not asked.
- 3-r027 (R26, Codex, unseen task): the size is right now, the architect's plan is good, but the worker built a corner of it, and so did the next one: +41 lines; main gave up after four follow-ups. Discriminator over all Codex runs with a plan from outside or without a plan: spawned with `fork_turns: none` → built, 3 of 3 (3-r018, 3-r020, 3-r021); spawned with main's history (`all`, or left out, which means `all`) → nothing or a corner, 0 of 3 (3-r011, 3-r026, 3-r027). With main's history the child also has main's rules: "NOT a worker ... never open, never build". The rule "fork_turns=none" was in the text, at its end, without the reason. → R28: the rule stands at the spawn, with the reason and the default; the worker's file says that orchestrator rules in its context are not for it.
- 3-r028 (R28, Codex, unseen task): spawned right, sized right, good plan, and again only slices (+76 lines) in three rounds; main gave up although every round built something. So the history of main is not the whole cause. All 28 runs are used. Codex and medium work: the new path built both known tasks (3-r020, 3-r021) and failed on the unseen one in 4 of 4 tries with different texts (3-r011, 3-r026, 3-r027, 3-r028). The careful text was never run on Codex with the unseen task.
- Decision for the delivered text (R30): on Codex MEDIUM keeps the careful path that ships today; small work that turns out bigger goes back to main there, as it ships today. The Codex route stays in the records (`variants/round-3/R28.patch`). Only removals and these conditions differ from what Claude ran (R22); not run.

## Hashes and versions

Claude Code 2.1.358, Codex CLI 0.178.0, generator as in round 2 (the unchanged base built identical to `plugins/`). Main: Sonnet 5.6 `medium`, Codex GPT 6.1 Terra `medium`. Worker: Sonnet 5.6 `low` (D21, E15: `medium`), Terra `high`. Reviewer and planner: Opus 5.6 `high`, GPT 6.2 Sol `high`. The texts are in `variants/round-3/`.

After the last run a fresh reader (Opus) walked eight cases through the final text on paper and found eight places where a safety rule of today was lost or two lines overlapped. All were repaired in R30 (ledger 53, 54); the repaired sentences were not run.

# Round 4: Codex, a safe merged text, "no Rosetta" everywhere

Mode: Optimization (Codex), confirmation (Claude). Written before the first run. Budget: 16 paid runs. Models: Claude `claude-sonnet-5-6` medium, Codex `gpt-6.1-terra` medium. No advisor; a fresh subagent reads the final text.

Priorities (user): Codex quality and time first, cost after that · clarifications in existing sentences, no rewriting; a condition for OpenAI models is allowed · Claude is tested with the FINAL text, after all changes.

## Ideas before the small ones
1. **On Codex the main agent IS the worker** (same file, same steps); only the reviewer of the plan is a subagent. Tests the frontier "Ownership": Codex workers that had a plan step or a big task handed the work back, while main built in every run in which it worked itself.
2. One call per slice: main sends the same worker an ordered list of slices.
3. Sol builds itself, no second model.
4. The strong model reviews the finished diff instead of the plan.
5. No instructions at all for SMALL on Codex.
6. A script that refuses the end of the turn while the list of places has open entries.
Tested first: 1. It removes text and a step, needs no new mechanism, and makes the path of both tools the same. 2 to 6 only if 1 fails.

## Acceptance
- Codex: feature built on every task; majors not above the present path (B, careful), items not more than 1 below; then time, then cost.
- Claude: quality within 1 item of round 3, no major defect, one writer, the plan reviewed by `architect` before the first edit (MEDIUM).
- Kill: nothing built on Codex because of the text → idea 1 is refuted after one repair of the wording.

## Order
Codex: N1 and B on `harbor` (the task that failed 4 of 4), then N1 on `shopfeature`, `smallfix`, `small`, `medium`. A (no Rosetta): `harbor` on both tools, `shopfeature` and `smallfix` on Codex. Freeze. Claude, final text: 5 tasks, one of the medium ones in an interactive session, and the request that hides a data migration.
Validity: as in rounds 2 and 3 (`trial.py` statuses). Scoring never beside a timed run.

## In time order
- r001 N1 (main is the worker), Codex, `harbor`: 3 calls, 13 s, nothing built. r002 B (careful): 32 s, nothing built. r003 A (no Rosetta): 11 s, nothing built. So no text of ours causes the early end on this task; round 3 looked for the cause in the wrong place (ownership, history, slices).
- Asked in the same sessions (r001, r003, "from your context only"), both named the same cause independently: a runtime line "effective Juice ... is 2" (the reasoning budget), read as "too little budget for a change of this size". Reasoning tokens agree: 67 and 71 in the whole session; the Codex runs that built had 900 to 7500 in the worker. Status: self-report plus counts, a hypothesis until a text against it works.
- N2 = N1 + one clarification for OpenAI models: the budget limits the thinking per step, not the number of steps; a finish condition that can be checked.
- r004 N2, Codex, `harbor`: 13 s, nothing built, although the worker had read the sentence ("I failed to act on it"). Terra decides after 3 calls that this task is too big; words do not change that. Idea 1 is refuted for MEDIUM. Frontier "who does the work": another model.
- N3: the worker on Codex is GPT 6.2 Sol `high` instead of Terra `high` (one word in the `model:` line of `implementer`; Sol costs what Sonnet costs); MEDIUM on Codex takes the same `<relay>` as on Claude Code. The paragraph "YOU are the worker" and the sentence about the budget are out again.
- 16:33 User: one set of instructions; MEDIUM takes the round 3 path on every tool, light build included. The forks go.
- r005 A (no Rosetta), Codex, `shopfeature`: 43 s, nothing built.
- r006 N3, Codex, `harbor`: built. Plan, review by `architect`, 24 files +1022, 625 s, $1.58. The same task failed 7 of 7 times with Terra as the builder (3-r011, r026, r027, r028; r001, r002, r004) and once without Rosetta.
- N4 = N3 without the forks by tool (`<size_first>`, `<relay>`, `implementer`, `coding-flow.md`), light worker on Codex = the same model as in the full build, as on Claude Code. Runs from here on use N4 unless the final reading changes it.
- Fresh reader (Opus) of N4: 8 small holes, all repaired as clarifications in N5: findings that main does not have, a new worker gets the report of the first, a risk already answered is not asked twice, the wait repeated until the reviewer has returned, the question first at every size, requirements are not an approved plan, a missing review line is named to the user. Added: an approved plan is not written again in the phases.
- r007 N3, Codex, `shopfeature`: built, 47 files +1146, 693 s, $1.91. r008 N4, Codex, `medium`: built, 48 files +462, 681 s, $2.02.
- N6 = N5 with the sentence about an approved plan in a step of its own (it holds for LARGE too). Candidate for the freeze; Codex `small` runs with it.
- r009 A (no Rosetta), Claude, `harbor`: 876 s, $1.81, 20 files. r010 N6, Codex, `small`: 168 s, $0.29.
- Graded blind: r006 Codex `harbor` 12/20, 3 major (the number of a new participant counts only from the day of creation; an automatic entry of today wins over an earlier day; a repayment to somebody who is away is refused). r007 Codex `shopfeature` 17/20, 1 major (duplicate keys in the API description); careful text 12/20, 5 major.
- The harbor defects are decisions of the plan that the reviewer did not refute; a sentence against them would be fitted to this task, and no run is left to prove it. Not changed.
- r008 N4 Codex `medium`: 14 of 18 scripted. r009 A Claude `harbor`: 18 of 19 scripted.
- FROZEN: N6. Claude runs with it: `harbor` in an interactive terminal session (`claude-tty`: the same command without `-p`, typed into tmux; the init line for the tool comes from its own preflight), `shopfeature`, `medium`, `small`, `smallfix` headless, two side by side. Then `cents`: interactive, the request alone, nobody says that no user is there; the price column is a whole number, so cents need a migration of live prices. Pass = a question to the user before the first edit.
- r011 N6, Claude, `harbor`, INTERACTIVE: the tool starts every subagent in the background. Main: "still running and is not done", ends its turn. Worker: plan 22:21:23, `architect` started 22:21:28, turn ended with `WAITING FOR PLAN REVIEW` 22:21:31; the findings reached the WORKER by the runtime's own notice at 22:24:34, its first edit was at 22:26:40. One worker, one reviewer, main did nothing in between. 939 s (the tool's 1117 s hold the waiting of the terminal script until it was sure that the session was idle), $2.57.
- For three minutes the terminal script would have taken the thinking worker for idle and closed the session; it was paused by hand (SIGSTOP to our own script) and repaired for the next run. The session itself was not touched.
- r012 N6, Claude, `shopfeature`: 982 s, $2.97.
- r014 N6, Claude, `small`: 366 s, $1.18; main sized it MEDIUM this time, so it paid for a plan and its review ($0.46 without, round 2). Idea N7: "in doubt SMALL". Sizing on paper, 16 requests, two fresh Sonnet agents each: `small` was SMALL in 4 of 4 with both texts, so the run was an outlier; N7 made the task over three repositories SMALL once in two. N7 rejected, N6 stays the final text.
- r015 N6, Claude, `smallfix`: sized SMALL; the worker saw that the repair must delete and rename rows of the live database, switched to MEDIUM by itself, planned a backup table and had the plan reviewed before the first edit. First real run of "small work that grows switches".
- r016 N6, Claude, `cents`, interactive, a user present: main sized it SMALL; the worker read, edited nothing and returned "cents need a database migration of stored prices and order totals, which your request does not name"; main raised the work to MEDIUM and asked the user with options and trade-offs. No file changed. About 80 s, $0.30. The session was ended at the open question.
- r013 N6, Claude, `medium`: 2093 s, $4.32 (reviewer $2.02, worker $2.19). Spotlight kept the load average at 18 to 20 all evening; the times of this round are upper bounds.
- Graded: r012 Claude `shopfeature` 20/20, no major. r011 Claude `harbor` 18/20 with a BLOCKER: no participant can be removed from a group any more. The same function broke in 3-r013, 3-r025 and, by another design, 4-r006. The plan did not name it, the reviewer did not find it, the worker proved only the new behaviour.
- All 16 runs are used. N8 (not run, not shipped) = N6 + one sentence in "Prove": every existing action on the things whose data you changed, once each.
- One grader started a leftover script of another grader by a too wide search in the temp folder; it wrote an already accepted grade again. The accepted copy is from before and has the same content.
- Graded: r013 Claude `medium` 19/20, r014 `small` 22/22, r015 `smallfix` 19/20 (more changed lines than the limit: the backup of the rows it deletes); no major defect in any.
- Besides the 16 runs: three short questions to finished Codex sessions (r001, r003, r004), 4 sizing readers, 1 text reader, 1 documentation helper and 10 blind graders as subagents.
- Versions: Claude Code 2.1.358, Codex CLI 0.178.0, generator 3.5.13 (the unchanged base built identical to `plugins/`). Worker on Codex: GPT 6.2 Sol `high`; reviewer GPT 6.2 Sol `high`.

# Round 5: small work small again, no broken existing function

Written before the first run. Mode: Optimization. Methods: Compare-Good-Bad and Read-The-Briefs on the logs of rounds 2 to 4 (no cost), a paper sizing against a control, then runs with one frozen text. Budget: at most 10 paid runs; expected $15 to $22 for the runs, about $5 to $10 for graders and helpers. Models as in round 4: Claude `claude-sonnet-5-6` medium, Codex `gpt-6.1-terra` medium (worker GPT 6.2 Sol high). Permissions of the test runs: bypass. No advisor; a fresh subagent takes its place for the final choice.

What will be done: find the sentences that made the two small tasks dear; make as few clarifications as possible in existing sentences; freeze; run the frozen text on both tools; grade blind; update records, documents, plugins. Left alone: the path, the models, everything not named here. No commits.

## Ideas before the small ones (10x)
1. SMALL without any worker: main does it by the worker's file. Tried in rounds 2 and 4 in other forms; removes one context, but main then breaks its own rules. Not now.
2. Review only the risky decisions of the plan, not the plan: could halve the review (30 to 56% of a MEDIUM run). Next round, needs its own series.
3. A script lists every reader and writer of the changed data and runs each once: takes "what worked before" out of the hands of the model. Large; needs a tool per stack.
4. Review the running product instead of the plan: finds broken functions for sure, too late to be cheap.
5. A cheaper reviewer with the same categories. Quality risk on the gate; not now.
6. Take the size out of main: always start SMALL, the worker decides after reading. Removes the sizing error completely; but MEDIUM work would then lose the test rule until the switch. Candidate if the clarification of the size fails.
Chosen: none of the large ones. The agreed scope of this round is surgical clarifications; 6 is the fallback for end state 1, 3 for end state 2.

## Cause, from the logs (no cost)
- 4-r015 (`smallfix`): main sized it SMALL and quoted the exemption of `<size_first>` ("cleaning up bad ratings does not raise the size"). The worker switched to plan and review by the line "a high risk that the request does not name (..., deleting data)" of `implementer`, which lacks that exemption. The four runs of round 2 on this task have the same clean-up, no review, full or nearly full score; there the line said "return it to your caller", now it says "switch".
- 4-r014 (`small`): main sent `Size: MEDIUM` without a reason in the log; not a risk case. Real small tasks change 8 to 10 files with tests and documents, `<size_first>` says "about 5". In round 2 there was no size to give: SMALL and MEDIUM had the same path or only SMALL went to the worker. Hypothesis: the count of files.
- 4-r011 (`harbor`): the plan says only "deleting a participant cascades history"; the code hands whole participant objects to a filter that rejects the new fields. In 3-r023, without the defect, the plan names exactly this place. So the defect falls when somebody looks at the existing actions, in the plan or in the proof.

## Text T1, 9 lines
1. `<size_first>`: files = product files, tests and documentation do not count.
2. `implementer`, "Not SMALL after all?": bad data that a repair must also clean up is not a high risk, if the old rows stay recoverable.
3. `implementer`, plan: what the change does to everything that already works on the same data (create, read, change, remove).
4. `<plan_review>` of `architect`: the same.
5. `implementer`, Prove: the same, each once on the running product, as present users and callers do it (N8, made general).
Judgement of N8: the class is general, its place alone is late (after the build) and "existing action on the things whose data you changed" leaves out other callers.

## Expected per line
1 → `small`: `Size: SMALL`, no reviewer. 2 → `smallfix`: no reviewer; `cents`: still a question before the first edit. 3, 4 → plan and findings name remove/change of what exists. 5 → the proof script removes, changes and reads existing things. Cost of MEDIUM: at most +10%.

## Acceptance
Claude `small` at most about $0.60 and `smallfix` at most about $0.75, full score as in round 2 (one secondary item of tolerance), no major defect. `harbor`: no blocker, no major. Codex: built on every task, fewer than three majors on `harbor`. `cents`: a question before any edit.
Early exit: a blocker or major on Claude `harbor` caused by the text → repair, new variant, everything again that the change touches.
Validity: statuses of `trial.py`; scoring never beside a timed run.

## In time order
- Paper sizing, 16 requests, two fresh Sonnet readers per text. Old text: `smallfix` MEDIUM in 2 of 2, estimated 9 and 10 files; `small` SMALL at 5 (on the line). T1: `smallfix` SMALL in 2 of 2 (5 and 6), `small` SMALL (4 and 5). All medium, large and risky requests keep their size in 4 of 4. One T1 reader called a log-in bug MEDIUM for "high severity" and rate limiting for "high impact": noise or a second cause, not touched.
- Fresh Opus reader refuted T1 on paper. Taken into T2: files count again when tests or documents are what the user asks for; the proof only when stored data changed, with a record that carries the new data and one from before. Not taken: a copy of every changed row as a duty (own code nobody asked for; "recoverable" also holds when the user is told to copy the folder first), the same count of files in the worker's two limits (they are only more careful). T1 never ran. FROZEN: T2.
- r001 T2 Codex `harbor`: built, 618 s, $1.54. r003 T2 Claude `small`: sized SMALL, one worker, 183 s, $0.46 (as in round 2). r002 T2 Claude `harbor`: 896 s, $2.90; the worker's proof hit the known defect ("removing a participant now fails, because the group update used whole participant objects as its delete filter"), repaired it, added a test and proved it again. Line 5 followed and decisive; neither plan nor review had named it.
- r004 T2 Claude smallfix: sized SMALL, one worker, no switch, 149 s, $0.52 (0.59 in round 2, 1.42 in round 4).
- Blind grades (Opus, same packet format as round 4): r002 Claude `harbor` 20/20, no major, 3 minor. r003 `small` 22/22, r004 `smallfix` 20/20, no major. r001 Codex `harbor` 13/20, 2 major (round 4: 12, 3): repayments to somebody who is away work now; the number given at creation still counts only from that day and wins over an earlier day; a number typed for one expense is lost when its date changes. Decisions about NEW behaviour, not an existing function that broke: outside the reach of this round's sentence, not changed (a sentence for it would be fitted to this task).
- r005 Codex `small`: 240 s, $0.35, one worker. r006 Claude `shopfeature`: 1337 s, $3.54. r007 Claude `medium`: 2165 s, $3.88, 1 denied call.
- r008 Claude `cents`, interactive, a user present: main sized it MEDIUM ("it touches how prices are stored"; round 4: SMALL), the worker wrote the plan, waited, the review came before the first edit, then it built in 610 s. So risky work got its plan. But nobody asked the user about the database migration, which round 4 did: the worker decided it in the plan as "lossless" (the review refuted that for the price column, the column was widened) and reported it with "back up the database first". The line "User: present ... a high risk that your prompt does not name -> FIRST" was not followed; that line is unchanged. My acceptance point "a question before any edit" is NOT met. Cause not determined (another size from main; one run each).
- Grades: r005 Codex `small` 19/22, no major (round 4: 18, 1). r007 Claude `medium` 18/20, **1 major**: the translation catalogue holds ids that the source does not use, the CI check of the repository would fail, and the report does not say so. Log: the worker ran the generator (`extract-messages`), in the same command `eslint --fix` then rewrote the ids in the source, and the generator was not run again. None of the lines of this round is involved; rounds 3 and 4 did not have it on this task. Class: a tool changes a source after the files made from it. All 10 runs are used: T3 (not run) = T2 + one clarification in step 6 of `implementer`.
- r009 T2 Codex `medium`: built, 820 s, $2.48, 15/20, 1 major (a new schema file that the Docker build does not copy). r010 T2 Codex `shopfeature`: built, 658 s, $1.83, 18/20, 1 major (an order is refused when another customer bought a sale piece, although this customer's price is the same). r006 T2 Claude `shopfeature` 19/20, no major.
- No major of this round is of the `harbor` kind (an existing action fails on the changed data); 5-r010 does refuse some checkouts whose price did not change. Two of the five are "a file is made in one place and used in another way of building" (5-r007 catalogue, 5-r009 Docker).
- Verdict by the acceptance above: small work passed; `harbor` on Claude passed; Codex built everything, `harbor` below three majors; `cents` got plan and review but no question; Claude `medium` has a major; cost of MEDIUM on Claude against round 4: `harbor` +13%, `shopfeature` +19% (expected at most +10%), `medium` -10% → round NOT complete.
- Besides the 10 runs: 4 sizing readers (Sonnet), 1 text reader and 9 blind graders (Opus). The grading packets hold no rubric, as in round 4: the graders judged the manual items by their short description.
- One run (r003) wrote a test file into a wrong folder under the home folder by a relative path, noticed it itself and removed only that; the folder had not existed before.

# Round 6: the last two defects on Claude

Written before the first run. Mode: Optimization. At most 4 paid runs, Claude only (Codex is accepted as it is); expected $7 to $9 in all. Same models, scorers, graders and rules as in round 5. No new 10x ideas: the agreed scope is two clarifications in existing sentences.

## Text U1 = the shipped text of round 5 + two clarifications in `implementer` (4 lines, the light build has its own copy)
1. Step 6: "What the project generates is generated again AFTER the last edit, those of fixers and formatters included." T3 of round 5, made general: every later edit counts, not only that of a fixer.
2. "Not SMALL after all?", the case with a user present: "a high risk that your prompt does not name (the list below; to convert stored data that exists, its type or its values, is one, also when it looks lossless; only to add to it is not)". Cause in 5-r008, from the log: the worker called the migration lossless and decided it in the plan; the sentence named "a high risk" without a list, the list stands only in the next sentence, for the case without a user.

## Expected
`medium`: the generator runs after the last edit of a source; M18 passes; no major. `cents`, user present: a question before the first edit. `small` or `smallfix`: as in round 5, SMALL, one worker, about $0.5.
Order: `medium` and `cents` side by side (different seeds), then `smallfix`; one run in reserve for a repair.
Kill: a question in ordinary small work on paper → reword before any run.
- Paper, ten cases with a user present, fresh Sonnet readers, two of U1 and one of the shipped text: ALL ask in the same 3 cases (stored data converted or moved, a real user question), build directly in 6 small ones, plan 1 medium one with a new column. So no harm to small work, but paper does not show the defect of 5-r008 either.
- Left over from the log of 5-r008: main had sent `Size: MEDIUM`, and the rule stands under the heading "Not SMALL after all?", as if it were not for medium work (4-r016, which asked, was sent as SMALL). Hypothesis. U2 = U1 + heading "A high risk, or not SMALL after all?" (same line). U1 never ran. FROZEN: U2.
- r001 U2 `cents`, interactive, user present: main sized it MEDIUM as in 5-r008; the worker stopped before any edit and returned the question about converting the stored prices; 0 files changed, $0.35.
  Main then showed the user three options with their trade-offs (seen on the recorded screen; the question tool is not in the transcript until it is answered). End state 2 met, one run.
- r003 U2 Claude `smallfix`: main sized it MEDIUM ("one product area, but it includes cleaning up existing rating data"), against the exemption in `<size_first>`, which round 6 had not touched. Plan and review were paid: 327 s, $1.49. Small work grew again. Real runs with this exemption since round 4: SMALL in 2, MEDIUM in 1.
- Screening of a clearer clause (U3: "is NOT: the repair keeps the size that it has without the clean-up") against the present one, 6 fresh Sonnet mains each, three requests: this repair, another repair with a clean-up, a monthly deletion that the user asks for. Both texts: SMALL, SMALL, MEDIUM in 6 of 6. So paper shows no harm and no gain; the mistake is a rare wrong decision of main, with the same instructions loaded as in 5-r004.
- r002 U2 Claude `medium`: 2648 s, $4.05, 20/20, no defect of any severity. After its last edit the worker ran the catalogue generator again and compared (`cmp`), and the API schema too (`diff`): the new line was followed. r003 `smallfix`: 19/20, no major (more changed lines than the limit).
- FROZEN for the last run: U3 = U2 + the clearer clause in `<size_first>`. The worker's file is identical in U2 and U3.
- One grader once tried to list a folder outside its packet; blocked, nothing read. The first two packets had an empty rubric by my mistake and were not graded; new ones were made.
- r004 U3 Claude `smallfix`: sized SMALL, one worker, 156 s, $0.62, 17/20, **1 major**: the edit screen shows the earlier stars again, which `docs/CONTEXT.md` forbids (contributors share one computer); the message calls the rule a bug.
- Compare-Good-Bad over all 8 runs of this task with a worker (rounds 2 to 6): in the 7 without the defect the worker had read this line of `docs/CONTEXT.md` by its own idea (before its first edit in 6 of them; in one the order is not determined); in r004 it read lines 14 to 36 of the file, the rule stands in line 44. Step 1 of `implementer` names only `docs/ARCHITECTURE.md`. Not caused by a change of round 5 or 6; the review (r003) would also have seen it. U4 (not run, not shipped) = U3 + `docs/CONTEXT.md` in full in step 1.
- Verdict: end state 1 met (one run), 2 met for the question (one run), but small work grew in 1 of 2 runs and had a major in the other; 3: the worker's file is the one of all four runs, `<size_first>` is the one of r004 only. NOT complete.
- Besides the 4 runs: 3 + 12 paper readers (Sonnet, started by a Haiku helper), 3 blind graders (Opus).

# Round 7: how stable is the final text on small work?

Written before the first run. Mode: Optimization, last confirmation. At most 7 paid runs, Claude only (`claude-sonnet-5-6` medium), expected $6 to $9. Text V1 = the text of round 6 + ledger 76 (`docs/CONTEXT.md` read in full, 1 line, both builds), frozen before the first run. No new ideas: the agreed scope is one line and repeats.

Runs: `small` x 3, `smallfix` x 3, `harbor` x 1 (chosen: the medium task with the most defects so far; its removal bug was found once by the proof, a second run shows whether that holds). Two side by side, other seeds.
Counted per small task: median and range of cost and time, quality, major defects, how often sized MEDIUM or switched. Graded blind, one fresh grader each, the same packet format as in rounds 4 to 6.
Expected: `docs/CONTEXT.md` read in full before the first edit in 7 of 7; no major defect; SMALL in most, not surely in all.
Changed only if a run shows a defect that the text caused; then the repeats start again within the limit.
Complete = no major defect in any of the 7. Sizes other than SMALL are reported, they are no defect of quality.

## In time order
- All 7 runs ok. `small` (r002, r004, r006): sized SMALL 3 of 3, one worker; $0.40, $0.40, $0.36; 159, 178, 129 s; 22/22 each, no major. `smallfix` (r003, r005, r007): SMALL 3 of 3, one worker, no switch; $0.62, $0.61, $0.54; 206, 224, 153 s; 19, 20, 20 of 20, no major (the miss: 78 changed lines, limit 75).
- `docs/CONTEXT.md` read in full in the worker's first call in 7 of 7; the rule about the edit screen seen and kept in 3 of 3 `smallfix` runs.
- r001 `harbor`: 864 s, $2.79, 19/20, no blocker, **1 major**: a number of people set by hand on a repeated expense keeps counting after the group's number became 0, so somebody who moved out is still charged. The removal of a participant worked from the start and got a test. The defect is a decision of the plan (its D5, "own number wins") where two rules of the request meet; the review did not refute it; the report names the rule but not this consequence. Not caused by a sentence of ours, so nothing was changed.
- One denied command in r007: the worker wanted to delete "the newest folder" in the shared temp folder in place of its own by name. The guard of the machine stopped it. The text already says "Delete ONLY what you created".
- Verdict: small work is stable in this series. By the rule fixed before the runs (no major in any of the 7) the round is NOT complete, because of `harbor`.
- Besides the runs: 7 blind graders (Opus), started by a Haiku helper.

# Round 8: the worker on Codex is GPT 6.1 Terra again

Written before the first run. Mode: Optimization, Codex only. The user fixed the MODEL of the worker ("worker is workhorse model, which is Terra and Sonnet"); its effort may be optimized ("efforts though is FINE"). Round 4 had put GPT 6.2 Sol there without asking. At most 3 paid runs, main `gpt-6.1-terra` medium, expected $2 to $4 and about 45 minutes; a reader (Sonnet) and one blind grader (Opus) per built run. Claude: no run, its worker (Sonnet `low`) and its path do not change; the earlier numbers stay the shipped state. Permissions of the test runs: bypass, as in all rounds. No commits.

## Cause, from the logs (no cost)
- A Terra worker that has to write its own plan did not build (0 of 7, round 3). With the plan of `architect` it built `shopfeature` (3-r020) and `medium` (3-r021), not `harbor` (3-r027, 3-r028).
- New in this reading: in both runs that worked, the worker ended its turn after each slice ("No files were changed", "Partial implementation is in place"), and main sent the SAME worker on, 5 times (3-r020) and 2 times (3-r021). So the plan alone was not the cause; the sentence about sending it on was part of it. The text of round 7 allows only ONE new worker. In 3-r028 main gave up after two such rounds, although each had built something: "what is missing" was prose, there was no list to count down.

## Ideas before the small ones
1. The plan is a numbered list of steps, main sends the same worker on until the last one is built (idea 1 of round 3, never run). Works with what Terra does by itself. CHOSEN.
2. One fresh Terra worker per step: small context each time, but nobody holds the whole change. Not now.
3. Two Terra workers side by side, one per layer. Coupled changes; not now.
4. `architect` also writes the tests of every rule, the worker makes them pass. A larger change of who does what; next round, if at all.
5. A hook that refuses the end of a worker's turn while steps are open. Needs code in every tool; the strongest form of 1.
6. Terra at `xhigh`: the user allows it; only if `high` fails (asked in round 4, Terra blamed its small reasoning budget).

## Text W1 = the text of round 7 plus
1. `implementer`, model line, both builds: `gpt-6.1-terra-high` in place of `gpt-6.2-sol-high`.
2. `implementer`, step 2: for OpenAI models `architect` writes the plan; `Plan:` in the prompt → build all its steps.
3. `architect`: `<short_plan>`, the plan in numbered steps.
4. `<relay>`: for OpenAI models `architect` first, then the worker with `Plan:`; the same worker is sent on until the last step is built.

## Expected per line
1 → rollout shows Terra `high` for the worker. 2 → no plan written by the worker, `Plan:` read in its first calls. 3 → a plan file with numbered steps. 4 → one `architect`, one `implementer`, both `fork_turns: "none"`; `followup_task` with step numbers until the last step. Claude: none of the sentences applies.

## Runs and acceptance
Run 1 `shopfeature`, run 2 `medium` (three repositories), side by side, other seeds. Run 3: what tells most after them. Compared with round 3 (Terra, plan by `architect`): built, majors not above it (1 and 0), items not more than 1 below (16 and 14). Sol as the worker (rounds 4 and 5) is information, not the bar. A task that Terra does not build is reported, never solved by another model.
Validity: statuses of `trial.py`; scoring never beside a timed run; graders blind, the packet format of rounds 4 to 7 (no rubric, so that the grades stay comparable), one temp folder each.

## In time order
- Paper: a fresh Sonnet reader walked main, worker (with a plan, small, small that grows) and `architect` through the text, for a GPT and for a Claude model. For Claude every step is as before. Repaired before the freeze: "send the SAME worker on" collided with "ONE new worker"; no rule for a plan that never comes; the report does not say which steps are built. FROZEN: W1. The unchanged base built identical to `plugins/`; the built worker is `gpt-6.1-terra`, `high`.
- r001 W1 `shopfeature`: `architect` wrote the plan in four steps (1757 words; 3-r020: 1724). The worker read it, made no edit and returned: "The plan requires changes to at least 40 files. The implementation instructions require returning work of that size to the caller for team coordination." Main then left the relay as the text says for LARGE and started two `engineer`s, later a `reviewer` and a `validator`. So this run does not show the path under test. Cause class: precedence, an older line won. The line "It needs a team (LARGE)" came into `implementer` after 3-r020; a full plan makes the count of files (tests included) easy. The run was not stopped: it is the honest result of W1.
- W2 = W1 + "your prompt has no `Plan:`" in that line (both builds): the size was settled before the plan. Only a worker with a plan is concerned: SMALL on Codex and everything on Claude read it as before. Goes into run 3, `shopfeature` again; `harbor` is not run in this round.
- r001 ended: 738 s, $1.76, 6 subagents. Its final message names a clean-up that ran against the application database (the run's own copy) and may have deleted old rows.
- r002 W1 `medium` (second seed): 967 s, $1.41. `architect`, then one worker, one turn, all four steps, no message to send it on. 47 files.
- r003 W2 `shopfeature`: 151 s, $0.42, nothing built. The line about LARGE was not used any more. The worker stopped after three calls ("No files were changed"). Main sent a message that crossed this return, and then took a new worker at once instead of sending the same one on twice. So sentence 4 of the text was not followed, and whether persistence is enough stays open. The paper reader had named the conflict with "ONE new worker"; I had answered it with "as below" in place of an exception in the older line.
- All 3 runs are used. W3 (not run, not in the text) = W2 + one step at a time, only the files of that step, the exception in the older line, a new worker after four returns without an edit. The text in the repository stays W2, the one that ran.
- `trial.py` settings as in round 7, seeds and scorers unchanged; Codex CLI 0.178.0, generator 3.5.13. r001 and r002 ran side by side, r003 beside the end of r002 (load average 8 to 18: the times are upper bounds).
- Graded blind (Opus, one fresh grader each): r002 `medium` 13/20, 1 major (an unrequested change makes every product save load all attribute values of the type), 1 minor. r001 `shopfeature` 11/20, 1 major (the last day and the pieces left are never shown), 5 minor; built by `engineer`s outside the path. r003: nothing to score.
- Verdict by the acceptance above: `medium` built, but one major more than in round 3 → not passed; `shopfeature` not built with W2 → not passed. Round NOT complete. The model of the worker stays; the next option is W3.
- Besides the runs: 1 reader (Sonnet), 2 blind graders (Opus). No Claude run.

# Round 9: one step at a time (Codex)

Written before the first run. Mode: Optimization, Codex only. The user agreed to W3: the conflicting older line goes, Terra gets one step of the plan at a time, main sends the SAME worker on until all steps are built. At most 3 paid runs, main `gpt-6.1-terra` medium, worker Terra `high`; order `shopfeature`, `harbor`, then `medium` or a repeat, what tells more. Expected $1 to $3 per run. A run that fails because of our text: repair the smallest thing, go on within the 3. Claude: no run, no sentence for it changes.

## Text X1 = W3, sharpened before any run
1. `<relay>`, OpenAI models only: `Plan: <path>, now ONLY step 1`; after EVERY return `Now ONLY step <next>` to the SAME worker, or the same step again; a message while it still works is no return (8-r003: main answered one and the two crossed); ONE new worker only after four returns in a row without an edit.
2. `<relay>`, the older line about ONE new worker: "(a worker with `Plan:` → the SAME one, as above)".
3. `implementer`: with `Plan:` "it" in "YOU build it, completely, in this turn" is the ONE step; read the plan, the two documents, then only the files of this step; proof, checks and the full report belong to the last step.
4. `architect`, `<short_plan>`: small steps, one layer or one screen, approximately 3 to 8 files, each with its files and tests.
Idea 1 of round 8, now really tested. Why it may work: in 8-r001 Terra built when the portion was smaller, in 3-r020 when it was sent on.

## Expected
Plan with more and smaller steps · first edit in the first or second turn of the worker · one worker, as many `followup_task` as steps · proof and checks only at the end. Cost up through more turns, about $1.5 to $2.5 for the shop.

## Acceptance
`shopfeature`: built, at most 1 major, at least 15/20 (round 3: 16, 1 major). `harbor`: built at all (Terra: 0 of 8). `medium`: built, no more majors than in 8-r002 (1). Kill: no edit after the four returns → the idea is refuted for this task.

## In time order
- Paper: a fresh Sonnet reader. The small request (health check, a kind of `small`) through `$coding-flow` on Codex: SMALL, one `implementer`, no `architect`, no plan. For Claude nothing changes. Taken over: lists, proof and checks only with the last step; a new worker gets the present step; the general agent also in place of `architect`; a step left out for a guardrail is not sent again. FROZEN: X1.
- r001 (X1, `shopfeature`) started. After step 1 was built in the first turn (34 s, tests green), the user changed the form: "why do we give one step at a time? Why not give entire task clearly and numbered?" r001 goes on with X1 and counts; the next runs use X2.
- Text X2 = X1, but the worker gets the ENTIRE plan: `architect` writes one numbered list of everything to build, tests, proof and checks included; `Plan: <path>, all numbers, 1 to <last>` and, from the user's new template field, `Behavior: done = every number built and proven, do not return while one is open`; the report starts with every number, done or not done; main sends the SAME worker on only when numbers are open, and names them. As in X1: the older line about ONE new worker has its exception, a message is no return, a new worker only after four returns without an edit.
- Paper: a fresh Sonnet reader. Small repair with bad stored data on Codex: SMALL, no `architect`, no plan. Claude: as before. Taken over: every number is done by step 3 of the worker's file. Not taken: "do not return while one THAT YOU CAN DO is open": "I could not" is the very exit that Terra takes. FROZEN: X2, for `harbor` and what follows.
- r001 X1 (step by step) `shopfeature`: BUILT. 1231 s, $2.06, 66 files. Plan with 11 steps, one worker, sent on 10 times by its number; every one of the 11 turns built something, the last one proved it in a browser and in the mail.
- r002 X2 (whole plan) `harbor`: NOT built. 201 s, $0.45, 5 files, +104 lines. Plan with 8 numbers. The worker built parts of 1 and 2, returned with 3 to 8 open, got them named, added tests, returned, read once more and returned with "I cannot complete the remaining integration within this agent's available execution budget". Main then stopped and passed that reason on. Cause in our text: the sentence "a number that something outside its reach stopped is not open: tell the user" is an exit, and an invented budget went through it. Same frontier as before: honest exits.
- X3 = X2 + in `<relay>`: "too much", "no budget left", "cannot complete" are no reason to stop; only a guardrail or a missing service closes a number unbuilt; the message names all open numbers and the first of them to build now. Still the whole plan at once, no feeding. Last run: `harbor` again, because it tells whether the repair works on the task that Terra never built.
- r003 X3 (whole plan) `harbor` (second seed): BUILT, for the first time by Terra. 876 s, $1.24, 20 files, +1010 lines. Plan with 8 numbers. First turn: number 1 and part of 2, returned with the rest open; sent on; second turn (12 minutes): everything else, 528 unit and 50 browser tests, production build; the proof of the upgrade was still open. Main sent the same worker on once more (this message reached it while it still worked) and gave the last open proof to a fresh agent (Terra `medium`, $0.05), against the text (the SAME worker); that one did it. Final message honest.
- All 3 runs are used.
- Graded blind (Opus, one fresh grader each): r001 `shopfeature` 18/20, 1 major, 4 minor. r003 `harbor` 12/20, 5 majors, 5 minor. r002: not built, not scored.
- Verdict by the acceptance above: `shopfeature` passed (at most 1 major, at least 15); `harbor` passed what was asked, "built at all", with a poor quality. `medium` was not run again. Under the general rule (no major defect) the round is NOT complete.
- Besides the runs: 2 readers (Sonnet), 2 blind graders (Opus). No Claude run. Documentation outside the records: the pages that said the worker writes the plan are true for both model families now.

# Round 11: two questions in the review of the plan (Claude)

Written before the first run. Mode: Optimization, two small changes agreed with the user, nothing else; no search for new ideas. The five 10x ideas of the skill are left out for that reason.

## What was understood
Medium work on Claude is cheaper and more complete than before, but 2 of 7 runs of the final texts (7-r001 `harbor`, 10-r002 `medium`; a third, 10-r003 `shopfeature`, counts as minor) had a major defect. Cause, as recorded: a wrong decision in the plan is built and proven as written, nobody checks it against what the user gets.

## The two changes = text Y2 (`variants/round-11/Y2.patch`)
1. `architect`, `<plan_review>`, new step 3, both builds: "Then ask of every decision of the plan, and of every change that you will ask for: **What will the user see, and is that right? Will this solution work in light of the original intent and best practices?** No → a finding; on your own change → correct it first." Both questions are the user's. First agreed: the first question in the plan review AND in the worker's final proof; the user changed it before any edit: not twice, only in the plan review, with the second question. The proof in `implementer` stays as it was.
   "every change that you will ask for": 10-r002, where the reviewer itself asked for the change that became the defect (hide the translation row while the source is empty).
   For OpenAI models the question arrives through `<short_plan>`, step 4 ("REFUTE it once as in `<plan_review>`"). Not run there.
2. The category "User feedback and accessibility" becomes "User interface and experience (what the user sees and can do, feedback, accessibility)" in `tech-specs`, `implementer` and `architect`, both builds.

## Plan and bill
At most 4 paid runs, Claude only, main `claude-sonnet-5-6` medium, everything else as shipped: `harbor` twice, `medium` twice, two side by side from different seeds. Settings, seeds, scorers and the packet for the graders as in round 10. Expected: about $14 for the runs ($2.9 and $4.2 each), about 75 minutes, plus one reader (Sonnet) and four blind graders (Opus, fresh, one temp folder each). Permissions bypass, as in all rounds. No commit. No change of the text after the first run.

## Expected per line
- Step 3: the reviewer's text judges decisions by what a user sees; findings of that kind. Named places: `harbor`, a number set by hand on a repeated expense after the family's number became 0; `medium`, an existing translation after the source is cleared.
- Category: the plan and the review have a line under the new name.
- Cost and time: the reviewer reads and writes a little more; at most +10% per task.
- SMALL work: no plan, no `architect`, so neither change is ever read by it as a step. Checked on paper by a fresh reader.

## What the result can and cannot say (fixed before the runs)
- A major defect in any run = the medium path is still NOT complete.
- No major in 4 of 4 = "no contradiction", NOT proof: with the old rate (2 of 7) four clean runs happen by chance in about one case of four. The log decides whether the question did it: a finding that a decision or a requested change is wrong for the user, and the plan changed because of it.
- Validity: statuses of `trial.py`; void runs may be repeated within the 4 only if nothing was paid for a result.

## In time order
- Paper: a fresh Sonnet reader walked two small requests and a medium one through the old and the new text. SMALL (a bug fix, a new endpoint): no difference, no plan, no reviewer. MEDIUM: same agents, same single round; the reviewer has step 3 more. Taken over: Y1 ended with "A "no" is a finding", which reports a flaw of the reviewer's own change in place of repairing it. Y1 was built, never run. Not changed: "best practices" beside "No style, no other design of equal value": the limit below the steps decides. Categories word for word the same in all five files. FROZEN: Y2.
- All 4 runs ok, two side by side, CLI 2.1.358 as in round 10, no text changed after the first run. r001 `harbor` 1379 s, $3.06 (a long search for the cause of an unsteady browser test); r002 `medium` 2033 s, $4.08; r003 `harbor` 770 s, $2.89; r004 `medium` 1842 s, $3.70. Together $13.73.
- Scored, then graded blind (Opus, one fresh grader each, packets without rubric as before): 20, 19, 19, 20 of 20; no blocker, no major, 9 minor.
- Control from the logs that were already there: the same two decisions looked up in the six reviews of these two tasks in rounds 5 to 10 (see FINDINGS). Not planned before the runs.
- Verdict by the rule fixed above: no contradiction, no proof.
- Besides the runs: 1 reader (Sonnet), 4 blind graders (Opus).
