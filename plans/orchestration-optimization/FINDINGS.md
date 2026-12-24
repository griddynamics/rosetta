# Findings: orchestration optimization

Read this first. It is written so that the next session can continue without any other context. Method: `METHOD.md`. All runs with numbers: `RUNS.md`. Changes one by one: `LEDGER.md`. Observations about how the work itself was orchestrated are at the end. Evidence refs: `<run> <thread>:<position>`.

## Result

**B and C converge into one text: a relay without an exemption.** The orchestrator passes the request on word for word. Small work goes to one worker. Medium work goes to one worker per repository at the same time, then one finisher. The exemption is not needed: with the same method text, the main agent alone costs and takes about the same as one worker.

| Setup | Task | Tool | Runs | Cost $ | Wall s | Core | Total | Defects B/M/m | Extra checks |
|---|---|---|---|---|---|---|---|---|---|
| A plain tool | small | Claude | 2 | 0.46, 0.52 | 184, 274 | 11/11 | 18/18 | 0/0/0, 0/0/3 | 4/4 |
| B0 current text | small | Claude | 2 | 0.89, 0.89 | 452, 755 | 11/11 | 18/18 | 0/0/2 twice | 4/4 |
| B2 exemption, new method text | small | Claude | 2 | 0.36, 0.34 | 126, 159 | 11/11 | 18/18 | 0/0/1, 0/0/3 | 4/4 |
| C0 "always subagents", first draft | small | Claude | 1 | 4.03 | 5082 | 11/11 | 18/18 | 0/0/2 | 4/4 |
| **Final path** (F1) | small | Claude | 1 | 0.30 | 138 | 11/11 | 18/18 | 0/0/1 | 4/4 |
| Same path, earlier wording (C8, C9, C10, C11) | small | Claude | 6 | 0.27 to 0.34, one 0.71 | 113 to 175, one 828 | 11/11, one 9/11 | 18/18, one 15/18 | 0/0/1, one 0/2/2 | 4/4, one 3/4 |
| A | medium | Claude | 1 | 1.85 | 2173 | 13/13 | 17/20 | 0/0/0 | |
| B0 | medium | Claude | 1 | 4.78 | 2711 | 13/13 | 17/20 | 0/0/1 | |
| **Final** (F4) | medium | Claude | 1 | 2.48 | 1090 | 13/13 | 19/20 | 0/0/0 | |
| A | small | Codex | 1 | 0.04 | 55 | 11/11 | 17/18 | 0/1/1 | 2/4 |
| B0 | small | Codex | 1 | 0.12 | 84 | 11/11 | 17/18 | 0/1/3 | 3/4 |
| **Final path** (F1) | small | Codex | 1 | 0.06 | 52 | 11/11 | 16/18 | 0/1/0 | 2/4 |
| A | medium | Codex | 1 | 0.03 | 43 | 7/13 | 9/20 | 2/3/1 | |
| B0 | medium | Codex | 1 | 0.65 | 405 | 11/13 | 13/20 | 0/1/2 | |
| **Final** (F4) | medium | Codex | 1 | 0.55 | 170 | **3/13** | 5/20 | **1**/1/1 | |

The single bad run in the "earlier wording" row is r25. Its gate started a second worker; that gate is not in the final text.

**How sure:**

- Small, Claude: about 2.8 times cheaper and 3 to 5 times faster than the current text, equal quality. Repeated over seven runs of nearly the same wording. The exact final wording has one run (F1), and F4 added one step to the worker (run the checks of the own repository) that was not run on the small task.
- Medium, Claude: 1.9 times cheaper, 2.5 times faster, 1 missed item instead of 3, no defects. **One run of the final text.** Related variants point the same way on cost (r22, r29, r30, r32, r34), not all on time (r34: 2822 s). Hypothesis with support, not proven.
- **Codex: do NOT use the final text for medium work.** Both runs were worse than the current text (r36: 9/13, r40: 3/13 with a blocker). See "Codex" below.
- **10x was not reached** against the current text. Closest: a small-model worker on the small task (C5, r16) was 9.4 times cheaper and 4.5 times faster, but failed 2 of the 4 extra checks. Against "always subagents" as first drafted (C0, one run) the final path is about 13 times cheaper and 37 times faster.

## What drives cost and time (facts)

