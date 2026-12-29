# Findings: orchestration optimization

Read this first. It is written so that the next session can continue without any other context. Method and plan of each round: `METHOD.md`. All runs with numbers: `RUNS.md`. Changes one by one: `LEDGER.md`. Results of round 1, word for word: `FINDINGS-round-1.md`. Run numbers with two digits (r05) are round 1, with three digits (r028) round 2. Evidence refs: `<run> <thread>:<position>`.

## Result after two rounds (80 runs)

**On SMALL work both options of the request converge into one: the main agent orchestrates, never works, and gives the whole request to ONE strong worker. No exemption is needed.** That is proven on Claude and ready to ship (`variants/SMALL-ONLY.patch`).

**On MEDIUM work nothing tested beats the current text on quality.** One worker costs a third to a half of it and is about as good as the plain tool; that is a trade, and the user has to decide it.

Setups: **B** = current text (3.1.47) · **A** = plain tool · **ONE** = one worker (`variants/ONE.patch`). "SM" and "F" run the same path as ONE on that task; F and S with `low` effort. Medians, range in brackets. Items = passed of all, blind graded. Majors = major defects per run; there was no blocker in any graded run of round 2.

| Task | Tool | Setup | Runs | Cost $ | Wall s | Items | Majors |
|---|---|---|---|---|---|---|---|
| **smallfix** (held out, a wrong bug report) | Claude | A | 2 | 0.60 | 163 | 19.5/20 | 0 |
| | | B | 3 | 1.07 (0.98-1.13) | 302 (236-472) | 20/20 | 0 |
| | | one worker (F 3, ONE 1) | 4 | 0.59 (0.55-0.60) | 181 (172-200) | 20/20 | 0 |
| **small** (known, health checks) | Claude | B | 1 | 0.76 | 258 | 21/22 | 1 |
| | | one worker (SM) | 1 | 0.46 | 206 | 22/22 | 0 |
| **shopfeature** (held out, business rule, one repository) | Claude | A | 1 | 2.24 | 849 | 17/20 | 2 |
| | | B | 2 | 6.00 (5.79-6.20) | 1785 (1289-2281) | 19/20, 19/20 | 0 |
| | | one worker, `medium` effort (SM 2, ONE 1) | 3 | 2.06 (1.94-2.08) | 1023 (1003-1124) | 17/20 (16-19) | 1 each |
| | | one worker, `low` effort (S) | 1 | 1.61 | 728 | 17/20 | 1 |
| | | one worker + one fresh finisher (TWO) | 1 | 2.38 | 1061 | 18/20 | 1 |
| | | cheap parallel drafters + finisher (F, H) | 2 | 2.90 (2.53-3.26) | 2034 (1465-2603) | 15/20 twice | 2 and 3 |
| **medium** (known, a new field, three repositories) | Claude | A (round 1, r10) | 1 | 1.85 | 2173 | 17/20 | 0 |
| | | B | 2 | 3.71 (3.62-3.81) | 1682 (1434-1931) | 17/20 twice | 0 |
| | | one worker (ONE) | 1 | 2.00 | 1756 | 20/20 | 0 |
| | | drafters + Sonnet finisher (G2, G14) | 2 | 0.97, 1.86 | 1479, 1619 | 16/20, 18/20 | 0, 0.5 |
| | | drafters + Haiku finisher (H) | 2 | 0.94, 1.62 | 1142, 1918 | 17/20, 15/20 | 2 and 2 |
| **medium** | Codex | B (round 1, r38) | 1 | 0.65 | 405 | 13/20 | 1 |
| | | drafters + Terra finisher (G14, G11) | 2 | 0.65, 0.39 | 263, 1222 | 14/20, 16/20 | 1, 0 |
| | | one worker (ONE) | 1 | 0.31 | 362 | 12/20 | 2 |
| **shopfeature** | Codex | B | 1 | 0.51 | 264 | 12/20 | 5 |
| | | one worker (ONE) | 1 | 0.38 | 361 | 12/20 | 5 |

Not in the table: exploring runs r006, r009 (Claude) and r003, r005, r007 (Codex); see `RUNS.md`.

