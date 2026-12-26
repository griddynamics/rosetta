# Findings: orchestration optimization

Read this first. It is written so that the next session can continue without any other context. Method and plan of each round: `METHOD.md`. All runs with numbers: `RUNS.md`. Changes one by one: `LEDGER.md`. Results of the earlier rounds, word for word: `FINDINGS-round-1.md`, `FINDINGS-round-2.md`. Run numbers: r05 (two digits) is round 1, r028 (three digits) round 2, 3-r028 round 3. Evidence refs: `<run> <thread>:<position>`.

## Result after three rounds (108 runs)

1. **SMALL work: solved and shipped in round 2.** One worker, about half the cost and time, equal quality (Claude).
2. **MEDIUM work on Claude: solved. Review the plan, then one worker builds.** One worker (Sonnet, `low` effort) reads, writes a short plan, lets the strong model refute it once, builds, proves. Against the careful text that ships today: no major defect in any of five runs on three tasks, quality better on two tasks and one item lower on the third (18 against 19, one run), and
   - unseen task: 0.63 times the cost, 0.35 times the wall time;
   - known shop task: 0.48 and 0.69 times (one run, first wording of the plan questions);
   - three repositories: about the same cost ($3.65 on a quiet machine against $3.71), not faster (1844 s against 1682 s), better quality (it does the sibling places that the careful text forgets).
   Ready to merge: `options/medium-plan-review/`.
3. **Without the reviewer it is cheaper and not safe.** $1.3 to $2.0, but a major defect or worse in all three runs on the unseen task. By the user's rule ("Major defects or lower quality means the optimization did not complete") it is out.
4. **MEDIUM work on Codex: not solved, and the delivered text keeps the careful path there.** The best Codex form (the strong model writes the plan, the worker starts with code) was better than the careful text on both known tasks and built nothing usable on the unseen one (0 of 4 tries, two of them in this form).
5. **10x was not reached.** Largest factor with full quality: 2.9 times faster on the unseen task, 2.1 times cheaper on the known one.

## The table

Quality = passed of 20, blind graded; majors = blocker + major. Medians, single values in brackets; 3-r018 (control) and 3-r005 (left the path) are only in `RUNS.md`. Costs only within one tool. B = the careful text (shipped 3.1.47 in round 3, 3.1.46 in round 2; the same phases for MEDIUM).

| Task | Tool | Option | Runs | Cost $ | Wall s | Quality | Majors |
|---|---|---|---|---|---|---|---|
| **harbor** (unseen; people per participant in an expense splitter, one repository) | Claude | careful (B) | 2 | 4.47 (4.95, 4.00) | 2485 (3147, 1823) | 18, 19 | 0, 0 |
| | | **plan review, then one worker** (P12, R22) | 2 | 2.84 (2.94, 2.74) | 865 (980, 749) | 19, 20 | 0, 0 |
| | | plan, no reviewer, `low` (Q12) | 1 | 1.54 | 674 | 19 | 1 |
| | | plan, no reviewer, `medium` effort (D21) | 1 | 1.82 | 695 | 19 | 1 + 1 blocker |
| | | the same with the map, `low` (M12) | 1 | 1.70 | 596 | 18 | 1 |
| | Codex | four tries, two of them with the plan by the architect | 4 | 0.09 to 0.44 | 24 to 221 | not built | - |
| **shopfeature** (known; sales, one repository) | Claude | careful (B, round 2) | 2 | 6.00 | 1785 | 19, 19 | 0, 0 |
| | | **plan review** (P1, specific questions) | 1 | 2.87 | 1240 ¹ | 18 ² | 0 |
| | | plan, no reviewer, specific questions (Q) | 1 | 1.34 | 818 ¹ | 19 | 0 |
| | | plan, no reviewer, categories, `low` (Q9, Q12) | 2 | 1.84 (1.69, 2.00) | 1114 (1282, 945) | 19, 19 | 1, 1 |
| | | plan, no reviewer, categories, `medium` (E15) | 1 | 1.81 | 1237 | 19 | 0 |
| | | one worker, no plan (round 2) | 3 | 2.06 | 1023 | 17 (17, 17, 19) ² | 1 each |
| | Codex | careful (B, round 2) | 1 | 0.51 | 264 | 12 | 5 |
| | | plan by architect, worker codes (D17) | 1 | 1.11 | 782 | 16 | 1 |
| **medium** (known; a new field, three repositories) | Claude | careful (B, round 2) | 2 | 3.71 | 1682 | 17, 17 | 0, 0 |
| | | **plan review** (P2, R22) | 2 | 3.92 (4.19, 3.65) | 2340 (2835 ¹, 1844) | 20, 20 | 0, 0 |
| | | one worker, no plan (round 2) | 1 | 2.00 | 1756 | 20 | 0 |
| | Codex | careful (B, round 1) | 1 | 0.65 | 405 | 13 | 1 |
| | | plan by architect (R22) | 1 | 0.74 | 582 | 14 | 0 |

