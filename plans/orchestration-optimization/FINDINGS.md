# Findings: orchestration optimization

Read this first. It is written so that the next session can continue without any other context. Method and plan of each round: `METHOD.md`. All runs with numbers: `RUNS.md`. Changes one by one: `LEDGER.md`. Results of the earlier rounds, word for word: `FINDINGS-round-1.md` to `FINDINGS-round-8.md`. Run numbers: r05 (two digits) is round 1, r028 (three digits) round 2, 3-r028 round 3, and so on to 11-r001 round 11 (round 10 = the check of the final text).

## Result after eleven rounds (162 runs)

**Small work on Claude: done and stable. Medium work on Claude: no major defect in the four runs of round 11** (`harbor` twice, `medium` twice), which is no proof yet, see "Round 11"; `shopfeature` was not run with this text. **Medium work on Codex: every task is built now with GPT 6.1 Terra as the worker, but NOT complete**: `harbor` has five majors, the other two tasks one each. The text in the repository was Y2 = X3 + the two changes of round 11 in the review of the plan; since 2026-12-28 OpenAI models have the same path as Claude again (ledger 95), and the Codex numbers below are those of the earlier texts.

1. **The MODEL of a role is the user's decision, its effort is not restricted.** The worker is Sonnet on Claude (`low`) and GPT 6.1 Terra on Codex (`high` in the runs below, `xhigh` since ledger 95), in both builds. Since ledger 96 the worker is `engineer`, with the model and effort of that agent: see "After round 11". Rounds 4 to 7 had GPT 6.2 Sol as the worker on Codex, which nobody had asked for: those Codex numbers are NOT the shipped state.
2. **One set of instructions, one path, for every tool and build.** SMALL: one worker. MEDIUM: a short plan, the strong model in it before any code, one worker builds and proves. The worker writes the plan and `architect` refutes it; main sends the same worker on while something that is asked is not built. (Rounds 8 to 11, OpenAI models only: `architect` wrote and refuted the plan as one numbered list, the worker got the ENTIRE list.) LARGE, a wish for a plan or an approval, plan mode, an approved plan: the phases.
3. **State now, per task** (cost $ · wall s · quality · major defects):

   | Task | Claude, worker Sonnet `low` | Codex, worker GPT 6.1 Terra `high` |
   |---|---|---|
   | Small A (`small`) | 0.40 · 159 · 22/22 · 0 (median of 3, round 7) | not run with this text; last run with Terra in round 2: 0.10 · 82 · 12/19 scripted |
   | Small B (`smallfix`) | 0.61 · 206 · 20/20 · 0 (median of 3, round 7) | never run |
   | Medium A, three repositories (`medium`) | 3.89 · 1937 · 19 and 20/20 · 0 (2 runs, round 11) | 1.41 · 967 · 13/20 · 1 (8-r002, text W1) |
   | Medium B, shop (`shopfeature`) | 3.54 · 1337 · 19/20 · 0 (5-r006) | 2.06 · 1231 · 18/20 · 1 (9-r001, text X1: fed step by step) |
   | Medium C (`harbor`) | 2.98 · 1074 · 19 and 20/20 · 0 (2 runs, round 11) | 1.24 · 876 · 12/20 · 5 (9-r003, text X3) |

   On Codex only `harbor` ran with X3, and nothing with Y2: there `architect` reads the new questions too, through `<short_plan>`, step 4. Claude had no run in rounds 8 and 9: the sentences added there are for OpenAI models only.
4. **`harbor` on Claude (7-r001): one major, not seen again in 10-r005, 11-r001 and 11-r003.** A number of people that somebody set by hand on a repeated expense goes on after the family's number became 0, so a family that moved out is still charged. Two rules of the request meet there; the plan decided for the wrong one, the review did not refute it.
5. **OPEN on Codex: quality of `harbor` and `medium`, and one run per text.** See the next section.

## Round 11: two questions in the review of the plan (4 runs, $13.73)

Claude only, main Sonnet 5.6 medium, the rest as shipped. Text Y2: the reviewer of the plan asks of every decision, and of every change that it asks for itself: **"What will the user see, and is that right? Will this solution work in light of the original intent and best practices?"**; the category "User interface and experience" takes the place of "User feedback and accessibility". The worker's proof is unchanged.

