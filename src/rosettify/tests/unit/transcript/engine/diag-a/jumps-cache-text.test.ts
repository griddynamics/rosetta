/** Context jumps, cache reuse, assistant text. FR-TRNS-0076, 0089, 0059, 0088 (thread last text). */
import { describe, it, expect } from "vitest";
import { cacheShare } from "../../../../../src/commands/transcript/engine/diag/cache.js";
import type { FakeRec } from "../../../../fixtures/transcript/fake-dialect.js";
import { diagTable, main, runDiag } from "./helpers.js";
import { overviewOf, prompt as fprompt } from "../extract/helpers.js";

const use = (key: string, context: number, extra: Partial<FakeRec> = {}): FakeRec => ({ type: "usage", key, context, model: "m", ...extra });

describe("0076 context jumps", () => {
  it("AC1: a call 40,000 above the previous with a 30,000-character result between lists increase 40000 and the result ref, as heuristic", async () => {
    const r = await runDiag([
      { type: "prompt", text: "p" }, use("a", 10000),
      { type: "call", id: "1", tool: "Read", kind: "read" }, { type: "result", id: "1", outChars: 30000 },
      use("b", 50000),
    ]);
    expect(r.state.diag?.contextJumps).toEqual({ total: 1, items: [{ thread: "main", pos: "5", increase: 40000, prevPos: "2", cause: { thread: "main", pos: "4" }, largest: { chars: 30000, pos: "4" }, method: "heuristic" }] });
  });
  it("the largest result lies between the two calls in file order (first on ties): one before the earlier call is never named", async () => {
    const r = await runDiag([
      { type: "prompt", text: "p" }, { type: "result", id: "old", outChars: 90000 }, use("a", 100),
      { type: "result", id: "x", outChars: 500 }, { type: "result", id: "y", outChars: 700 }, { type: "result", id: "z", outChars: 700 }, use("b", 300),
      use("c", 600),
    ]);
    const items = r.state.diag!.contextJumps!.items;
    expect(items.map((j) => [j.pos, j.largest])).toEqual([["8", undefined], ["7", { chars: 700, pos: "5" }]]);
  });
  it("the cause is the LAST result or injected input before the call; none when nothing came between; a prompt hides older ones", async () => {
    const r = await runDiag([
      { type: "prompt", text: "p" }, use("a", 100),
      { type: "result", id: "x" }, { type: "inject", label: "reminder" }, use("b", 300),
      use("c", 500),
      { type: "result", id: "y" }, { type: "prompt", text: "q" }, use("d", 900),
    ]);
    const items = r.state.diag!.contextJumps!.items;
    expect(items.map((j) => [j.pos, j.increase, j.cause?.pos])).toEqual([["9", 400, undefined], ["5", 200, "4"], ["6", 200, undefined]].sort((a, b) => (b[1] as number) - (a[1] as number)));
  });
  it("a decrease is no jump; the list is largest first and holds top_n, total counts all", async () => {
    const recs: FakeRec[] = [{ type: "prompt", text: "p" }, use("a", 100)];
    [150, 120, 400, 300, 360].forEach((c, i) => recs.push(use(`k${i}`, c)));
    const r = await runDiag(recs, { params: { top_n: 2 } });
    expect(r.state.diag!.contextJumps).toMatchObject({ total: 3 });
    expect(r.state.diag!.contextJumps!.items.map((j) => j.increase)).toEqual([280, 60]);
  });
  it("never across a compaction: the first call after it is the new baseline", async () => {
    const r = await runDiag([
      { type: "prompt", text: "p" }, use("a", 90000), { type: "compact", pre: 90000, post: 5000 }, use("b", 7000), use("c", 20000),
    ]);
    expect(r.state.diag!.contextJumps!.items.map((j) => [j.pos, j.increase])).toEqual([["5", 13000]]);
  });
  it("group usage placed at thread end (deferred) is compared by position and finds its cause", async () => {
    const r = await runDiag([
      { type: "prompt", text: "p" }, use("a", 100, { deferred: true }),
      { type: "call", id: "1", tool: "R", kind: "read", mc: "b" }, { type: "result", id: "1" },
      { type: "call", id: "2", tool: "R", kind: "read", mc: "c" }, { type: "result", id: "2" },
      use("b", 700, { deferred: true }), use("c", 900, { deferred: true }),
    ]);
    expect(r.state.diag!.contextJumps!.items.map((j) => [j.pos, j.increase, j.cause?.pos])).toEqual([["7", 600, undefined], ["8", 200, "4"]]);
  });
  it("the same model call is counted once; threads are separate; area keeps only calls inside it", async () => {
    const r = await runDiag([
      { id: "main", records: [{ type: "prompt", text: "p" }, use("a", 10), use("a", 5000), use("b", 20)] },
      { id: "kid", parent: "main", records: [{ type: "prompt", text: "k" }, use("k1", 1), use("k2", 1000)] },
    ]);
    expect(r.state.diag!.contextJumps!.items.map((j) => [j.thread, j.increase])).toEqual([["kid", 999], ["main", 10]]);
    const a = await runDiag([{ type: "prompt", text: "p" }, use("a", 10), use("b", 500), use("c", 600)], { area: "main:4" });
    expect(a.state.diag!.contextJumps!.items.map((j) => j.increase)).toEqual([100]);
  });
  it("AC2: a format with no per-call context (copilot-like) reports context jumps not recorded", async () => {
    const r = await runDiag([{ type: "prompt", text: "p" }, use("a", 10), use("b", 99)], { table: diagTable(["time_breakdown"]) });
    expect(r.state.diag?.contextJumps).toBeUndefined();
    expect(r.state.diag?.notRecorded).toContain("context_jumps");
  });
});

