/** Stats and facets counts, capabilities. FR-TRNS-0074, 0070 (engine side), 0072 area. */
import { describe, it, expect } from "vitest";
import { facetItems, reportNotRecorded, statsAvailability, DIMENSIONS } from "../../../../../src/commands/transcript/engine/stats.js";
import { emptyTable } from "../../../../../src/commands/transcript/dialects/types.js";
import { WarningSink } from "../../../../../src/commands/transcript/engine/warnings.js";
import { fakeDialect, fakeTable, type FakeRec } from "../../../../fixtures/transcript/fake-dialect.js";
import { aliasOf, runState } from "./helpers.js";
import { expandNotRecorded } from "../../../../fixtures/transcript/warnings.js";
import { shapeStats } from "../../../../../src/commands/transcript/engine/overview-stats.js";
import { claudeTable } from "../../../../../src/commands/transcript/tables/claude.js";

const counts = {
  threads: 1, turns: 1, prompts: 1, injected: 0, modelCalls: 0, toolCalls: 3, emptyInputCalls: 0, failedCalls: 0, failedTurns: 0, fileReads: 4, fileWrites: 1,
  fileEdits: 0, fileDeletes: 0, distinctFiles: 3, webRequests: 0, mcpCalls: 0, skillsLoaded: 0, hookRuns: 0, subagents: 0, tokens: {},
};

const calls = (tool: string, n: number, extra: Partial<FakeRec> = {}): FakeRec[] =>
  Array.from({ length: n }, (): FakeRec => ({ type: "call", tool, kind: "other", ...extra }));
const stats = async (records: FakeRec[], top = 20) => (await runState([{ id: "main", records }], { params: { top_n: top } })).state.stats!;
const facet = (m: ReadonlyMap<string, number>, top = 20) => facetItems(m, top);