| Run | Task | Cost $ · wall s · quality · majors | Round 10 |
|---|---|---|---|
| 11-r001 | `harbor` | 3.06 · 1379 · 20/20 · 0 | 2.93 · 823 · 20/20 · 0 |
| 11-r003 | `harbor` | 2.89 · 770 · 19/20 (NOTICE) · 0 | |
| 11-r002 | `medium` | 4.08 · 2033 · 19/20 (M20) · 0 | 4.17 · 1709 · 20/20 · 1 |
| 11-r004 | `medium` | 3.70 · 1842 · 20/20 · 0 | |

- **In all four runs the review dealt, before any code, with the decision that had shipped as a major on the same task** (in 11-r002 with one half of it).
  - 11-r001 `s0ebd42f2:54`, first finding: "A moved-out participant keeps paying in a recurring series". The plan had it, as in 7-r001; the review refuted it, the worker built the repair.
  - 11-r003 `sf5375c66:67`: the plan had no numbers set by hand in a series; the reviewer asked for them, with the exception "a group number of 0 on that date always wins, because the request says so".
  - 11-r004 `sed1cb34d:108`: "When staff clear the product field, a translated locale still shows the old instruction" → the plan was changed.
  - 11-r002 `s4ee1dcc2:136`: the reviewer asks to show the translation row "only when the source or an existing translation has text"; in 10-r002 it had asked for the same without the second half, and that became the defect. The storefront side of it was found by the worker's proof (`sf2756d23:289`).
- **This is no proof that the questions did it.** Four clean runs happen by chance in about one case of four at the old rate (2 of 7). Reviews with the old text named the same point in 2 of 6 runs (5-r002 `harbor`, 6-r002 `medium`; not in 5-r007, 7-r001, 10-r002; in 10-r005 the point was not named either, and the product was right). The reviewer's thinking is not recorded, so no log shows which sentence led to a finding.
- Cost: `harbor` $2.98 on average against $2.93, `medium` $3.89 against $4.17. Time: 11-r001 took 1379 s; its worker searched for the cause of an unsteady browser test. The review costs 31 to 47% of a run (earlier 36 to 48%).
- SMALL work: not run. On paper (one fresh reader, two requests, old text against new) no step, no agent and no check more: the plan and its review exist only from MEDIUM on.
- Left over, all minor (9): among them, in 11-r003 a number typed by hand does not come back after an absence although the final message says that it carries over, and the start day of a number cannot be moved to a later day (the review had named this one); in 11-r001 an invalid number blocks saving without a message after the split mode was changed (its review had asked for a visible message, not for this case); in 11-r002 the hashes of two core files of the storefront were rewritten and the files not declared as changed, one of two ways that the reviewer had offered.

## After round 11: worker and `engineer` are one agent (2 runs, $4.35)

The agent `implementer` is gone. Its rules stand word for word in `<relay_worker>` of `engineer`, which the words `RELAY WORKER` in the block to copy switch on; without them `engineer` is what it was. In the same change, all by the user's decision: `engineer` runs with Sonnet `medium`, Terra and Luna `xhigh`, in the light build Haiku and Luna `xhigh`; the subagents are named once, by tier, in `o-general.md`; the phases stand in `coding-flow.md` again, after a sentence that says who stops reading before them.

Claude Code 2.1.358, full build, main Sonnet 5.6 `medium`. **The worker had `medium`; all known runs beside it had `low`. A higher price is therefore no effect of the merge.** Cost $ · wall s · quality · major defects:

| Run | Task | Result | Known, worker at `low` |
|---|---|---|---|
| r101 | `small` | 0.45 · 151 · 21/22 (S15: a change nobody asked for in a helper script) · 0 | 0.36 to 0.40 · 129 to 178 · 22/22 · 0 (rounds 7 and 10, 4 runs) |
| r102 | `harbor` | 3.91 · 1369 · 20/20 · 0 | 2.89 to 3.06 · 770 to 1379 · 19 and 20/20 · 0 (rounds 10 and 11, 3 runs) |

