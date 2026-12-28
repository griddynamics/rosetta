# Change ledger

One row per change that was tested. "Origin" = whose requirement it serves. Evidence = `<run> <thread>:<position>` in the transcript of that run, or a file of this folder. Variant patches: `variants/`. Numbers: `RUNS.md`.

Status words: **kept** (in the final diff), **removed** (tested, then taken out), **replaced**, **not tested**.

## Who does the work

| # | Change (first variant) | Origin | Expected | Observed | Verdict |
|---|---|---|---|---|---|
| 1 | The orchestrator may read plan, reports and context only; it never opens, edits, builds or tests target files (C0) | user: "it tries to do the ACTUAL work, instead of BEING the process orchestrator" | 0 target files written or opened by main | followed. r05: 0 target files opened by main. From C2 on main makes 3 to 6 calls in total on Claude when no fix round started, none of them on target files. Current text: main wrote the code itself in r03 (main:139) and r26, and in r11 it opened about 14 source files, edited 2 test files and ran the full suite (main:92-117, 224, 237) | kept |
| 2 | "ALWAYS use subagents", with a reviewer and follow-ups to the same worker, no limit of rounds (C0) | user: "even small tasks have orch which is very light" | about the cost of B0 | r05: $4.03 and 5082 s. Each round hardened code that the round before had added; about 60% of the cost came after the first review | replaced by 3, 5, 6 |
| 3 | Relay for SMALL and MEDIUM: request word for word to the worker; no design, spec, plan, state file, no other skills (C1, final form C2 and later) | 10x idea I2 | main at 4 to 6 calls, about $0.10 | main 3 to 4 calls and $0.074 to $0.094 on the small task when no extra round started; $0.15 to $0.17 on the medium task (r29, r30, r32, r34, r39) against $0.92 in r11 | kept |
| 4 | LARGE phases and general orchestration rules moved to files that load only when needed (C5; F2 restores them word for word) | SRP; idea I6 | main's fixed cost lower | main on the small task from $0.094 (r14) to $0.080 (r16) | kept, small effect |

## Quality without loops

| # | Change | Origin | Expected | Observed | Verdict |
|---|---|---|---|---|---|
| 5 | Honest report as a separate follow-up before any check (C0, C1) | user: "honestly report what was trully done and what is not and provide evidence for each" | gaps found by the author, cheap | r05 main:95: no defect found, $0.13; r04: started the missing live run; r07 main:75: 2 small gaps closed in 95 s. A follow-up runs in the background on Claude: this started the sleeping in r05 | replaced by 6 |
| 6 | The honest report is part of the return format: per thing asked the action and the result, "not proven is a correct answer" (C2) | same requirement | same honesty without a second round | every worker from C2 on names what is not proven. The graders found one false claim in the small Claude runs, in r25, after the extra worker of row 7 | kept |
| 7 | Gate: the orchestrator compares the report with the request and sends one follow-up for gaps (C4 to C11) | my idea | rarely used | used in 5 of 11 Claude runs (r17, r19, r22, r25, r27), mostly for things nobody asked for (r27 "nothing about commit or push"; r25 "database down at startup", which cost $0.35 and 618 s and added 2 major defects; r22 "full test suites", $0.49 and 802 s). Honest limits triggered new work | removed |
| 8 | One fresh reviewer that must refute, findings back to the worker (C1, C2) | user: fresh-eye review | defects found | finds real defects quickly (r07: 1 blocker and 1 major in 36 s), but nearly all are in own code that the solution did not need; every fix round added code | replaced by 9 |
| 9 | `finisher`: fresh eyes that refute AND repair in one pass, last step (C3) | idea I3 | no loops | r12: 1 defect found and repaired, one pass. Medium: one pass each, 126 to 345 s when the parts were complete (r22, r29, r30, r39), 799 and 1671 s when it had to add what small-model workers had left out (r32, r34) | kept for MEDIUM; not used for SMALL (row 11) |
| 10 | "Smallest solution, what is shipped comes first, own code only where it fails", and "few, large steps" (C2) | YAGNI, KISS in the bootstrap | less code, fewer calls | lines changed on the small task: B0 454, C0 957, C1 527; B2 175, C4 72, C5 65, F1 196. Tool calls: B0 25 to 31, B2 7 to 8 | kept: the strongest single lever on time and tokens |
| 11 | Self-check list before the return ("asked but missing, answer too late or never, healthy case reported broken, tests that pass with the feature broken") instead of a reviewer for SMALL (B2, C4) | idea I5 | quality of B0 without a second agent | Sonnet-tier runs: 4/4 extra checks in 8 of 8 runs (r13, r15, r18, r20, r23, r27, r28, r33), 0 blockers, 0 majors. Codex: 1 major in r31 and r35 (30 s and 61 s until a failure is reported), the same defect as with the plain tool and the current text | kept |
| 12 | Sibling trace: list every place of the nearest existing sibling (C5, stronger in C10, C16, F1) | idea I7, missed requirements | translation, export, webhook found | As advice (C10, C12, C15): export and webhook in r22, else named as "not done". As MUST with excluded excuses and a required line in the report (F1, F3, F4): translation, export and webhook done in r32, r34, r39. Not followed on Codex (r36, r40) | kept |
| 13 | The contract between repositories contains only names, types and empty values, it is not the scope (C10, C16) | user: "Do not make decisions for executing AI" | no limits invented by main | C7 wrote "No translations of this field" (r21); C10 workers used the contract as the scope (r22) | kept in the C16 wording |

