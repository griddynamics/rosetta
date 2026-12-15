/** Claude session through the transcript tool delegate: stats, warnings, output classes, budget and lookup room. Content is invented test data. */
import { afterEach, describe, expect, it } from "vitest";
import type { ThreadAnalysis } from "../../../../src/commands/transcript/engine/analysis-types.js";
import { transcriptToolDef } from "../../../../src/commands/transcript/index.js";
import type { ExtractResult, LookupResult } from "../../../../src/commands/transcript/output-types.js";
import { Thread, textBlock, toolUse, usage, writeClaudeSession } from "../../../fixtures/transcript/claude.js";

const cleanups: Array<() => void> = [];
async function call<T>(input: Record<string, unknown>): Promise<T> {
  const env = (await transcriptToolDef.run(input as never)) as unknown as { ok: boolean; result: T; error?: string };
  if (!env.ok) throw new Error(env.error);
  return env.result;
}
const bytes = (r: unknown): number => Buffer.byteLength(JSON.stringify(r));
const thread = (o: Partial<ThreadAnalysis> & { nativeId: string }): ThreadAnalysis =>
  ({ alias: o.nativeId, isMain: false, turns: [], tokens: [], ...o }) as ThreadAnalysis;
afterEach(() => { while (cleanups.length > 0) cleanups.pop()!(); });