¹ The machine was loaded by the builder of the new task; upper bounds. ² One verdict corrected by hand from the stored screenshot, see "Checks that were wrong".

**Acceptance (fixed before the runs: majors not above B, items not more than 1 below, cost at most 0.8 x B, time not above B):** passed on `harbor` and on `shopfeature`. On `medium` quality passes and is better, cost and time do not (1.0 x and 1.1 x in the run on the quiet machine): the review costs the same $1.5 there as in the careful text, and nothing else gets cheaper. Exact R22 has one run per Claude task (`harbor`, `medium`); P12 differs from it in the test rule, the switch of small work, and words for Codex.

## From the original to round 3, one line per task

"Original" = the text before round 1, which was already optimized before this work (for MEDIUM the same phases still ship). Each cell: cost $ · wall s · quality · major defects (blockers included). "-" = not run. Compare only within one line: tasks, item counts and machines differ between the rounds.

| Task | Tool | Original | Round 1 (final text) | Round 2 (one worker) | Round 3 (plan review) |
|---|---|---|---|---|---|
| Small A: health checks (`small`) | Claude | 0.89 · 604 · 18/18 · 0 (round 2: 0.76 · 258 · 21/22 · 1) | 0.30 · 138 · 18/18 · 0 | 0.46 · 206 · 22/22 · 0, **shipped** | unchanged |
| Small B: wrong bug report (`smallfix`) | Claude | 1.07 · 302 · 20/20 · 0 | - | 0.59 · 181 · 20/20 · 0, **shipped** | unchanged |
| Medium A: a new field in three repositories (`medium`) | Claude | 4.78 · 2711 · 17/20 · 0 (round 2: 3.71 · 1682 · 17/20 · 0) | 2.48 · 1090 · 19/20 · 0 | 2.00 · 1756 · 20/20 · 0 | 3.92 · 2340 · 20/20 · 0 |
| Medium B: sales in a shop (`shopfeature`) | Claude | 6.00 · 1785 · 19/20 · 0 | 2.90 · 2034 · 15/20 · 2 to 3 ³ | 2.06 · 1023 · 17/20 · 1 | 2.87 · 1240 · 18/20 · 0 |
| Medium C: people per participant (`harbor`) | Claude | 4.47 · 2485 · 18 to 19/20 · 0 | - | - | **2.84 · 865 · 19 to 20/20 · 0** |
| Small A | Codex | 0.12 · 84 · 17/18 · 1 | 0.06 · 52 · 16/18 · 1 | 0.10 · 82 · 12/19 scripted (original on that day: 0.05 · 42 · 12/19), **shipped** | unchanged |
| Medium A | Codex | 0.65 · 405 · 13/20 · 1 | 0.55 · 170 · 5/20 · 2 | 0.31 · 362 · 12/20 · 2 | 0.74 · 582 · 14/20 · 0 ⁴ |
| Medium B | Codex | 0.51 · 264 · 12/20 · 5 | - | 0.38 · 361 · 12/20 · 5 | 1.11 · 782 · 16/20 · 1 ⁴ |
| Medium C | Codex | - | - | - | not built, 4 tries ⁴ |

