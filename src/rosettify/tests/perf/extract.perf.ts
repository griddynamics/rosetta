/**
 * Perf gate G-perf, extract on the 18 MB and 184 MB Claude-shaped fixtures. NFR-TRNS-0002.
 * Assertion of record: maxRSS(184 MB) / maxRSS(18 MB) <= 1.5, each in a child process running `cmdExtract`
 * from the built dist. Supplementary: heapUsed after gc() with the result kept alive, minus the idle
 * baseline, stays within HEAP_BOUND_MB (SPECS section 9 default: 32 MB).
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createLargeSession, removeLargeSession, type LargeSession } from "../fixtures/transcript/large.js";
import { runChild, runIdleChild, runSampledExtractChild, MB, type ChildReport } from "./rss-harness.js";

const SMALL_BYTES = 18 * MB;
const LARGE_BYTES = 184 * MB;
const THREADS = 98;
const HEAP_BOUND_MB = 32;
const RSS_RATIO_MAX = 1.5;
/** Peak live heap (sampled after gc every 2000 records) over the idle baseline. Absolute, and growth over the 18 MB run. */
const PEAK_LIVE_ABS_MB = 40;
const PEAK_LIVE_GROWTH_MB = 16;
const mb = (n: number): number => Math.round((n / MB) * 100) / 100;

function runExtractChild(file: string): ChildReport {
  return runChild(
    `const { resolveParams } = await import(DIST + "commands/transcript/params.js");
     const { cmdExtract } = await import(DIST + "commands/transcript/extract.js");
     const p = resolveParams({ subcommand: "extract", agent: "claude", path: args[0] }, "extract");
     const t0 = Date.now();
     const env = await cmdExtract(p);
     return { extra: { ok: env.ok, ms: Date.now() - t0, resultBytes: env.ok ? JSON.stringify(env.result).length : 0 }, keep: [env] };`,
    [file],
  );
}

describe("extract on large sessions, NFR-TRNS-0002", () => {
  let small: LargeSession;
  let large: LargeSession;
  let idle: ChildReport;

  beforeAll(() => {
    small = createLargeSession({ threads: THREADS, targetBytes: SMALL_BYTES });
    large = createLargeSession({ threads: THREADS, targetBytes: LARGE_BYTES });
    idle = runIdleChild();
  });

  afterAll(() => {
    if (small) removeLargeSession(small);
    if (large) removeLargeSession(large);
  });

  it("NFR-TRNS-0002.AC1: maxRSS ratio <= 1.5 and the heap stays bounded with the result kept", () => {
    const rs = runExtractChild(small.mainFile);
    const rl = runExtractChild(large.mainFile);
    const ratio = rl.maxRSSKb / rs.maxRSSKb;
    const deltaSmall = rs.heapUsed - idle.heapUsed;
    const deltaLarge = rl.heapUsed - idle.heapUsed;
    console.log(
      `extract RSS 18 MB run ${mb(rs.maxRSSKb * 1024)} MB | 184 MB run ${mb(rl.maxRSSKb * 1024)} MB | ratio ${ratio.toFixed(3)} (max ${RSS_RATIO_MAX}) | ` +
        `heap delta 18 MB ${mb(deltaSmall)} MB, 184 MB ${mb(deltaLarge)} MB (bound ${HEAP_BOUND_MB} MB) | ` +
        `result bytes ${String(rs["resultBytes"])} / ${String(rl["resultBytes"])} | ms ${String(rs["ms"])} / ${String(rl["ms"])}`,
    );
    // soft: every assertion is evaluated and reported on each run, also when an earlier one fails
    expect.soft(rs["ok"]).toBe(true);
    expect.soft(rl["ok"]).toBe(true);
    expect.soft(ratio, "maxRSS ratio").toBeLessThanOrEqual(RSS_RATIO_MAX);
    expect.soft(deltaLarge, "heap delta of the 184 MB run").toBeLessThanOrEqual(HEAP_BOUND_MB * MB);
  });

  it("NFR-TRNS-0002.AC1: sampled live heap stays bounded, not proportional to the input bytes", () => {
    const rs = runSampledExtractChild(small.mainFile);
    const rl = runSampledExtractChild(large.mainFile);
    const peakSmall = rs["peakHeap"] as number;
    const peakLarge = rl["peakHeap"] as number;
    const dSmall = peakSmall - idle.heapUsed;
    const dLarge = peakLarge - idle.heapUsed;
    const growthMax = 2 * dSmall + PEAK_LIVE_GROWTH_MB * MB;
    console.log(
      `extract peak live heap over idle: 18 MB ${mb(dSmall)} MB (${String(rs["samples"])} samples), 184 MB ${mb(dLarge)} MB (${String(rl["samples"])} samples) | ` +
        `absolute max ${PEAK_LIVE_ABS_MB} MB, growth max 2 * small + ${PEAK_LIVE_GROWTH_MB} = ${mb(growthMax)} MB`,
    );
    expect.soft(rl["samples"] as number).toBeGreaterThan(20);
    expect.soft(dLarge, "peak live heap, absolute").toBeLessThanOrEqual(PEAK_LIVE_ABS_MB * MB);
    expect.soft(dLarge, "peak live heap, growth").toBeLessThanOrEqual(growthMax);
  });
});