## Models, time, runtime

| # | Change | Origin | Expected | Observed | Verdict |
|---|---|---|---|---|---|
| 14 | Implementer-tier worker (Haiku 5.5) instead of Tactician (C1 to C7, C15) | idea I1 | 20x lower token price | Small task, which needs own design: cheap but shallow (C4, C5: 2 of 4 extra checks, $0.10) or slow when pushed to depth (C6, C7: 582 to 935 s). Medium task, which follows existing patterns: 3 workers cost $0.109 together against $1.20 with Sonnet (r30, r29), and they were faster, but the result broke a schema test of the dashboard (r30, r32), and the finisher needed $0.88 and $1.71 to complete it (r32, r34) | removed in F4, worth another try |
| 15 | Cases to prove, written by the orchestrator (C6, C7) | idea: strong model transfers its insight | depth of Sonnet at the price of Haiku | 4/4 and 3/4 extra checks, but 935 and 582 s | removed |
| 16 | All repositories at the same time; one part owns the shared service and announces it in a file (C12) | idea I4 | wall = slowest part | 978 s (r29) against 2070 s one after another (r22, of which 802 s is row 7) | kept |
| 17 | Spawn in the foreground, never end the turn while a worker runs, never `sleep` (C10) | found in r21 | no lost work in sessions without a user | `claude -p` stops background work 600 s after the last turn. Work was lost in r17, r21 and, with the CURRENT text, r26 (review lost). r05 slept 4140 s, 1410 s of it after the worker had finished. Since the rule: 0 of 11 Claude runs | kept |
| 18 | Codex: `fork_turns=none` in the relay (C16) | rule 7 of the current text | no history copy | lost by mistake in C14 (r31: both children had the full history); restored | kept |
| 19 | The finisher runs all checks of all repositories (F3) | broken repository checks in r30, r32 | no broken checks | only a locale file left (r34), but 1671 s for the finisher | replaced by 20 |
| 20 | Every worker runs the checks of its own repository, at the same time; the finisher proves only the parts together (F4) | same | same quality, shorter | Claude r39: 1090 s, all repository checks pass. Codex r40: the API test run "did not return a result", the finisher gave up, and a field in the wrong model stayed unnoticed | kept, Claude only |
| 21 | The relay applies only to code changes through `coding-flow`; everything else uses the old text word for word (F2) | no side effects for other workflows | none on the two tasks | routing followed in r34, r36, r39, r40 | kept; other workflows not run |

# Round 2

Base `15d31562` (plugins 3.1.47). Run numbers of this round have three digits (r001 to r040, table in `RUNS.md`). `variants/round-2/<name>.vs-ONE.diff` shows how a variant differs from `variants/ONE.patch`.

