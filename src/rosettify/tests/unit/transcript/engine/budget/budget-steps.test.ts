/** fitToBudget on a stub source whose pieces have known sizes. FR-TRNS-0064, 0065, 0071 (steps 1-8, uncut part). */
import { describe, it, expect } from "vitest";
import { fitToBudget, measure, type BudgetOutput } from "../../../../../src/commands/transcript/engine/budget.js";
import type { OverviewBuilder } from "../../../../../src/commands/transcript/engine/overview.js";
import type { CutEntry } from "../../../../../src/commands/transcript/output-types.js";
import type { Warning } from "../../../../../src/commands/transcript/types.js";

const pad = (n: number): string => "x".repeat(n);
const TOPN = 3;

interface StubOpts {
  gaps?: boolean;
  timelines?: boolean;
  subTurns?: boolean;
  perThread?: boolean;
  mainTurns?: boolean;
  refs?: boolean;
  items?: boolean;
  compactions?: boolean;
}

/** Each removable detail costs 1000 bytes; the uncut part is small. Anything the options leave out is absent from the state. */
function stub(o: StubOpts = {}, topN = TOPN): OverviewBuilder {
  const on = { gaps: true, timelines: true, subTurns: true, perThread: true, mainTurns: true, refs: true, items: true, compactions: true, ...o };
  const aggMap = (n: number): Map<string, unknown> => new Map(Array.from({ length: n }, (_, i) => [String(i), {}]));
  const state = {
    threads: [
      { alias: "main", isMain: true, compactions: on.compactions ? [{ pos: "5" }] : [], outputChars: on.perThread ? {} : undefined },
      { alias: "s0000000a", isMain: false, compactions: [], outputChars: undefined },
    ],
    aggregates: {
      session: {
        files: aggMap(on.items ? TOPN + 4 : 1), tools: aggMap(on.refs ? 1 : 0), skillsLoaded: new Map(), rules: new Map(), hooks: new Map(), web: new Map(), mcp: new Map(),
        spawns: [], candidates: new Map(), candidatesUntracked: 0,
      },
      threads: on.perThread ? aggMap(2) : new Map(),
    },
    diag: {
      ledger: { threads: new Map(on.timelines ? [["a", { timeline: [{}] }]] : []) },
      instructions: { threads: new Map() },
      delegation: { spawnRows: on.perThread ? [{ parent: "main", pos: "2" }, { parent: "main", pos: "5" }, { parent: "main", pos: "9" }] : [] },
    },
  };
  const diag = (d: { timelines: boolean; spawnRows: boolean; refs: boolean; compactions: boolean }): unknown => ({
    ledger: { main: d.timelines ? { timeline: [pad(1000)] } : { events: 1 } },
    ...(d.spawnRows ? { spawn_rows: [pad(1000)] } : {}),
    ...(d.refs ? { refs: pad(1000) } : {}),
    ...(d.compactions ? { compactions: { main: [pad(1000)] } } : { compaction_counts: { main: 1 } }),
  });
  return {
    o: { state, params: { top_n: topN }, area: undefined },
    alias: (id: string) => id,
    session: () => ({ s: "ok" }),
    stats: () => ({ n: 1 }),
    facets: () => ({}),
    threads: (oc: boolean) => [{ alias: "main", ...(oc ? { output_chars: pad(1000) } : {}) }],
    turns: (main: boolean, sub: boolean) => ({ ...(main ? { main: [pad(1000)] } : {}), ...(sub ? { s0000000a: [pad(1000)] } : {}) }),
    turnRanges: () => ({ main: [{ refs: "main:1-9", turns: 9 }] }),
    turnAliases: (main: boolean) => (main ? (on.mainTurns ? ["main"] : []) : on.subTurns ? ["s0000000a"] : []),
    gaps: () => ({ main: [pad(1000)] }),
    gapCounts: () => (on.gaps ? { main: 4 } : {}),
    aggregates: (perThread: boolean, d: { refs: boolean; limit?: number }) => ({
      session: { files: [pad(d.limit === undefined ? 1000 : 0)], refs: d.refs ? pad(1000) : "" }, ...(perThread ? { threads: { main: pad(1000) } } : {}),
    }),
    diagnostics: diag,
  } as unknown as OverviewBuilder;
}

/** The nine cut steps only (`page` false): what they leave is asserted here; paging has its own tests (page.test.ts). */
const run = (budget: number, o: StubOpts = {}, sections?: string[], warnings: Warning[] = []): BudgetOutput =>
  fitToBudget({ builder: stub(o), sections, budgetBytes: budget, warnings, page: false });

/** The smallest budget (scanned in steps of 25) at which `cuts` reaches n. */
function budgetFor(n: number, o: StubOpts = {}): number {
  for (let b = 100; b < 20000; b += 25) if (run(b, o).cuts === n && !run(b, o).overflowed) return b;
  throw new Error(`no budget gives ${n} cuts`);
}