³ Not the final text of round 1 word for word: its core idea (small-model drafters plus a finisher) in the wording of round 2 (F, H). ⁴ Not delivered: Codex keeps the original path for MEDIUM.

## Does the review of the plan catch what the careful text catches?

Yes, on every task, and before any code exists. It costs $1.2 to $1.6 and 100 to 170 s.

- `shopfeature`: the two defects that one worker shipped in round 2 (mail sent while a new lock is held; a review writes an old count back). In 3-r001 the plan already solved both, because the questions named them; the review found 11 more, among them: a new unlimited sale is dead at once, a photo upload under the same lock, a fractional quantity that can never be ordered.
- `medium`: the save button would have stayed disabled; the page that the plan wanted to change does not exist; the test suite would have broken on the second schema; category translation would have crashed (3-r003, 20/20 without a defect).
- `harbor`: both defects that the versions without a reviewer shipped are absent in both reviewed runs (participants cannot be removed any more: M12, D21; somebody who is away is still charged by a repeated expense: Q12, D21).

## What decides the quality (facts of round 3)

1. **The worker often SEES the defect and accepts it.** Plans named the queue behind the slow mail and kept it ("accepted for a small shop", "kept, because moving it changes what a mail failure does"), also r037 and r040 of round 2. One sentence, "a harm that your change causes or makes worse is SOLVED in the plan, never accepted ...", solved it in 4 of 4 plans on paper against 3 of 6 without it.
2. **Categories are a safety net, not a searchlight.** A complete set of categories (user) finds the class but at `low` effort not always the place: the second writer of a record was missed in 2 of 2 real runs, caught by the specific question in 2 of 2, by the category at `medium` effort in 1 of 1, and by every plan on paper (10 of 10). "Name the affected ones first" was obeyed; on these broad changes nearly all were affected, so it saved nothing and was not misused.
3. **The map (DDD, Event Storming) added nothing that shows.** One run, 18/20 with a major defect. Skipped after that by the early-exit rule; the idea is not refuted, see "What to try next".
4. **A pointer to another file was not followed.** With the categories only in `tech-specs`, the worker did not load the skill, although the step said MUST and the line "replaces other process skills" named the exception (3-r009). It also wrote the plan in the same command as the code. Cure: the list inline, the plan in a call of its own, a line per category in the report: followed in all runs since. `tech-specs` holds the same section, `<design_concerns>`, for everybody who writes specs; the strong model on Codex did load it. Not run: a step whose first call is only the skill (`S12`, built).
5. **A test for every rule.** All first runs on the unseen task had tests that noticed only 3 to 5 of 9 small breaks, the careful text too. With "a test for EVERY rule of the plan, on the exact limit of the rule" both runs passed that item (3-r023, 3-r025); the second careful run did not.
6. **Why plan review was once dearer than the careful text ($4.19, 3-r003):** an accident. Two commands of over 6 minutes on the loaded machine outlived the 5-minute cache of a SUBAGENT; the next calls wrote 172K and 209K tokens again, $0.95. Main has a cache of one hour, so the careful text, where main builds, is not exposed. In the repeat (3-r022, $3.65) it did not happen.

## Codex