describe("0074 stats and facets", () => {
  it("AC1: 12 Read, 5 Bash, 1 Write give the tool facet Read 12, Bash 5, Write 1 and tool calls 18", async () => {
    const s = await stats([...calls("Write", 1), ...calls("Read", 12), ...calls("Bash", 5)]);
    expect(facet(s.facets.tool)).toEqual([{ value: "Read", count: 12 }, { value: "Bash", count: 5 }, { value: "Write", count: 1 }]);
    expect(s.counts.toolCalls).toBe(18);
  });
  it("item_type counts item-layer records once per record (discriminator item.type); prompts count every prompt record, mid-turn ones too", async () => {
    const s = await stats([
      { type: "prompt", text: "p" }, { type: "meta", sub: "UserMessage" }, { type: "meta", sub: "Reasoning" }, { type: "meta", sub: "Reasoning" },
      { type: "fact", x: { role: "prompt" } },
    ]);
    expect(facet(s.facets.item_type)).toEqual([{ value: "Reasoning", count: 2 }, { value: "UserMessage", count: 1 }]);
    expect(s.counts).toMatchObject({ turns: 1, prompts: 2 });
    const none = await stats([{ type: "prompt", text: "p" }]);
    expect(none.facets.item_type.size).toBe(0);
    expect(none.counts.prompts).toBe(1);
  });
  it("AC2: 30 distinct values with top_n 20 give 20 values and one other with the remaining count and distinct 10", async () => {
    const recs = Array.from({ length: 30 }, (_, i) => calls(`T${String(i).padStart(2, "0")}`, i === 0 ? 3 : 1)).flat();
    const s = await stats(recs);
    const items = facet(s.facets.tool);
    expect(items).toHaveLength(21);
    expect(items[0]).toEqual({ value: "T00", count: 3 });
    expect(items[20]).toEqual({ value: "other", count: 10, distinct: 10 });
  });
  it("AC4: with area set to one subagent alias, stats and facets come from that thread only", async () => {
    const threads = [
      { id: "main", records: [...calls("Read", 4), { type: "prompt", text: "p" } as FakeRec] },
      { id: "kid", parent: "main", records: [...calls("Bash", 2), { type: "prompt", text: "q" } as FakeRec, { type: "usage", key: "u", input: 9, model: "m" } as FakeRec] },
    ];
    const probe = await runState(threads);
    const kid = aliasOf(probe, "kid");
    const r = await runState(threads, { area: kid });
    const s = r.state.stats!;
    expect(s.counts).toMatchObject({ threads: 1, toolCalls: 2, turns: 1, modelCalls: 1 });
    expect(s.counts.tokens).toEqual({ input: 9 });
    expect([...s.facets.tool.keys()]).toEqual(["Bash"]);
    expect([...s.facets.thread]).toEqual([["kid", 4]]);
  });
  it("area with a range counts only positions inside it; the analysis (turns of the thread) is unchanged", async () => {
    const r = await runState([{ id: "main", records: [...calls("Read", 5), { type: "prompt", text: "p" }] }], { area: "main:2-3" });
    expect(r.state.stats?.counts.toolCalls).toBe(2);
    expect(r.state.stats?.counts.turns).toBe(0);
    expect(r.state.threads[0]?.toolCalls).toBe(5);
  });
  it("every stats field is counted from facts: totals, files, web, mcp, skills, hooks, subagents, turns, tokens, wall time", async () => {
    const s = await stats([
      { type: "prompt", text: "p1", ts: "2026-01-01T00:00:00Z", key: "t1" },
      { type: "inject", label: "reminder" },
      { type: "call", id: "1", tool: "Read", kind: "read", mc: "m1", art: [{ kind: "file", value: "a", op: "read", method: "native" }, { kind: "file", value: "b", op: "write", method: "native" }, { kind: "file", value: "a", op: "edit", method: "patch" }, { kind: "file", value: "c", op: "delete", method: "native" }, { kind: "file", value: "d", op: "list", method: "native" }] },
      { type: "result", id: "1", failed: "format" },
      { type: "call", id: "2", tool: "Fetch", kind: "fetch", art: [{ kind: "url", value: "https://h.example/a", method: "native" }] },
      { type: "call", tool: "m", kind: "mcp", ns: "srv" },
      { type: "call", id: "s", tool: "spawn", kind: "spawn", spawnArgs: {} }, { type: "result", id: "s", spawn: "x" },
      { type: "fact", skill: { state: "loaded", name: "k" } },
      { type: "fact", hook: { event: "Stop" } },
      { type: "usage", key: "m1", model: "mod", input: 5, cache_read: 7, output: 2, ts: "2026-01-01T00:01:00Z" },
      { type: "usage", key: "m1", model: "mod", input: 99 },
      { type: "turn_end", status: "failed", ts: "2026-01-01T00:02:00Z" },
    ]);
    expect(s.counts).toMatchObject({
      threads: 1, turns: 1, prompts: 1, injected: 1, modelCalls: 1, toolCalls: 4, failedCalls: 1, failedTurns: 1,
      fileReads: 1, fileWrites: 1, fileEdits: 1, fileDeletes: 1, distinctFiles: 3, webRequests: 1, mcpCalls: 1,
      skillsLoaded: 1, hookRuns: 1, subagents: 1, wallS: 120, tokens: { input: 5, cache_read: 7, output: 2 },
    });
    expect(s.counts.toolOutputChars).toBeUndefined();
  });
  it("facets cover every dimension from raw facts", async () => {
    const s = await stats([
      { type: "prompt", text: "p", key: "t" },
      { type: "inject", label: "reminder" },
      { type: "call", id: "1", tool: "Read", kind: "read", art: [{ kind: "file", value: "a", op: "read", method: "patch" }] },
      { type: "result", id: "1", failed: "format", x: { block: { kind: "permission_denial" } } },
      { type: "call", tool: "m", kind: "mcp", ns: "srv" },
      { type: "call", tool: "W", kind: "fetch", art: [{ kind: "url", value: "https://h.example/a", method: "native" }] },
      { type: "fact", skill: { state: "loaded", name: "k" }, rule: "AGENTS.md", hook: { event: "Stop" } },
      { type: "fact", intervention: { kind: "interrupt", method: "format" }, block: { kind: "hook_block" } },
      { type: "usage", key: "m1", model: "mod", input: 1 },
    ]);
    const d = (k: (typeof DIMENSIONS)[number]) => Object.fromEntries(s.facets[k]);
    expect(d("record_type")).toMatchObject({ prompt: 1, call: 3, usage: 1 });
    expect(d("role")).toMatchObject({ prompt: 1, tool_call: 3, model_call: 1 });
    expect(d("file_op")).toEqual({ read: 1 });
    expect(d("method")).toEqual({ patch: 1, native: 1 });
    expect(d("file_op_method")).toEqual({ "read:patch": 1 }); // FR-TRNS-0063, 0080: file artifacts per op and method
    expect(d("model")).toEqual({ mod: 1 });
    expect(d("thread")).toMatchObject({ main: 9 });
    expect(d("skill")).toEqual({ k: 1 });
    expect(d("rule")).toEqual({ "AGENTS.md": 1 });
    expect(d("hook_event")).toEqual({ Stop: 1 });
    expect(d("mcp_server")).toEqual({ srv: 1 });
    expect(d("web_host")).toEqual({ "h.example": 1 });
    expect(d("injected_kind")).toEqual({ reminder: 1 });
    expect(d("failed_tool")).toEqual({ Read: 1 });
    expect(d("permission_denial")).toEqual({ Read: 1 });
    expect(d("hook_block")).toEqual({ unknown: 1 });
    expect(d("intervention_kind")).toEqual({ interrupt: 1 });
  });
  it("a model call with no model on record is counted under unknown; the current model carries over", async () => {
    const s = await stats([{ type: "usage", key: "a", input: 1 }, { type: "meta", model: "mm" }, { type: "usage", key: "b", input: 1 }]);
    expect(Object.fromEntries(s.facets.model)).toEqual({ unknown: 1, mm: 1 });
  });
  it("tool output chars are reported when results carry them", async () => {
    expect((await stats([{ type: "result", outChars: 9 }])).counts.toolOutputChars).toBe(9);
  });
  it("facet items: count descending, ties by value", () => {
    expect(facetItems(new Map([["b", 2], ["a", 2], ["c", 5]]), 5)).toEqual([{ value: "c", count: 5 }, { value: "a", count: 2 }, { value: "b", count: 2 }]);
    expect(facetItems(new Map([["t1", 1]]), 5, (v) => v.toUpperCase())).toEqual([{ value: "T1", count: 1 }]);
  });
});

