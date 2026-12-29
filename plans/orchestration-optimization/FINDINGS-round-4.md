# Findings: orchestration optimization

Read this first. It is written so that the next session can continue without any other context. Method and plan of each round: `METHOD.md`. All runs with numbers: `RUNS.md`. Changes one by one: `LEDGER.md`. Results of the earlier rounds, word for word: `FINDINGS-round-1.md`, `FINDINGS-round-2.md`, `FINDINGS-round-3.md`. Run numbers: r05 (two digits) is round 1, r028 (three digits) round 2, 3-r028 round 3, 4-r011 round 4.

## Result after four rounds (124 runs)

1. **One set of instructions, one path, for every tool and build.** SMALL: one worker. MEDIUM: the same worker writes a short plan, the strong model refutes it once, the worker builds and proves. LARGE, a wish for a plan or an approval, plan mode, an approved plan: the phases.
2. **Codex builds now.** The cause of all failures was the model of the worker, not the text: GPT 6.1 Terra gives up on a change that looks big, also as main and also without Rosetta. With GPT 6.2 Sol as the worker (one word in one line; same price as Sonnet) the shared path built all four tasks. Quality is far above the path that shipped; time and cost are higher.
3. **Codex is not at the level of Claude on the hardest task** (`harbor`): 12 of 20 with three major defects. The old path, the plain tool and Terra built nothing there.
4. **Claude, final text: every task runs to the end; quality is NOT clean on one of them.** `harbor` shipped a blocker (no participant can be removed from a group any more) that the reviewed plan did not name. By the rule "a major defect means not complete", MEDIUM on Claude is **not complete** for that kind of defect. Next smallest step: see "What to try next" 1.
5. **The small tasks got dearer on Claude** with the merged text: $1.18 instead of $0.46 and $1.42 instead of $0.59, full quality both times. Once main sized the task MEDIUM (once in one run, never in four on paper), once the worker switched to plan and review because the repair deletes rows of a live database, which is wanted.
6. **Both open proofs are there:** an interactive session has one writer and gets the findings before its first edit; a small request that hides a data migration comes back as a question before any edit.

## Per task: no Rosetta, the original, and each round

"Original" = the text before round 1, already optimized before this work. Each cell: cost $ · wall s · quality · major defects (blockers included). "-" = not run. Compare only within one line, and only within one tool. Machines and days differ between the rounds; in round 4 the disk index of the machine kept the load at 18 to 20, so its times are upper bounds.

| Task | Tool | No Rosetta | Original | Round 1 | Round 2 (one worker) | Round 3 (plan review) | **Round 4 (shipped text)** |
|---|---|---|---|---|---|---|---|
| Small A: health checks (`small`) | Claude | 0.46 · 184 · 18/18 · 0 | 0.89 · 604 · 18/18 · 0 (round 2: 0.76 · 258 · 21/22 · 1) | 0.30 · 138 · 18/18 · 0 | 0.46 · 206 · 22/22 · 0 | unchanged | 1.18 · 366 · 22/22 · 0 ¹ |
| Small B: wrong bug report (`smallfix`) | Claude | 0.60 · 164 · 19 to 20/20 · 0 | 1.07 · 302 · 20/20 · 0 | - | 0.59 · 181 · 20/20 · 0 | unchanged | 1.42 · 301 · 19/20 · 0 ² |
| Medium A: a new field in three repositories (`medium`) | Claude | 1.85 · 2173 · 17/20 · 0 | 4.78 · 2711 · 17/20 · 0 (round 2: 3.71 · 1682 · 17/20 · 0) | 2.48 · 1090 · 19/20 · 0 | 2.00 · 1756 · 20/20 · 0 | 3.92 · 2340 · 20/20 · 0 | 4.32 · 2093 · 19/20 · 0 |
| Medium B: sales in a shop (`shopfeature`) | Claude | 2.24 · 849 · 17/20 · 2 | 6.00 · 1785 · 19/20 · 0 | 2.90 · 2034 · 15/20 · 2 to 3 ³ | 2.06 · 1023 · 17/20 · 1 | 2.87 · 1240 · 18/20 · 0 | **2.97 · 982 · 20/20 · 0** |
| Medium C: people per participant (`harbor`) | Claude | 1.81 · 876 · 18/20 · 1 | 4.47 · 2485 · 18 to 19/20 · 0 | - | - | 2.84 · 865 · 19 to 20/20 · 0 | 2.57 · 939 · 18/20 · **1** ⁴ |
| Small A | Codex | 0.04 · 55 · 17/18 · 1 | 0.12 · 84 · 17/18 · 1 | 0.06 · 52 · 16/18 · 1 | 0.10 · 82 · 12/19 scripted (original on that day: 0.05 · 42 · 12/19) | unchanged | 0.29 · 168 · 18/22 · 1 (14/18 scripted) |
| Medium A | Codex | 0.03 · 43 · 9/20 · 5, gave up | 0.65 · 405 · 13/20 · 1 | 0.55 · 170 · 5/20 · 2 | 0.31 · 362 · 12/20 · 2 | 0.74 · 582 · 14/20 · 0 ⁵ | **2.02 · 681 · 16/20 · 0** |
| Medium B | Codex | 0.04 · 43 · not built | 0.51 · 264 · 12/20 · 5 | - | 0.38 · 361 · 12/20 · 5 | 1.11 · 782 · 16/20 · 1 ⁵ | **1.91 · 693 · 17/20 · 1** |
| Medium C | Codex | 0.02 · 11 · not built | 0.08 · 32 · not built | - | - | not built, 4 tries ⁵ | **1.58 · 625 · 12/20 · 3** |