- **A worker that must plan does not build: 0 of 7** (3-r004, r006, r007, r008, r016, r019; r011 on the unseen task). It reads, sends its findings to main and ends the turn. The control, the text of round 2 without a plan step, built on the same day (3-r018).
- **The strong model plans, the worker codes (D17):** built `shopfeature` (16/20, one major; careful text 12/20, five) and the three repositories (14/20, none; 13/20, one). The plan of GPT 6.2 Sol solved both known defects.
- **On the unseen task it failed 4 of 4.** Causes found one after the other: main counted the layers of one feature as areas and called it LARGE (repaired, "Area = ...", works: 3-r027, 3-r028) · main spawned with its whole history, and the child took over main's rule "never build" (repaired in 3-r028) · still, the worker builds one slice per turn, and main gives up after two to four rounds although the text says to go on while each round builds something. This last cause is open.
- **Not determined:** whether the careful text would build the unseen task on Codex. It was never run there.
- So the delivered text sends MEDIUM on Codex to the phases that ship today. The complete Codex route is in `variants/round-3/R28.patch`.

## Checks that were wrong

- `PRICE-CHANGED` of the shop scorer knows too few words for "a reason". Two verdicts were false: 3-r001 and r037 of round 2; both screenshots show the reason. Corrected by hand here (r037: 17 instead of 16 of 20). The scorer itself is unchanged.
- `harbor` has little headroom at the top (a lone Sonnet reached 18 of 19). The graded defects separate the options, the count of items hardly does.

## Limits of this evidence

- One or two runs per cell, one grade per run. Two runs side by side in the final series, also for B.
- The delivered text (R30) was not run as a whole. Against R22, which was: "Area" is defined, MEDIUM on Codex goes to the careful path, small work on Codex that grows goes back to main, parts only for Codex are gone; and eight repairs of safety after a fresh reader walked through the text on paper (live data, a high risk that the request does not name with a user present, guardrail skills of the reviewer, a limit of the user goes before "solve the harm", the shipped rule for a second worker is back). The sizing was checked on paper: 10 requests, two fresh readers, all as wanted; really large work stays LARGE.
- "Small work that turns out bigger switches to the plan step" (wish of the user) was never exercised.
- After the first results on `harbor` the test rule was added, so for that item the task is no longer unseen. The optimizer also learned the domain of the task by reading a failed Codex run before the freeze of R22, not before the freeze of P12, Q12 and M12.
- Graders worked in one shared temp folder; one of them overwrote the scratch copy of another. No accepted grade is known to depend on it.
- No run had a user. Main was Sonnet `medium`. Other tools and models, the light build (it builds, checked) and tools without nested subagents: no run.

## What to try next

1. **Codex, medium work:** make slices the plan: the architect cuts it into ordered slices, main sends the same worker slice after slice until the list is empty. It works with what Terra does anyway. First run the careful text on `harbor` as the baseline.
2. The map in the REVIEWER's file instead of the worker's: the strong model has the depth for it, and it is paid once.
3. A cheaper review: $1.5 is now half of the price. It reads 150K to 200K tokens; the plan names the files, `medium` effort was not tried.
4. Three repositories: skip the review when the plan has no decision of high impact, high risk or low confidence. One worker without a plan had 20/20 for $2.00 there. Danger: an honest exit.
5. `S12`: does a first call that only loads the skill bring one home for the categories?
6. LARGE work: the same review, once, per owner of a coupled rule.

## How to merge

- Copy `options/medium-plan-review/` over `instructions/r3/core/` (10 files, laid out alike; two are the light versions of the agents, with their own model lines). Or apply `variants/round-3/R30.patch` to the commit this round started from; it lacks the two light files.
- `orchestration/README.md` still describes the old split ("MEDIUM and LARGE keep the phases and the reviews"; "a worker who finds that the work is not small returns"). `tech-specs/README.md`: the new section, the line limits per size are gone (user).
- What MEDIUM work on Claude no longer has, for the user to know: approval of design, plan and result; `hitl`; `load-project-context`; the state file for resuming; the review of the finished code. Main asks before the start when high impact, high risk or a key question is worth it.
- Plan mode, a wish for a plan or an approval, and `hitl` still take the careful path.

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