describe("0089 cache reuse", () => {
  it("AC1: 900 cached of 1,000 total input is share 0.9; missing data or a zero total has no share", () => {
    expect(cacheShare({ input: 100, cache_read: 900 })).toBe(0.9);
    expect(cacheShare({ input: 100, cache_read: 800, cache_write: 100 })).toBe(0.8);
    expect(cacheShare({ input: 100 })).toBeUndefined();
    expect(cacheShare({ input: 0, cache_read: 0 })).toBeUndefined();
  });
  it("the thread row carries the mean share of calls that recorded cache data", async () => {
    const r = await runDiag([
      { type: "prompt", text: "p" }, { type: "usage", key: "a", input: 100, cache_read: 900 }, { type: "usage", key: "b", input: 500, cache_read: 500 },
      { type: "usage", key: "c", input: 7 },
    ]);
    expect(main(r).cacheReadShare).toBe(0.7);
  });
  it("AC2: cache_read falling from 200,000 to 10,000 after a model change lists the drop with both refs and the model change", async () => {
    const r = await runDiag([
      { type: "prompt", text: "p" },
      { type: "usage", key: "a", model: "m1", input: 10, cache_read: 200000 }, { type: "usage", key: "b", model: "m2", input: 10, cache_read: 10000 },
    ]);
    expect(r.state.diag!.cache).toEqual({ total: 1, drops: [{ thread: "main", pos: "3", prevPos: "2", drop: 190000, cause: "model_change" }], calls: 2, meanShare: 0.9995 });
  });
  it("a compaction between the calls is the cause; with neither there is no cause; a rise is no drop; top_n keeps the largest", async () => {
    const r = await runDiag([
      { type: "prompt", text: "p" },
      { type: "usage", key: "a", model: "m", input: 1, cache_read: 1000 }, { type: "compact" },
      { type: "usage", key: "b", model: "m", input: 1, cache_read: 100 }, { type: "usage", key: "c", model: "m", input: 1, cache_read: 5000 },
      { type: "usage", key: "d", model: "m", input: 1, cache_read: 4900 },
    ]);
    expect(r.state.diag!.cache!.drops).toEqual([
      { thread: "main", pos: "4", prevPos: "2", drop: 900, cause: "compaction" },
      { thread: "main", pos: "6", prevPos: "5", drop: 100 },
    ]);
    const t = await runDiag([{ type: "prompt", text: "p" }, ...[500, 400, 100, 300].map((c, i): FakeRec => ({ type: "usage", key: `k${i}`, input: 1, cache_read: c }))], { params: { top_n: 1 } });
    expect(t.state.diag!.cache).toMatchObject({ total: 2 });
    expect(t.state.diag!.cache!.drops.map((d) => d.drop)).toEqual([300]);
  });
  it("model change by a session fact or the usage model, also for deferred usage", async () => {
    const r = await runDiag([
      { type: "prompt", text: "p" }, { type: "meta", model: "m1" }, { type: "usage", key: "a", input: 1, cache_read: 900 },
      { type: "meta", model: "m2" }, { type: "usage", key: "b", input: 1, cache_read: 100 },
    ]);
    expect(r.state.diag!.cache!.drops).toHaveLength(1);
    expect(r.state.diag!.cache!.drops[0]!.cause).toBe("model_change");
    // deferred usage keeps file order; its own model field names the model
    const d = await runDiag([
      { type: "prompt", text: "p" },
      { type: "usage", key: "a", model: "m1", input: 1, cache_read: 900, deferred: true },
      { type: "usage", key: "b", model: "m2", input: 1, cache_read: 100, deferred: true },
    ]);
    expect(d.state.diag!.cache!.drops[0]).toMatchObject({ pos: "3", prevPos: "2", cause: "model_change" });
  });
  it("other agents report cache reuse not recorded", async () => {
    const r = await runDiag([{ type: "prompt", text: "p" }, { type: "usage", key: "a", input: 1, cache_read: 9 }], { table: diagTable([]) });
    expect(r.state.diag?.cache).toBeUndefined();
    expect(main(r).cacheReadShare).toBeUndefined();
    expect(r.state.diag?.notRecorded).toContain("cache_reuse");
  });
});

