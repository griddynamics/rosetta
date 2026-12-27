# Findings: orchestration optimization

Read this first. It is written so that the next session can continue without any other context. Method and plan of each round: `METHOD.md`. All runs with numbers: `RUNS.md`. Changes one by one: `LEDGER.md`. Results of the earlier rounds, word for word: `FINDINGS-round-1.md` to `FINDINGS-round-7.md`. Run numbers: r05 (two digits) is round 1, r028 (three digits) round 2, 3-r028 round 3, and so on to 8-r001 round 8.

## Result after eight rounds (148 runs)

**Small work on Claude: done and stable. Medium work on Claude: NOT complete by our own rule** (`harbor`, one major). **Medium work on Codex: NOT complete**: with the fixed worker one of two medium tasks was built, with one major. The text in the repository is W2.

1. **The MODEL of a role is the user's decision, its effort may be tuned.** The worker is Sonnet on Claude (`low`) and GPT 6.1 Terra on Codex (`high`), in both builds. Rounds 4 to 7 had GPT 6.2 Sol as the worker on Codex, which nobody had asked for: those Codex numbers are NOT the shipped state.
2. **One set of instructions, one path, for every tool and build.** SMALL: one worker. MEDIUM: a short plan, the strong model in it before any code, one worker builds and proves. On Claude the worker writes the plan and `architect` refutes it; for OpenAI models `architect` writes and refutes it, because Terra builds nothing when it has to plan itself (0 of 7). LARGE, a wish for a plan or an approval, plan mode, an approved plan: the phases.
3. **State now, per task** (cost $ · wall s · quality · major defects):

   | Task | Claude, worker Sonnet `low` | Codex, worker GPT 6.1 Terra `high` |
   |---|---|---|
   | Small A (`small`) | 0.40 · 159 · 22/22 · 0 (median of 3, round 7) | not run with this text; last run with Terra in round 2: 0.10 · 82 · 12/19 scripted |
   | Small B (`smallfix`) | 0.61 · 206 · 20/20 · 0 (median of 3, round 7) | never run |
   | Medium A, three repositories (`medium`) | 4.05 · 2648 · 20/20 · 0 (6-r002) | 1.41 · 967 · 13/20 · 1 (8-r002) |
   | Medium B, shop (`shopfeature`) | 3.54 · 1337 · 19/20 · 0 (5-r006) | **NOT BUILT** (8-r003: 0.42 · 151, no file changed) |
   | Medium C (`harbor`) | 2.79 · 864 · 19/20 · **1** (7-r001) | not run in round 8; Terra did not build it in any of 8 earlier runs |

   Claude had no run in round 8: the sentences added there are for OpenAI models only.
4. **OPEN on Claude, `harbor` (7-r001): one major.** A number of people that somebody set by hand on a repeated expense goes on after the family's number became 0, so a family that moved out is still charged. Two rules of the request meet there; the plan decided for the wrong one, the review did not refute it.
5. **OPEN on Codex: Terra gives up on work that looks big, also with a finished plan.** See the next section.

## What round 8 showed (Codex, 3 runs, $3.59)