1. **The size of what gets built, not the size of the instructions.** On the small task the output tokens set the wall time and the context growth sets the cost. The text of the two instruction files is about $0.03 per session. The same feature was solved with 65 to 957 changed lines.
2. **Demands added on the way down are built, tested and paid for.** In r05 the orchestrator turned a request of a few sentences into a checklist ("Consider and decide on each ...", main:69). The engineer built a TCP proxy and privilege tests. The run cost $4.03; the current text costs $0.89.
3. **Review-and-fix rounds without a limit feed themselves.** Each round found a real defect, mostly in code that the round before had added (r05, r07, r09). In r25 a second worker that "closed a gap" added 2 major defects.
4. **Honest reports work, but only when honesty is not punished.** When the orchestrator turned "not proven" points into new work, it cost up to 800 s for things nobody had asked for (r22, r25, r27).
5. **An Opus review of the plan was 38% of the cost of the medium run with the current text** (r11: $1.83 of $4.78). It found real mistakes in the plan of the main agent. The variants had no plan and no such review.
6. **Sessions without a user can lose work, also with the current text.** `claude -p` stops background subagents 600 seconds after the last turn. When the orchestrator ends its turn while a worker runs in the background, the work is lost: r17, r21, and r26 with the current text (the review was lost). In r05 the orchestrator waited with shell `sleep` for 4140 s; 1410 s of that was after the worker had finished.
7. **Small models are cheap only below 100K tokens of context, and only for work that follows a pattern.** Haiku 5.5 costs 5 times more per request above 100K. On the task that needs own design it was shallow or slow. On the medium task three Haiku workers together cost $0.11 (r30), but their result broke a schema test of the dashboard repository (r30, r32).
8. **Workers obey limits that the orchestrator invents.** An orchestrator that had not seen the code wrote "No translations of this field" (r21). In r22 "the contract covers only the product" was the worker's reason to leave out translation.
9. **A required list changes behavior, a hint does not.** The sibling rule as advice was named and ignored (r29: "Not done: translation, CSV export"). With MUST, the excluded excuses, and a required line in the report, translation, export and webhook were done in all three medium Claude runs (r32, r34, r39).

## Answers to the questions

- **Q1, exemption or not on small work.** With the same method text the exemption brings nothing measurable. Main alone (B2): $0.34 and $0.36, 126 and 159 s. One worker, when no extra round started (C8 to C11, F1): $0.27 to $0.34, 113 to 175 s. Quality is equal. Both are better than the plain tool ($0.46 and $0.52; 184 and 274 s) and than the current text ($0.89 twice; 452 and 755 s).
- **Q2, does the orchestrator stop doing the work.** Yes, when the text gives it no permission to read or change target files and no reason to: 3 to 4 model calls per session in the last variants.
- **Q3, medium work.** On Claude, delegating wins over the current text on cost, time and missed requirements (one run of each). Against the plain tool it wins on time and on missed requirements, not on cost ($2.48 against $1.85). On Codex it loses.
- **Q4, honest follow-up.** As a separate round it found nothing in r05, two small gaps in r07 and a missing live run in r04. As part of the return format it needs no extra round, and workers follow it.
- **Q5, what in `coding-flow` drives cost.** Not its length. The phases that look at the same code again (architect review, reviewer or validator, final validation), and the missing limit for review rounds. `coding-flow-state.md` was written in r03, r05 and r11, and no later step used it.

## What did not work

| Tried | Result | Now |
|---|---|---|
| "ALWAYS subagents" added to the current text (C0) | 4.5 times the cost of the current text on Claude (r05), 1.6 times on Codex (r04) | removed |
| Small-model worker for the small task (C1, C2, C4 to C7) | $0.10 with 2 of 4 extra checks (C4, C5), or 582 to 1290 s (C1, C2, C6, C7) | removed |
| Test cases written by the orchestrator for the small model (C6, C7) | better depth, 582 and 935 s | removed |
| Gate with follow-up (C4 to C11) | started work nobody asked for | removed |
| Reviewer that only reports, worker that fixes (C1, C2) | 996 and 1290 s | one finisher that repairs |
| Small-model workers for the medium task (C15, F1, F3) | the cheapest run ($0.61, r30), but broken repository checks, or a finisher that repaired for $0.88 and $1.71 (r32, r34) | open, see "What to try next" |

**Withdrawn claims.** "Cheap workers are the only 10x lever" (idea I1): not confirmed for the small task. "One proof instead of three saves up to 55% of the time" (idea I3): true only when nobody repeats the proof.

## Codex

Codex was used only to confirm (5 small runs, 4 medium runs, 1 or 2 per text).