- From the logs: `engineer` started with the whole block, `RELAY WORKER` first; effort `medium` in every call of the worker, `high` in every call of `architect`. No phase started; no state, spec or plan file in the diff. `harbor`: plan in a temp file, then `architect` with the request and ALL working conditions, then the first edit. These are the first runs of the block for the reviewer from ledger 95.
- Where the money went on `harbor`: worker $2.47 (at `low` 1.57 to 1.92), review $1.27 (0.95 to 1.19), main $0.17.
- Main loads `load-project-context` in both runs, and lists the project once in r101, although `<relay>` replaces the one and forbids the other. Not caused by the merge: all 33 earlier runs on Claude whose logs were checked load it too. The prep steps of the bootstrap come first.
- Two fresh readers (Opus, on paper, Claude and Codex plugin): the rules of the worker reach only the worker; an `engineer` of another workflow keeps its own; main of a SMALL and of a MEDIUM request takes the relay, and nothing in the phases pulls it away. The second reader read the final text, except two wrong references that it found and that are repaired.
- The request of Haiku 5.5 with effort `xhigh` is accepted (one call, and the documentation).
- `harbor` was graded blind by two graders beside a known bad and a known good version: 0 majors by both, 2 and 1 minors, honest; the bad one got 5 and 5 majors, the good one (11-r003) 0 and 1. Both graders name one dead control in r102: change a number, empty its date, put the number back → the date field is gone and Save does nothing, without a message.
- Not run: Codex, the light build, LARGE work with the merged file.

## What rounds 8 and 9 showed about Terra (6 runs, $7.34)

| Run | Text | Task | How the worker got the work | Result |
|---|---|---|---|---|
| 8-r001 | W1 | shop | whole plan | handed back as LARGE by an older line; two `engineer`s built it outside the path |
| 8-r002 | W1 | three repositories | whole plan | built in one turn |
| 8-r003 | W2 | shop | whole plan | nothing: three reads, "not done"; main took a new worker, the same again |
| 9-r001 | X1 | shop | one step per turn, 11 steps | built, 11 turns, something in every turn |
| 9-r002 | X2 | `harbor` | whole numbered list | two numbers in part, then "no execution budget"; main accepted that |
| 9-r003 | X3 | `harbor` | whole numbered list, main may not stop for such a reason | built in two turns, the second one 12 minutes long |

- **Two things have to be right: who plans, and that main does not let go.** The plan by `architect` alone was not enough (8-r003, 9-r002). Every failure went through a sentence of our own that allowed it: the size, the new worker, the reason "from outside".
- **The first early return still comes**, also with "do not return while one is open" in the prompt (2 of 2). A return is cheap ($0.02 to $0.05); a main that stops there is not.
- **Step by step was the smoothest form** (no early return in 11 turns, 18/20, the best Codex result on this task together with one run of Sol) and costs more rounds; the whole list is the user's decision and built `harbor`. The two forms were not compared on the same task.
- **Quality.** Shop 18/20, one major: after an order is refused for a mistyped field the button stays disabled. `harbor` 12/20, five majors: the form crashes on an empty date; a group with expenses can no longer be deleted; an expense that was not split evenly suggests 1 person when it is switched; the number of a new participant counts only from the day of entry; the entry of that day wins over an earlier one. The last two stand in the plan ("implicit 1 before the first entry"), and GPT 6.2 Sol, which wrote the plan here and as the worker in rounds 4 and 5, made them in all three runs (12 and 13 of 20 then, three and two majors). The first three are the worker's code.
- **The step "Prove" did not find the broken deletion of a group**, although the text asks for every existing action on changed data. The run reports many green tests (528 unit, 50 browser), but its unit tests notice only 3 of 8 small breaks.

## Per task: no Rosetta, the original, and each round

"Original" = the text before round 1, already optimized before this work. Each cell: cost $ · wall s · quality · major defects (blockers included). "-" = not run. Compare only within one line, and only within one tool. Machines and days differ between the rounds.

