/**
 * Iteration 6: token leaders and phases (FR-TRNS-0101), the output ceiling through the delegates (FR-TRNS-0100), facts the
 * format does not record (FR-TRNS-0070), 0.1 s times (FR-TRNS-0069), first-call context (FR-TRNS-0085), codex prompt roles
 * and file lines (FR-TRNS-0066, 0042), output classing by explicit path or command tokens (FR-TRNS-0075). Synthetic data.
 */
import { afterEach, describe, expect, it } from "vitest";
import { phasesOf, threadTotal, tokenSplit, totalOf } from "../../../../src/commands/transcript/engine/leaders.js";
import type { ThreadAnalysis } from "../../../../src/commands/transcript/engine/analysis-types.js";
import { classPathsOf } from "../../../../src/commands/transcript/engine/diag/roles.js";
import type { EntryFacts } from "../../../../src/commands/transcript/dialects/types.js";
import { transcriptToolDef } from "../../../../src/commands/transcript/index.js";
import type { DigResult, ExtractResult, LookupResult } from "../../../../src/commands/transcript/output-types.js";
import { Thread, textBlock, toolUse, usage, writeClaudeSession } from "../../../fixtures/transcript/claude.js";
import { CodexThread, idOf, writeCodexStore } from "../../../fixtures/transcript/codex.js";
import { factsOfThread } from "../dialects/codex-helpers.js";

const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length > 0) cleanups.pop()!(); });

async function call<T>(input: Record<string, unknown>): Promise<T> {
  const env = (await transcriptToolDef.run(input as never)) as unknown as { ok: boolean; result: T; error?: string };
  if (!env.ok) throw new Error(env.error);
  return env.result;
}
const bytes = (r: unknown): number => Buffer.byteLength(JSON.stringify(r));

const thread = (o: Partial<ThreadAnalysis> & { nativeId: string }): ThreadAnalysis =>
  ({ alias: o.nativeId, isMain: false, turns: [], tokens: [], ...o }) as ThreadAnalysis;

describe("token leaders (FR-TRNS-0101)", () => {
  it("totalOf adds input, cache_read, cache_write and output, never reasoning; undefined when nothing is recorded", () => {
    expect(totalOf({ input: 1, cache_read: 2, cache_write: 3, output: 4, reasoning: 100 })).toBe(10);
    expect(totalOf({ output: 5 })).toBe(5);
    expect(totalOf({})).toBeUndefined();
    expect(totalOf(undefined)).toBeUndefined();
  });

  it("tokenSplit gives the total, main and subagent totals and shares, the largest thread and the top subagents", () => {
    const main = thread({ nativeId: "m", isMain: true, tokens: [{ model: "a", input: 60, output: 10 }, { model: "b", output: 5 }] as never, peakContext: { tokens: 50, thread: "m", pos: "3" } as never });
    const k1 = thread({ nativeId: "k1", tokens: [{ model: "a", input: 20 }] as never });
    const k2 = thread({ nativeId: "k2", tokens: [{ model: "a", input: 5 }] as never });
    const none = thread({ nativeId: "k3" });
    const s = tokenSplit([main, k1, k2, none], (id) => `s-${id}`, 1)!;
    expect(s).toEqual({
      total: 100, main_total: 75, main_share: 0.75, subagents_total: 25, subagents_share: 0.25,
      largest: { thread: "s-m", total: 75, share: 0.75, peak_context: 50 }, top_subagents: [{ thread: "s-k1", total: 20, share: 0.2 }],
    });
    expect(threadTotal(none)).toBeUndefined();
    expect(tokenSplit([none], (id) => id)).toBeUndefined();
  });

  it("phasesOf: a main prompt phase holds its own calls plus every subagent spawned in it, descendants included through the subtree", () => {
    const main = thread({
      nativeId: "m", isMain: true, tokens: [{ model: "a", input: 30 }] as never,
      promptPhases: [
        { tokens: {}, spawned: [] },
        { ref: "m:1", tokens: { input: 10 }, spawned: ["k1"] },
        { ref: "m:9", tokens: { input: 20 }, spawned: [] },
      ],
    });
    const k1 = thread({ nativeId: "k1", tokens: [{ model: "a", input: 40 }] as never, subtree: { tokens: { input: 70 }, modelCalls: 0, toolCalls: 0, threads: 2 } });
    const k2 = thread({ nativeId: "k2", parent: "k1", tokens: [{ model: "a", input: 30 }] as never });
    const p = phasesOf([main, k1, k2], (id) => id)!;
    expect(p.total).toBe(100);
    expect(p.rows).toEqual([{ phase: 1, ref: "m:1", tokens: 80, share: 0.8 }, { phase: 2, ref: "m:9", tokens: 20, share: 0.2 }]);
    expect(p.largest.phase).toBe(1);
    expect(phasesOf([k1], (id) => id)).toBeUndefined();
    expect(phasesOf([thread({ nativeId: "m", isMain: true, promptPhases: [{ tokens: {}, spawned: [] }, { ref: "m:1", tokens: {}, spawned: [] }] })], (id) => id)).toBeUndefined();
  });
  it("phasesOf: a child of main with no spawning call falls in the phase of its creation time; phase 0 is shown when it holds tokens", () => {
    const t0 = Date.UTC(2026, 0, 1);
    const main = thread({
      nativeId: "m", isMain: true, tokens: [{ model: "a", input: 50 }] as never,
      promptPhases: [{ tokens: {}, spawned: [] }, { ref: "m:3", ms: t0 + 60_000, tokens: { input: 20 }, spawned: [] }, { ref: "m:8", ms: t0 + 120_000, tokens: { input: 30 }, spawned: [] }],
    });
    const early = thread({ nativeId: "g", parent: "m", created: new Date(t0).toISOString(), start: new Date(t0 + 200_000).toISOString(), tokens: [{ model: "a", input: 25 }] as never });
    const late = thread({ nativeId: "h", parent: "m", start: new Date(t0 + 130_000).toISOString(), tokens: [{ model: "a", input: 25 }] as never });
    const p = phasesOf([main, early, late], (id) => id)!;
    expect(p.rows).toEqual([
      { phase: 0, ref: "m:", tokens: 25, share: 0.25 }, { phase: 1, ref: "m:3", tokens: 20, share: 0.2 }, { phase: 2, ref: "m:8", tokens: 55, share: 0.55 },
    ]);
  });
});

