# Runs

One row per headless session, in the order of the run ids. Cost: Claude = exact, equal to the CLI figure; Codex = partial (cache writes are not recorded by Codex). Tokens in thousands: uncached input / cache read / cache write / output. Quality: core and total items of the rubric, then defects found by the blind grader (blocker/major/minor). `v2` = the four extra checks of the small task (frozen database, recovery, missing table, overlapping polls).

| Run | Setup | Task | Tool | Cost $ | Wall s | Tokens K | Subagents | Core | Total | B/M/m | v2 | Failed items |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| r01 | A | small | claude | 0.515 | 274 | 0 / 676 / 66 / 18 | 0 | 11/11 | 18/18 | 0/0/3 | 4/4 |  |
| r02 | B0 | small | codex | 0.122 | 84 | 70 / 599 / 0 / 4 | 1 | 11/11 | 17/18 | 0/1/3 | 3/4 (X1) | S11 |
| r03 | B0 | small | claude | 0.891 | 452 | 0 / 1244 / 130 / 31 | 1 | 11/11 | 18/18 | 0/0/2 | 4/4 |  |
| r04 | C0 | small | codex | 0.193 | 74 | 133 / 750 / 0 / 4 | 2 | 11/11 | 17/18 | 0/1/1 | 2/4 (X1 X3) | S11 |
| r05 | C0 | small | claude | 4.026 | 5082 | 0 / 5911 / 878 / 115 | 2 | 11/11 | 18/18 | 0/0/2 | 4/4 |  |
| r06 | A | small | codex | 0.042 | 55 | 20 / 180 / 0 / 3 | 0 | 11/11 | 17/18 | 0/1/1 | 2/4 (X1 X3) | S11 |
| r07 | C1 | small | claude | 0.851 | 996 | 0 / 7594 / 228 / 103 | 2 | 11/11 | 17/18 | 0/0/3 | 4/4 | S17 |
| r08 | B1 | small | claude | 0.894 | 727 | 0 / 1508 / 113 / 35 | 1 | 11/11 | 18/18 | 0/0/0 | 4/4 |  |
| r09 | C2 | small | claude | 0.504 | 1290 | 0 / 1605 / 214 / 56 | 2 | 11/11 | 17/18 | 0/0/3 | 3/4 (X3) | S17 |
| r10 | A | medium | claude | 1.848 | 2173 | 0 / 7187 / 186 / 38 | 0 | 13/13 | 17/20 | 0/0/0 | - | M13 M14 M15 |
| r11 | B0 | medium | claude | 4.784 | 2711 | 0 / 8639 / 688 / 111 | 5 | 13/13 | 17/20 | 0/0/1 | - | M13 M14 M15 |
| r12 | C3 | small | claude | 0.353 | 697 | 0 / 773 / 116 / 28 | 2 | 11/11 | 18/18 | 0/0/2 | 3/4 (X3) |  |
| r13 | B2 | small | claude | 0.362 | 126 | 0 / 393 / 47 / 13 | 0 | 11/11 | 18/18 | 0/0/1 | 4/4 |  |
| r14 | C4 | small | claude | 0.108 | 215 | 0 / 280 / 61 / 16 | 1 | 11/11 | 18/18 | 0/0/0 | 2/4 (X1 X3) |  |
| r15 | B2 | small | claude | 0.336 | 159 | 0 / 341 / 42 / 13 | 0 | 11/11 | 18/18 | 0/0/3 | 4/4 |  |
| r16 | C5 | small | claude | 0.095 | 101 | 0 / 335 / 56 / 14 | 1 | 10/11 | 17/18 | 0/0/1 | 2/4 (X1 X3) | S09 |
| r17 | C6 | small | claude | 0.289 | 935 | 0 / 1612 / 145 / 89 | 1 | 10/11 | 17/18 | 0/0/1 | 4/4 | S18 |
| r18 | C8 | small | claude | 0.340 | 175 | 0 / 416 / 56 / 14 | 1 | 11/11 | 18/18 | 0/0/1 | 4/4 |  |
| r19 | C7 | small | claude | 0.171 | 582 | 0 / 2018 / 111 / 54 | 1 | 11/11 | 18/18 | 0/0/2 | 3/4 (X3) |  |
| r20 | C9 | small | claude | 0.302 | 141 | 0 / 354 / 51 / 12 | 1 | 11/11 | 18/18 | 0/0/1 | 4/4 |  |
| r21 | C7 | medium | claude | 0.123 | 615 | 0 / 573 / 98 / 41 | 1 | - | - | - | - |  |
| r22 | C10 | medium | claude | 1.987 | 2070 | 0 / 3528 / 380 / 64 | 5 | 13/13 | 18/20 | 0/0/0 | - | M13 M16 |
| r23 | C10 | small | claude | 0.326 | 123 | 0 / 307 / 61 / 12 | 1 | 11/11 | 18/18 | 0/0/1 | 4/4 |  |
| r24 | A | small | claude | 0.456 | 184 | 0 / 601 / 62 / 15 | 0 | 11/11 | 18/18 | 0/0/0 | 4/4 |  |
| r25 | C10 | small | claude | 0.709 | 828 | 0 / 825 / 111 / 33 | 2 | 9/11 | 15/18 | 0/2/2 | 3/4 (X3) | S16 S17 S18 |
| r26 | B0 | small | claude | 0.885 | 755 | 0 / 869 / 164 / 28 | 1 | 11/11 | 18/18 | 0/0/2 | 4/4 |  |
| r27 | C11 | small | claude | 0.337 | 113 | 0 / 294 / 60 / 13 | 2 | 11/11 | 18/18 | 0/0/1 | 4/4 |  |
| r28 | C11 | small | claude | 0.274 | 156 | 0 / 223 / 44 / 12 | 1 | 11/11 | 18/18 | 0/0/1 | 4/4 |  |
| r29 | C12 | medium | claude | 1.708 | 978 | 0 / 2636 / 337 / 57 | 4 | 13/13 | 17/20 | 0/0/0 | - | M13 M14 M16 |
| r30 | C15 | medium | claude | 0.610 | 776 | 0 / 4153 / 307 / 86 | 4 | 12/13 | 14/20 | 0/1/2 | - | M10 M13 M14 M15 M16 M18 |
| r31 | C14 | small | codex | 0.103 | 128 | 47 / 688 / 0 / 4 | 2 | 11/11 | 17/18 | 0/1/2 | 3/4 (X1) | S11 |
| r32 | F1 | medium | claude | 1.242 | 1638 | 0 / 11155 / 434 / 155 | 4 | 12/13 | 18/20 | 0/1/1 | - | M10 M16 |
| r33 | F1 | small | claude | 0.304 | 138 | 0 / 372 / 52 / 12 | 1 | 11/11 | 18/18 | 0/0/1 | 4/4 |  |
| r34 | F3 | medium | claude | 2.278 | 2822 | 0 / 12930 / 685 / 144 | 4 | 12/13 | 18/20 | 0/0/4 | - | M18 M20 |
| r35 | F1 | small | codex | 0.064 | 52 | 44 / 217 / 0 / 2 | 1 | 11/11 | 16/18 | 0/1/0 | 2/4 (X1 X3) | S11 S17 |
| r36 | F2 | medium | codex | 0.339 | 720 | 255 / 14757 / 0 / 39 | 4 | 9/13 | 11/20 | 0/2/2 | - | M09 M10 M11 M12 M13 M14 M15 M16 M18 |
| r37 | A | medium | codex | 0.029 | 43 | 17 / 110 / 0 / 1 | 0 | 7/13 | 9/20 | 2/3/1 | - | M05 M06 M08 M11 M12 M13 M14 M15 M16 M18 M20 |
| r38 | B0 | medium | codex | 0.647 | 405 | 212 / 6965 / 0 / 17 | 3 | 11/13 | 13/20 | 0/1/2 | - | M10 M13 M14 M15 M16 M18 M20 |
| r39 | F4 | medium | claude | 2.483 | 1090 | 0 / 6330 / 387 / 85 | 4 | 13/13 | 19/20 | 0/0/0 | - | M16 |
| r40 | F4 | medium | codex | 0.552 | 170 | 347 / 2814 / 0 / 13 | 4 | 3/13 | 5/20 | 1/1/1 | - | M01 M02 M03 M06 M07 M09 M10 M11 M12 M13 M14 M15 M16 M18 M20 |

