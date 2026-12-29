/**
 * Perf gate for stats on the 18 MB and 184 MB Claude-shaped fixtures: the census keeps line hashes per thread only, so
 * memory must not follow the input (same bound as extract, NFR-TRNS-0002).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createLargeSession, removeLargeSession, type LargeSession } from "../fixtures/transcript/large.js";
import { MB, runChild, type ChildReport } from "./rss-harness.js";

const RSS_RATIO_MAX = 1.5;

function runStatsChild(file: string): ChildReport {
  return runChild(
    `const { resolveParams } = await import(DIST + "commands/transcript/params.js");
     const { cmdStats } = await import(DIST + "commands/transcript/stats.js");
     const p = resolveParams({ subcommand: "stats", agent: "claude", path: args[0] }, "stats");
     const t0 = Date.now();
     const env = await cmdStats(p);
     return { extra: { ok: env.ok, ms: Date.now() - t0, resultBytes: env.ok ? JSON.stringify(env.result).length : 0 }, keep: [env] };`,
    [file],
  );
}

describe("stats on large sessions", () => {
  let small: LargeSession;
  let large: LargeSession;
  beforeAll(() => {
    small = createLargeSession({ threads: 98, targetBytes: 18 * MB });
    large = createLargeSession({ threads: 98, targetBytes: 184 * MB });
  });
  afterAll(() => {
    if (small) removeLargeSession(small);
    if (large) removeLargeSession(large);
  });

  it("maxRSS ratio stays within the extract bound and the result under its budget", () => {
    const rs = runStatsChild(small.mainFile);
    const rl = runStatsChild(large.mainFile);
    const ratio = rl.maxRSSKb / rs.maxRSSKb;
    console.log(`stats RSS ${Math.round(rs.maxRSSKb / 1024)} / ${Math.round(rl.maxRSSKb / 1024)} MB | ratio ${ratio.toFixed(3)} (max ${RSS_RATIO_MAX}) | ms ${String(rs["ms"])} / ${String(rl["ms"])}`);
    expect.soft(rs["ok"]).toBe(true);
    expect.soft(rl["ok"]).toBe(true);
    expect.soft(rl["resultBytes"] as number).toBeLessThanOrEqual(20_000);
    expect.soft(ratio, "maxRSS ratio").toBeLessThanOrEqual(RSS_RATIO_MAX);
  });
});