**Verdicts by the acceptance rules that were fixed before the runs** (proven: cost at most 0.8 x B, time not above B, at most 1 item and no major defect worse):

- **SMALL, Claude: proven** for the frozen text F: 0.54 times the cost and 0.59 times the time of B at equal quality, 3 runs each, on a task that nobody tuned for. ONE agrees in one run. Against the plain tool: the same cost, time and quality. So the workflow now costs nothing extra on small work; it does not beat the plain tool there.
- **MEDIUM, a changed business rule in one repository: refuted for every variant.** Drafters plus finisher (the core idea of round 1): 13 of 18 scripted items against 17, twice. One worker: 17 of 20 against 19 and one major defect against none, for a third of the cost and 0.6 times the time. One worker plus finisher: 18 of 20, still one major defect, one run.
- **MEDIUM, a new field across three repositories: not determined.** One worker: 20 of 20 against 17, 0.54 times the cost, the same time; one run, on a task that both rounds tuned for. The three extra items (translation, export, webhook) are places that the worker's text names.
- **Codex: not determined.** The new texts no longer break (round 1's did), are cheaper, and are not better than B.
- **10x was not reached.** Largest factors against B: 3 times cheaper on MEDIUM with a loss of quality, 2 times cheaper on SMALL without.

**Known limit of the numbers:** one to four runs per cell. The machine was loaded by the builders of the held-out tasks until about r006 (times of r001 to r006 are not comparable) and by a second run of another workspace later, alike for all setups.

## What to do

1. **SMALL: ship the one-worker path** with `variants/SMALL-ONLY.patch`: MEDIUM and LARGE keep the current text word for word. The SMALL path is the one that F proved, with `low` effort; the patch as a whole was built, not run.
2. **MEDIUM: keep the current text for now**, unless the user prefers the saving. Then `variants/ONE.patch`: about a third to a half of the cost, about the quality of the plain tool, on coupled work one major defect more than now. `variants/TWO.patch` adds a finisher for $0.58; in its one run the finisher repaired two small things, left the major defect, and no measured gain is shown.
3. **Codex:** the same patch is harmless as far as round 1 shows (small work: half the cost, the same shallow quality); medium stays as it is until the next round. See the next section.
4. LARGE was not run. The findings below apply to it as hypotheses: a review of the plan pays on coupled work, small models do not.

## Codex

- **Why round 1 failed** (read from r36, r38, r40; facts, except where marked). One text replacement put the new field into the wrong class. The worker never read its own diff. It returned while the test that would have shown the error still ran (r40 api:114 to api:179). The finisher got a diff that the runtime had cut in the middle, did not read the rest, and took "do not repeat checks" and "not proven is a correct answer" as a way out. The orchestrator saw that the test had no result and was forbidden to act. The API process died when the fifth agent started.
- **The user's hypothesis** ("takes something too literally or goes full steam ahead without reasoning") is about half right: Codex obeys limits and honest exits to the letter and skips the expensive duties next to them. More reasoning is not the difference: the good run r38 reasoned as little and made the same mistake; a second reader and a finished test saved it.
- **What repaired it**, with words that also stay in the text for Claude: read your own diff once · done = you SAW the exit code · output cut = not read · a named number for long waits. Since then every Codex run built the feature through all three repositories. Core items with drafters and finisher: 13, 11, 13 and 12 of 13 (r003, r007, r008, r016; r005 passed all 12 scripted ones and was not graded); with one worker 10 (r035); current text 11 (r38); round 1's texts 9 and 3.
- **What did not work:** GPT 6.2 Sol as finisher (half of the run's cost; Terra with `high` effort did the job for $0.11) · "what is not proven is your first work" (cost up to $1.87, no more passed checks) · the required lists at the start of the report: the Codex main shortens the prompt although it is told to copy it (`in_chars` 1650 encrypted, less than request plus template), so rules for the worker must stand in the worker's file.
- **Quality ceiling:** all Codex setups miss the sibling places (translation, export, webhook) and have five major defects on the held-out task with either text, three of them the same. That is the next problem, not the choice between the texts.
- **Not determined:** one worker or drafters on Codex. On the known task drafters were better (14 to 16 of 20 against 12), at $0.39 to $0.65 against $0.31. One worker plus a finisher (TWO) was not run on Codex. That a second reader would help there is a guess: B had one on the held-out task and was no better.

## What drives cost and quality (facts of round 2)

1. **Cheap parallel drafters cost quality on coupled work.** 13 of 18 scripted items with drafters (r020, r024), 15 to 17 with one worker (r025, r028, r030, r037), almost the same rule text for the workers. Split and model changed together, so which of the two did it is not determined.
2. **Small models are cheap only for short pattern work.** Above 100K tokens of context Haiku costs five times more. On the coupled task its drafters reached 230K to 276K and cost $0.68 and $0.91 each (r020), as much as Sonnet.
3. **Asking for more proof costs money first.** Stricter proof wording: $1.96 (r006) against $0.97 (r002), without more passed checks; one run each. One sentence, "everything passes locally", started an extra worker of 880 s (r009).
4. **More effort showed no gain.** On `shopfeature` `low` gave 17/20 for $1.61 and 728 s, `medium` 19, 17 and 16 for about $2.06 and 1000 to 1100 s. On `smallfix` both gave 20/20.
5. **The review of the PLAN is what the current text pays for.** The major defect that four of the five new-text runs with one worker shipped (a mail is sent while a new lock is held) was named by the Opus review of the plan in both runs of B, before any code existed (r017, r033). A finisher after the code did not catch it (r040), although the worker had named the risk. Reviews cost $2.50 of the $5.79 in r017.
6. **Independent of the setup, the size of the product drives the price.** Lines added on shopfeature: B 1815 and 2023, one worker 743 to 936, plain tool 1263.
7. **The runtime can relay without a model** (`context: fork`, r004): main made no call, 125 s, 22/22. It saves about 20%, exists only in Claude Code and cannot ask the user anything. Not taken.

## What of round 1 is withdrawn

- "Small work: B and C converge into a relay" stays. "Medium work goes to one worker per repository at the same time, then one finisher" is **withdrawn** as a general rule: refuted on coupled work, and one worker was at least as good across three repositories.
- "Possible gain of small-model workers: from $2.5 to about $1": reached on cost, not on quality (H: two majors in both runs). **Withdrawn.**
- "Codex needs outside pressure (separate reviewer, more rounds)": **replaced** by the causes above. The proposed route "Codex medium → old text" is withdrawn too: on the held-out task the old text was not better.
- "Workers need no other skill": **a mistake**, it also switched off the guardrail skills. Repaired.
- Lines of the final text that were fitted to the two known tasks (10-second limit, port, service and schema details) are gone. The list of sibling places (translation, export, import, events, permissions, search) is still close to what the known medium task checks.
- Lost work in sessions without a user (fact 6 of round 1) came from the 600 s limit of `claude -p`. With that limit off, no run lost work, also not with the current text.

## Limits of this evidence

- Exact ONE has 1 run per Claude cell (r032, r034, r037) and 2 on Codex; TWO has one run in all (r040). F, SM and ONE give a worker on the same task the same instructions except the effort (F: low) and one line about the order of repositories.
- `shopfeature` was a clean test only for F and H. After their failure it told the optimizer, through counts and names of failed items, to stop splitting. For SM, ONE and TWO it is a validation task.
- Both held-out tasks were built by subagents that report a small headroom: strong agents without any workflow passed all scripted items of `smallfix` and 16 of 18 of `shopfeature`. `smallfix` cannot separate good from excellent on Claude.
- Spread between graders: five runs graded twice, four with the same items and majors, one (r010) differed by one item and one major.
- No run had a user, no run was LARGE. Main was always Sonnet 5.6 `medium` (Codex: Terra `medium`): with a stronger main model the relay moves the work DOWN to a Sonnet worker, and nobody measured that. Other tools (Cursor, Copilot, Antigravity) and other model families: no run.
- One worker (r040) deleted the files in the folder of the provided mail server, against its own rule never to touch a shared service, and reported it. Guardrail skills were available and were not loaded.
- Agents write to fixed names in `/tmp`, and nobody cleans it between runs. That a later run read a file of an earlier one was not checked.
- Codex dollars are partial (no cache writes recorded).

## Where the test material is

In this folder: task texts (`tasks/`), rubrics (`RUBRIC.md` for the two known tasks, `RUBRIC-smallfix.md`, `RUBRIC-shopfeature.md`), all variants. Not in this folder, because they hold whole applications: the workspaces, the scorers with their validation patches, the databases, the transcripts. They stay on the machine of the experiments, in the optimizer's work folder (`lab/checks`, `lab/runs`, `seeds`).

## What to try next

1. **Review the plan, not the code:** the worker writes a plan of a few lines, one strong model refutes it from the plan and the few files it names, the worker goes on. Expected: the quality of B at about half its cost. It keeps the one thing that B's price was seen to buy.
2. A new test task for MEDIUM coupled work, because `shopfeature` is used up. Then 3 runs each: B, ONE, ONE + plan review.
3. Codex: the major defects that both texts have on `shopfeature` (three are the same). Rules in the worker's file, not in the brief.
4. LARGE: a benchmark task exists (Saleor "Task 2"). Candidate: the phases stay, but one owner per coupled rule, reviews once and without Opus, no small-model workers above 100K.
5. Main on a stronger model than the worker.
6. A shipped script that starts the product, asks it and stops it: every worker wrote one, not counted yet (idea J6).

## How to merge

**Done for `SMALL-ONLY` (2026-12-25, plugins 3.1.47): the shipped text is in `instructions/r3/core`, not in the patch.** It differs from the patch in the lines below.

- `orchestration/SKILL.md`: "Top agent" in the description · more cases go to `o-general.md` (plan mode; the user asks for a plan, an approval or `hitl`; a specification handed over by another workflow or skill) · a general agent where the tool does not know `implementer` · a guardrail approval is asked from the user.
- `implementer.md`: an action that lacks a guardrail approval is left out and reported.
- `coding-flow.md`: `size=` works before sizing · SMALL that skips the relay uses the phases, column SMALL.
- `o-general.md`: three rules moved in from `o-team-manager.md` (wait and turn end, end of review loops) or changed (plan mode of LARGE work); subagents are a MUST for LARGE work.
- `rosetta-light` has the same relay and the same `coding-flow.md`; its own phases moved to `coding-flow-phases~profile-lightweight-only~overwrite~.md`. Its `implementer` keeps `claude-sonnet-5-6-low`; on Codex it is Luna `xhigh`, not run.

- Added after a fresh review: a way back up from the worker to the phases · high impact or high risk is at least MEDIUM · the user's own changes, deleting and remote services · an exit where a tool cannot wait or has no subagents · `/rosetta` keeps the route (`coding-light-flow` now describes itself as "ONE design approval before code"; before, `/rosetta` chose it for small work in 3 of 3 sessions).

**Runs of the merged text** (build `SHIP2`, prompt `/rosetta:coding-flow` alone, without the extra sentence of the earlier runs):

| Run | Setup | Task | Tool | Cost $ | Wall s | Scripted checks |
|---|---|---|---|---|---|---|
| r041 | shipped | smallfix | Claude | 0.63 | 211 | 14/15 (S5, size of the change) |
| r042 | shipped | smallfix | Claude | 0.59 | 260 | 15/15 |
| r043, r044 | shipped | small | Codex | 0.12, 0.09 | 87, 76 | 12/19 twice |
| r045 | B | small | Codex | 0.05 | 42 | 12/19, the same seven items |

Not graded blind. The Codex misses are the same with both texts: tests that need a mock that the default Java of the machine refuses, and a failure that is reported only after 30 s.

**Which path** (about 40 short sessions on Claude, stopped at the first spawn or at the general file; 3 on Codex):

- First wording of "high risk is at least MEDIUM" sent `smallfix` itself to MEDIUM (2 of 2). With "what the user ASKS for ...; bad data that a repair must also clean up is not": relay in 4 of 4, and access rights, a column rename with live data, a checkout amount, a firewall rule and deleting old comments took the careful path.
- Requests that grow, forced with `size=SMALL`: with "NOT a smaller version of the request" the worker returned without an edit in 5 of 5; before that it built a smaller fix (1 of 1).
- Told that nobody can answer, the worker did not return (2 of 2); once it wrote a migration of the live data without a plan. Closed with "ALSO when nobody can answer: your caller then plans it" (worker) and "No user → decide there, from the plan and its review, or report that a decision is needed" (relay): returned unedited in 6 of 6, and main went to `o-general.md`; the one session that was let go on wrote a plan, had it reviewed by the architect, then edited. Control without a user: sorting once and `smallfix` twice, the worker edited at once. These two sentences came after r041 to r045.

The rest of this section is the state before the merge.

All three patches (`SMALL-ONLY`, `ONE`, `TWO`) apply to `15d31562` and to every later commit that did not touch `instructions/r3`. They have the instruction files only. Around them:

- New: agent `implementer.md` (TWO: also `finisher.md`), phase file with the current phases word for word (`coding-flow-phases.md` in SMALL-ONLY, `coding-flow-large.md` in the others), asset `o-general.md` (the current `orchestration` text word for word). `coding-flow.md` and `orchestration/SKILL.md` are rewritten.
- `orchestration/README.md`: key points and invariants still describe the old file. Prompt template, bands and tiers now live in `assets/o-general.md`.
- Counts and lists: one more agent (TWO: two), one more workflow file (`docs/definitions/agents.md`, `docs/CODEMAP.md`, the sites in `docs/definitions/live_counts.json`).
- **rosetta-light conflicts:** its own `coding-flow` still routes by table and loads `orchestration`, which would send it to the relay. Safe way: add to `SKILL~001~profile-lightweight-only~.md` that every size uses `assets/o-general.md`. Not run.
- `coding-light-flow` is "another workflow" for the skill and gets the general text. Not run.
- **What the relay path no longer does, for the user to decide:** approval of design, plan and result; `hitl`; `load-project-context`; `requirements-use`; the TDD and migration rules; the state file for resuming. The main agent asks only for high impact, high risk or key questions. No run exercised any of this. With SMALL-ONLY it concerns SMALL work only.
- "MUST do every place on that list" lets a worker widen the change (export, events, permissions) without a question. Wanted for a complete feature; in a real repository it can surprise.
- The option `size=` is described in the phase file, which loads only after sizing.

## Observations about orchestration, to check and prove

(Written by the coordinator of round 1. Round 2 adds the lines marked "Round 2".)

Seen while a coordinator ran this work with several subagents. One session, no control group: these are hypotheses, except where a number is marked as measured.

### O1. Commander's intent against action bias

- **Idea:** orchestrators act on a request before deciding whose work it is. A prompt that gives purpose, end state, limits and known facts, and leaves discovery and method to the subagent, gives better results.
- **How to check:** same request with and without the rule. Count the orchestrator's own reads before the first dispatch, prompts that state purpose and end state, and corrections sent after dispatch. Compare result quality.
- **Facts:** the coordinator had the `orchestration` skill loaded and still sent prompts without purpose, chose files and counts for subagents, and forwarded reports unfiltered. From the runs above: demands the orchestrator added were built and paid for (r05, $4.03 against $0.89), and limits it invented were obeyed (r21, r22). So the intent may be completed, but never with new demands or limits.
- **Conflicts:** `<request_sizing>` leaves small work to the orchestrator; the rule must not turn small work into delegation.
- **Conclusion:** improve (add the rule to the skill). **Next:** a controlled series.
- **Round 2:** B, which now holds this rule, still did medium work itself: in r017 main wrote the change in 42 calls and reached a context of 327K tokens ($3.28 of $5.79). `<request_sizing>` gives it that permission, and the permission wins. A path that names no exemption was followed in every run.

### O2. The prompt is the strongest lever

- **Idea:** when a result is weak, improving the prompt and asking the same agent again beats doing the work yourself or starting a new agent.
- **How to check:** take weak results; compare three ways: better prompt to the same agent, new agent with the same prompt, orchestrator does it. Measure quality, tokens and time.
- **Facts:** three readers, same sources, four rounds. Without the purpose, one ranked a side issue first. With the purpose and "what matters most", all three re-ranked. With one open sentence, the reports were best (coordinator's judgment, not graded blind).
- **Conflicts:** later rounds had more context and more reading, so the prompt is not the only cause.
- **Conclusion:** improve. **Next:** blind grading of first and later reports.

### O3. "From your context only": ask without steering

- **Idea:** a question marked "from your context only: open nothing, run nothing, only report what you know" returns knowledge without extra work and without changing the agent's course. Without it, the agent treats the question as a new task.
- **How to check:** ask the same questions with and without the phrase. Count tool calls until the answer, and whether the agent's next steps change.
- **Facts:** five such questions: four answered without extra tool calls, one with a single call. The running agent continued its work after each answer.
- **Conflicts:** never tried without the phrase here. An agent's report about itself is a hypothesis until the transcript confirms it.
- **Conclusion:** improve (add to the skill's follow-up rules). **Next:** the comparison above.

### O4. Think before every message

- **Idea:** ask before each message: does it change THIS agent's result now? If not, keep it. Every message stays in that agent's context.
- **How to check:** share of messages that change a later action of the receiver, with and without the rule.
- **Facts:** eleven ideas from readers were forwarded to two running agents; for one of them the runs they concerned were already finished.
- **Conclusion:** improve. **Next:** test together with O1, then alone, to see if O1 already covers it.

### O5. Do not wait with a full context

- **Idea:** waiting is expensive in proportion to the context held while waiting.
- **How to check:** `transcript stats`: tables `waits`, `context_growth`, `cache_rewrites`.
- **Facts (measured):** about 65% of the experimenter's replayed tokens were in turns that only waited when checked mid-way, 40% over the whole session. Waits longer than the 5-minute cache lifetime made it write its whole context again six times, 3.4M tokens in total; three of these came after it had been told.
- **Conclusion:** improve. **Next:** a run queue that wakes the agent once per finished run.
- **Round 2 (measured):** the experimenter's cache lives 5 minutes. One wait of under 3 minutes per response kept a context of up to 500K tokens cached for a whole night; the one time three waits were sent in one response, the context was written again. Reading costs 1/25 of writing, so short waits are cheaper than one long wait of less than about 75 minutes.

### O6. Leave bulk reading to subagents

- **Idea:** the orchestrator receives conclusions, not material.
- **How to check:** tokens handled by subagents against tokens added to the orchestrator, and decisions that later needed the source.
- **Facts (measured):** 30 subagents handled about 25M tokens and added about 27K to the experimenter's context. It judged about 25% of the transcripts it printed itself as useful (its own guess).
- **Conclusion:** keep; the skill already says it. **Next:** find why it was not followed.

### O7. Stay in the loop with short reports

- **Idea:** a subagent on long work reports approximately every 10-20 minutes, or after a big improvement or a big chunk of work, for information only. Problems surface early, and nobody steers.
- **How to check:** long runs with and without reports: time until a problem is noticed, tokens the reports cost the orchestrator, and whether the orchestrator started to steer.
- **Facts:** without reports, the experimenter worked for more than four hours before its waiting cost was noticed.
- **Conflicts:** each report wakes the orchestrator with its whole context; an agent has no clock of its own unless it checks the time.
- **Conclusion:** improve. **Next:** first trial with the next experimenter.
- **Round 2:** seven reports in eleven hours; no steering came back except one clarification of the goal (Codex), which changed the work. 

### O8. The orchestrator watches consumption now and then

- **Idea:** where access is direct and easy, the orchestrator looks at the context, time and tokens of its direct subagents approximately every 10-20 minutes, not often.
- **How to check:** `transcript stats` on the running session; compare how early waste is noticed, and what the checks cost.
- **Facts:** one check of the experimenter found that about 65% of its replayed tokens were spent in turns that only waited. After it got the numbers it changed how it waits, but three more waits still outlived the cache.
- **Conclusion:** improve. **Next:** first trial with the next experimenter, together with O7.

### O9. An exact number in a prompt becomes a hard target

- **Idea:** "every 10 minutes" makes the agent bend its work to hit 10 minutes. "Approximately 10-20" stays a guide.
- **How to check:** the same instruction with an exact number and with a range; measure how the agent spends its effort on matching it.
- **Facts:** the user's experience; not measured here.
- **Conclusion:** rephrase soft numbers as ranges, keep exact numbers for real limits. **Next:** a cheap wording test.