describe("0065 soft target", () => {
  it("AC1: a result under budget cuts nothing and returns an empty cut list", () => {
    const r = run(1_000_000);
    expect(r.cuts).toBe(0);
    expect(r.result.cut).toEqual([]);
    expect(r.overflowed).toBe(false);
    expect(r.result.overflowed).toBe(false);
    expect(r.result.gaps).toBeDefined();
    expect(r.result.diagnostics!.compactions).toBeDefined();
  });

  it("AC2: an uncut part over budget is returned with overflowed true and one budget_exceeded warning", () => {
    const r = run(10);
    expect(r.overflowed).toBe(true);
    expect(r.result.overflowed).toBe(true);
    expect(r.result.warnings.filter((w) => w.code === "budget_exceeded")).toHaveLength(1);
    expect(r.result.gap_counts).toBeDefined();
    expect(r.result.gaps).toBeUndefined();
    expect(r.result.cut!.length).toBeGreaterThanOrEqual(8);
    expect(r.bytes).toBe(measure(r.result));
  });

  it("0064.AC1: every warning survives an overflow", () => {
    const w: Warning[] = [{ code: "not_recorded", message: "m1" }, { code: "unknown_type", message: "m2" }];
    const r = run(10, {}, undefined, w);
    expect(r.result.warnings.slice(0, 2)).toEqual(w);
  });

  it("the result fits the budget whenever it did not overflow, and bytes is the whole-result size", () => {
    for (let b = 200; b < 9000; b += 130) {
      const r = run(b);
      if (!r.overflowed) expect(r.bytes).toBeLessThanOrEqual(b);
      expect(r.bytes).toBe(measure(r.result));
    }
  });
});