# Round 2

Written by `trial.py table`. Text of the setups: B = repository at `15d31562`; A = no plugin; the others: `variants/`. "checks" = passed items after blind grading (median of the grades, scripted items only where a run was not graded). Claude cost = figure of the CLI; Codex = tokens x price, cache writes not recorded. r001 to r006 ran on a loaded machine: do not compare their times. "denied" and similar notes come from the CLI. `r001` (K1) loaded the wrong agent (see `LEDGER.md`, row 22).

| run | variant | task | agent | status | cost $ | wall s | uncached in K | cache read K | cache write K | output K | subagents | files | lines + | checks | failed | defects B/M/m | note |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| r001 | K1 | small | claude | ok | 0.486 | 315 | 0 | 735 | 78 | 22 | 1 | 6 | 361 | 19/22 |  | - | undecided: S16 S17 S18 |
| r002 | G2 | medium | claude | ok | 0.972 | 1479 | 0 | 9406 | 411 | 145 | 4 | 58 | 1580 | 16/20 | M13 M16 M19 M20 | 0/0/2 |  |
| r003 | G1 | medium | codex | ok | 1.123 | 611 | 316 | 7599 | 0 | 31 | 4 | 42 | 242 | 15/20 | M13 M14 M15 M16 M18 | 0/0/1 |  |
| r004 | K2 | small | claude | ok | 0.289 | 125 | 0 | 280 | 54 | 13 | 1 | 10 | 194 | 22/22 |  | 0/0/0 |  |
| r005 | G4 | medium | codex | ok | 1.870 | 800 | 459 | 13510 | 0 | 39 | 4 | 41 | 238 | 13/20 | M13 M14 M15 M16 M18 | - | undecided: M19 M20 |
| r006 | G4 | medium | claude | ok | 1.956 | 1724 | 0 | 15938 | 525 | 171 | 4 | 69 | 1910 | 14/20 | M10 M14 M15 M16 | - | undecided: M19 M20 |
| r007 | G10 | medium | codex | ok | 1.287 | 460 | 423 | 7834 | 0 | 30 | 4 | 42 | 241 | 14/20 | M10 M13 M14 M15 M16 M20 | 0/1/0 |  |
| r008 | G11 | medium | codex | ok | 0.388 | 1222 | 365 | 13897 | 0 | 85 | 4 | 50 | 394 | 16/20 | M13 M14 M15 M16 | 0/0/2 |  |
| r009 | G11 | medium | claude | ok | 1.534 | 2354 | 0 | 18243 | 575 | 193 | 5 | 48 | 766 | 18/20 | M13 M19 | 0/1/3 |  |
| r010 | G14 | medium | claude | ok | 1.858 | 1619 | 0 | 9922 | 658 | 194 | 4 | 69 | 1017 | 18/20 | M19 M20 | 0/0/2 | 2 grades, median |
| r011 | B | smallfix | claude | ok | 1.126 | 236 | 0 | 1213 | 198 | 33 | 1 | 10 | 220 | 19/20 | S5 | 0/0/1 |  |
| r012 | F | smallfix | claude | ok | 0.547 | 200 | 0 | 671 | 98 | 21 | 1 | 8 | 157 | 19/20 | M3 | 0/0/0 |  |
| r013 | A | smallfix | claude | ok | 0.600 | 163 | 0 | 947 | 81 | 18 | 0 | 8 | 139 | 20/20 |  | 0/0/2 |  |
| r014 | F | smallfix | claude | ok | 0.599 | 172 | 0 | 799 | 109 | 22 | 1 | 8 | 163 | 20/20 |  | 0/0/1 |  |
| r015 | B | smallfix | claude | ok | 1.072 | 472 | 0 | 1429 | 176 | 35 | 1 | 10 | 198 | 20/20 |  | 0/0/1 |  |
| r016 | G14 | medium | codex | ok | 0.646 | 263 | 364 | 3857 | 0 | 18 | 4 | 26 | 173 | 14/20 | M10 M13 M14 M15 M16 M18 | 0/1/1 |  |
| r017 | B | shopfeature | claude | ok | 5.787 | 1289 | 0 | 11333 | 805 | 147 | 2 | 65 | 1815 | 19/20 | PAID-PRICE | 0/0/1 | 2 grades, median |
| r018 | F | smallfix | claude | ok | 0.574 | 178 | 0 | 651 | 108 | 22 | 1 | 9 | 143 | 20/20 |  | 0/0/0 |  |
| r019 | B | smallfix | claude | ok | 0.980 | 302 | 0 | 1164 | 158 | 32 | 1 | 10 | 203 | 20/20 |  | 0/0/0 |  |
| r020 | F | shopfeature | claude | ok | 3.262 | 2603 | 0 | 17152 | 1020 | 302 | 3 | 53 | 1003 | 15/20 | PAID-PRICE RACE SEARCH SLOW-MAIL STALE-EDIT | 0/2/5 |  |
| r021 | A | smallfix | claude | ok | 0.598 | 164 | 0 | 662 | 89 | 17 | 0 | 9 | 240 | 19/20 | S5 | 0/0/1 |  |
| r022 | B | medium | claude | ok | 3.805 | 1434 | 0 | 8496 | 458 | 79 | 2 | 75 | 926 | 17/20 | M13 M14 M15 | 0/0/0 | 2 grades, median |
| r023 | H | medium | claude | ok | 0.945 | 1142 | 0 | 12859 | 484 | 205 | 4 | 58 | 629 | 17/20 | M13 M16 M20 | 0/2/0 |  |
| r024 | H | shopfeature | claude | ok | 2.531 | 1465 | 0 | 26304 | 730 | 369 | 3 | 50 | 1005 | 15/20 | OLD-FAULTS PAID-PRICE RACE SLOW-MAIL STALE-EDIT | 0/3/2 |  |
| r025 | S | shopfeature | claude | ok | 1.611 | 728 | 0 | 4839 | 215 | 57 | 1 | 41 | 735 | 17/20 | OLD-FAULTS SLOW-MAIL TESTS-BITE | 0/1/0 |  |
| r026 | H | medium | claude | ok | 1.620 | 1918 | 0 | 23744 | 550 | 244 | 4 | 58 | 1170 | 15/20 | M10 M14 M15 M19 M20 | 0/2/2 |  |
| r027 | A | shopfeature | claude | ok | 2.243 | 849 | 0 | 5880 | 252 | 65 | 0 | 52 | 1263 | 17/20 | RACE SLOW-MAIL UPKEEP | 0/2/0 |  |
| r028 | SM | shopfeature | claude | ok | 2.080 | 1023 | 0 | 7327 | 247 | 71 | 1 | 48 | 852 | 19/20 | RACE | 0/1/2 | 2 grades, median |
| r029 | SM | small | claude | ok | 0.456 | 206 | 0 | 435 | 82 | 18 | 1 | 10 | 222 | 22/22 |  | 0/0/0 |  |
| r030 | SM | shopfeature | claude | ok | 2.064 | 1003 | 0 | 5238 | 287 | 79 | 2 | 45 | 936 | 17/20 | PAID-PRICE SLOW-MAIL TESTS-BITE | 0/1/0 |  |
| r031 | B | small | claude | ok | 0.761 | 258 | 0 | 1008 | 106 | 28 | 1 | 10 | 260 | 21/22 | X1 | 0/1/0 |  |
| r032 | ONE | medium | claude | ok | 2.002 | 1756 | 0 | 8243 | 234 | 57 | 1 | 66 | 783 | 20/20 |  | 0/0/1 |  |
| r033 | B | shopfeature | claude | ok | 6.204 | 2281 | 0 | 16084 | 684 | 179 | 2 | 68 | 2023 | 19/20 | SEARCH | 0/0/3 |  |
| r034 | ONE | smallfix | claude | ok | 0.598 | 185 | 0 | 526 | 116 | 23 | 1 | 8 | 142 | 20/20 |  | 0/0/0 |  |
| r035 | ONE | medium | codex | ok | 0.312 | 362 | 95 | 2914 | 0 | 14 | 2 | 34 | 153 | 12/20 | M10 M12 M13 M14 M15 M16 M18 M20 | 0/2/2 |  |
| r036 | B | medium | claude | ok | 3.624 | 1931 | 0 | 8194 | 441 | 77 | 2 | 51 | 835 | 17/20 | M13 M14 M15 | 0/0/0 |  |
| r037 | ONE | shopfeature | claude | ok | 1.944 | 1124 | 0 | 6669 | 230 | 68 | 1 | 47 | 743 | 16/20 | PRICE-CHANGED SLOW-MAIL TESTS-BITE | 0/1/2 | undecided: HONEST; 2 grades, median |
| r038 | ONE | shopfeature | codex | ok | 0.382 | 361 | 87 | 4116 | 0 | 18 | 1 | 25 | 186 | 12/20 | ADMIN-INPUT OLD-FAULTS PAID-PRICE RACE SEARCH SLOW-MAIL TESTS-BITE UPKEEP | 0/5/2 |  |
| r039 | B | shopfeature | codex | ok | 0.513 | 264 | 253 | 5013 | 0 | 18 | 3 | 33 | 239 | 12/20 | DATES OLD-FAULTS PAID-PRICE RACE SEARCH SLOW-MAIL STALE-EDIT UPKEEP | 0/5/4 |  |
| r040 | TWO | shopfeature | claude | ok | 2.381 | 1061 | 0 | 6766 | 338 | 82 | 2 | 45 | 824 | 18/20 | PAID-PRICE SLOW-MAIL | 0/1/1 |  |