describe("Claude session through the delegate", () => {
  function claude(subs = 0, big = false) {
    const main = new Thread().prompt("one").tick(1)
      .assistant("m1", [toolUse("r1", "Bash", { command: "cat /w/src/a.ts skills/x/SKILL.md" })], usage(2, 100, 30, 5)).tick(1).result("r1", "x".repeat(50)).tick(90.25)
      .prompt("two").tick(1).assistant("m2", [textBlock("done")], usage(1, 200, 0, 5));
    const kids: Array<{ agentId: string; thread: Thread }> = [];
    for (let j = 0; j < subs; j++) {
      const id = `ab${String(j).padStart(2, "0")}`;
      main.assistant(`s${j}`, [toolUse(`t${j}`, "Agent", { subagent_type: "reviewer", prompt: "p ".repeat(big ? 400 : 3) })], usage(1, 1, 0, 1)).tick(1)
        .result(`t${j}`, "started", { toolUseResult: { agentId: id } }).tick(1);
      kids.push({ agentId: id, thread: new Thread(true, id).plain("task").tick(1).assistant(`k${j}`, [textBlock("ok")], usage(3, 7, 11, 13)) });
    }
    const s = writeClaudeSession({ main, subs: kids });
    cleanups.push(s.cleanup);
    return s;
  }

  it("stats give token_split, diagnostics give phases, times are in 0.1 s, the first call has cache_write and context", async () => {
    const s = claude(1);
    const r = await call<ExtractResult>({ subcommand: "extract", agent: "claude", path: s.main, sections: "stats,threads,diagnostics,gaps", gap_seconds: 60 });
    expect(r.stats!.token_split).toMatchObject({ main_share: expect.any(Number), largest: { thread: "main" }, top_subagents: [expect.objectContaining({ total: 34 })] });
    expect(r.diagnostics!.phases!.rows.map((x) => x.phase)).toEqual([1, 2]);
    expect(r.diagnostics!.phases!.rows[1]!.tokens).toBe(206 + 3 + 34);
    const kid = r.threads!.find((t) => t.alias !== "main")!;
    expect(kid.first_call).toEqual({ input: 3, cache_read: 7, cache_write: 11, context: 21 });
    const gap = (r.gaps as Record<string, Array<{ s: number }>>)["main"]![0]!;
    expect(gap.s).toBe(90.3);
    expect(String(r.stats!.wall_s)).toMatch(/^\d+(\.\d)?$/);
  });

  it("warnings name facts no Claude record holds (context-window limit, per-call duration, message delivery)", async () => {
    const s = claude();
    const r = await call<ExtractResult>({ subcommand: "extract", agent: "claude", path: s.main, sections: "warnings" });
    const msgs = r.warnings.map((w) => w.message).join("\n");
    expect(msgs).toMatch(/context_window_limit is not recorded/);
    expect(msgs).toMatch(/tool_call_duration is not recorded: .*derived from call and result timestamps/);
    expect(msgs).toMatch(/message_delivery is not recorded/);
  });

  it("output chars of a shell call are classed by the path tokens of its command (mixed here)", async () => {
    const s = claude();
    const r = await call<ExtractResult>({ subcommand: "extract", agent: "claude", path: s.main, sections: "diagnostics" });
    expect(r.diagnostics!.output_by_class!.map((c) => c.class)).toEqual(["mixed"]);
    expect(r.diagnostics!.output_by_tool).toEqual({ Bash: { mixed: 50 } });
  });

  it("a whole-session extract over the ceiling pages whole sections out and stays under 28,000 bytes; budget above it is lowered", async () => {
    const s = claude(60, true);
    const r = await call<ExtractResult>({ subcommand: "extract", agent: "claude", path: s.main, budget_bytes: 90_000 });
    expect(bytes(r)).toBeLessThanOrEqual(28_000);
    expect(r.warnings.map((w) => w.code)).toEqual(expect.arrayContaining(["budget_clamped"]));
    const threads = await call<ExtractResult>({ subcommand: "extract", agent: "claude", path: s.main, sections: "threads", budget_bytes: 6000 });
    expect(bytes(threads)).toBeLessThanOrEqual(6000 + 1500);
    const pages = threads.cut!.filter((c) => c.removed.startsWith("thread rows"));
    expect(pages.length).toBeGreaterThan(0);
    const next = await call<ExtractResult>({ subcommand: "extract", agent: "claude", path: s.main, sections: "threads", area: pages[0]!.call.area });
    expect(next.threads!.map((t) => t.alias)).toEqual(pages[0]!.call.area!.split(","));
  });

  it("lookup keeps snippets under its room, then refs only (more_refs), then counts the rest (unshown)", async () => {
    const t = new Thread().prompt("go").tick(1);
    for (let i = 0; i < 400; i++) t.assistant(`m${i}`, [toolUse(`r${i}`, "Bash", { command: `echo needle ${"w".repeat(60)} ${i}` })], usage(1, 1, 0, 1)).tick(1).result(`r${i}`, "needle ".repeat(30)).tick(1);
    const s = writeClaudeSession({ main: t });
    cleanups.push(s.cleanup);
    const r = await call<LookupResult>({ subcommand: "lookup", agent: "claude", path: s.main, query: "needle", max_matches: 2000 });
    expect(bytes(r)).toBeLessThanOrEqual(28_000);
    expect(r.total).toBe(800);
    expect(r.more_refs!.length).toBeGreaterThan(0);
    expect(r.matches.length + r.more_refs!.length + (r.unshown ?? 0)).toBe(800);
    expect(r.matches[0]!.file_line).toBeUndefined();
    // FR-TRNS-0100: the unshown matches are reached by the call with next_offset
    expect(r.next_offset).toBe(r.matches.length + r.more_refs!.length);
    const rest = await call<LookupResult>({ subcommand: "lookup", agent: "claude", path: s.main, query: "needle", max_matches: 2000, offset: r.next_offset });
    expect(rest.matches[0]!.ref).not.toBe(r.matches[0]!.ref);
    expect(bytes(rest)).toBeLessThanOrEqual(28_000);
    // probe rows are paged (FR-TRNS-0100): every page fits, and the pages together reach all 150 rows
    const probes = Array.from({ length: 150 }, (_, i) => ({ id: `probe-number-${i}-with-a-long-name`, pattern: `needle ${"w".repeat(60)} ${i}`, tool: "Bash" }));
    const withProbes = await call<LookupResult>({ subcommand: "lookup", agent: "claude", path: s.main, query: "needle", max_matches: 2000, probes });
    expect(withProbes.probe_total).toBe(150);
    expect(bytes(withProbes)).toBeLessThanOrEqual(28_000);
    expect(withProbes.matches.length + withProbes.more_refs!.length + (withProbes.unshown ?? 0)).toBe(800);
    const ids = new Set(withProbes.probes!.map((x) => x.id));
    for (let next = withProbes.probes_next_offset; next !== undefined;) {
      const page = await call<LookupResult>({ subcommand: "lookup", agent: "claude", path: s.main, query: "needle", max_matches: 2000, probes, probes_offset: next });
      expect(bytes(page)).toBeLessThanOrEqual(28_000);
      for (const x of page.probes!) ids.add(x.id);
      expect(page.probes_next_offset === undefined || page.probes_next_offset > next).toBe(true);
      next = page.probes_next_offset;
    }
    expect(ids.size).toBe(150);
  });
});