describe("FR-TRNS-0071 cut order, each step restored in reverse", () => {
  it("cuts never grow as the budget grows, and every step count 0..8 is reachable", () => {
    let last = 9;
    for (let b = 100; b < 20000; b += 25) {
      const r = run(b);
      if (r.overflowed) continue;
      expect(r.cuts).toBeLessThanOrEqual(last);
      last = r.cuts;
    }
    for (let n = 0; n <= 8; n++) expect(budgetFor(n)).toBeGreaterThan(0);
  });

  it("FR-TRNS-0071 step 1: gap lists become gap_counts", () => {
    const r = run(budgetFor(1)).result;
    expect(r.gaps).toBeUndefined();
    expect(r.gap_counts).toEqual({ main: 4 });
    expect(r.cut!.map((c) => c.removed)).toEqual([expect.stringMatching(/^gap lists/)]);
    expect(r.cut![0]!.call).toEqual({ subcommand: "extract", area: "main", sections: "gaps" });
    // later details are still whole
    expect(r.diagnostics!.ledger["main"]!.timeline).toBeDefined();
  });

  it("FR-TRNS-0071 step 2: ledger and instruction timelines become counts", () => {
    const r = run(budgetFor(2)).result;
    expect(r.diagnostics!.ledger["main"]).toEqual({ events: 1 });
    expect(r.cut![1]!.removed).toMatch(/^ledger timelines/);
    expect(r.turns!["s0000000a"]).toBeDefined();
  });

  it("FR-TRNS-0071 step 3: subagent turn rows go, main rows stay, and the entry names an extract call with their aliases (0071.AC1, AC2)", () => {
    const r = run(budgetFor(3)).result;
    expect(r.turns!["s0000000a"]).toBeUndefined();
    expect(r.turns!["main"]).toBeDefined();
    expect(r.aggregates!.threads).toBeDefined();
    const e = r.cut![2]!;
    expect(e.removed).toMatch(/^turn rows of 1 subagent thread/);
    expect(e.call).toEqual({ subcommand: "extract", area: "s0000000a", sections: "turns" });
  });

  it("FR-TRNS-0071 step 4: per-thread aggregates, per-thread output_chars and spawn rows go", () => {
    const r = run(budgetFor(4)).result;
    expect(r.aggregates!.threads).toBeUndefined();
    expect(r.threads![0]).toEqual({ alias: "main" });
    expect(r.diagnostics!.spawn_rows).toBeUndefined();
    expect(r.cut!.slice(3).map((c) => c.removed.split(" ")[0])).toEqual(["per-thread", "per-thread", "spawn"]);
    expect(r.turns!["main"]).toBeDefined();
  });

  it("FR-TRNS-0071 step 4: the spawn rows entry names a strictly narrower call (top_n 1, or the first half of the rows by position when top_n is already 1)", () => {
    const entry = (topN: number): CutEntry => {
      const out = fitToBudget({ builder: stub({}, topN), sections: ["diagnostics"], budgetBytes: 1500, warnings: [] });
      return out.result.cut!.find((c) => c.removed.startsWith("spawn rows"))!;
    };
    const a = entry(TOPN);
    expect(a.removed).toBe("spawn rows (3)");
    expect(a.call).toEqual({ subcommand: "extract", sections: "diagnostics", top_n: 1 });
    expect(a.call.top_n).toBeLessThan(TOPN);
    const b = entry(1);
    expect(b.call).toEqual({ subcommand: "extract", sections: "diagnostics", area: "main:2-5" });
    expect(b.call).not.toEqual({ subcommand: "extract", sections: "diagnostics" });
  });

  it("FR-TRNS-0071 step 5: main turn rows become turn_ranges", () => {
    const r = run(budgetFor(5)).result;
    expect(r.turns).toEqual({});
    expect(r.turn_ranges).toEqual({ main: [{ refs: "main:1-9", turns: 9 }] });
    expect(r.cut!.at(-1)!.call).toEqual({ subcommand: "extract", area: "main", sections: "turns" });
  });

  it("FR-TRNS-0071 step 5 with sections narrowed to turns: the cut entry still appears, so empty turns are explained", () => {
    let r = run(1_000_000, {}, ["turns"]).result;
    for (let b = 100; b < 20000 && r.turns!["main"]; b += 25) r = run(b, {}, ["turns"]).result;
    expect(r.turns).toEqual({});
    expect(r.turn_ranges).toBeDefined();
    expect(r.cut!.map((c) => c.removed)).toContain("main turn rows collapsed to turn_ranges");
  });

  it("a narrowed call with nothing cut carries no cut list", () => {
    expect(run(1_000_000, {}, ["turns"]).result).not.toHaveProperty("cut");
  });

  it("FR-TRNS-0071 step 6: refs become counts in aggregates and diagnostics", () => {
    const r = run(budgetFor(6)).result;
    expect(r.aggregates!.session).toEqual({ files: [pad(1000)], refs: "" });
    expect(r.diagnostics).not.toHaveProperty("refs");
    expect(r.cut!.slice(-2).map((c) => c.removed)).toEqual([expect.stringMatching(/^refs of aggregate/), expect.stringMatching(/^refs of diagnostics/)]);
  });

  it("FR-TRNS-0071 step 7: items beyond top_n are cut and counted", () => {
    const r = run(budgetFor(7)).result;
    expect(r.aggregates!.session).toEqual({ files: [pad(0)], refs: "" });
    expect(r.cut!.at(-1)!.removed).toMatch(/^4 aggregate items after the 3 shown per list/);
    // FR-TRNS-0100: the call continues the lists after the shown items
    expect(r.cut!.at(-1)!.call).toMatchObject({ sections: "aggregates", top_n: 3, offset: 3 });
    expect(r.diagnostics!.compactions).toBeDefined();
  });

  it("FR-TRNS-0071 step 8: compaction lists become compaction_counts", () => {
    const r = fitToBudget({ builder: stub(), sections: undefined, budgetBytes: 10, warnings: [], page: false }).result;
    expect(r.diagnostics!.compactions).toBeUndefined();
    expect(r.diagnostics!.compaction_counts).toEqual({ main: 1 });
    expect(r.cut!.at(-1)!.removed).toMatch(/^compaction lists/);
  });

  it("a step that removes nothing leaves no cut entry and restores nothing", () => {
    const o: StubOpts = { gaps: false, timelines: false, compactions: false };
    const r = run(10, o).result;
    const names = r.cut!.map((c) => c.removed.split(" ")[0]);
    expect(names).not.toContain("gap");
    expect(names).not.toContain("compaction");
    expect(r.cut!.every((c) => !/^ledger/.test(c.removed))).toBe(true);
    // with room, nothing is cut even though the first steps are empty
    const big = run(1_000_000, o);
    expect(big.cuts).toBe(0);
    expect(big.result.cut).toEqual([]);
    expect(big.result.turns!["main"]).toBeDefined();
  });

  it("an empty step between restorable steps does not stop the walk", () => {
    const o: StubOpts = { timelines: false, compactions: false };
    const withAll = budgetFor(3, o);
    const r = run(withAll, o);
    expect(r.result.turns!["main"]).toBeDefined();
    expect(r.result.turns!["s0000000a"]).toBeUndefined();
  });
});

describe("sections count toward the budget", () => {
  it("only the selected sections are built and measured", () => {
    const all = run(1_000_000);
    const some = run(1_000_000, {}, ["stats"]);
    expect(Object.keys(some.result).sort()).toEqual(["warnings"].concat(["stats"]).sort());
    expect(some.bytes).toBeLessThan(all.bytes);
  });

  it("a narrow selection that fits the budget keeps its detail while the whole result would not", () => {
    const whole = run(1500);
    expect(whole.cuts).toBeGreaterThan(0);
    const narrow = run(1500, {}, ["gaps"]);
    expect(narrow.cuts).toBe(0);
    expect(narrow.result.gaps).toBeDefined();
  });

  it("without the cut section the result carries no cut or overflowed", () => {
    const r = run(10, {}, ["stats"]);
    expect(r.result).not.toHaveProperty("cut");
    expect(r.result).not.toHaveProperty("overflowed");
    expect(r.overflowed).toBe(true);
    expect(r.result.warnings.map((w) => w.code)).toContain("budget_exceeded");
  });
});
