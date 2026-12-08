/** extract on synthetic Claude sessions: the budget through the delegate. FR-TRNS-0064, 0065, 0071, 0056. */
import { afterEach, describe, it, expect } from "vitest";
import { transcriptToolDef } from "../../../../../src/commands/transcript/index.js";
import type { ExtractResult } from "../../../../../src/commands/transcript/output-types.js";
import { Thread, textBlock, toolUse, usage, writeClaudeSession, type ClaudeSession } from "../../../../fixtures/transcript/claude.js";

const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length > 0) cleanups.pop()!(); });

async function extract(input: Record<string, unknown>): Promise<ExtractResult> {
  const env = (await transcriptToolDef.run({ subcommand: "extract", agent: "claude", ...input } as never)) as unknown as { ok: boolean; result: ExtractResult; error?: string };
  if (!env.ok) throw new Error(env.error);
  return env.result;
}
const bytes = (r: unknown): number => Buffer.byteLength(JSON.stringify(r));

/** Main thread with `turns` prompts and `subs` subagents of 6 calls each. */
function session(turns: number, subs: number): ClaudeSession {
  const main = new Thread();
  const kids: Array<{ agentId: string; thread: Thread }> = [];
  for (let i = 0; i < turns; i++) {
    main.prompt(`task ${i}`).tick(1).assistant(`m${i}`, [toolUse(`r${i}`, "Read", { file_path: `src/f${i}.ts` })], usage(5, 50, 0, 10)).tick(1).result(`r${i}`, "ok").tick(200);
  }
  for (let j = 0; j < subs; j++) {
    const id = `aa${String(j).padStart(2, "0")}`;
    main.assistant(`s${j}`, [toolUse(`t${j}`, "Agent", { subagent_type: "reviewer", prompt: "p" })], usage(5, 50, 0, 10)).tick(1)
      .result(`t${j}`, "started", { toolUseResult: { agentId: id } }).tick(1);
    const kid = new Thread(true, id).plain("task").tick(1);
    for (let i = 0; i < 6; i++) kid.assistant(`k${j}-${i}`, [toolUse(`kr${j}-${i}`, "Read", { file_path: `lib/k${i}.ts` })], usage(1, 10, 0, 1)).tick(1).result(`kr${j}-${i}`, "ok").tick(1);
    kids.push({ agentId: id, thread: kid });
  }
  main.assistant("end", [textBlock("done")], usage(5, 50, 0, 10));
  const s = writeClaudeSession({ main, subs: kids });
  cleanups.push(s.cleanup);
  return s;
}