- Small: the final path costs about half of the current text and is faster, but it is shallower. All five small Codex runs report a dead database only after 30 to 61 seconds. "Smallest solution" pushes a model that already does little to do less.
- Medium: in r40 the worker put the field into the wrong model class. The API tests "did not return a result", the finisher could not run the live check because the API process had exited, and it closed anyway. The final message says that the work is not proven, so the honesty rule was followed, but the result does not work. In r36 (small-model workers) the only API test of the field fails.
- The plain tool stopped after 43 s with one of three parts done (r37). Here the current text is clearly better than no workflow (r38).
- Cause, hypothesis: these models need the outside pressure (separate reviewer, more rounds) that costs Claude so much. One text for both families may not exist for medium work.
- Until that is tested: for OpenAI models route MEDIUM to `assets/o-general.md` and `coding-flow-large.md`, which hold the current text word for word. This line is a proposal and is NOT in the final diff, because it was not run.

## Limits of this evidence

- One to three runs per cell, and the text changed between most runs. Differences below about 30% are "not determined".
- Both tasks were used to develop the texts. **No task was held out**, so the gain on other tasks is a hypothesis.
- The frozen checks were at their ceiling for the small task: nearly every Claude run got full marks. The four extra checks (`v2`) were added after round 2 and applied to all small runs.
- The sibling rule was developed with the rubric's missed items in view (translation, export, webhook). It is written without names of this task, but its effect elsewhere is not measured.
- Wall times come from a machine in use, partly while scoring or other runs were running. r36 and r38 saw the scoring process in their process list. r34 ran at a load of 27 to 67 on 10 cores.
- Docker was not available for any run. A private PostgreSQL replaced it for the medium task.
- The checks were finished about 90 minutes after the first run had started, by a subagent that saw no run. The line "frozen before any agent run" in `RUBRIC.md` is therefore not exact.
- The run folders had the word "eval" in their path, so every agent could tell that it was being tested. It was the same for all setups, so the comparison holds, but behavior in normal use may differ.
- A text search over the logs of r01 to r38 found no run that opened the rubric, the grader files, the scripts or the variants.
- Codex records no cache writes, so its dollars are partial.

## What to try next

1. Held-out tasks, one per size, 3 or more runs per setup on Claude: final text against the current text and the plain tool. Include a task where the opposite behavior is right, for example a small one that really needs a design discussion.
2. Small-model workers for medium work again, now that each part must run the checks of its own repository. Possible gain: from about $2.5 to about $1.
3. The same causes exist in the LARGE path and in the other workflows that load `orchestration`: plan review by the strongest model, rounds without a limit, background spawns. They keep the old text.
4. The foreground rule could go into the bootstrap, because the lost work also happens with the current text.
5. Quality measured as features x entry points that work in the product, instead of a checklist with a ceiling.

## How to merge the final diff

`variants/FINAL.patch` applies to `instructions/r3` as of commit `8b6efd04` (checked in a copy). Later changes to the `orchestration` skill need a manual merge. It is not enough on its own:

- New files: agents `implementer.md`, `finisher.md`; phase `coding-flow-large.md`; asset `assets/o-general.md`. Lists and counts of agents elsewhere need them (`docs/definitions/`, `docs/ARCHITECTURE.md`, `SKILLS.md`, `CORE_SKILLS.md`).
- **Not tested and in conflict:** `coding-light-flow.md` and the lightweight `coding-flow` still route by their own table and load `orchestration` "all except small". `SKILL~001~profile-lightweight-only~.md` replaces a tier list that is now in `assets/o-general.md`. The two new agents have no lightweight version.
- User approval on small and medium work is reduced to two points (understanding of the request, result). No run had a user, so this is not tested.
- The relay skips `hitl` and `load-project-context` when `coding-flow` starts it; main still loaded `load-project-context` in some runs because the bootstrap asks for it.

## Observations about orchestration, to check and prove

Seen while a coordinator ran this work with several subagents. One session, no control group: these are hypotheses, except where a number is marked as measured.

### O1. Commander's intent against action bias

- **Idea:** orchestrators act on a request before deciding whose work it is. A prompt that gives purpose, end state, limits and known facts, and leaves discovery and method to the subagent, gives better results.
- **How to check:** same request with and without the rule. Count the orchestrator's own reads before the first dispatch, prompts that state purpose and end state, and corrections sent after dispatch. Compare result quality.
- **Facts:** the coordinator had the `orchestration` skill loaded and still sent prompts without purpose, chose files and counts for subagents, and forwarded reports unfiltered. From the runs above: demands the orchestrator added were built and paid for (r05, $4.03 against $0.89), and limits it invented were obeyed (r21, r22). So the intent may be completed, but never with new demands or limits.
- **Conflicts:** `<request_sizing>` leaves small work to the orchestrator; the rule must not turn small work into delegation.
- **Conclusion:** improve (add the rule to the skill). **Next:** a controlled series.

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