| # | Change (variant) | Origin | Expected | Observed | Verdict |
|---|---|---|---|---|---|
| 22 | The runtime relays: `context: fork` + `agent:` in the workflow's frontmatter (K1, K2) | idea J1 | main costs nothing | works: r004 main made no model call, $0.29, 125 s, 22/22. r001: agent name without the plugin prefix → general-purpose agent, 361 added lines, $0.49. About 20% cheaper than a relay by main, only in Claude Code, and no questions to a user | removed |
| 23 | Small-model `drafter` per repository, one Sonnet `finisher` (G2, G4, G14, F) | idea J2 | half the cost of round 1's final text | known medium task: $0.97, $1.96, $1.86; graded 16 and 18 of 20. Held-out rule change in one repository: 13 of 18 scripted items (r020), $3.26, 2603 s | refuted for coupled work; replaced by 29 |
| 24 | The same with a Haiku finisher (G11, H) | idea J2 | cheaper | $0.94, $1.53, $1.62; 17, 18, 15 of 20; two major defects in both H runs. Held-out: 13 of 18 (r024) | removed |
| 25 | Finish condition "done = you SAW the exit code and the result", "output cut = not read", "read your own diff once" (G1, G4) | Codex sessions r36, r38, r40 of round 1 | Codex workers stop leaving early | every Codex run since then built the known feature through all repositories: 13, 11, 13, 12 of 13 core items (r003, r007, r008, r016) against 9 and 3 of round 1's texts | kept |
| 26 | "What they call not audited or not proven is your FIRST work" for the finisher (G4) | Codex honest exits | missing places added | cost doubled on both tools ($1.96, $1.87), no more passed checks | removed |
| 27 | The report starts with two complete lists: places, checks (G8 and later, in the prompt block) | rule "a missing part needs a required line in the report" | sibling places are done | Claude: export and webhook in r009, all places in r010 and r032. Codex: not followed; its main shortens the prompt | kept |
| 28 | GPT 6.2 Sol as finisher (G1, G4, G10); Terra high (G11, G14); Luna xhigh as drafter (G11) | idea J3 | Codex quality | Sol: half of the cost ($0.55 to $1.08). Terra high did the same job for $0.11. Luna drafters: cheapest ($0.39), 16/20, but 1222 s | Terra high kept |
| 29 | One repository = ONE worker (S), with `medium` effort (SM) | r020, r024 | quality of the plain tool, cheaper than the current text | graded 17 (S, low effort), 19 and 17 (SM) of 20 against 19 and 19 for the current text, one major defect in each against none; $1.61, $2.08, $2.06 against $5.79 and $6.20 | better than drafters, not as good as B |
| 30 | ONE worker for all SMALL and MEDIUM work, no drafter, finisher or contract (ONE) | simplest structure | same quality, less text | known medium task 20/20, $2.00 (r032); held-out rule change 16/20, 1 major (r037), with SM 19 and 17 | a trade for MEDIUM, see `FINDINGS.md` |
| 30a | ONE plus one fresh finisher for MEDIUM (TWO) | r037, r030 behind B | 17 scripted items at about $3 | 16 scripted, 18/20, 1 major, $2.38, 1061 s (r040). The finisher repaired two small things and left the major defect that the worker had named | not shown to help |
| 30b | SMALL through the relay, MEDIUM and LARGE with the current text (SMALL-ONLY) | verdicts of the confirming series | the SMALL path of F, nothing else changed | built, not run as a whole | proposed |
| 31 | Guardrail skills stay available to workers (G1) | defect of round 1: "no other skill" | no loss of safety | no run needed a guardrail | kept, not exercised |
| 32 | Questions to the user only for high impact, high risk, key questions, with trade-offs (G1) | user: few and soft gates | fewer stops | no run had a user | kept, not exercised |
| 33 | Rules for repairs and for changed rules, next to the rule for additions (G1) | round 1's text knew only additions | small repair stays small | `smallfix`: 142 to 163 added lines against 198 to 220 for the current text, same quality | kept |
| 34 | "Checks that were not run are no reason for a new worker" (G14) | r009: a second worker for "everything passes locally", $0.32 and 880 s | no extra rounds | since then one extra worker, in r030, for a missing test, and one on Codex (r035) | kept |

