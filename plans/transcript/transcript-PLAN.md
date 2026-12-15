# transcript — Plan (HOW)

WHAT: `plans/transcript/transcript-SPECS.md` (SPECS). Design: `plans/transcript/architecture-notes.md` (AN; §3.4 superseded by SPECS §4.1). Contract: `docs/REQUIREMENTS/rosettify/TRANSCRIPT.md` (54 units, Approved). Coding-flow size LARGE. Revision 1 applies review `agents/TEMP/transcript/review-plan-1.md`. Handoff index: `plans/transcript/HANDOFF.md`.

## Read first (every session)
1. `AGENTS.md`; `docs/ARCHITECTURE.md` § Rosettify. `src/rosettify/CODEMAP.md` is stale; trust the tree.
2. Your session file, then the SPECS and AN sections it names.
3. The FR-TRNS units listed in your session file, full text.
4. `agents/MEMORY.md`: "Adding A Command Input Field…", "E2E Tests Spawn The Built dist Binary", "Requirement IDs And Internal Refs Belong In Code Comments Only", "Per-Vocabulary Processors…".

## Governing rules (one line each)
- Requirements are the contract; no scope without an FR id; ids in code comments and test titles only (`requirements-use`; FR-ARCH-0016).
- Tables are data; S10 edits them without re-approval and logs every change (FR-TRNS-0031, 0036).
- No real session content in the repo (NFR-TRNS-0003). The real-content scan test runs from S1. Loop and held-out artifacts stay in `agents/TEMP/transcript/` (gitignored) or outside the repo.
- Delegates never touch stdio (FR-ARCH-0004/0008). No new runtime dependency (NFR-STAB-0002). Paths via `node:path` (NFR-PORT-0001).
- The branch is shared. Commit only when the user asks; stage own paths only. No other state-changing git.
- Version 3.4.0 (D1) is set once, in S14.
- Every session's done list includes its handoff and an update of `agents/TEMP/transcript/coding-flow-state.md`.
- **Declared deviation (user-approved, P-05):** coding-flow phase 7 says "Tests excluded"; here each implementation session writes the tests for its own code. S11 (phase tests/review_tests) tops up and reviews.

## Gates
- **Full gate** (sequential sessions; the orchestrator at group joins): `cd src/rosettify && npm run typecheck && npm run typecheck:tests && npm run build && npm test`, plus a coverage report for own paths. S6a, S6b, S7 and S9 add `npm run test:perf`. From S9: `npm run test:coverage` ≥ 90/90.
- **In-group gate** (parallel groups share one tree and one `dist`):
  - `npx vitest run <own test paths>`;
  - `npx tsc --noEmit -p tsconfig.json 2>&1 | grep -E '<own paths>'` and the same with `-p tsconfig.tests.json` must print nothing.
  - No `npm test` or `npm run build` inside a group.
- **Worktrees** are not used (commits are user-gated).

## Contract patch path (P-01)
- The contract (`T/types.ts`, `T/dialects/types.ts`) is drafted in S1/S3a/S3b, proven on real data in S4 (Claude) and S5 (Codex), and frozen at the end of S5.
- During G3 (S8a ∥ S8b) S8a is the only session allowed to patch it (additive only, whole-package typecheck). S8b sends a request through the orchestrator, which forwards it to S8a and resumes S8b after the patch lands.

## Records
- Session handoffs: `plans/transcript/sessions/S<n>-handoff.md` (≤ 30 lines).
- Loop memory: `agents/TEMP/transcript/loop/LOOP-LOG.md`.
- Held-out questions: `agents/TEMP/transcript/heldout/questions/`. Keys: outside the repo, path known only to O1 and the S12 scorer.

## File ownership
Each session file lists "Owns". Sequential sessions may edit earlier files; ownership binds inside parallel groups.
- G2 (done) = S3a ∥ S3c. S3b, S3d, S3e are sequential (they register collectors in `engine/analyzer.ts`); diagnostics state lives in `engine/diag/**`.
- Former G2 text: S3a ∥ S3c, then S3b ∥ S3c: S3c owns `T/heuristics/**`, `T/tables/{shell,files}.ts`; S3a/S3b own `engine/{run,analyzer,copies}.ts`, the contract and the fake dialect.
- G3 = S8a ∥ S8b: own dialect, table, sidecar/sqlite, fixture and tests. Frozen: `T/engine/**`, `T/heuristics/**`, `T/dialects/index.ts`; the contract only via S8a. Tests import their own dialect module directly.
- O1 writes outside `src/` only; it may run alongside anything.
- `tests/fixtures/transcript/ids.ts` belongs to S0; all other sessions import it.

## Sessions