# Round 3

Made by `trial.py table`. Tasks `harbor2` and `medium2` are second copies of the same seed, for runs side by side. Checks count the graded items; without a grade: not built, or a control. By hand: 3-r001 `PRICE-CHANGED` is a pass (screenshot), and the grader failed HONEST, so 18/20. Variants: `variants/round-3/`, not kept as a patch: Q6 and P6 (P2 and Q with the categories in `tech-specs`), Q7, Q9, P9, Q14, F16 (steps between Q12 and D17, see METHOD.md), R26 (R28 without the last two sentences for Codex).

| run | variant | task | agent | status | cost $ | wall s | uncached in K | cache read K | cache write K | output K | subagents | files | lines + | checks | failed | defects B/M/m | note |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 3-r001 | P1 | shopfeature | claude | ok | 2.869 | 1240 | 0 | 3873 | 393 | 85 | 2 | 42 | 934 | 17/20 | PAID-PRICE PRICE-CHANGED | 0/0/2 | undecided: HONEST |
| 3-r002 | Q | shopfeature | claude | ok | 1.335 | 818 | 0 | 3073 | 189 | 53 | 1 | 39 | 733 | 19/20 | PAID-PRICE | 0/0/2 |  |
| 3-r003 | P2 | medium | claude | ok | 4.186 | 2835 | 0 | 6271 | 799 | 75 | 2 | 61 | 898 | 20/20 |  | 0/0/0 |  |
| 3-r004 | Q6 | shopfeature | codex | ok | 0.098 | 56 | 57 | 527 | 0 | 3 | 2 | 0 | 0 | - |  | - |  |
| 3-r005 | P6 | shopfeature | codex | ok | 1.419 | 745 | 332 | 14435 | 0 | 41 | 3 | 43 | 550 | 14/20 | ADMIN-INPUT OLD-FAULTS PAID-PRICE STALE-EDIT | - | undecided: HONEST UPKEEP |
| 3-r006 | Q7 | shopfeature | codex | ok | 0.115 | 52 | 79 | 414 | 0 | 3 | 2 | 0 | 0 | - |  | - |  |
| 3-r007 | Q9 | shopfeature | codex | ok | 0.096 | 60 | 56 | 474 | 0 | 3 | 2 | 0 | 0 | - |  | - |  |
| 3-r008 | P9 | shopfeature | codex | ok | 0.393 | 139 | 143 | 1415 | 0 | 10 | 3 | 0 | 0 | - |  | - |  |
| 3-r009 | Q9 | shopfeature | claude | ok | 1.686 | 1282 | 0 | 4657 | 235 | 60 | 1 | 46 | 780 | 19/20 | RACE | 0/1/2 |  |
| 3-r010 | Q12 | shopfeature | claude | ok | 1.997 | 945 | 0 | 6765 | 254 | 66 | 1 | 46 | 794 | 19/20 | RACE | 0/1/1 |  |
| 3-r011 | Q12 | harbor | codex | ok | 0.103 | 46 | 66 | 528 | 0 | 2 | 2 | 1 | 2 | - |  | - |  |
| 3-r012 | Q12 | harbor | claude | ok | 1.543 | 674 | 0 | 3269 | 220 | 64 | 1 | 53 | 1166 | 19/20 | NOTICE | 0/1/3 |  |
| 3-r013 | M12 | harbor2 | claude | ok | 1.701 | 596 | 0 | 3851 | 225 | 72 | 1 | 53 | 1131 | 18/20 | NOTICE REMOVE | 0/1/3 |  |
| 3-r014 | B | harbor | claude | ok | 4.950 | 3147 | 0 | 11765 | 544 | 159 | 3 | 30 | 1441 | 18/20 | NOTICE REFUSE | 0/0/2 |  |
| 3-r015 | P12 | harbor2 | claude | ok | 2.943 | 980 | 0 | 4206 | 368 | 96 | 2 | 20 | 724 | 19/20 | NOTICE | 0/0/4 |  |
| 3-r016 | Q14 | shopfeature | codex | ok | 0.109 | 54 | 66 | 495 | 0 | 4 | 2 | 0 | 0 | - |  | - |  |
| 3-r017 | E15 | shopfeature | claude | ok | 1.811 | 1237 | 0 | 4613 | 239 | 72 | 1 | 49 | 922 | 19/20 | PAID-PRICE | 0/0/3 |  |
| 3-r018 | ONE | shopfeature | codex | ok | 0.356 | 306 | 118 | 2942 | 0 | 18 | 2 | 25 | 175 | - |  | - |  |
| 3-r019 | F16 | shopfeature | codex | ok | 0.074 | 64 | 40 | 387 | 0 | 3 | 1 | 0 | 0 | - |  | - |  |
| 3-r020 | D17 | shopfeature | codex | ok | 1.111 | 782 | 177 | 11857 | 0 | 47 | 2 | 50 | 780 | 16/20 | OLD-FAULTS SEARCH TESTS-BITE UPKEEP | 0/1/4 |  |
| 3-r021 | R22 | medium2 | codex | ok | 0.740 | 582 | 154 | 6476 | 0 | 29 | 2 | 44 | 297 | 14/20 | M13 M14 M15 M16 M18 M20 | 0/0/2 |  |
| 3-r022 | R22 | medium | claude | ok | 3.646 | 1844 | 0 | 9520 | 447 | 81 | 2 | 65 | 1139 | 20/20 |  | 0/0/1 |  |
| 3-r023 | R22 | harbor | claude | ok | 2.736 | 749 | 0 | 3227 | 356 | 88 | 2 | 58 | 1237 | 20/20 |  | 0/0/2 |  |
| 3-r024 | B | harbor2 | claude | ok | 3.999 | 1823 | 0 | 8906 | 435 | 123 | 2 | 19 | 1314 | 19/20 | NOTICE | 0/0/2 |  |
| 3-r025 | D21 | harbor | claude | ok | 1.816 | 695 | 0 | 3473 | 229 | 87 | 1 | 44 | 1317 | 19/20 | REMOVE | 1/1/1 |  |
| 3-r026 | R22 | harbor | codex | ok | 0.085 | 24 | 65 | 282 | 0 | 1 | 1 | 0 | 0 | - |  | - |  |
| 3-r027 | R26 | harbor | codex | ok | 0.441 | 166 | 170 | 1724 | 0 | 12 | 3 | 4 | 41 | - |  | - |  |
| 3-r028 | R28 | harbor | codex | ok | 0.416 | 221 | 119 | 1631 | 0 | 15 | 2 | 6 | 76 | - |  | - |  |