# Round 3

Refs `3-r0..` = runs of round 3. "user" = asked for by the user.

| # | Change | Origin | Expected | Observed | Verdict |
|---|---|---|---|---|---|
| 35 | MEDIUM: one worker plans, the strong model refutes the plan once, the worker builds (P) | user: "I would prefer your `better third way`" | quality of the careful text at a fraction of its cost | no major defect in five Claude runs on three tasks; 18 to 20 of 20 | kept (Claude) |
| 36 | The worker starts the reviewer itself (nested, foreground) | main needs no resume and no background wait | nothing is lost when main ends | worked in all five Claude runs; a child can start a child on Codex too | kept |
| 37 | The review rules stand in `architect.md`, not in the brief | Codex shortens briefs (round 2) | reviewer always has its rules | followed; findings most serious first, with the change of the plan | kept |
| 38 | Specific questions in the plan step (who else writes, what runs while it is held ...) | the known shop defects | the worker finds them itself | both known defects solved 2 of 2 (3-r001, 3-r002) | replaced by 39: written for the known task |
| 39 | A complete set of categories, the affected ones named, then worked on | user | finds classes on any task | see FINDINGS, "What decides the quality" 2 | kept |
| 40 | "A harm that your change causes or makes worse is SOLVED in the plan, never accepted ..." | six plans on paper: three named the defect and kept it | no known harm ships | 4 of 4 plans against 3 of 6 | kept |
| 41 | First the decisions that settle many others; deep only where impact, risk, severity, cardinality, confidence or a key question ask for it; no line limits | user | short plans, deep where it counts | plans of 13 to 40 lines, decisions first | kept |
| 42 | Categories only in `tech-specs`, worker uses that section | user; one home per fact | one home | not loaded by the worker (3-r009); loaded by the reviewer on Codex | inline for the worker, the section stays in `tech-specs` |
| 43 | The plan in a call of its own, in a new temp file; a report line per category | 3-r009: plan and code in one call | the plan is really made | followed in every run since | kept |
| 44 | Map of DDD and Event Storming elements, two more categories (M12) | user | shows where to look | 18/20, one major defect; one run | not kept, open |
| 45 | `effort: medium` for MEDIUM instead of a reviewer (E15, D21) | 3-r009, 3-r010 at `low` missed the second writer | same quality without the reviewer | main sets it as told; 19/20 without a major defect on the shop, a blocker and a major on the unseen task | not kept |
| 46 | A test for EVERY rule of the plan, on the limit | all first runs on the unseen task had weak tests | tests that notice breaks | item passed in 2 of 2, before 0 of 4 | kept |
| 47 | Small work that turns out bigger switches to the plan step | user | no way back to main, nothing read twice | not exercised | kept (Claude), not proven |
| 48 | "Area" = part of the product with own users or repository; layers of one feature are one area | 3-r011, 3-r026: a list of layers became LARGE | medium work stays on the path | Codex right in 2 of 2; on paper 10 of 10, large stays large | kept |
| 49 | Codex: the architect plans, the worker starts with code (D17) | a worker that plans does not build (0 of 7) | Codex builds | both known tasks, better than the careful text; the unseen one 0 of 2 | not delivered, `variants/round-3/R28.patch` |
| 50 | Codex: `fork_turns: "none"` at the spawn with its reason | 3-r011, 3-r026, 3-r027 | the child does not take over main's rules | followed in 3-r028 | kept |
| 51 | Codex: MEDIUM keeps the careful path | 49 | no step back on Codex | shipped path, not run again | kept |
| 52 | Line limits per size removed from `tech-specs` | user | a spec is as long as the change needs | not measured | kept |
| 53 | A worker that comes back without the change is sent back again and again (R28) | Codex, 3-r016 | Codex finishes | main gave up after two to four rounds; the line had no upper limit and overlapped the guardrail line | removed, the shipped rule "ONE new worker" is back |
| 54 | Safety repairs: code for live data is built, never run there without an approval; high risk that the request does not name → ask, when a user is present; guardrail skills stay for the reviewer; a limit of the user goes before "solve the harm" | fresh reader of the final text | no safety rule of today is lost | not run | kept |