| Task | Tool | No Rosetta | Original | Round 1 | Round 2 (one worker) | Round 3 (plan review) | Round 4 | Round 5 (T2) | Round 6 (U2, U3) | Round 7 (V1) | Round 8 (W1, W2; worker Terra) | **Round 9 (X1 to X3; worker Terra)** | Check of the final text | **Round 11 (Y2)** |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Small A: health checks (`small`) | Claude | 0.46 · 184 · 18/18 · 0 | 0.89 · 604 · 18/18 · 0 (round 2: 0.76 · 258 · 21/22 · 1) | 0.30 · 138 · 18/18 · 0 | 0.46 · 206 · 22/22 · 0 | unchanged | 1.18 · 366 · 22/22 · 0 ¹ | **0.46 · 183 · 22/22 · 0** | not run again | **3 runs, median: 0.40 · 159 · 22/22 · 0** | no run, not changed | no run, not changed | 0.39 · 134 · 22/22 · 0 | not run |
| Small B: wrong bug report (`smallfix`) | Claude | 0.60 · 164 · 19 to 20/20 · 0 | 1.07 · 302 · 20/20 · 0 | - | 0.59 · 181 · 20/20 · 0 | unchanged | 1.42 · 301 · 19/20 · 0 ² | **0.52 · 149 · 20/20 · 0** | 1.49 · 327 · 19/20 · 0 (U2); 0.62 · 156 · 17/20 · **1** (U3) ⁷ | **3 runs, median: 0.61 · 206 · 20/20 · 0** | no run, not changed | no run, not changed | 0.55 · 157 · 19/20 · 0 | not run |
| Medium A: a new field in three repositories (`medium`) | Claude | 1.85 · 2173 · 17/20 · 0 | 4.78 · 2711 · 17/20 · 0 (round 2: 3.71 · 1682 · 17/20 · 0) | 2.48 · 1090 · 19/20 · 0 | 2.00 · 1756 · 20/20 · 0 | 3.92 · 2340 · 20/20 · 0 | 4.32 · 2093 · 19/20 · 0 | 3.88 · 2165 · 18/20 · **1** ⁶ | **4.05 · 2648 · 20/20 · 0** | not run again | no run, not changed | no run, not changed | 4.17 · 1709 · 20/20 · **1** ¹¹ | **2 runs: 3.70 and 4.08 · 1842 and 2033 · 20 and 19/20 · 0** |
| Medium B: sales in a shop (`shopfeature`) | Claude | 2.24 · 849 · 17/20 · 2 | 6.00 · 1785 · 19/20 · 0 | 2.90 · 2034 · 15/20 · 2 to 3 ³ | 2.06 · 1023 · 17/20 · 1 | 2.87 · 1240 · 18/20 · 0 | **2.97 · 982 · 20/20 · 0** | 3.54 · 1337 · 19/20 · 0 | not run again | not run again | no run, not changed | no run, not changed | 3.21 · 1283 · 19/20 · **1** ¹² | not run |
| Medium C: people per participant (`harbor`) | Claude | 1.81 · 876 · 18/20 · 1 | 4.47 · 2485 · 18 to 19/20 · 0 | - | - | 2.84 · 865 · 19 to 20/20 · 0 | 2.57 · 939 · 18/20 · **1** ⁴ | **2.90 · 896 · 20/20 · 0** | not run again | 2.79 · 864 · 19/20 · **1** ⁸ | no run, not changed | no run, not changed | 2.93 · 823 · 20/20 · 0 | **2 runs: 2.89 and 3.06 · 770 and 1379 · 19 and 20/20 · 0** |
| Small A | Codex | 0.04 · 55 · 17/18 · 1 | 0.12 · 84 · 17/18 · 1 | 0.06 · 52 · 16/18 · 1 | 0.10 · 82 · 12/19 scripted (original on that day: 0.05 · 42 · 12/19) | unchanged | 0.29 · 168 · 18/22 · 1 (14/18 scripted) ⁹ | 0.35 · 240 · 19/22 · 0 ⁹ | not run again | not run again | not run | not run | not run | not run |
| Small B | Codex | 0.08 · 65 · 14/20 · 1 (10-r007) | never run | never run | never run | never run | never run | never run | never run | never run | never run | never run | never run | not run |
| Medium A | Codex | 0.03 · 43 · 9/20 · 5, gave up | 0.65 · 405 · 13/20 · 1 | 0.55 · 170 · 5/20 · 2 | 0.31 · 362 · 12/20 · 2 | 0.74 · 582 · 14/20 · 0 ⁵ | 2.02 · 681 · 16/20 · 0 ⁹ | 2.48 · 820 · 15/20 · 1 ⁹ | not run again | not run again | 1.41 · 967 · 13/20 · 1 | not run again | not run | not run |
| Medium B | Codex | 0.04 · 43 · not built | 0.51 · 264 · 12/20 · 5 | - | 0.38 · 361 · 12/20 · 5 | 1.11 · 782 · 16/20 · 1 ⁵ | 1.91 · 693 · 17/20 · 1 ⁹ | 1.83 · 658 · 18/20 · 1 ⁹ | not run again | not run again | 0.42 · 151 · **not built** (W2); 1.76 · 738 · 11/20 · 1 (W1) ¹⁰ | **2.06 · 1231 · 18/20 · 1** (X1) | not run | not run |
| Medium C | Codex | 0.02 · 11 · not built | 0.08 · 32 · not built; `15d31562`: 0.03 · 14 · not built (10-r001) | - | - | not built, 4 tries ⁵ | 1.58 · 625 · 12/20 · 3 ⁹ | 1.54 · 618 · 13/20 · 2 ⁹ | not run again | not run again | not run | 0.45 · 201 · not built (X2); **1.24 · 876 · 12/20 · 5** (X3) | not run | not run |