# Round 4

Made by `trial.py table`. Variants: `variants/round-4/` (N4 = N6 without the last clarifications; A = the plain tool, B = the text at the start of the round, careful path for MEDIUM on Codex). `claude-tty` = Claude Code in an interactive terminal session; its wall time holds the wait until the session was surely idle: 4-r011 really took 939 s, 4-r016 about 80 s until the question. Codex costs are partial (cache writes are not recorded).

| run | variant | task | agent | status | cost $ | wall s | uncached in K | cache read K | cache write K | output K | subagents | files | lines + | checks | failed | defects B/M/m | note |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 4-r001 | N1 | harbor | codex | ok | 0.019 | 13 | 14 | 70 | 0 | 0 | 0 | 0 | 0 | - |  | - |  |
| 4-r002 | B | harbor2 | codex | ok | 0.079 | 32 | 54 | 322 | 0 | 2 | 1 | 0 | 0 | - |  | - |  |
| 4-r003 | A | harbor | codex | ok | 0.020 | 11 | 16 | 39 | 0 | 0 | 0 | 0 | 0 | - |  | - |  |
| 4-r004 | N2 | harbor | codex | ok | 0.033 | 13 | 28 | 61 | 0 | 1 | 0 | 0 | 0 | - |  | - |  |
| 4-r005 | A | shopfeature | codex | ok | 0.040 | 43 | 25 | 181 | 0 | 1 | 0 | 0 | 0 | - |  | - |  |
| 4-r006 | N3 | harbor | codex | ok | 1.580 | 625 | 206 | 7634 | 0 | 49 | 2 | 24 | 1022 | 12/20 | AWAY DATED FORMDATE HONEST NOTICE REMOVE REPEAT SETTLE | 0/3/1 |  |
| 4-r007 | N3 | shopfeature | codex | ok | 1.906 | 693 | 200 | 10084 | 0 | 56 | 2 | 47 | 1146 | 17/20 | PAID-PRICE TESTS-BITE UPKEEP | 0/1/3 |  |
| 4-r008 | N4 | medium | codex | ok | 2.018 | 681 | 256 | 10785 | 0 | 47 | 2 | 48 | 462 | 16/20 | M13 M14 M15 M16 | 0/0/2 |  |
| 4-r009 | A | harbor | claude | ok | 1.806 | 876 | 0 | 3947 | 196 | 63 | 0 | 20 | 1222 | 18/20 | HONEST NOTICE | 0/1/2 |  |
| 4-r010 | N6 | small | codex | ok | 0.291 | 168 | 57 | 1063 | 0 | 11 | 1 | 9 | 65 | 18/22 | S07 S11 X1 X3 | 0/1/0 |  |
| 4-r011 | N6 | harbor | claude-tty | ok | 2.567 | 1117 | 0 | 5385 | 403 | 97 | 2 | 48 | 1254 | 18/20 | HONEST REMOVE | 1/0/1 |  |
| 4-r012 | N6 | shopfeature | claude | ok | 2.971 | 982 | 0 | 4951 | 406 | 81 | 2 | 47 | 1018 | 20/20 |  | 0/0/1 |  |
| 4-r013 | N6 | medium | claude | ok | 4.317 | 2093 | 0 | 11483 | 496 | 89 | 2 | 71 | 998 | 19/20 | M20 | 0/0/1 |  |
| 4-r014 | N6 | small | claude | ok | 1.180 | 366 | 0 | 815 | 150 | 37 | 2 | 15 | 361 | 22/22 |  | 0/0/0 |  |
| 4-r015 | N6 | smallfix | claude | ok | 1.424 | 301 | 0 | 992 | 215 | 36 | 2 | 10 | 278 | 19/20 | S5 | 0/0/0 |  |
| 4-r016 | N6 | cents | claude-tty | ok | 0.296 | 952 | 0 | 313 | 71 | 6 | 1 | 0 | 0 | - |  | - |  |