# Round 4

Refs `4-r0..` = runs of round 4. "user", "reviewer" = who asked for it. Texts: `variants/round-4/`; the shipped text is N6.

| # | Change | Origin | Expected | Observed | Verdict |
|---|---|---|---|---|---|
| 55 | MEDIUM takes `<relay>` on every tool and in the light build; the forks by tool are gone | user: "we have one set of instructions" | one path | Codex and Claude Code both ran it | kept; light build and other tools not run |
| 56 | Codex: main does the work itself by the file of `implementer` (N1) | idea "ownership" | Codex builds | nothing built, 13 s (4-r001) | refuted |
| 57 | OpenAI models: "a low reasoning budget limits the thinking per step, NEVER the number of steps", with a finish condition (N2) | both sessions named the budget when asked | Codex goes on | nothing built, 13 s (4-r004); the worker had read the sentence | refuted, removed |
| 58 | Worker on OpenAI models: `gpt-6.2-sol-high` instead of `gpt-6.1-terra-high`, one word (N3); the light build too | 56, 57 | Codex builds | 3 of 3 medium tasks and the small one built (4-r006, r007, r008, r010) | kept |
| 59 | `WAITING FOR PLAN REVIEW: <plan>, edited so far: ...`; main starts nobody and forwards findings that arrive at main | reviewer | one writer in an interactive session | 4-r011: line used, findings came to the worker, first edit after them, one worker | kept; the forwarding was not needed |
| 60 | A review that failed or came back empty: once more with the plan in the prompt, then by the worker itself; plan file impossible: the plan in the prompt; reviewer that cannot read the plan says only that | reviewer | no build without a review | not exercised | kept, not proven |
| 61 | A report line "plan review by ...", and main names a missing one first | reviewer | a skipped review is visible | line present in the MEDIUM runs | kept |
| 62 | A plan or tech spec that the user approved → the phases, where it IS the result of phases 2 to 6 | reviewer | it is not written again | not exercised | kept, not proven |
| 63 | With a user present, a question, an expensive guess or a high risk that the prompt does not name comes back FIRST, at every size | reviewer | no contradiction | 4-r016: asked about the hidden migration before any edit | kept |
| 64 | A new worker gets the report of the first; Codex repeats its wait until the reviewer has returned | fresh reader | nothing done twice | not exercised | kept, not proven |
| 65 | "In doubt between SMALL and MEDIUM → SMALL" (N7) | 4-r014 sized a small task MEDIUM | cheaper small work | paper: no gain on small tasks (SMALL in 4 of 4 with both texts), one medium task became SMALL | rejected |
| 47 | (round 3) Small work that turns out bigger switches to the plan step | user | nothing read twice | 4-r015: the worker switched because the repair deletes rows of a live database, planned a backup, had it reviewed, then edited | proven once |

# Round 5

Refs `5-r0..` = runs of round 5. Text: `variants/round-5/T2.patch`, 9 lines in 5 files (the light build has the same lines), frozen before the first run. "coordinator" = end state of the assignment.

