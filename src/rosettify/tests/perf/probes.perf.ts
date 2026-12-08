/**
 * Perf gate, lookup with 200 probes on the 18 MB and 184 MB Claude-shaped fixtures. NFR-TRNS-0002, FR-TRNS-0097.
 * Same bounds as dig-lookup.perf.ts, none new: maxRSS(184 MB) / maxRSS(18 MB) <= 1.5 and heapUsed after gc with the result
 * kept, over the idle baseline, <= 32 MB. Probes mix text, regex, tool, role and kind filters, one with an order. Wall time logged.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createLargeSession, removeLargeSession, type LargeSession } from "../fixtures/transcript/large.js";
import { runChild, runIdleChild, MB, type ChildReport } from "./rss-harness.js";

const SMALL_BYTES = 18 * MB;
const LARGE_BYTES = 184 * MB;
const THREADS = 98;
const HEAP_BOUND_MB = 32;
const RSS_RATIO_MAX = 1.5;
const mb = (n: number): number => Math.round((n / MB) * 100) / 100;

function probesChild(file: string): ChildReport {
  return runChild(
    `const { resolveParams } = await import(DIST + "commands/transcript/params.js");
     const { cmdLookup } = await import(DIST + "commands/transcript/lookup.js");
     const words = ["quartz", "ripple", "sable", "kelp", "lumen", "meadow", "nectar", "onyx", "prism", "tundra"];
     const probes = [];
     for (let i = 0; i < 200; i++) {
       const w = words[i % words.length];
       const p = { id: "p" + i, pattern: i % 4 === 0 ? w + " [a-z]+" : w + " " + (i % 7 === 0 ? "absent-" + i : "ripple"), regex: i % 4 === 0 };
       if (i % 5 === 1) p.tool = "Read";
       if (i % 5 === 2) p.role = "tool_result";
       if (i % 5 === 3) p.kind = "assistant";
       if (i === 199) { p.before = "p198"; p.order_scope = "session"; }
       probes.push(p);
     }
     const p = resolveParams({ subcommand: "lookup", agent: "claude", path: args[0] }, "lookup");
     p.probes = probes;
     const t0 = Date.now();
     const env = await cmdLookup(p);
     const rows = env.ok ? env.result.probes : [];
     return { extra: { ok: env.ok, ms: Date.now() - t0, rows: rows.length, counts: rows.reduce((a, r) => a + r.count, 0), resultBytes: env.ok ? JSON.stringify(env.result).length : 0 }, keep: [env] };`,
    [file],
  );
}

describe("lookup with 200 probes on large sessions, NFR-TRNS-0002", () => {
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

  it(`200 probes: maxRSS ratio <= ${RSS_RATIO_MAX} and the heap stays bounded with the result kept`, () => {
    const rs = probesChild(small.mainFile);
    const rl = probesChild(large.mainFile);
    const ratio = rl.maxRSSKb / rs.maxRSSKb;
    const dSmall = rs.heapUsed - idle.heapUsed;
    const dLarge = rl.heapUsed - idle.heapUsed;
    console.log(
      `probes(200) RSS 18 MB ${mb(rs.maxRSSKb * 1024)} MB | 184 MB ${mb(rl.maxRSSKb * 1024)} MB | ratio ${ratio.toFixed(3)} (max ${RSS_RATIO_MAX}) | ` +
        `heap delta 18 MB ${mb(dSmall)} MB, 184 MB ${mb(dLarge)} MB (bound ${HEAP_BOUND_MB} MB) | ` +
        `wall ms ${String(rs["ms"])} / ${String(rl["ms"])} | result bytes ${String(rs["resultBytes"])} / ${String(rl["resultBytes"])} | ` +
        `rows ${String(rs["rows"])} / ${String(rl["rows"])} | counts ${String(rs["counts"])} / ${String(rl["counts"])}`,
    );
    expect(rs["ok"]).toBe(true);
    expect(rl["ok"]).toBe(true);
    expect(rl["rows"]).toBe(200);
    expect(ratio).toBeLessThanOrEqual(RSS_RATIO_MAX);
    expect(dLarge).toBeLessThanOrEqual(HEAP_BOUND_MB * MB);
  });
});