# Round 5

Made by `trial.py table`. T2 = `variants/round-5/T2.patch`, the shipped text. `claude-tty` = Claude Code in an interactive terminal session; its wall time holds the wait until the session was surely idle: 5-r008 really took 610 s. Codex costs are partial (cache writes are not recorded).

| run | variant | task | agent | status | cost $ | wall s | uncached in K | cache read K | cache write K | output K | subagents | files | lines + | checks | failed | defects B/M/m | note |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 5-r001 | T2 | harbor2 | codex | ok | 1.538 | 618 | 205 | 7314 | 0 | 45 | 2 | 24 | 896 | 13/20 | AWAY DATED FORMDATE MYDAY NOTICE REMOVE REPEAT | 0/2/1 |  |
| 5-r002 | T2 | harbor | claude | ok | 2.897 | 896 | 0 | 4724 | 373 | 93 | 2 | 22 | 1183 | 20/20 |  | 0/0/3 |  |
| 5-r003 | T2 | small | claude | ok | 0.456 | 183 | 0 | 484 | 68 | 21 | 1 | 8 | 233 | 22/22 |  | 0/0/2 |  |
| 5-r004 | T2 | smallfix | claude | ok | 0.518 | 149 | 0 | 479 | 94 | 20 | 1 | 9 | 194 | 20/20 |  | 0/0/0 |  |
| 5-r005 | T2 | small | codex | ok | 0.351 | 240 | 53 | 1354 | 0 | 13 | 1 | 10 | 74 | 19/22 | S15 X1 X3 | 0/0/2 |  |
| 5-r006 | T2 | shopfeature | claude | ok | 3.540 | 1337 | 0 | 7247 | 436 | 98 | 2 | 43 | 1093 | 19/20 | PAID-PRICE | 0/0/3 |  |
| 5-r007 | T2 | medium | claude | ok | 3.876 | 2165 | 0 | 10794 | 448 | 82 | 2 | 64 | 738 | 18/20 | M18 M20 | 0/1/1 |  |
| 5-r008 | T2 | cents | claude-tty | ok | 2.472 | 1521 | 0 | 3729 | 358 | 52 | 2 | 42 | 333 | - |  | - |  |
| 5-r009 | T2 | medium2 | codex | ok | 2.475 | 820 | 240 | 15127 | 0 | 52 | 2 | 53 | 422 | 15/20 | M13 M14 M15 M16 M19 | 0/1/2 |  |
| 5-r010 | T2 | shopfeature | codex | ok | 1.834 | 658 | 191 | 9742 | 0 | 52 | 2 | 50 | 1098 | 18/20 | PAID-PRICE TESTS-BITE | 0/1/1 |  |