describe("0070 capabilities decide omit versus zero", () => {
  const cursorLike = () => {
    const t = fakeTable();
    t.capabilities.tokens = "not_recorded";
    t.capabilities.model = { switch: "include_sqlite" };
    t.capabilities.hooks = "not_recorded";
    t.capabilities.timestamps = "recorded";
    return t;
  };
  it("AC3: unrecorded token and model metrics are not available for stats and facets; recorded ones are", () => {
    const a = statsAvailability(cursorLike());
    expect([a.stats("tokens"), a.stats("hook_runs"), a.stats("wall_s"), a.facet("model"), a.facet("hook_event"), a.facet("tool")]).toEqual([false, false, true, false, false, true]);
    expect(a.stats("distinct_files")).toBe(true);
  });
  it("one not_recorded warning per metric, naming the threads and the reason (format or switch); an active switch is silent; `only` limits the list", () => {
    const w = new WarningSink();
    reportNotRecorded(cursorLike(), w, ["main", "s1"], new Set(), ["tokens", "model", "hooks", "timestamps"]);
    const list = expandNotRecorded(w.list());
    expect(list.map((x) => x.code)).toEqual(["not_recorded", "not_recorded", "not_recorded"]);
    expect(list.map((x) => x.message)).toEqual([
      // one warning per reason names its metrics in first-seen order (FR-TRNS-0120): tokens and hooks share theirs
      "tokens is not recorded: the format does not record it",
      "hooks is not recorded: the format does not record it",
      "model is not recorded: needs include_sqlite",
    ]);
    expect(w.list().map((x) => x.message)).toEqual(["tokens, hooks are not recorded: the format does not record it", "model is not recorded: needs include_sqlite"]);
    expect(list[0]?.threads).toEqual(["main", "s1"]);
    const w2 = new WarningSink();
    reportNotRecorded(cursorLike(), w2, ["main"], new Set(["include_sqlite"]), ["model"]);
    expect(w2.list()).toEqual([]);
    const w2b = new WarningSink();
    reportNotRecorded(cursorLike(), w2b, ["main"], new Set(), ["model"], new Map([["include_sqlite", "include_sqlite is on but the database was unavailable"]]));
    expect(w2b.list().map((x) => x.message)).toEqual(["model is not recorded: include_sqlite is on but the database was unavailable"]);
    const w3 = new WarningSink();
    reportNotRecorded(emptyTable(), w3, ["main"]);
    expect(expandNotRecorded(w3.list()).length).toBe(Object.keys(emptyTable().capabilities).length);
    reportNotRecorded(emptyTable(), w3, ["main"]);
    expect(expandNotRecorded(w3.list()).length).toBe(Object.keys(emptyTable().capabilities).length);
  });
  it("the engine itself does not emit not_recorded warnings (the row builder decides which metrics it omits)", async () => {
    const r = await runState([{ id: "main", records: [{ type: "meta" }] }], { dialect: fakeDialect(fakeTable()) });
    expect(r.warnings.some((w) => w.code === "not_recorded")).toBe(false);
  });
});

describe("stats: native counts first, all-method totals apart (0074, 0102)", () => {
  it("the mixed file totals sit under all_methods, after file_scopes", () => {
    const out = shapeStats({ counts: { ...counts, fileScopes: { native: { reads: 1 } } as never }, facets: {} } as never, claudeTable);
    expect(out).not.toHaveProperty("file_reads");
    expect(out.all_methods).toEqual({ file_reads: 4, file_writes: 1, file_edits: 0, file_deletes: 0, distinct_files: 3 });
    const keys = Object.keys(out);
    expect(keys.indexOf("file_scopes")).toBeLessThan(keys.indexOf("all_methods"));
  });
});
