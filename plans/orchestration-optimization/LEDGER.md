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