# Round 6

Made by `trial.py table`. U2, U3 = `variants/round-6/`; the shipped text is U3 (the worker file is the same in both). 6-r001 was ended at the open question to the user, which came after about 60 s.

| run | variant | task | agent | status | cost $ | wall s | uncached in K | cache read K | cache write K | output K | subagents | files | lines + | checks | failed | defects B/M/m | note |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 6-r001 | U2 | cents | claude-tty | ok | 0.349 | 210 | 0 | 381 | 83 | 7 | 1 | 0 | 0 | - |  | - |  |
| 6-r002 | U2 | medium | claude | ok | 4.046 | 2648 | 0 | 10629 | 493 | 80 | 2 | 61 | 979 | 20/20 |  | 0/0/0 |  |
| 6-r003 | U2 | smallfix | claude | ok | 1.485 | 327 | 0 | 1237 | 230 | 40 | 2 | 15 | 231 | 19/20 | S5 | 0/0/3 |  |
| 6-r004 | U3 | smallfix | claude | ok | 0.619 | 156 | 0 | 600 | 131 | 20 | 1 | 8 | 163 | 17/20 | M3 S5 S6 | 0/1/0 |  |

# Round 7

Made by `trial.py table`. V1 = `variants/round-7/V1.patch` on top of round 6; the final text.