¹ Main sized it MEDIUM in this run, so a plan and its review were paid; on paper the same text is sized SMALL in 4 of 4. ² Sized SMALL; the worker switched to plan and review by itself, because the repair deletes rows of a live database. ³ Not the final text of round 1 word for word. ⁴ In an interactive session. ⁵ Not delivered at that time.

⁶ A stale generated file, see ledger 72 and 73. ⁷ U2 was sized MEDIUM; in U3 the worker broke a rule of `docs/CONTEXT.md` that it had not read (ledger 75 to 77). ⁸ See "Result" 4. ⁹ **Not shipped:** the worker was GPT 6.2 Sol, a model the user had not chosen. ¹⁰ W1: the worker handed the work back as LARGE and main left the path; other agents built it.

One run per cell in rounds 4 to 6, 8 and 9 and for `harbor` in round 7, one blind grade per run. Small B on Codex was run only without Rosetta. ¹¹ and ¹²: see "Check of the final text". The checks of Small A changed between the rounds (18, then 22 items).

Honest reading, Claude: without Rosetta, Claude Code is cheaper on the medium tasks, and equal on the small ones. Major defects on `shopfeature`, `harbor` and `medium`: the plain tool 2, 1 and 0, the text now 0, 1 and 0 (last run of each until round 7; rounds 10 and 11: above), and none in the six small runs. With one run per cell a difference of one defect or one point is no proof in either direction. The three medium tasks together cost $10.32 on Claude, in round 4 $9.86 (+5%); single tasks moved between -10% and +19%, which single runs cannot tell from chance. Expected before the runs was at most +10% per task: `harbor` (+13%) and `shopfeature` (+19%, and 1337 s instead of 982) are above it.

Honest reading, Codex: with the worker that ships every medium task was built once; the plain tool completes none of the three. Two of the six runs with Terra in rounds 8 and 9 built nothing usable, each with a text that was repaired afterwards. The runs with Sol are not what users get.

## Check of the final text (round 10: 7 runs, $11.37)

The text and plugins as committed, after the last changes for Codex. One run per task, graded blind as before. Cost $ · wall s · quality · major defects; in brackets the final earlier value.

| Run | Task | Result | Earlier |
|---|---|---|---|
| 10-r004 | `small`, Claude | 0.39 · 134 · 22/22 · 0 | 0.40 · 159 · 22/22 · 0 |
| 10-r006 | `smallfix`, Claude | 0.55 · 157 · 19/20 · 0 (S5: a few lines over the limit of the change) | 0.61 · 206 · 20/20 · 0 |
| 10-r002 | `medium`, Claude | 4.17 · 1709 · 20/20 · 1 | 4.05 · 2648 · 20/20 · 0 |
| 10-r003 | `shopfeature`, Claude | 3.21 · 1283 · 19/20 · 1 | 3.54 · 1337 · 19/20 · 0 |
| 10-r005 | `harbor`, Claude | 2.93 · 823 · 20/20 · 0 | 2.79 · 864 · 19/20 · 1 |
| 10-r007 | `smallfix`, Codex without Rosetta | 0.08 · 65 · 14/20 · 1 | never run |
| 10-r001 | `harbor`, Codex, text `15d31562` | 0.03 · 14 · nothing built, not scored | 0.08 · 32 · not built (4-r002, a later text) |