describe("0059 assistant text (+0088 thread last)", () => {
  const text = (words: number, extra: Partial<FakeRec> = {}): FakeRec => ({ type: "fact", x: { assistantText: { words, chars: words * 5, lines: 1, kind: "text" } }, ...extra });
  it("AC1: a turn with 3 assistant texts, the last at ref 220, reports count 3 and last ref 220", async () => {
    const recs: FakeRec[] = [{ type: "prompt", text: "p" }, text(1), text(2)];
    while (recs.length < 218) recs.push({ type: "fact" });
    recs.push(text(4));
    const r = await runDiag(recs);
    expect(recs.length).toBe(219);
    const turn = main(r).turns[0]!;
    expect(turn.assistantTexts).toBe(3);
    expect(turn.lastTextPos).toBe("219");
  });
  it("counts per turn, zero for a turn without text; the thread keeps the last descriptor measures and ref", async () => {
    const r = await runDiag([{ type: "prompt", text: "1" }, text(3), { type: "prompt", text: "2" }, { type: "prompt", text: "3" }, text(9, { x: { assistantText: { words: 9, chars: 40, lines: 2, kind: "diff" } } })]);
    const t = main(r);
    expect(t.turns.map((x) => x.assistantTexts)).toEqual([1, 0, 1]);
    expect(t.turns[1]!.lastTextPos).toBeUndefined();
    expect(t.lastText).toEqual({ pos: "5", words: 9, chars: 40, lines: 2, kind: "diff" });
  });
  it("area excludes texts outside it; a format that does not record text leaves the fields absent", async () => {
    const a = await runDiag([{ type: "prompt", text: "1" }, text(3), text(4)], { area: "main:3" });
    expect(main(a).turns[0]!.assistantTexts).toBe(1);
    const n = await runDiag([{ type: "prompt", text: "1" }, text(3)], { table: diagTable([]) });
    expect(main(n).turns[0]!.assistantTexts).toBeUndefined();
    expect(main(n).lastText).toBeUndefined();
    expect(n.state.diag?.notRecorded).toContain("assistant_text");
  });
});

describe("iteration 5: assistant texts per turn on the thread row", () => {
  const text = (words: number): FakeRec => ({ type: "fact", x: { assistantText: { words, chars: words * 5, lines: 1, kind: "text" } } });
  it("gives the most in one turn, the mean over turns and the turn count; absent when the format records no text", async () => {
    const { ov } = await overviewOf([{ id: "main", records: [fprompt(), text(1), text(2), text(3), fprompt("b"), text(1)] }], { table: diagTable() });
    expect(ov.threads[0]!.assistant_texts).toEqual({ max: 3, max_ref: "main:1", mean: 2, turns: 2 });
    const none = await overviewOf([{ id: "main", records: [fprompt(), text(1)] }], { table: diagTable([]) });
    expect(none.ov.threads[0]!.assistant_texts).toBeUndefined();
  });
});
