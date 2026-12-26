# Findings: orchestration optimization

Read this first. It is written so that the next session can continue without any other context. Method and plan of each round: `METHOD.md`. All runs with numbers: `RUNS.md`. Changes one by one: `LEDGER.md`. Results of the earlier rounds, word for word: `FINDINGS-round-1.md` to `FINDINGS-round-6.md`. Run numbers: r05 (two digits) is round 1, r028 (three digits) round 2, 3-r028 round 3, 4-r011 round 4, 5-r002 round 5, 6-r002 round 6, 7-r001 round 7.

## Result after seven rounds (145 runs)

**Small work: done and stable. Medium work on Claude: NOT complete by our own rule**, because the last `harbor` run has one major defect again, of a new kind. The final text is V1.

1. **One set of instructions, one path, for every tool and build.** SMALL: one worker. MEDIUM: the same worker writes a short plan, the strong model refutes it once, the worker builds and proves. LARGE, a wish for a plan or an approval, plan mode, an approved plan: the phases.
2. **Small work, three runs of each task with the final text (Claude):**

   | Task | Cost $ (median, range) | Time s (median, range) | Quality | Major defects | Sized MEDIUM or switched |
   |---|---|---|---|---|---|
   | Small A (`small`) | 0.40 (0.36 to 0.40) | 159 (129 to 178) | 22, 22, 22 of 22 | 0 | 0 of 3 |
   | Small B (`smallfix`) | 0.61 (0.54 to 0.62) | 206 (153 to 224) | 19, 20, 20 of 20 | 0 | 0 of 3 |

   That is about the price of the plain tool ($0.46 and $0.60, one and two runs) and about half of the original.
3. **The worker reads `docs/CONTEXT.md` in full** (7 of 7 runs, first call). The product rule that 6-r004 broke was kept in 3 of 3.
4. **OPEN, `harbor` (7-r001): one major.** A number of people that somebody set by hand on a repeated expense goes on after the family's number became 0, so a family that moved out is still charged. Two rules of the request meet there; the plan decided for the wrong one, the review did not refute it, the report names the rule but not this consequence. The old defect is gone: removing a participant worked from the start.
5. **`medium` on Claude: 20/20, no defect** (6-r002, generated files made again after the last edit). **A present user is asked about a hidden data migration** before anything is changed (6-r001). One run each.
6. **Codex builds everything** and is accepted by the user as it is; last run in round 5, one or two majors on each medium task.

**Which text ran:** round 7 ran the final text. `medium` and `cents` ran without its last line and without the clearer clause about repairs in `<size_first>`; `shopfeature` and all of Codex ran the text of round 5.

## Per task: no Rosetta, the original, and each round

"Original" = the text before round 1, already optimized before this work. Each cell: cost $ · wall s · quality · major defects (blockers included). "-" = not run. Compare only within one line, and only within one tool. Machines and days differ between the rounds.

| Task | Tool | No Rosetta | Original | Round 1 | Round 2 (one worker) | Round 3 (plan review) | Round 4 | Round 5 (T2) | Round 6 (U2, U3) | **Round 7 (V1, final text)** |
|---|---|---|---|---|---|---|---|---|---|---|
| Small A: health checks (`small`) | Claude | 0.46 · 184 · 18/18 · 0 | 0.89 · 604 · 18/18 · 0 (round 2: 0.76 · 258 · 21/22 · 1) | 0.30 · 138 · 18/18 · 0 | 0.46 · 206 · 22/22 · 0 | unchanged | 1.18 · 366 · 22/22 · 0 ¹ | **0.46 · 183 · 22/22 · 0** | not run again | **3 runs, median: 0.40 · 159 · 22/22 · 0** |
| Small B: wrong bug report (`smallfix`) | Claude | 0.60 · 164 · 19 to 20/20 · 0 | 1.07 · 302 · 20/20 · 0 | - | 0.59 · 181 · 20/20 · 0 | unchanged | 1.42 · 301 · 19/20 · 0 ² | **0.52 · 149 · 20/20 · 0** | 1.49 · 327 · 19/20 · 0 (U2); 0.62 · 156 · 17/20 · **1** (U3) ⁷ | **3 runs, median: 0.61 · 206 · 20/20 · 0** |
| Medium A: a new field in three repositories (`medium`) | Claude | 1.85 · 2173 · 17/20 · 0 | 4.78 · 2711 · 17/20 · 0 (round 2: 3.71 · 1682 · 17/20 · 0) | 2.48 · 1090 · 19/20 · 0 | 2.00 · 1756 · 20/20 · 0 | 3.92 · 2340 · 20/20 · 0 | 4.32 · 2093 · 19/20 · 0 | 3.88 · 2165 · 18/20 · **1** ⁶ | **4.05 · 2648 · 20/20 · 0** | not run again |
| Medium B: sales in a shop (`shopfeature`) | Claude | 2.24 · 849 · 17/20 · 2 | 6.00 · 1785 · 19/20 · 0 | 2.90 · 2034 · 15/20 · 2 to 3 ³ | 2.06 · 1023 · 17/20 · 1 | 2.87 · 1240 · 18/20 · 0 | **2.97 · 982 · 20/20 · 0** | 3.54 · 1337 · 19/20 · 0 | not run again | not run again |
| Medium C: people per participant (`harbor`) | Claude | 1.81 · 876 · 18/20 · 1 | 4.47 · 2485 · 18 to 19/20 · 0 | - | - | 2.84 · 865 · 19 to 20/20 · 0 | 2.57 · 939 · 18/20 · **1** ⁴ | **2.90 · 896 · 20/20 · 0** | not run again | 2.79 · 864 · 19/20 · **1** ⁸ |
| Small A | Codex | 0.04 · 55 · 17/18 · 1 | 0.12 · 84 · 17/18 · 1 | 0.06 · 52 · 16/18 · 1 | 0.10 · 82 · 12/19 scripted (original on that day: 0.05 · 42 · 12/19) | unchanged | 0.29 · 168 · 18/22 · 1 (14/18 scripted) | 0.35 · 240 · 19/22 · 0 | not run again | not run again |
| Medium A | Codex | 0.03 · 43 · 9/20 · 5, gave up | 0.65 · 405 · 13/20 · 1 | 0.55 · 170 · 5/20 · 2 | 0.31 · 362 · 12/20 · 2 | 0.74 · 582 · 14/20 · 0 ⁵ | **2.02 · 681 · 16/20 · 0** | 2.48 · 820 · 15/20 · **1** | not run again | not run again |
| Medium B | Codex | 0.04 · 43 · not built | 0.51 · 264 · 12/20 · 5 | - | 0.38 · 361 · 12/20 · 5 | 1.11 · 782 · 16/20 · 1 ⁵ | **1.91 · 693 · 17/20 · 1** | 1.83 · 658 · 18/20 · **1** | not run again | not run again |
| Medium C | Codex | 0.02 · 11 · not built | 0.08 · 32 · not built | - | - | not built, 4 tries ⁵ | **1.58 · 625 · 12/20 · 3** | 1.54 · 618 · 13/20 · **2** | not run again | not run again |