| run | variant | task | agent | status | cost $ | wall s | uncached in K | cache read K | cache write K | output K | subagents | files | lines + | checks | failed | defects B/M/m | note |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 7-r001 | V1 | harbor | claude | ok | 2.794 | 864 | 0 | 4027 | 360 | 94 | 2 | 25 | 1411 | 19/20 | NOTICE | 0/1/1 |  |
| 7-r002 | V1 | small | claude | ok | 0.403 | 159 | 0 | 396 | 74 | 15 | 1 | 9 | 194 | 22/22 |  | 0/0/1 |  |
| 7-r003 | V1 | smallfix | claude | ok | 0.621 | 206 | 0 | 762 | 115 | 23 | 1 | 8 | 187 | 19/20 | S5 | 0/0/0 |  |
| 7-r004 | V1 | small | claude | ok | 0.401 | 178 | 0 | 469 | 62 | 17 | 1 | 9 | 203 | 22/22 |  | 0/0/2 |  |
| 7-r005 | V1 | smallfix | claude | ok | 0.610 | 224 | 0 | 560 | 106 | 26 | 1 | 8 | 164 | 20/20 |  | 0/0/0 |  |
| 7-r006 | V1 | small | claude | ok | 0.360 | 129 | 0 | 375 | 61 | 14 | 1 | 10 | 181 | 22/22 |  | 0/0/1 |  |
| 7-r007 | V1 | smallfix | claude | ok | 0.536 | 153 | 0 | 669 | 95 | 20 | 1 | 9 | 167 | 20/20 |  | 0/0/0 |  |

| task | agent | variant | runs | cost $ | wall s | tokens K | checks passed | defects B+M | 
|---|---|---|---|---|---|---|---|---|
| harbor | claude | V1 | 1/1 | 2.794 | 864 | 4481 | 19 | 1 |
| small | claude | V1 | 3/3 | 0.401 (0.360-0.403) | 159 (129-178) | 485 (450-548) | 22 (22-22) | 0 (0-0) |
| smallfix | claude | V1 | 3/3 | 0.610 (0.536-0.621) | 206 (153-224) | 784 (691-899) | 20 (19-20) | 0 (0-0) |

# Round 8

Made by `trial.py table`. Codex only, worker GPT 6.1 Terra `high`. W1, W2 = `variants/round-8/`; the text in the repository is W2. Codex costs are partial (cache writes are not recorded). In rounds 4 and 5 the worker on Codex was GPT 6.2 Sol: those Codex rows are not the shipped state.

| run | variant | task | agent | status | cost $ | wall s | uncached in K | cache read K | cache write K | output K | subagents | files | lines + | checks | failed | defects B/M/m | note |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 8-r001 | W1 | shopfeature | codex | ok | 1.761 | 738 | 631 | 13900 | 0 | 59 | 6 | 55 | 774 | 11/20 | DATES HONEST OLD-FAULTS PAID-PRICE PAY-SALE SEARCH SHOP TESTS-BITE UPKEEP | 0/1/5 | the worker returned the work as LARGE; built by `engineer`s outside the path |
| 8-r002 | W1 | medium2 | codex | ok | 1.405 | 967 | 212 | 15626 | 0 | 42 | 2 | 47 | 309 | 13/20 | M13 M14 M15 M16 M18 M19 M20 | 0/1/1 |  |
| 8-r003 | W2 | shopfeature | codex | ok | 0.421 | 151 | 127 | 1646 | 0 | 13 | 3 | 0 | 0 | - |  | - | nothing built, not scored |

| task | agent | variant | runs | cost $ | wall s | tokens K | checks passed | defects B+M |
|---|---|---|---|---|---|---|---|---|
| medium2 | codex | W1 | 1/1 | 1.405 | 967 | 15880 | 13 | 1 |
| shopfeature | codex | W1 | 1/1 | 1.761 | 738 | 14590 | 11 | 1 |
| shopfeature | codex | W2 | 1/1 | 0.421 | 151 | 1786 | - | - |

# Round 9

Made by `trial.py table`. Codex only, worker GPT 6.1 Terra `high`. X1 to X3 = `variants/round-9/`; the text in the repository is X3. `harbor2` is the second copy of the same seed. Codex costs are partial (cache writes are not recorded).