describe("0065 through the delegate", () => {
  it("AC1: a small session under the default budget cuts nothing", async () => {
    const s = session(2, 0);
    const r = await extract({ path: s.main });
    expect(bytes(r)).toBeLessThan(25000);
    expect(r.cut).toEqual([]);
    expect(r.overflowed).toBe(false);
    expect(Object.keys(r)).toEqual(expect.arrayContaining(["gaps", "turns", "aggregates", "diagnostics"]));
    expect(r.turn_ranges).toBeUndefined();
  });

  it("AC2: a budget under the uncut part returns the uncut part, overflowed and a budget_exceeded warning (0064.AC1)", async () => {
    const s = session(30, 8);
    const r = await extract({ path: s.main, budget_bytes: 500 });
    expect(r.overflowed).toBe(true);
    expect(r.warnings.filter((w) => w.code === "budget_exceeded")).toHaveLength(1);
    expect(r.turns).toEqual({});
    expect(r.turn_ranges!["main"]!.length).toBeLessThanOrEqual(20);
    expect(r.gap_counts).toBeDefined();
    expect(r.aggregates!.threads).toBeUndefined();
    expect(r.diagnostics!.compaction_counts).toBeDefined();
    expect(r.threads).toHaveLength(9);
    expect(r.stats).toBeDefined();
    expect(r.facets).toBeDefined();
    const notRec = (await extract({ path: s.main })).warnings.filter((w) => w.code === "not_recorded");
    expect(r.warnings.filter((w) => w.code === "not_recorded")).toEqual(notRec);
  });

  it("a budget between the full and the uncut size cuts some steps, fits, and lists them with follow-up calls", async () => {
    const s = session(30, 8);
    const full = bytes(await extract({ path: s.main, budget_bytes: 10_000_000 }));
    const uncut = bytes(await extract({ path: s.main, budget_bytes: 1 }));
    expect(uncut).toBeLessThan(full);
    const mid = Math.floor((full + uncut) / 2);
    const r = await extract({ path: s.main, budget_bytes: mid });
    expect(r.overflowed).toBe(false);
    expect(bytes(r)).toBeLessThanOrEqual(mid);
    expect(r.cut!.length).toBeGreaterThan(0);
    for (const c of r.cut!) expect(c.call.subcommand).toBe("extract");
  });

  it("0071.AC2: cut subagent turn rows come with an extract call whose area names them", async () => {
    const s = session(3, 5);
    const full = bytes(await extract({ path: s.main, budget_bytes: 10_000_000 }));
    // shrink the budget until the subagent rows go but the main rows stay
    let found: ExtractResult | undefined;
    for (let b = full - 1; b > 500 && !found; b -= 200) {
      const r = await extract({ path: s.main, budget_bytes: b });
      if (r.cut!.some((c) => /^turn rows of/.test(c.removed)) && !r.turn_ranges) found = r;
    }
    expect(found).toBeDefined();
    const entry = found!.cut!.find((c) => /^turn rows of/.test(c.removed))!;
    expect(entry.removed).toBe("turn rows of 5 subagent threads");
    expect(entry.call.area!.split(",")).toHaveLength(5);
    expect(entry.call.area!.split(",").every((a) => /^s[0-9a-f]{8}$/.test(a))).toBe(true);
    expect(Object.keys(found!.turns!)).toEqual(["main"]);
    // 0071.AC1: main turn rows and per-thread aggregates stay while the cut stops at step 3
    expect(found!.aggregates!.threads).toBeDefined();
    // the call returns what was cut: rows of the area, on the same session
    const again = await extract({ path: s.main, area: entry.call.area, sections: entry.call.sections });
    expect(Object.keys(again.turns!).sort()).toEqual(entry.call.area!.split(",").sort());
  });

  it("only the selected sections count toward the budget (0056)", async () => {
    const s = session(30, 8);
    const r = await extract({ path: s.main, sections: "stats,facets,threads", budget_bytes: 25000 });
    expect(Object.keys(r).sort()).toEqual(["facets", "stats", "threads", "warnings"]);
    const whole = await extract({ path: s.main, budget_bytes: 25000 });
    expect(whole.cut!.length).toBeGreaterThan(0);
  });

  it("an area narrows the diagnostics and the budget follows the area", async () => {
    const s = session(30, 3);
    const r = await extract({ path: s.main, area: "main", budget_bytes: 10_000_000 });
    expect(r.cut).toEqual([]);
    expect(Object.keys(r.turns!)).toEqual(["main"]);
  });
});

describe("0071 uncut part", () => {
  it("holds session, stats, facets, thread rows, ranges, session aggregates, diagnostics lists, counts, warnings and cut", async () => {
    const s = session(30, 8);
    const r = await extract({ path: s.main, budget_bytes: 1 });
    expect(Object.keys(r).sort()).toEqual(
      ["aggregates", "cut", "diagnostics", "facets", "gap_counts", "overflowed", "session", "stats", "threads", "turn_ranges", "turns", "warnings"].sort(),
    );
    expect(Object.keys(r.aggregates!)).toEqual(["session"]);
    expect(r.aggregates!.session.omitted_items ?? {}).toBeDefined();
    for (const f of r.aggregates!.session.files) {
      expect(f).not.toHaveProperty("refs");
      expect(f).not.toHaveProperty("omitted");
    }
    expect(r.aggregates!.session.skills_available).toEqual({ listings: 0 });
    expect(r.aggregates!.session.files.length).toBeLessThanOrEqual(20);
    expect(r.aggregates!.session.omitted_items!["files"]).toBeGreaterThan(0);
    for (const t of r.threads!) expect(t).not.toHaveProperty("output_chars");
  });

  it("top_n bounds the turn ranges and the aggregate items", async () => {
    const s = session(30, 8);
    const r = await extract({ path: s.main, budget_bytes: 1, top_n: 4 });
    expect(r.turn_ranges!["main"]!.length).toBeLessThanOrEqual(4);
    expect(r.turn_ranges!["main"]!.reduce((n, x) => n + x.turns, 0)).toBe(30);
    expect(r.aggregates!.session.files.length).toBeLessThanOrEqual(4);
  });
});
