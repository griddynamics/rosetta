# S0 handoff — perf gate (green)

## Delivered (all under src/rosettify)
- `src/commands/transcript/session/line-reader.ts`: `readLines(path, {start?, end?, startLine?})` -> `AsyncGenerator<Line>`; `Line {text, line, offset, last, complete}`.
  - Byte 0x0A split over Buffers, byte offsets, trailing `\r` stripped on complete lines only, flag `r`.
  - `end` = exclusive byte offset (line cut by `end` is `complete:false`). `line` is 1-based from `startLine` (default 1); `start` must be a line start.
  - ADDITIVE vs SPECS §3: `end`, `startLine` options, exported `ReadLinesOptions`. SPECS names the file `T/session/line-reader.ts` (S2 in its comment); it lives here as S0 per the session file.
- `tests/fixtures/transcript/{ids,large}.ts`; `tests/perf/{rss-harness,rss-bare.perf}.ts`; `vitest.perf.config.ts`; `tsconfig.tests.json`; scripts `typecheck:tests`, `pretest:perf` (build), `test:perf`.
- `tests/unit/transcript/foundation/line-reader.test.ts` (18 tests; reader 100% lines, 96.9% branches).
- Harness API for later sessions: `runChild(body, args)` (body = ESM code, `DIST` file-URL prefix, returns `{extra, keep}`), `runIdleChild()`, `runBareChild(files, retainEvery)`.

## Numbers (bare loop: readLines + JSON.parse, nothing retained; 3 runs, ratio 1.257-1.269)
- Fixtures: 16.7 MB / 3,524 lines vs 181.4 MB / 30,611 lines, 98 files each (about 6 KB per line, tail capped at 300 KB).
- maxRSS: idle 48.3 MB; small 56.5 MB; large 71.5 MB; ratio 1.265 (limit 1.5).
- heapUsed after gc: idle 4.17 MB; small 4.59; large 4.66 MB; delta 0.42 / 0.49 MB.
- Heap bound fixed for the BARE loop: absolute 8 MB, growth delta184 <= 2 x delta18 + 8 MB. SPECS default 32 MB stays for extract/dig/lookup (S6/S7 set theirs).
- Negative control (retain ~10% parsed): delta18 2.12 MB, delta184 18.92 MB; fails both absolute (8 MB) and growth checks.
- Perf test wall time ~1.7 s total.

## Machine
Apple M4, 10 cores, 24 GB RAM, macOS 27.2.1 (Darwin 27.2.0), Node v24.22.1.

## For next sessions
- `tsconfig.tests.json` includes only transcript test paths + `src` (DEVIATION: SPECS says `tests/**`). The 60 existing `tests/**` type errors (plan/specs tests, 18 files, pre-existing) make that impossible without editing files S0 does not own. Widen to `tests/**/*.ts` once those are fixed (orchestrator decision).
- Ratio is dominated by the ~48 MB Node baseline; the largest-line scale must stay the same in both fixtures (tail capped), otherwise the larger run sees more outlier lines.
- Generated fixtures live in `os.tmpdir()/rosettify-large-*` and are removed in `afterAll`.
