/** Output ceiling of extract: paging whole units out of a cut result still over the budget. FR-TRNS-0100, FR-TRNS-0065 (amended). Synthetic data. */
import { describe, expect, it } from "vitest";
import { OUTPUT_CEILING, measure, pageCalls, pageToBudget, sameCall } from "../../../../../src/commands/transcript/engine/page.js";
import type { ExtractResult, ThreadRow } from "../../../../../src/commands/transcript/output-types.js";

const pad = (n: number): string => "x".repeat(n);
const row = (alias: string, n = 400): ThreadRow => ({ alias, id: alias, pad: pad(n) }) as unknown as ThreadRow;
const page = (result: ExtractResult, budget: number, topN = 20): ExtractResult => pageToBudget({ result, budget, sections: undefined, topN });

describe("pageToBudget", () => {
  it("returns the result unchanged when it already fits", () => {
    const r: ExtractResult = { warnings: [], stats: { pad: pad(10) } as never };
    expect(page(r, 1000)).toBe(r);
  });

  it("several sections: the largest leave first, each with a call that shows it alone, until the rest fits", () => {
    const r: ExtractResult = { warnings: [], stats: { pad: pad(300) } as never, threads: [row("main", 3000)], aggregates: { pad: pad(2000) } as never };
    const out = page(r, 1500);
    expect(measure(out)).toBeLessThanOrEqual(1500);
    expect(out.stats).toBeDefined();
    expect(out.threads).toBeUndefined();
    expect(out.aggregates).toBeUndefined();
    expect(out.cut!.map((c) => c.call)).toEqual([
      { subcommand: "extract", sections: "threads" },
      { subcommand: "extract", sections: "aggregates" },
    ]);
    expect(out.cut![0]!.removed).toMatch(/^section threads \(\d+ bytes\)$/);
  });

  it("thread rows alone: keeps a prefix and pages the rest by alias, every page call under the budget share", () => {
    const rows = ["main", ...Array.from({ length: 30 }, (_, i) => `s${String(i).padStart(8, "0")}`)].map((a) => row(a));
    const out = page({ warnings: [], threads: rows }, 6000);
    expect(measure(out)).toBeLessThanOrEqual(6000);
    const kept = out.threads!.map((t) => t.alias);
    expect(kept[0]).toBe("main");
    const paged = out.cut!.flatMap((c) => c.call.area!.split(","));
    expect([...kept, ...paged]).toEqual(rows.map((t) => t.alias));
    for (const c of out.cut!) {
      expect(c.call).toMatchObject({ subcommand: "extract", sections: "threads" });
      expect(c.removed).toMatch(/^thread rows s\d{8}\.\.s\d{8} \(\d+\)$/);
    }
  });

  it("diagnostics alone: a per-thread map is paged by thread alias with a diagnostics call per page", () => {
    const instructions = Object.fromEntries(["main", ...Array.from({ length: 20 }, (_, i) => `s${String(i).padStart(8, "0")}`)].map((a) => [a, { pad: pad(300) }]));
    const out = page({ warnings: [], diagnostics: { repeated_calls: [], instructions } as never }, 3000);
    expect(measure(out)).toBeLessThanOrEqual(3000);
    const kept = Object.keys((out.diagnostics as unknown as { instructions: object }).instructions);
    const paged = out.cut!.flatMap((c) => c.call.area!.split(","));
    expect([...kept, ...paged]).toEqual(Object.keys(instructions));
    expect(out.cut![0]!.call.sections).toBe("diagnostics");
    expect(out.cut![0]!.removed).toMatch(/^diagnostics instructions of threads /);
  });

  it("a lone section that cannot fit leaves with narrower calls: a smaller top_n in page mode, then thread halves", () => {
    // not in page mode: the lists already show top_n items, so the first page of the same top_n would be the call itself; a smaller top_n from offset 0
    const agg = page({ warnings: [], aggregates: { pad: pad(5000) } as never }, 1000, 20);
    expect(agg.aggregates).toBeUndefined();
    expect(agg.cut).toEqual([{ removed: expect.stringMatching(/^section aggregates/), call: { subcommand: "extract", sections: "aggregates", top_n: 5, offset: 0 } }]);
    expect(agg.cut!.some((c) => sameCall(c.call, { sections: ["aggregates"], topN: 20 }))).toBe(false);
    // in page mode: a smaller top_n at the same offset, area kept
    const paged = pageToBudget({ result: { warnings: [], diagnostics: { pad: pad(5000) } as never }, budget: 1000, sections: ["diagnostics"], topN: 20, area: "s00000001,s00000002", offset: 40 });
    expect(paged.cut![0]!.call).toEqual({ subcommand: "extract", sections: "diagnostics", area: "s00000001,s00000002", top_n: 5, offset: 40 });
    // no list to shorten: one call per half of the threads, none left out
    const halves = pageToBudget({ result: { warnings: [], session: { pad: pad(5000) } as never }, budget: 1000, sections: ["session"], topN: 1, aliases: ["main", "s1", "s2"] });
    expect(halves.cut!.map((c) => c.call.area)).toEqual(["main,s1", "s2"]);
    const ses = page({ warnings: [], session: { pad: pad(5000) } as never }, 1000, 1);
    expect(ses.cut![0]!.call).toEqual({ subcommand: "extract", sections: "session", area: "main", top_n: 1 });
  });

  it("pageCalls: a call equal to the current call is replaced by narrower ones; area and offset are kept", () => {
    const cur = { sections: ["aggregates"], topN: 20 };
    const e = { removed: "refs", call: { subcommand: "extract", sections: "aggregates" } };
    expect(sameCall(e.call, cur)).toBe(true);
    // the first page (offset 0) of the same top_n is the call itself: thread halves from offset 0
    expect(sameCall({ ...e.call, top_n: 20, offset: 0 }, cur)).toBe(true);
    expect(pageCalls([e], cur, ["main", "s1"]).map((x) => x.call)).toEqual([
      { subcommand: "extract", sections: "aggregates", area: "main", top_n: 20, offset: 0 },
      { subcommand: "extract", sections: "aggregates", area: "s1", top_n: 20, offset: 0 },
    ]);
    // one thread: a smaller top_n from offset 0
    expect(pageCalls([e], cur, ["main"])[0]!.call).toEqual({ subcommand: "extract", sections: "aggregates", top_n: 5, offset: 0 });
    // in page mode: thread halves first
    const inPage = { ...cur, offset: 20 };
    expect(pageCalls([e], inPage, ["main", "s1"]).map((x) => x.call)).toEqual([
      { subcommand: "extract", sections: "aggregates", area: "main", top_n: 20, offset: 20 },
      { subcommand: "extract", sections: "aggregates", area: "s1", top_n: 20, offset: 20 },
    ]);
    // a different call keeps the current area
    const withArea = pageCalls([{ removed: "x", call: { subcommand: "extract", sections: "gaps" } }], { sections: undefined, topN: 20, area: "s1" }, ["s1"]);
    expect(withArea[0]!.call).toEqual({ subcommand: "extract", sections: "gaps", area: "s1" });
    // one thread at top_n 1: halves of its range from split, else a dig of the area; the entry is never dropped
    const self = { removed: "x", call: { subcommand: "extract", sections: "session", area: "main" } };
    const one = { sections: ["session"], topN: 1, area: "main" };
    expect(pageCalls([self], one, ["main"]).map((x) => x.call)).toEqual([{ subcommand: "dig", area: "main" }]);
    expect(pageCalls([self], one, ["main"], () => ["main:1-9", "main:9-20"]).map((x) => x.call.area)).toEqual(["main:1-9", "main:9-20"]);
  });

  it("the ceiling is 28,000 bytes", () => {
    expect(OUTPUT_CEILING).toBe(28_000);
    expect(measure(undefined)).toBe(0);
  });
});
