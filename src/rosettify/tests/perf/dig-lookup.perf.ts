/**
 * Perf gate, dig and lookup on the 18 MB and 184 MB Claude-shaped fixtures. NFR-TRNS-0002.
 * dig reads a subagent area: the last subagent in processing order, so pass 1 covers main and every earlier subagent.
 * lookup searches the whole session. Bounds are the existing ones of extract.perf.ts, none new: maxRSS(184 MB) /
 * maxRSS(18 MB) <= 1.5 and heapUsed after gc with the result kept, over the idle baseline, <= 32 MB. Wall time and RSS are logged.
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

function digChild(file: string): ChildReport {
  return runChild(
    `const { resolveParams } = await import(DIST + "commands/transcript/params.js");
     const { openSession } = await import(DIST + "commands/transcript/session/files.js");
     const { cmdDig } = await import(DIST + "commands/transcript/dig.js");
     const { processingOrder } = await import(DIST + "commands/transcript/engine/order.js");
     const { mainThreadOf } = await import(DIST + "commands/transcript/engine/run.js");
     const { aliasesFor } = await import(DIST + "commands/transcript/engine/threads.js");
     const base = resolveParams({ subcommand: "dig", agent: "claude", path: args[0], area: "main" }, "dig");
     const o = await openSession(base);
     const mainId = mainThreadOf(o.discovered);
     const order = processingOrder(o.discovered.threads, mainId);
     const aliases = aliasesFor(o.discovered.threads.map((t) => t.nativeId).filter((x) => x !== mainId));
     const lastAlias = aliases.get(order[order.length - 1].nativeId);
     const p = resolveParams({ subcommand: "dig", agent: "claude", path: args[0], area: lastAlias }, "dig");
     const t0 = Date.now();
     const env = await cmdDig(p);
     return { extra: { ok: env.ok, ms: Date.now() - t0, entries: env.ok ? env.result.entries.length : 0, resultBytes: env.ok ? JSON.stringify(env.result).length : 0 }, keep: [env] };`,
    [file],
  );
}

function lookupChild(file: string): ChildReport {
  return runChild(
    `const { resolveParams } = await import(DIST + "commands/transcript/params.js");
     const { cmdLookup } = await import(DIST + "commands/transcript/lookup.js");
     const p = resolveParams({ subcommand: "lookup", agent: "claude", path: args[0], query: "quartz ripple sable" }, "lookup");
     const t0 = Date.now();
     const env = await cmdLookup(p);
     return { extra: { ok: env.ok, ms: Date.now() - t0, total: env.ok ? env.result.total : 0, resultBytes: env.ok ? JSON.stringify(env.result).length : 0 }, keep: [env] };`,
    [file],
  );
}

describe("dig and lookup on large sessions, NFR-TRNS-0002", () => {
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

  for (const [name, run] of [["dig (last subagent area)", digChild], ["lookup (whole session)", lookupChild]] as const) {
    it(`${name}: maxRSS ratio <= ${RSS_RATIO_MAX} and the heap stays bounded with the result kept`, () => {
      const rs = run(small.mainFile);
      const rl = run(large.mainFile);
      const ratio = rl.maxRSSKb / rs.maxRSSKb;
      const dSmall = rs.heapUsed - idle.heapUsed;
      const dLarge = rl.heapUsed - idle.heapUsed;
      console.log(
        `${name} RSS 18 MB ${mb(rs.maxRSSKb * 1024)} MB | 184 MB ${mb(rl.maxRSSKb * 1024)} MB | ratio ${ratio.toFixed(3)} (max ${RSS_RATIO_MAX}) | ` +
          `heap delta 18 MB ${mb(dSmall)} MB, 184 MB ${mb(dLarge)} MB (bound ${HEAP_BOUND_MB} MB) | ` +
          `wall ms ${String(rs["ms"])} / ${String(rl["ms"])} | result bytes ${String(rs["resultBytes"])} / ${String(rl["resultBytes"])} | ` +
          `entries/total ${String(rs["entries"] ?? rs["total"])} / ${String(rl["entries"] ?? rl["total"])}`,
      );
      expect(rs["ok"]).toBe(true);
      expect(rl["ok"]).toBe(true);
      expect.soft(ratio).toBeLessThanOrEqual(RSS_RATIO_MAX);
      expect.soft(dLarge).toBeLessThanOrEqual(HEAP_BOUND_MB * MB);
    });
  }
});
