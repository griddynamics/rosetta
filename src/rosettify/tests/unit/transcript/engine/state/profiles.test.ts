/** Profiles full | index | search and the final sink interface. FR-TRNS-0039, 0051, 0070. */
import { describe, it, expect } from "vitest";
import type { Sink } from "../../../../../src/commands/transcript/engine/run.js";
import type { FakeRec } from "../../../../fixtures/transcript/fake-dialect.js";
import { runState } from "./helpers.js";

const threads = (): Array<{ id: string; parent?: string; start?: string; records: FakeRec[] }> => [
  { id: "main", records: [{ type: "prompt", text: "p" }, { type: "call", id: "1", tool: "Read" }, { type: "result", id: "1" }, { type: "usage", key: "u", copyKey: "u", input: 4 }] },
  { id: "kid", parent: "main", start: "2026-01-01T00:00:01Z", records: [{ type: "prompt", text: "q" }, { type: "usage", key: "u", copyKey: "u", input: 4 }] },
];

describe("profiles", () => {
  it("full: analysis, aggregates, stats and copies", async () => {
    const r = await runState(threads(), { profile: "full" });
    expect(r.state.aggregates).toBeDefined();
    expect(r.state.stats?.counts.toolCalls).toBe(1);
    expect(r.state.copiedRecords).toBe(1);
    expect(r.state.threads.map((t) => t.turns.length)).toEqual([1, 1]);
  });
  it("index (dig pass 1): analysis and copies, no counting state", async () => {
    const r = await runState(threads(), { profile: "index" });
    expect(r.state.aggregates).toBeUndefined();
    expect(r.state.stats).toBeUndefined();
    expect(r.state.copiedRecords).toBe(1);
    expect(r.state.threads[0]).toMatchObject({ toolCalls: 1, modelCalls: 1 });
    expect(r.warnings.some((w) => w.code === "copied_history")).toBe(true);
  });
  it("search (lookup): copies and positions only; sinks still see every fact with the copy mark; no analysis", async () => {
    const seen: Array<[string, string, boolean]> = [];
    const sink: Sink = { onEntry: (e, f, v, c) => void seen.push([v.alias("kid"), `${e.pos}:${f.type}`, c !== undefined]) };
    const r = await runState(threads(), { profile: "search", sinks: [sink] });
    expect(r.state.threads).toEqual([]);
    expect(r.state.stats).toBeUndefined();
    expect(r.state.copiedRecords).toBe(0);
    expect(seen.map((x) => x.slice(1))).toEqual([["1:prompt", false], ["2:call", false], ["3:result", false], ["4:usage", false], ["1:prompt", false], ["2:usage", true]]);
    expect(r.warnings.find((w) => w.code === "copied_history")?.count).toBe(1);
    expect(r.files.map((f) => f.lines)).toEqual([4, 2]);
  });
  it("default profile is full", async () => {
    const r = await runState(threads());
    expect(r.state.stats?.counts.threads).toBe(2);
  });
  it("0039: counts come from raw facts and do not change with the level or the exclude and truncation inputs", async () => {
    const a = await runState(threads(), { params: { level: "overview" } });
    const b = await runState(threads(), { params: { level: "full", large_words: 1, truncate_words: 1, exclude_add: ["x"], exclude_remove: ["y"] } });
    expect(b.state.stats).toEqual(a.state.stats);
    expect(b.state.aggregates?.session.tools).toEqual(a.state.aggregates?.session.tools);
  });
  it("deferred facts (thread end) are counted at their own position", async () => {
    const r = await runState([{ id: "main", records: [{ type: "prompt", text: "p" }, { type: "usage", key: "d", input: 3, deferred: true }, { type: "meta" }] }], { area: "main:2" });
    expect(r.state.stats?.counts).toMatchObject({ modelCalls: 1, tokens: { input: 3 } });
  });
});