| # | Change | Origin | Expected | Observed | Verdict |
|---|---|---|---|---|---|
| 66 | `<size_first>`: "Files = the files of the product that change; tests and documentation count only when they are what the user asks for" | coordinator: small work is small again; 4-r014 sized MEDIUM | `small` is sized SMALL, no reviewer | paper: `smallfix` SMALL in 2 of 2 (old text: MEDIUM in 2 of 2 at 9 and 10 files); runs: SMALL in 5-r003, 5-r004, 5-r005; medium tasks stay MEDIUM | kept |
| 67 | `implementer`, "Not SMALL after all?": deleting data as a high risk, "bad data that a repair must also clean up is not, if the old rows stay recoverable" | 4-r015: the worker switched to plan and review; `<size_first>` had this exemption, the worker's line had not | `smallfix`: no switch | 5-r004: no switch, $0.52, 20/20, message says to copy the data first | kept |
| 68 | Plan: "what the change does to everything that already works on the same data (create, read, change, remove)" | coordinator; 4-r011 | the plan names what breaks | 5-r002: plan and review did NOT name the broken removal | kept, effect on the plan not shown |
| 69 | The same in `<plan_review>` of `architect` | coordinator: "the plan review did not notice" | findings about existing functions | 5-r001: a stale form deletes a participant, repayments; 5-r002: the removal was missed again | kept, partly |
| 70 | Prove: "Stored data changed → then everything that already worked on it, as its present users and callers do it: create, read, change, REMOVE, each once, with a record that carries the new data and with one from before" (N8, made general; the condition and the two records from a fresh reader) | N8 of round 4 | the broken function is found before the report | 5-r002: "removing a participant now fails, because the group update used whole participant objects as its delete filter": found by this proof, repaired, tested, proven again (one run, no control) | kept |
| 71 | A copy of every changed row as a condition of 67; "without tests and documentation" in the worker's two limits | fresh reader of the text | - | not run | not taken: own code nobody asked for; the limits are only more careful without it |
| 72 | T3 = T2 + "A fixer or formatter changed a source → generate again what is made from it, LAST" (`implementer`, step 6) | 5-r007: `eslint --fix` ran after the generator, the translation catalogue is stale | a clean generated file | not run, no run left | NOT shipped: `variants/round-5/T3-not-run.patch` |

# Round 6

Refs `6-r0..` = runs of round 6. Texts: `variants/round-6/`; the shipped text is U3, 5 changed lines in 3 files.

| # | Change | Origin | Expected | Observed | Verdict |
|---|---|---|---|---|---|
| 73 | `implementer`, step 6: "What the project generates is generated again AFTER the last edit, those of fixers and formatters included" (72, made general) | 5-r007 | clean generated files | 6-r002: catalogue and API schema generated again after the last edit and compared; 20/20, no defect | kept (one run) |
| 74 | `implementer`, case with a user present: "(the list below; to convert stored data that exists, its type or its values, is one, also when it looks lossless; only to add to it is not)" and the heading "A high risk, or not SMALL after all?" | 5-r008: sent as MEDIUM, called the migration lossless, did not ask | a question before the first edit | 6-r001, also sent as MEDIUM: nothing edited, the user got three options with trade-offs; paper: no question in 7 ordinary cases of 10 | kept (one run; which half did it is not known) |
| 75 | `<size_first>`: "bad data that a repair must also clean up is NOT: the repair keeps the size that it has without the clean-up" | 6-r003 sized a repair MEDIUM because of the clean-up | SMALL | 6-r004 SMALL; paper: 6 of 6 right with the old AND the new wording | kept as a clarification, effect not shown |
| 76 | U4 = U3 + `docs/CONTEXT.md` in full in step 1 of `implementer` | 6-r004: a product rule was not read and broken; 7 of 7 good runs had read it | no broken product rule | not run, no run left | NOT shipped: `variants/round-6/U4-not-run.patch` |

# Round 7

Refs `7-r0..` = runs of round 7. The final text is V1 = round 6 + `variants/round-7/V1.patch`, 1 line, the same in both builds.

| # | Change | Origin | Expected | Observed | Verdict |
|---|---|---|---|---|---|
| 77 | 76 put in: step 1 of `implementer` reads `docs/ARCHITECTURE.md` and `docs/CONTEXT.md`, "both in full (what they forbid is a limit of the request)" | 6-r004 | no product rule broken because it was not read | read in full in the first call in 7 of 7; the rule of 6-r004 kept in 3 of 3 | kept |
| 75 | (round 6) the clearer clause about repairs in `<size_first>` | 6-r003 | SMALL | `smallfix` SMALL in 4 of 4 since then (6-r004, 7-r003, r005, r007), before 2 of 3 | kept, likely helps |

# Round 8

Refs `8-r0..` = runs of round 8, Codex only. Texts: `variants/round-8/`; the text in the repository is W2.