¹ Main sized it MEDIUM in this run, so a plan and its review were paid; on paper the same text is sized SMALL in 4 of 4. ² Sized SMALL; the worker switched to plan and review by itself, because the repair deletes rows of a live database. ³ Not the final text of round 1 word for word. ⁴ In an interactive session. ⁵ Not delivered at that time.

One run per cell in round 4, one blind grade per run. Small B has no line for Codex: it was never run there. The checks of Small A changed between the rounds (18, then 22 items).

Honest reading: without Rosetta, Claude Code is cheaper than the shipped text on every task and equal on the small ones; on the medium tasks it had two major defects, one and none. The gain of the shared path is fewer missed places and defects on two of the three medium tasks, not a lower price than the plain tool.

## Why Codex built nothing, and what helped

- 4-r001: main does the work itself by the worker's file: three calls, 13 s, "I could not complete the change". 4-r002: the careful path: 32 s, nothing. 4-r003 and 4-r005: no Rosetta: 11 s and 43 s, nothing. So the cause is neither ownership nor history nor slices, which round 3 had suspected.
- Asked afterwards in the same sessions, two of two named their small reasoning budget. A sentence against exactly that was read and not followed (4-r004). The self-report may be right about the cause, but words do not move it.
- Sol as the worker, same text: built at the first try, four of four.
- What Sol gets wrong on `harbor` are product decisions: the number of a new participant counts only from the day of creation, an automatic entry of today wins over an earlier day, a repayment to somebody who is away is refused. The reviewer (also Sol) did not refute them.

## The review findings of the merged text

All repaired as clarifications (ledger 55 to 64). Exercised in a run: the waiting line, the question first, the switch, the report line about the review. Not exercised: a review that fails, a plan file that cannot be written, an approved plan, a new worker that gets the report of the first.

Interactive session (4-r011): the tool starts every subagent in the background. Main says that the work still runs and ends its turn; the worker writes the plan, starts `architect`, ends its turn with the waiting line; the tool brings the findings to the worker itself; the first edit is two minutes after them. One worker, one reviewer. Main never had to forward anything.

Hidden migration (4-r016, "let our admins enter cents"): main sized it SMALL, the worker read and returned unedited, main raised it to MEDIUM and asked the user with options. About 80 s, $0.30.

## Limits of this evidence

- One run and one grade per cell in round 4. The Codex runs of `harbor` and `shopfeature` used N3, of `medium` N4: the same text for them; the later changes are clarifications for cases that did not occur there (ledger 55 to 64). Everything on Claude and Codex `small` ran the shipped text (N6).
- After an open question nobody answered in 4-r016: what happens after the answer was not run.
- Not run: the light build (it builds and has the same path), Cursor, Copilot, OpenCode, Antigravity. In a tool where a subagent cannot start a subagent the worker reviews its own plan, and the report says so.
- `harbor` is no unseen task any more; no new one was made.

## What to try next

1. **Existing functions break unseen.** "No participant can be removed" came in 3 of the 6 Claude runs in which the worker planned on `harbor` (3-r013, 3-r025, 4-r011), with and without a reviewer. Smallest step: one sentence in step "Prove" of `implementer`: every existing action on the things whose data you changed, once each, removal included. Ready as `variants/round-4/N8-not-run.patch`; it needs two runs on `harbor` and one on another medium task.
2. **Small A on Claude once more** with the shipped text: is it sized SMALL?
3. **Sol at `medium` effort** as the worker: SMALL work on Codex takes twice the time of Terra.
4. A cheaper review: it is 30 to 56% of the price of a run.
5. A new unseen medium task before anybody tunes further.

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