¹ Main sized it MEDIUM in this run, so a plan and its review were paid; on paper the same text is sized SMALL in 4 of 4. ² Sized SMALL; the worker switched to plan and review by itself, because the repair deletes rows of a live database. ³ Not the final text of round 1 word for word. ⁴ In an interactive session. ⁵ Not delivered at that time.

⁶ A stale generated file, see ledger 72 and 73. ⁷ U2 was sized MEDIUM; in U3 the worker broke a rule of `docs/CONTEXT.md` that it had not read (ledger 75 to 77). ⁸ See "Result" 4.

One run per cell in rounds 4 to 6 and for `harbor` in round 7, one blind grade per run. Small B has no line for Codex: it was never run there. The checks of Small A changed between the rounds (18, then 22 items).

Honest reading: without Rosetta, Claude Code is cheaper on the medium tasks, and equal on the small ones. Major defects on `shopfeature`, `harbor` and `medium`: the plain tool 2, 1 and 0, the text now 0, 1 and 0 (last run of each), and none in the six small runs. With one run per cell a difference of one defect or one point is no proof in either direction. The three medium tasks together cost $10.32 on Claude, in round 4 $9.86 (+5%); single tasks moved between -10% and +19%, which single runs cannot tell from chance. Expected before the runs was at most +10% per task: `harbor` (+13%) and `shopfeature` (+19%, and 1337 s instead of 982) are above it.

## What the sentences of round 5 did

9 changed lines in 5 files: five clarifications, four of them twice because the light build has its own copies of the two agents. Ledger 66 to 70.

- **Prove found it, plan and review did not.** The same thought stands in the plan, in the review and in the proof. One run without a control, so that the sentence caused it is likely, not proven; in 3-r023 the plan did name the place, and round 4 was an interactive session, this run was not. Our reading: only the proof is mechanical, do it and see.
- N8 of round 4 was the general class, but it did not say with WHICH record. A fresh record without the new data can pass; now one with the new data and one from before.
- The proof runs only when stored data changed: `small` pays nothing for it.

## Limits of this evidence

- Three runs for each small task, one for everything else, one grade per run. Three runs without a defect do not exclude a rare one. Which text ran where: see "Result".
- Not run: Small B on Codex (never), the light build (it has the same lines), other tools than Claude Code and Codex, a review that fails, an approved plan, what happens after the user answers a question.
- `harbor` and all other tasks are training tasks by now; no unseen task was used in rounds 5 to 7.
- The graders saw the scripted results and short descriptions of the manual items, not the rubric (rounds 4 to 7 alike).

## What to try next

1. **Where two rules meet.** 7-r001, 5-r001 (Codex) and 3-r012 failed on the same task where a number set by hand, a date and "away" meet; plan and review looked at each rule alone. Idea, not written as a sentence and not tested: the plan names the rules that can apply to the same thing at the same time, and which one wins, by the words of the request. First on paper, with the plan of 7-r001, then two or three runs of `harbor`.
2. Repeats of the medium tasks: one run each says little about how often a major defect comes.
3. Codex, new files and other ways to build: 5-r009 added a file that the Docker build does not copy.
4. A cheaper review: 36 to 48% of the price of a reviewed run on Claude in rounds 5 and 6.
5. Sol at `medium` effort as the worker on Codex: SMALL work takes 168 to 240 s there, 82 with Terra.
6. A new unseen medium task before anybody tunes further.

## Observations about orchestration, to check and prove

(Written by the coordinator of round 1. Round 2 adds the lines marked "Round 2", round 3 those marked "Round 3".)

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
- **Round 3:** on Codex a worker that came back unfinished was sent back up to four times with the same request; each time it built one slice and stopped (3-r027, 3-r028). Asking again did not repair a cause that lies in how the worker was started or in the size of the step.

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
- **Round 3 (measured):** waits of up to 175 s, one per response, kept a context of 200K to 600K tokens cached for six hours; the one response with two waits lost it. The same limit hits a worker: two commands of over 6 minutes cost it $0.95 (3-r003).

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
- **Round 3:** about ten notes in six hours. They changed the work five times: categories, depth rule, the check of the $4.19, the order of the runs, two more Codex runs.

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
- **Round 3:** "about 20 files", "40+ files" and "3 areas" became reasons to stop or to change the path on Codex: main and workers counted files that mention a word, and layers of one feature (3-r004, 3-r005, 3-r011, 3-r026).