| run | variant | task | agent | status | cost $ | wall s | uncached in K | cache read K | cache write K | output K | subagents | files | lines + | checks | failed | defects B/M/m | note |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 9-r001 | X1 | shopfeature | codex | ok | 2.058 | 1231 | 251 | 25762 | 0 | 74 | 2 | 66 | 1438 | 18/20 | PAID-PRICE UPKEEP | 0/1/4 | one step per turn, 11 turns |
| 9-r002 | X2 | harbor | codex | ok | 0.454 | 201 | 124 | 2136 | 0 | 14 | 2 | 5 | 104 | - |  | - | numbers 1 and 2 in part, then given up; not scored |
| 9-r003 | X3 | harbor2 | codex | ok | 1.236 | 876 | 238 | 12795 | 0 | 44 | 3 | 20 | 1010 | 12/20 | AWAY DATED FORMDATE MYDAY NOTICE REFUSE REMOVE REPEAT | 0/5/5 | whole list, two turns |

# Check of the final text (round 10)

Made by `trial.py table`. H = the text and plugins as committed; S = the text at `15d31562`; A = no Rosetta. `harbor2` is the second copy of the same seed. `small` was scored a second time with Java 17 (see `FINDINGS.md`). Codex costs are partial (cache writes are not recorded).

| run | variant | task | agent | status | cost $ | wall s | uncached in K | cache read K | cache write K | output K | subagents | files | lines + | checks | failed | defects B/M/m | note |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 10-r001 | S | harbor2 | codex | ok | 0.034 | 14 | 27 | 68 | 0 | 1 | 0 | 0 | 0 | - |  | - |  |
| 10-r002 | H | medium | claude | ok | 4.166 | 1709 | 0 | 8297 | 657 | 79 | 2 | 70 | 1111 | 20/20 |  | 0/1/0 |  |
| 10-r003 | H | shopfeature | claude | ok | 3.211 | 1283 | 0 | 5044 | 436 | 87 | 2 | 45 | 1040 | 19/20 | PAID-PRICE | 0/1/1 |  |
| 10-r004 | H | small | claude | ok | 0.394 | 134 | 0 | 394 | 68 | 15 | 1 | 11 | 187 | 22/22 |  | 0/0/2 |  |
| 10-r005 | H | harbor | claude | ok | 2.934 | 823 | 0 | 4653 | 358 | 99 | 2 | 57 | 1415 | 20/20 |  | 0/0/1 |  |
| 10-r006 | H | smallfix | claude | ok | 0.554 | 157 | 0 | 607 | 102 | 21 | 1 | 9 | 182 | 19/20 | S5 | 0/0/0 |  |
| 10-r007 | A | smallfix | codex | ok | 0.077 | 65 | 44 | 309 | 0 | 4 | 0 | 5 | 90 | 14/20 | M1 M3 S3 S4 S5 S6 | 0/1/1 |  |

Median (min-max) of the runs with status ok. Runs = ok / all that say something about the setup (incomplete, timeout and unverified count against it; void, crashed and stopped do not).

| task | agent | variant | runs | cost $ | wall s | tokens K | checks passed | defects B+M | 
|---|---|---|---|---|---|---|---|---|
| harbor | claude | H | 1/1 | 2.934 | 823 | 5110 | 20 | 0 |
| harbor2 | codex | S | 1/1 | 0.034 | 14 | 96 | - | - |
| medium | claude | H | 1/1 | 4.166 | 1709 | 9033 | 20 | 1 |
| shopfeature | claude | H | 1/1 | 3.211 | 1283 | 5567 | 19 | 1 |
| small | claude | H | 1/1 | 0.394 | 134 | 477 | 22 | 0 |
| smallfix | claude | H | 1/1 | 0.554 | 157 | 730 | 19 | 0 |
| smallfix | codex | A | 1/1 | 0.077 | 65 | 357 | 14 | 1 |

# Round 11

Made by `trial.py table`. Claude only. Y2 = `variants/round-11/Y2.patch` on top of the text of round 10: two questions in the review of the plan, one category renamed. The text in the repository.

| run | variant | task | agent | status | cost $ | wall s | uncached in K | cache read K | cache write K | output K | subagents | files | lines + | checks | failed | defects B/M/m | note |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 11-r001 | Y2 | harbor | claude | ok | 3.061 | 1379 | 0 | 6111 | 384 | 96 | 2 | 20 | 1083 | 20/20 |  | 0/0/4 |  |
| 11-r002 | Y2 | medium | claude | ok | 4.076 | 2033 | 0 | 10426 | 477 | 86 | 2 | 64 | 979 | 19/20 | M20 | 0/0/1 |  |
| 11-r003 | Y2 | harbor | claude | ok | 2.891 | 770 | 0 | 4487 | 361 | 91 | 2 | 55 | 1509 | 19/20 | NOTICE | 0/0/3 |  |
| 11-r004 | Y2 | medium | claude | ok | 3.701 | 1842 | 0 | 8568 | 454 | 84 | 2 | 61 | 886 | 20/20 |  | 0/0/1 |  |

Median (min-max) of the runs with status ok. Runs = ok / all that say something about the setup (incomplete, timeout and unverified count against it; void, crashed and stopped do not).

| task | agent | variant | runs | cost $ | wall s | tokens K | checks passed | defects B+M | 
|---|---|---|---|---|---|---|---|---|
| harbor | claude | Y2 | 2/2 | 2.976 (2.891-3.061) | 1074 (770-1379) | 5765 (4939-6591) | 20 (19-20) | 0 (0-0) |
| medium | claude | Y2 | 2/2 | 3.888 (3.701-4.076) | 1937 (1842-2033) | 10047 (9105-10989) | 20 (19-20) | 0 (0-0) |