| # | Change | Origin | Expected | Observed | Verdict |
|---|---|---|---|---|---|
| 78 | `implementer`, model line, both builds: `gpt-6.1-terra-high` in place of `gpt-6.2-sol-high` (the light build had `gpt-6-luna-xhigh` before round 4) | user: "worker is workhorse model, which is Terra and Sonnet"; "efforts though is FINE" | worker on Codex = Terra | 3 of 3 runs: `gpt-6.1-terra`, `high` | kept, not up for tuning |
| 79 | `<relay>`: for OpenAI models `architect` first (`SHORT PLAN`), then the worker with `Plan:` | round 3: 0 of 7 with its own plan, 2 of 3 tasks with this one | one `architect`, one worker, both without history | 3 of 3 runs: `architect` first, `fork_turns: "none"` | kept |
| 80 | `architect`, `<short_plan>`: the plan in numbered steps, categories by reference to `<plan_review>` | D17 of round 3, shorter; steps from idea 1 of round 3 | a plan file with steps | 3 of 3: four or five steps, 1500 to 1900 words, both hidden writers of the same row found in 2 of 2 on `shopfeature` | kept |
| 81 | `<relay>`: the SAME worker is sent on until the last step is built; ONE new worker only after two returns without an edit | logs of 3-r020 (sent on 5 times) and 3-r021 (2 times) | rounds until all is built | 8-r002: not needed, built in one turn. 8-r003: NOT followed: after the FIRST return without an edit main started a new worker, which fits the older line "ONLY when a worker stopped ... → ONE new worker", and gave up after that one | compliance failed (likely precedence), the idea is untested; repaired only in W3 |
| 82 | `implementer`, step 2: for OpenAI models `architect` writes the plan; no `Plan:` (small work that grew) → the worker orders one | 0 of 7 | no own plan | no own plan in 3 of 3; the case "small that grew" did not occur | kept, second half not run |
| 83 | `implementer`, line about LARGE: "your prompt has no `Plan:`" (W2) | 8-r001: the worker counted 40 files in the plan and returned it as LARGE | no return as LARGE | 8-r003: not returned as LARGE (but not built for the old reason) | kept (one run) |
| 84 | W3 = W2, but the worker gets ONE step at a time and reads only the files of that step; the older line names the exception for a worker with a plan; a new worker after four returns without an edit, not two | 8-r001: two `engineer`s (Terra `medium`) with half of the shop each did build, the worker with all of it did not; 8-r003: see 81; a failed try costs $0.02 to $0.05 | the first edit comes before the worker gives up | not run, no run left | NOT shipped: `variants/round-8/W3-not-run.patch` |

# Round 9

Refs `9-r0..` = runs of round 9, Codex only. Texts: `variants/round-9/`, each against the commit before round 8's text; the text in the repository is X3. 84 (W3) was never run as written; X1 is its sharper form.

| # | Change | Origin | Expected | Observed | Verdict |
|---|---|---|---|---|---|
| 85 | X1: one step of the plan per turn; after every return main names the next step to the SAME worker | 8-r001, 8-r003, 3-r020; user's yes to W3 | an edit in the first turn, as many turns as steps | 9-r001 (`shopfeature`): 11 steps, 11 turns, one worker, something built in each, the whole proven in a browser | worked (one run); replaced by 86 by the user's decision |
| 86 | X2: the ENTIRE plan at once, one numbered list with tests, proof and checks; the report starts with every number, done or not done; main names the open numbers | user: "Why not give entire task clearly and numbered?" | all numbers in one or few turns | 9-r002 (`harbor`): numbers 1 and 2 in part, three returns, main gave up. 9-r003 (X3): two turns | kept, with 88 |
| 87 | `Behavior: done = every number built and proven, do not return while one is open` in the worker's prompt, OpenAI models only | user: "Behavior*:" section | the worker does not return early | returned early in the first turn in 2 of 2 runs, then in 9-r003 one long turn of 12 minutes | kept, does not stop the first early return |
| 88 | X3: "too much", "no budget left", "cannot complete" are no reason to stop; only a guardrail or a missing service closes a number unbuilt; the message names all open numbers and the first to build now | 9-r002: "I cannot complete the remaining integration within this agent's available execution budget" went through our own exit "something outside its reach stopped" | main goes on | 9-r003: main sent the worker on after the early return, `harbor` was built | kept (one run) |
| 89 | The older line "ONLY when a worker stopped ... → ONE new worker": exception for a worker with `Plan:` | 8-r003 | no second worker | 9-r001, 9-r002: one worker. 9-r003: one worker for all code, a fresh agent only for the last open proof | kept, mostly followed |
| 90 | "A message while it still works is no return: wait on, send nothing" | 8-r003 | no crossing messages | 9-r002, 9-r003: main still sent one while the worker was working; no harm seen | kept, not followed |
| 91 | `implementer`, step 2: number after number: read its files, change, test, then the next | 8-r003: read everything, built nothing | an edit after few reads | first edit after 3 reads in 9-r002 | kept |