- **8-r002, three repositories: built in ONE turn of the worker**, 47 files, 967 s, $1.41, never sent on. `architect` $0.40, worker $0.95. 13/20, **one major**: an unrequested change of the update call loads all attribute values of a product type on each save, unused (the plan asked for a row lock there, the wrong condition is the worker's). Also not done: translation, CSV export, webhook, length limit (M13 to M16: no Codex run of any round did one of them, with Sol neither), two format checks red although the message says "local checks passed". Round 3 had 14/20, no major, for $0.74 in 582 s: by the acceptance fixed before the runs (no more majors than round 3) this task did not pass either.
- **8-r001, shop, text W1: left the path.** The worker counted 40 files in the plan and handed the work back as LARGE, by a line that is newer than the runs of round 3. Main then started two `engineer`s (Terra `medium`), a reviewer and a validator: 738 s, $1.76, 11/20, one major; the final message admits a clean-up that ran against the application database and may have deleted old rows. Repaired in W2: with a plan in its prompt the worker does not return for size.
- **8-r003, shop, text W2: not built.** Plan good, spawned right. The worker read the plan, two documents and a few files, changed nothing and reported "not done" after 16 s. Main did NOT follow the new sentence (send the SAME worker on, a new one only after two returns without an edit): it started a new worker at once. Likely cause: an older line of the same text ("ONLY when a worker stopped ... → ONE new worker"). That one ended the same way after 17 s, and so did the first one after a message that had crossed its return. Main stopped and told the user truthfully that nothing is implemented. The conflict of the two lines is ours; a reader on paper had named it, and our repair of the wording was too weak.
- **So the plan by the strong model is needed, but it is not enough.** In 3-r020, the run that built the shop, the worker also came back unedited once and in slices after that; main sent it on five times. The plans are alike (1724 and 1879 words); what differs is that main persisted, and chance. Whether persistence alone is enough with this text is NOT known: it was not followed.
- **A smaller portion helps, it seems:** in 8-r001 the worker with the whole shop gave up, two `engineer`s of the same model at a lower effort with one half each started at once and built. One run, no control.
- A try that fails is cheap: $0.02 to $0.05 and 10 to 30 s.

## Per task: no Rosetta, the original, and each round

"Original" = the text before round 1, already optimized before this work. Each cell: cost $ · wall s · quality · major defects (blockers included). "-" = not run. Compare only within one line, and only within one tool. Machines and days differ between the rounds.

| Task | Tool | No Rosetta | Original | Round 1 | Round 2 (one worker) | Round 3 (plan review) | Round 4 | Round 5 (T2) | Round 6 (U2, U3) | Round 7 (V1) | **Round 8 (W1, W2; worker Terra)** |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Small A: health checks (`small`) | Claude | 0.46 · 184 · 18/18 · 0 | 0.89 · 604 · 18/18 · 0 (round 2: 0.76 · 258 · 21/22 · 1) | 0.30 · 138 · 18/18 · 0 | 0.46 · 206 · 22/22 · 0 | unchanged | 1.18 · 366 · 22/22 · 0 ¹ | **0.46 · 183 · 22/22 · 0** | not run again | **3 runs, median: 0.40 · 159 · 22/22 · 0** | no run, not changed |
| Small B: wrong bug report (`smallfix`) | Claude | 0.60 · 164 · 19 to 20/20 · 0 | 1.07 · 302 · 20/20 · 0 | - | 0.59 · 181 · 20/20 · 0 | unchanged | 1.42 · 301 · 19/20 · 0 ² | **0.52 · 149 · 20/20 · 0** | 1.49 · 327 · 19/20 · 0 (U2); 0.62 · 156 · 17/20 · **1** (U3) ⁷ | **3 runs, median: 0.61 · 206 · 20/20 · 0** | no run, not changed |
| Medium A: a new field in three repositories (`medium`) | Claude | 1.85 · 2173 · 17/20 · 0 | 4.78 · 2711 · 17/20 · 0 (round 2: 3.71 · 1682 · 17/20 · 0) | 2.48 · 1090 · 19/20 · 0 | 2.00 · 1756 · 20/20 · 0 | 3.92 · 2340 · 20/20 · 0 | 4.32 · 2093 · 19/20 · 0 | 3.88 · 2165 · 18/20 · **1** ⁶ | **4.05 · 2648 · 20/20 · 0** | not run again | no run, not changed |
| Medium B: sales in a shop (`shopfeature`) | Claude | 2.24 · 849 · 17/20 · 2 | 6.00 · 1785 · 19/20 · 0 | 2.90 · 2034 · 15/20 · 2 to 3 ³ | 2.06 · 1023 · 17/20 · 1 | 2.87 · 1240 · 18/20 · 0 | **2.97 · 982 · 20/20 · 0** | 3.54 · 1337 · 19/20 · 0 | not run again | not run again | no run, not changed |
| Medium C: people per participant (`harbor`) | Claude | 1.81 · 876 · 18/20 · 1 | 4.47 · 2485 · 18 to 19/20 · 0 | - | - | 2.84 · 865 · 19 to 20/20 · 0 | 2.57 · 939 · 18/20 · **1** ⁴ | **2.90 · 896 · 20/20 · 0** | not run again | 2.79 · 864 · 19/20 · **1** ⁸ | no run, not changed |
| Small A | Codex | 0.04 · 55 · 17/18 · 1 | 0.12 · 84 · 17/18 · 1 | 0.06 · 52 · 16/18 · 1 | 0.10 · 82 · 12/19 scripted (original on that day: 0.05 · 42 · 12/19) | unchanged | 0.29 · 168 · 18/22 · 1 (14/18 scripted) ⁹ | 0.35 · 240 · 19/22 · 0 ⁹ | not run again | not run again | not run |
| Medium A | Codex | 0.03 · 43 · 9/20 · 5, gave up | 0.65 · 405 · 13/20 · 1 | 0.55 · 170 · 5/20 · 2 | 0.31 · 362 · 12/20 · 2 | 0.74 · 582 · 14/20 · 0 ⁵ | 2.02 · 681 · 16/20 · 0 ⁹ | 2.48 · 820 · 15/20 · 1 ⁹ | not run again | not run again | **1.41 · 967 · 13/20 · 1** |
| Medium B | Codex | 0.04 · 43 · not built | 0.51 · 264 · 12/20 · 5 | - | 0.38 · 361 · 12/20 · 5 | 1.11 · 782 · 16/20 · 1 ⁵ | 1.91 · 693 · 17/20 · 1 ⁹ | 1.83 · 658 · 18/20 · 1 ⁹ | not run again | not run again | 0.42 · 151 · **not built** (W2); 1.76 · 738 · 11/20 · 1 (W1) ¹⁰ |
| Medium C | Codex | 0.02 · 11 · not built | 0.08 · 32 · not built | - | - | not built, 4 tries ⁵ | 1.58 · 625 · 12/20 · 3 ⁹ | 1.54 · 618 · 13/20 · 2 ⁹ | not run again | not run again | not run |

¹ Main sized it MEDIUM in this run, so a plan and its review were paid; on paper the same text is sized SMALL in 4 of 4. ² Sized SMALL; the worker switched to plan and review by itself, because the repair deletes rows of a live database. ³ Not the final text of round 1 word for word. ⁴ In an interactive session. ⁵ Not delivered at that time.

⁶ A stale generated file, see ledger 72 and 73. ⁷ U2 was sized MEDIUM; in U3 the worker broke a rule of `docs/CONTEXT.md` that it had not read (ledger 75 to 77). ⁸ See "Result" 4. ⁹ **Not shipped:** the worker was GPT 6.2 Sol, a model the user had not chosen. ¹⁰ W1: the worker handed the work back as LARGE and main left the path; other agents built it.

One run per cell in rounds 4 to 6 and 8 and for `harbor` in round 7, one blind grade per run. Small B has no line for Codex: it was never run there. The checks of Small A changed between the rounds (18, then 22 items).

Honest reading, Claude: without Rosetta, Claude Code is cheaper on the medium tasks, and equal on the small ones. Major defects on `shopfeature`, `harbor` and `medium`: the plain tool 2, 1 and 0, the text now 0, 1 and 0 (last run of each), and none in the six small runs. With one run per cell a difference of one defect or one point is no proof in either direction. The three medium tasks together cost $10.32 on Claude, in round 4 $9.86 (+5%); single tasks moved between -10% and +19%, which single runs cannot tell from chance. Expected before the runs was at most +10% per task: `harbor` (+13%) and `shopfeature` (+19%, and 1337 s instead of 982) are above it.

Honest reading, Codex: with the worker that ships, one medium task is built and one is not; the plain tool completes none of the three. The runs with Sol show what the path can do with a stronger worker, not what users get.

## Limits of this evidence

- Codex: one run per text and task, and Terra varies: the same kind of prompt built the shop in round 3 and not now. 8-r002 ran W1; W2 differs only in the line about LARGE, which that worker did not use.
- Not run on Codex with this text: SMALL work (its text did not change, its worker went from Sol back to Terra), small work that grows, `harbor`, `xhigh` effort. Not run at all: the light build, where `architect` on OpenAI models is itself Terra; other tools with OpenAI models.
- Claude: three runs for each small task, one for everything else. Three runs without a defect do not exclude a rare one.
- All tasks are training tasks by now; no unseen task was used in rounds 5 to 8.
- The graders saw the scripted results and short descriptions of the manual items, not the rubric (rounds 4 to 8 alike).

## What to try next

1. **Codex, one step at a time** (`variants/round-8/W3-not-run.patch`): the worker gets step 1 of the plan and reads only its files, main sends it on step by step. W2 still says "all of them", so the work looks as big as before. The same patch names the exception in the older line, so that main sends the same worker on, and takes a new one after four returns without an edit, not two: a failed try costs $0.02 to $0.05. First `shopfeature`, then `harbor`.
2. Codex, Terra at `xhigh` (allowed: the effort may be tuned). In round 4 Terra named its small reasoning budget as the reason. It also makes small work dearer, so measure `small` too.
3. **Where two rules meet** (Claude): 7-r001, 5-r001 (Codex) and 3-r012 failed on the same task where a number set by hand, a date and "away" meet. Idea, not tested: the plan names the rules that can apply to the same thing at the same time, and which one wins, by the words of the request.
4. Repeats of the medium tasks on both tools: one run each says little.
5. A cheaper review on Claude: 36 to 48% of the price of a reviewed run.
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

