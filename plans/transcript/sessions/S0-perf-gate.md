# S0 — Perf gate (first code session)

- **Depends on:** —
- **Parallel:** no.
- **Executor:** engineer (sonnet).
- **Gate:** full (PLAN).

## Goal
Prove that streaming read + parse holds NFR-TRNS-0002, with checks that can fail, before anything else is built.

## Owns
- `src/rosettify/src/commands/transcript/session/line-reader.ts`
- `src/rosettify/tests/fixtures/transcript/{ids,large}.ts`
- `src/rosettify/tests/perf/{rss-harness,rss-bare.perf}.ts`
- `src/rosettify/vitest.perf.config.ts`
- `src/rosettify/tsconfig.tests.json`
- `src/rosettify/package.json` (scripts `test:perf`, `pretest:perf` = build, `typecheck:tests`)
- `src/rosettify/tests/unit/transcript/foundation/line-reader.test.ts`

## Inputs
- SPECS §2 (`transcript-SPECS.md:26-39`), §3 `readLines` (`:44-86`), §9 perf/typecheck (`:412-445`).
- AN §3.7 (`architecture-notes.md:221-241`).
- `agents/TEMP/transcript/formats-claude.md` §1-2, §5, §10, §13 (shape: main 5,196 lines / 16.6 MB + 97 subagents / 167.3 MB).

## Do
1. **`readLines(path, {start?, end?})`.**
   - Split on byte 0x0A over Buffers; byte offsets; strip trailing `\r`.
   - The last line is `complete: false` when the file has no trailing `\n`.
   - `end` caps the read (used by dig pass 2).
   - Flag `r` only.
2. **`ids.ts`:** deterministic synthetic UUIDs (pattern `00000000-0000-4000-8000-…`). **`large.ts`:** Claude-shaped generator to a target byte size in `os.tmpdir()`.
3. **`rss-harness.ts`.** Child process runner (imports `dist/`). It reports `process.resourceUsage().maxRSS` and `heapUsed` after `gc()` (`--expose-gc`), plus an idle-baseline child.
4. **`rss-bare.perf.ts`:**
   - `readLines` + `JSON.parse` over 18 MB and 184 MB: assert maxRSS ratio ≤ 1.5 and the supplementary heap check (SPECS §9).
   - A negative control that retains ~10% of lines MUST fail the supplementary check.
   - Fix the absolute heap bound here and record it.
5. **`tsconfig.tests.json` + `typecheck:tests`.**

## Escalate (G-perf)
If the ratio or the heap check fails on the bare loop: STOP, record, and report to the orchestrator. The user decides.

## Done when
- full gate green;
- `npm run test:perf` prints RSS, heap, ratio and the negative-control failure;
- `S0-handoff.md` records the numbers, the heap bound and the machine spec (CPU, RAM, OS, Node).

## Checklist
- [ ] Line-reader tests: CRLF, multibyte across chunks, incomplete last line, `start`/`end`, empty file, `path.win32` not needed here.
- [ ] Generated fixtures deleted after runs.
- [ ] Coverage report for own paths.
- [ ] `coding-flow-state.md` updated.

FR: NFR-TRNS-0002 (gate), NFR-TRNS-0003, FR-TRNS-0037 (incomplete last line), FR-TRNS-0091 (`end` cap).