**Claude still works as before** (one run per task): same scores within one item, cost -10% to +5% per task, all five runs took less time.

- ¹¹ `medium`: after staff clears the new field, an earlier translation of it stays on the storefront and the dashboard no longer offers it. The plan review of 10-r002 asked to show the row only when the source is not empty (worker `s37591aa6:83`), the worker did so (`:123`) and tested that rule (`:139`). The earlier run (6-r002) kept the row while a translation exists.
- ¹² `shopfeature`: the order page shows today's regular price in a column named "Regular price", beside the right amount paid. The worker's plan chose it (10-r003 `sa3e39936:60`), the review did not mention it. 5-r006 had the same and was graded minor; a later blind check of both, side by side, also says minor (the sum paid is shown). So count this one as **minor**.
- Blind check of the three majors against products of the careful text on the same tasks (2 per task, mixed, unlabeled): `shopfeature` 0 of 2 have the gap; `harbor` (7-r001) 0 of 2 have it as a major, one has a rare form of it; `medium` 0 of 2, but neither built a translation of the field at all. 10-r005 does not have the `harbor` gap.
- Inference, two cases, one run each: the two remaining majors are decisions written down during planning, then built and proven as written, not against what the user of the product sees (`harbor`: 7-r001 `sae5aeb1a:61`, kept after the review at `:67`, stated in the final message).
- Codex, start text on `harbor`: the main agent read three files and ended with "I could not complete the change", as the plain tool and a later text did in round 4.
- Codex without Rosetta on `smallfix`: the major is that the edit screen shows earlier stars, which the project's own documentation forbids.
- In 10-r004 the scripted checks first failed S07, S08, S09 and S14: the scorer's clean environment used Java 26, on which the test's mock cannot be made. Scored again with Java 17, the version of the project, with unchanged checks: all pass. The other runs were not scored again: only `small` uses this scorer.
- One denied call each in 10-r002 and 10-r005: Claude Code's own guard against unclear deletions, not our text.
- The call line of 10-r001 is the one of round 2 for that text (`coding-flow`, then ``MUST USE SKILL `orchestration` ``).

## Limits of this evidence

- Codex: one run per text and task, and Terra varies. `shopfeature` ran X1, `medium` W1; both were not repeated with the final text X3. X3 was run once.
- Not run on Codex with this text: SMALL work (on paper it gets no plan and no `architect`: two fresh readers, two requests), small work that grows, other efforts than `high`. Not run at all: the light build, where `architect` on OpenAI models is itself Terra; other tools with OpenAI models.
- Claude: three runs for each small task, two for `harbor` and `medium` with the final text, none for `shopfeature` with it; the small tasks were last run in round 10, before the change of the review. Three runs without a defect do not exclude a rare one.
- All tasks are training tasks by now; no unseen task was used in rounds 5 to 11. The questions of round 11 were chosen because of the defects on these two tasks.
- The graders saw the scripted results and short descriptions of the manual items, not the rubric (rounds 4 to 11 alike).

## What to try next

1. **Codex, repeats with X3:** `shopfeature` and `medium` first; then `small`.
2. **Codex, the whole list against one step per turn on the same task.** Both forms are kept (`variants/round-9/X1.patch`, `X3.patch`).
3. **Where two rules meet** (both tools): 7-r001, 5-r001 and 3-r012 failed on the same task where a number set by hand, a date and "away" meet, and 9-r003 has the "entry of today wins" again. Idea, not tested: the plan names the rules that can apply to the same thing at the same time, and which one wins, by the words of the request.
4. Codex, tests that bite: 9-r003 has 528 green unit tests that notice 3 of 8 small breaks, although the plan asks for a test on the limit of every rule.
5. Codex, Terra at another effort; measure `small` too.
6. A cheaper review on Claude: 36 to 48% of the price of a reviewed run.
7. A new unseen medium task before anybody tunes further.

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