| # | Session | Coding-flow phase | Depends on | Parallel with | Est. LOC src / tests |
|---|---|---|---|---|---|
| O1 | [oracle prep (messages Qs, held-out keys)](sessions/O1-oracle-prep.md) | prerequisite for 9/13 | — | any | scripts in TEMP |
| S0 | [perf gate](sessions/S0-perf-gate.md) | implementation | — | O1 | 500 / 450 |
| S1 | [wiring, 6 layers, output types](sessions/S1-wiring.md) | implementation | S0 | O1 | 1,400 / 1,100 |
| S2 | [pure modules](sessions/S2-pure-modules.md) | implementation | S1 | O1 | 800 / 900 |
| S3a | [engine run + analyzer core](sessions/S3a-engine-run.md) | implementation | S2 | S3c | 800 / 700 |
| S3b | [contract additions, copies, aggregates, stats/facets counts](sessions/S3b-engine-state.md) | implementation | S3a, S3c | — | 750 / 700 |
| S3d | [diagnostics A: roles, output chars, context jumps, time, cache, assistant text](sessions/S3d-diag-calls.md) | implementation | S3b | — | 850 / 850 |
| S3e | [diagnostics B: repetition, signatures, interventions, delegation, ledger, instructions, outcome](sessions/S3e-diag-patterns.md) | implementation | S3d | — | 900 / 900 |
| S3c | [heuristics](sessions/S3c-heuristics.md) (done) | implementation | S2 | S3a | 650 / 800 |
| S4 | [Claude vertical slice (+ diagnostics facts)](sessions/S4-claude-slice.md) | implementation | S3e | O1 | 1,000 / 1,050 |
| S5 | [Codex + contract freeze](sessions/S5-codex.md) | implementation | S4 | O1 | 800 / 1,000 |
| S6a | [overview rows, stats/facets, sections, extract + perf](sessions/S6a-overview-extract.md) | implementation | S5 | O1 | 750 / 800 |
| S6b | [diagnostics shaping, 8-step cut, uncut part](sessions/S6b-diagnostics-budget.md) | implementation | S6a | O1 | 650 / 750 |
| S7 | [dig + lookup (+ instruction text) + perf](sessions/S7-dig-lookup.md) | implementation | S6b | O1 | 650 / 800 |
| S7b | [lookup probes + tool/role filters (stage 2)](sessions/S7b-lookup-probes.md) | implementation | S7 | O1 | 650 / 750 |
| S8a | [copilot cli + vscode (contract-patch owner)](sessions/S8a-copilot.md) | implementation | S7b | S8b | 850 / 1,000 |
| S8b | [cursor + sqlite](sessions/S8b-cursor.md) | implementation | S7b | S8a | 500 / 650 |
| S9 | [integration + coverage](sessions/S9-integration.md) | implementation (close) | S8a, S8b | — | 150 / 1,500 |
| R1 | [code review](sessions/R1-review-code.md) | review_code | S9 | — | fixes |
| G-loop | user confirms the S10 exit numbers | gate | R1 | — | — |
| S10 | [real-session loop (orchestrator-driven)](sessions/S10-real-session-loop.md) | impl_validation | G-loop, O1 | — (alone) | tables + fixes |
| V1 | [validator: spec coverage + local runs](sessions/V1-validate-impl.md) | impl_validation | S10 | — | report |
| H1 | user review of the implementation | user_review_impl | V1 | — | — |
| S11 | [tests + test review](sessions/S11-tests.md) | tests, review_tests | H1 | — | ~500 tests |
| S12 | [held-out sufficiency + methodology](sessions/S12-sufficiency-review.md) | final_validation | S11, O1 | — | report |
| S13 | [optimize-harness integration](sessions/S13-harness-integration.md) | final_validation | S12, H-review | — | skill text |
| S14 | [docs, status, version, pre-commit](sessions/S14-docs-release.md) | final_validation | S13 | — (alone) | docs |
| V2 | [final validator](sessions/V2-final-validation.md) | final_validation | S14 | — | report |

- Unlisted pairs are sequential. Parallelism is valid only because the paired sessions share no files (above).
- S7b owns `T/probes.ts`, `T/engine/probe-sink.ts` and extends `T/lookup.ts` and the 6 input layers; it runs alone, before G3.
- Totals ≈ 11.9k src / 14.0k tests (diagnostics units add ~2.1k src). S5 grows to ~950 src with diagnostics facts; S8a ~1,000.

## HITL gates (`hitl` skill)