describe("output classing paths (FR-TRNS-0075)", () => {
  const f = (inputKey: string | undefined, kind = "shell"): EntryFacts => ({ type: "x", discriminators: [], call: { tool: { raw: "T", name: "T", kind: kind as never }, ...(inputKey !== undefined ? { inputKey } : {}) } });
  it("takes an explicit path field, a skill load's SKILL.md, else the path tokens of command, cmd or pattern; a raw input is the command", () => {
    expect(classPathsOf(f('{"file_path":"/w/a.md","command":"cat /w/b.md"}'))).toEqual(["/w/a.md"]);
    expect(classPathsOf(f('{"skill":"hitl"}', "skill"))).toEqual(["skills/hitl/SKILL.md"]);
    expect(classPathsOf(f('{"command":"cd /work && cat skills/a/SKILL.md ./b.txt $HOME/x"}'))).toEqual(["/work", "skills/a/SKILL.md", "./b.txt"]);
    expect(classPathsOf(f('{"cmd":"ls","workdir":"/repo/x"}'))).toBeUndefined();
    expect(classPathsOf(f('{"cmd":"cat /repo/skills/a/SKILL.md"}'))).toEqual(["/repo/skills/a/SKILL.md"]);
    expect(classPathsOf(f('{"command":["bash","-lc","cat /w/x.md"]}'))).toEqual(["/w/x.md"]);
    // prose fields never class a call (FR-TRNS-0075): an Agent prompt or a WebFetch URL naming paths is path-less
    expect(classPathsOf(f('{"prompt":"read /w/skills/a/SKILL.md and /w/src/b.ts","description":"x"}'))).toBeUndefined();
    expect(classPathsOf(f('{"url":"https://h.example/a/b","prompt":"see /x/y"}'))).toBeUndefined();
    expect(classPathsOf(f("raw patch of ~/notes/a.md"))).toEqual(["~/notes/a.md"]);
    expect(classPathsOf(f('{"cmd":"ls"}'))).toBeUndefined();
    expect(classPathsOf(f('{"command":"cat AGENTS.md"}'))).toBeUndefined();
    expect(classPathsOf(f(undefined))).toBeUndefined();
  });
});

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

describe("Codex prompts and file lines (FR-TRNS-0066, 0042)", () => {
  const A = idOf(1);
  it("every UserMessage item has role prompt (a mid-turn one stays an injected input too); task_started starts the turn", () => {
    const t = new CodexThread(A).meta().started("a").context("a").user("a", "go").user("a", "also this").complete("a");
    const roles = factsOfThread(t).per.flat().filter((x) => x.role === "prompt" || x.turn !== undefined).map((x) => [x.role, x.turn ? Object.keys(x.turn)[0] : undefined]);
    expect(roles).toEqual([["metadata", "start"], ["prompt", undefined], ["prompt", "injected"], ["metadata", "end"]]);
  });

  it("dig entries and lookup matches name file and line when the position is a record ordinal", async () => {
    const store = writeCodexStore([{ thread: new CodexThread(A).meta().started("a").context("a").user("a", "find the needle").complete("a") }]);
    cleanups.push(store.cleanup);
    const lk = await call<LookupResult>({ subcommand: "lookup", agent: "codex", path: store.paths[0], query: ".", regex: true, role: "prompt" });
    expect(lk.matches.length).toBe(1);
    expect(lk.matches[0]!.file_line).toMatch(/\.jsonl:L\d+$/);
    const d = await call<DigResult>({ subcommand: "dig", agent: "codex", path: store.paths[0], area: lk.matches[0]!.ref });
    expect(d.entries[0]!.file_line).toBe(lk.matches[0]!.file_line);
  });
});
