/**
 * Perf gate, every subcommand on the 184 MB Claude-shaped fixture. NFR-TRNS-0002.
 * Two checks per subcommand (extract, dig on the last subagent, lookup, lookup with probes), no new bound:
 * 1. in a child on the built dist, heapUsed after gc with the result kept, over the idle baseline, <= 32 MB (the bound of the other perf files);
 * 2. through the built binary, the call exits 0, prints one JSON document with no stderr, and the result is complete.
 * The maxRSS ratio of extract is asserted in extract.perf.ts only; here RSS and wall time are logged.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawnSync } from "node:child_process";
import * as path from "node:path";
import { createLargeSession, removeLargeSession, type LargeSession } from "../fixtures/transcript/large.js";
import { PKG_ROOT, runChild, runIdleChild, MB, type ChildReport } from "./rss-harness.js";

const LARGE_BYTES = 184 * MB;
const THREADS = 98;
const HEAP_BOUND_MB = 32;
const BIN = path.join(PKG_ROOT, "dist", "bin", "rosettify.js");
const mb = (n: number): number => Math.round((n / MB) * 100) / 100;

const PROBES = Array.from({ length: 50 }, (_, i) => ({ id: `p${i}`, pattern: ["quartz", "ripple", "sable", "kelp", "lumen"][i % 5] + " " + (i % 3 === 0 ? "absent-" + i : "ripple") }));

const CHILDREN: Record<string, string> = {
  extract: `const { resolveParams } = await import(DIST + "commands/transcript/params.js");
     const { cmdExtract } = await import(DIST + "commands/transcript/extract.js");
     const p = resolveParams({ subcommand: "extract", agent: "claude", path: args[0] }, "extract");
     const t0 = Date.now(); const env = await cmdExtract(p);
     return { extra: { ok: env.ok, ms: Date.now() - t0, bytes: env.ok ? JSON.stringify(env.result).length : 0 }, keep: [env] };`,
  dig: `const { resolveParams } = await import(DIST + "commands/transcript/params.js");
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
     const p = resolveParams({ subcommand: "dig", agent: "claude", path: args[0], area: aliases.get(order[order.length - 1].nativeId) }, "dig");
     const t0 = Date.now(); const env = await cmdDig(p);
     return { extra: { ok: env.ok, ms: Date.now() - t0, bytes: env.ok ? JSON.stringify(env.result).length : 0 }, keep: [env] };`,
  lookup: `const { resolveParams } = await import(DIST + "commands/transcript/params.js");
     const { cmdLookup } = await import(DIST + "commands/transcript/lookup.js");
     const p = resolveParams({ subcommand: "lookup", agent: "claude", path: args[0], query: "quartz ripple sable" }, "lookup");
     const t0 = Date.now(); const env = await cmdLookup(p);
     return { extra: { ok: env.ok, ms: Date.now() - t0, bytes: env.ok ? JSON.stringify(env.result).length : 0 }, keep: [env] };`,
  probes: `const { resolveParams } = await import(DIST + "commands/transcript/params.js");
     const { cmdLookup } = await import(DIST + "commands/transcript/lookup.js");
     const p = resolveParams({ subcommand: "lookup", agent: "claude", path: args[0] }, "lookup");
     p.probes = JSON.parse(args[1]);
     const t0 = Date.now(); const env = await cmdLookup(p);
     return { extra: { ok: env.ok, ms: Date.now() - t0, rows: env.ok ? env.result.probes.length : 0, bytes: env.ok ? JSON.stringify(env.result).length : 0 }, keep: [env] };`,
};

function cli(args: string[]): { status: number | null; stdout: string; stderr: string; ms: number } {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [BIN, "transcript", ...args], { encoding: "utf8", maxBuffer: 256 * MB, timeout: 600_000 });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, ms: Date.now() - t0 };
}

describe("every subcommand on a 184 MB session, NFR-TRNS-0002", () => {
  let large: LargeSession;
  let idle: ChildReport;

  beforeAll(() => {
    large = createLargeSession({ threads: THREADS, targetBytes: LARGE_BYTES });
    idle = runIdleChild();
  });
  afterAll(() => {
    if (large) removeLargeSession(large);
  });

  for (const name of Object.keys(CHILDREN)) {
    it(`${name}: the heap stays within ${HEAP_BOUND_MB} MB of the idle baseline with the result kept`, () => {
      const r = runChild(CHILDREN[name] as string, name === "probes" ? [large.mainFile, JSON.stringify(PROBES)] : [large.mainFile]);
      const delta = r.heapUsed - idle.heapUsed;
      console.log(`${name} 184 MB: heap delta ${mb(delta)} MB (bound ${HEAP_BOUND_MB} MB) | maxRSS ${mb(r.maxRSSKb * 1024)} MB | ms ${String(r["ms"])} | result bytes ${String(r["bytes"])}`);
      expect(r["ok"]).toBe(true);
      expect(delta / MB).toBeLessThanOrEqual(HEAP_BOUND_MB);
    });
  }

  it("the built binary prints one complete JSON document for extract, dig, lookup and probes, with no stderr", () => {
    const ex = cli(["extract", "claude", large.mainFile]);
    expect(ex.status).toBe(0);
    expect(ex.stderr).toBe("");
    const doc = JSON.parse(ex.stdout) as { session: { agent: string }; cut: Array<{ removed: string; call: { area?: string } }> };
    expect(doc.session.agent).toBe("claude");
    // the output ceiling (FR-TRNS-0100): every output stays at or under 28,000 bytes; thread rows come in pages
    expect(Buffer.byteLength(ex.stdout)).toBeLessThanOrEqual(28_000);
    const th = cli(["extract", "claude", large.mainFile, "--sections", "threads"]);
    expect(Buffer.byteLength(th.stdout)).toBeLessThanOrEqual(28_000);
    const rows = JSON.parse(th.stdout) as { threads: Array<{ alias: string }>; cut: Array<{ removed: string; call: { area?: string } }> };
    const pages = rows.cut.filter((c) => c.removed.startsWith("thread rows")).flatMap((c) => c.call.area!.split(","));
    expect(rows.threads.length + pages.length).toBeGreaterThan(50);
    const last = pages[pages.length - 1] ?? rows.threads[rows.threads.length - 1]!.alias;
    const dg = cli(["dig", "claude", large.mainFile, last]);
    const lk = cli(["lookup", "claude", large.mainFile, "quartz ripple sable"]);
    const pr = cli(["lookup", "claude", large.mainFile, "--probes", JSON.stringify(PROBES)]);
    console.log(`binary 184 MB: extract ${ex.ms} ms / ${ex.stdout.length} B | dig ${dg.ms} ms / ${dg.stdout.length} B | lookup ${lk.ms} ms / ${lk.stdout.length} B | probes ${pr.ms} ms / ${pr.stdout.length} B`);
    for (const r of [dg, lk, pr]) {
      expect(r.status).toBe(0);
      expect(r.stderr).toBe("");
    }
    expect((JSON.parse(dg.stdout) as { entries: unknown[] }).entries.length).toBeGreaterThan(0);
    expect(typeof (JSON.parse(lk.stdout) as { total: number }).total).toBe("number");
    expect((JSON.parse(pr.stdout) as { probes: unknown[] }).probes).toHaveLength(PROBES.length);
  });
});