| Gate | When | User decides |
|---|---|---|
| H0 | done (plan review) | §11 amendments approved; P-05 deviation accepted; dig default 32000 |
| G-perf | S0 / S3b / S6 / S7, if a perf check fails | change approach / amend NFR-TRNS-0002 |
| G-loop | before S10 | exit numbers (default ≥ 95%, 0 invented, 2 stale iterations, max 6) |
| H1 | after V1 | accept the implementation; loop residuals |
| H-limits | end of S10 | NFR-TRNS-0002 limits from local numbers (runner spec recorded), or a user-approved push for CI numbers first |
| H-cursor | S10, if a reliable bubble key exists | per-entry SQLite linking (FR-TRNS-0021) |
| H-review | end of S12 | which recommendations S13 applies |
| H-scripts | S13 | delete or keep `optimize-harness/assets/*.py` |
| H-final | after V2 | final coverage approval; commit/PR only on request |

## Exit
- All 54 units are Implemented with notes.
- `pre_commit.py` passes.
- V2 report is clean.
- H-final is approved.

## Orchestrator additions (fully autonomous run; advisor-validated)
- HITL gates above are decided by the orchestrator per `transcript-INTENT.md` (autonomy lines); advisor validates. No commit/push.
- Approved unit contradicted by real data: code follows the raw file; amend the unit to Draft (approved_by empty), log in CHANGES.md, list for the user.
- S10: re-check every miss against the raw file before any table change; log answer-key corrections separately from tool fixes. Record the byte size of every default extract and dig result; report results over ~30 KB (harness spill); do not change approved budgets.
- S12: add a job trial: a fresh agent performs the optimize-harness per-changed-line trace (expected → observed → verdict, with refs) on a Rosetta-run session using ONLY `rosettify transcript`, and lists what it could not determine.
- S13 (user): fully integrate `rosettify transcript` into optimize-harness and DELETE `assets/*.py` (metrics, phasecost, docdiag). Dollars: skill computes from transcript tokens × prices in the run METHOD.md. SKILL.md holds another author's uncommitted lines — keep them; advisor check with exact before/after before each edit.
- Exit (user): diagnosing harness issues with the tool must be easy and clear. The S12 job trial is the gate: if the fresh agent struggles, misses causes, or needs raw files, record why, improve tool (within approved requirements; else Draft amendment) and skill, and repeat the trial (max 3 rounds; residuals listed).
- S14: snapshot `git status --porcelain` before `pre_commit.py` and compare after; never restore, stash or check out paths not ours; report unexpected diffs. Add a sanitised format reference under `docs/REQUIREMENTS/rosettify/assets/` (placeholders, no real ids) and repoint TRANSCRIPT.md citations from `agents/TEMP` to it, meaning unchanged.
- User addition: FR-TRNS-0074 (extract `stats` + `facets`) and FR-TRNS-0071 uncut-part amendment (both Draft, implemented per user request). S3b computes the counts in the aggregate state (raw records, area-aware); S6a shapes `stats`/`facets` in the extract output; S6b keeps them in the uncut part (8-step cut). SPECS §6.6 holds the output shape. S12 job trial must use facets.
- Known red (perf): `tests/perf/extract.perf.ts` RSS-ratio test (NFR-TRNS-0002 1.5x) measured 1.89–1.94 after the retention fix. It stays unchanged and red — no skip, no expected-fail, no V8 flags, no CI perf job while red. Later sessions treat ONLY this test as known red and stop on any NEW perf failure (peak-live bound included: never raise it; find what was added). Numbers + breakdown go to NFR-TRNS-0002 implementationNotes; re-statement proposal listed for the user.
- S9 fix list (from S8b, engine was frozen in G3): (1) tests/unit/transcript/wiring/resolve.test.ts "placeholder dialects throw" — update/remove now that all dialects exist; (2) thread rows carry `subtree.tokens: {}` on cursor — omit token fields when not recorded (FR-TRNS-0070.AC2); (3) `effectiveTable` marks `model` recorded when include_sqlite is on even if the DB was unavailable — record only when values were read (FR-TRNS-0021.AC2); (4) no `<timestamp>` tags → start/end omitted without a not_recorded warning — add it (FR-TRNS-0070); (5) failure-signature path masking turns "aborted/interrupted" into a path — require a path-like token (FR-TRNS-0079). Also: 137 Claude Agent calls vs 97 subagent files on <claude-large> — explain in S10.
- S9 fix list (from S8a): (6) engine/dig-emit.ts calls `dialect.recordAt` when present (VS Code dig returns the replayed part, FR-TRNS-0042/0091); (7) extract ROW_METRICS adds session_name, summary, client, workspace_folder so FR-TRNS-0023.AC3 not_recorded warnings emit; (8) copilot CLI session token sum from shutdown records (`state.session`) reaches extract session/thread output (FR-TRNS-0068.AC3); (9) idle after the last turn's end is not active time (classify as wait_user or exclude; FR-TRNS-0077); (10) copilot dialect branch coverage to ≥90.