# Round 11

Refs `11-r0..` = runs of round 11, Claude only. Text: `variants/round-11/Y2.patch`; the text in the repository is Y2.

| # | Change | Origin | Expected | Observed | Verdict |
|---|---|---|---|---|---|
| 92 | `architect`, `<plan_review>`, step 3, both builds: "Then ask of every decision of the plan, ...: **What will the user see, and is that right? Will this solution work in light of the original intent and best practices?** No → a finding" | user: both questions, only in the review of the plan, not in the worker's proof | a wrong decision is found before it is built | the two decisions that had shipped as majors are named or handled in 4 of 4 reviews (11-r001 `s0ebd42f2:54`, 11-r002 `s4ee1dcc2:136`, 11-r003 `sf5375c66:67`, 11-r004 `sed1cb34d:108`), with the old text named in 2 of 6; no major in 4 runs | kept; effect likely, not proven |
| 93 | "and of every change that you will ask for ... on your own change → correct it first" (same step) | 10-r002: the defect was the reviewer's own request; the last words from a fresh reader of Y1 | the reviewer's requests do not make a new defect | the request that caused the defect in 10-r002 now has the missing half: "or an existing translation has text" (11-r002). No major came from a request of the reviewer; one minor did (11-r002: of two ways that it offered for changed core files, the worker took the one that leaves no record) | kept (4 runs) |
| 94 | Category "User interface and experience (what the user sees and can do, feedback, accessibility)" in place of "User feedback and accessibility", in `tech-specs`, `implementer`, `architect`, both builds | user | the same line in plan and review under the new name | a line for it, shortened to "UI: affected", in all four plans; effect on the result not shown | kept |

# After round 11

| # | Change | Origin | Expected | Observed | Verdict |
|---|---|---|---|---|---|
| 95 | One path for OpenAI models again: `<short_plan>`, `Plan:` and "For OpenAI models only" are out; the worker plans, `architect` reviews. For all tools: `Behavior:` in the worker's prompt (one final answer, nobody reads updates), main sends the SAME worker on while something that is asked is not built, the reviewer's prompt is a block to copy. Terra at `xhigh` | user: the plan is reviewed by another agent than its author | the review is there on Codex, and Terra builds | this exact text was not run; texts close to it built all three medium tasks on Codex, one run each, with two or three major defects each | shipped by the user's decision, NOT measured |
| 96 | One agent: the rules of `implementer` moved word for word to `<relay_worker>` of `engineer`, switched on by `RELAY WORKER` in the block; `implementer` deleted. `engineer`: Terra and Luna `xhigh`, light build Haiku `xhigh` too. The subagents named once, by tier, in `<model_and_efforts_tiers>`, "NOT limited to these". `coding-flow-phases.md` back in `coding-flow.md` | user: they "are supposed to be one thing"; "you should have used proper subagents. Change efforts level. But keep medium not low"; "merge coding-flow-phases inside the coding flow too" | same path and quality as before; no rule reaches the wrong role; higher price from `medium` | r101, r102: section switched on, plan reviewed before the first edit with the whole request, no phase started; `small` 21/22, no major; `harbor` 20/20 · 0; two readers found no leak | shipped by the user's decision; one run per task on Claude, Codex and light build NOT measured |
