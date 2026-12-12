/** Copied history counted once. FR-TRNS-0051 (engine side), 0099 copied_history. */
import { describe, it, expect } from "vitest";
import { CopyIndex, type CopyMark } from "../../../../../src/commands/transcript/engine/copies.js";
import type { Sink } from "../../../../../src/commands/transcript/engine/run.js";
import type { FakeRec } from "../../../../fixtures/transcript/fake-dialect.js";
import { runState } from "./helpers.js";

/** n model calls, each its own uuid-like key; one call and one usage record per key. */
const history = (n: number, prefix: string): FakeRec[] =>
  Array.from({ length: n }, (_, i): FakeRec => ({ type: "usage", key: `${prefix}${i}`, copyKey: `${prefix}${i}`, model: "m", input: 10 }));

describe("owner first (FR-TRNS-0051)", () => {
  it("AC1: two fork subagents share 82 uuids with main: the shared records count once, in main", async () => {
    // Scenario: main holds 82 records; two forks copy all 82 and add 3 own model calls each.
    // main -> s1 (start 01) -> s2 (start 02); the copies are not counted anywhere.
    const r = await runState([
      { id: "main", records: [{ type: "prompt", text: "p" }, ...history(82, "u")] },
      { id: "s1", parent: "main", start: "2026-01-01T00:00:01Z", records: [{ type: "prompt", text: "c" }, ...history(82, "u"), ...history(3, "own1-")] },
      { id: "s2", parent: "main", start: "2026-01-01T00:00:02Z", records: [{ type: "prompt", text: "c" }, ...history(82, "u"), ...history(3, "own2-")] },
    ]);
    const by = (id: string) => r.state.threads.find((t) => t.nativeId === id)!;
    expect(by("main").modelCalls).toBe(82);
    expect(by("s1")).toMatchObject({ modelCalls: 3, copied: 82 });
    expect(by("s2")).toMatchObject({ modelCalls: 3, copied: 82 });
    expect(r.state.copiedRecords).toBe(164);
    expect(r.state.stats?.counts.modelCalls).toBe(88);
    expect(r.state.stats?.counts.tokens.input).toBe(880);
    const w = r.warnings.filter((x) => x.code === "copied_history");
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ count: 164, first_ref: `${by("s1").alias}:2` });
    expect(w[0]?.threads).toEqual([by("s1").alias, by("s2").alias]);
  });

  it("the holder with the earliest start owns a key that main does not hold; a tie goes to the lower native id", async () => {
    // Scenario: s-b (start 02) and s-a (start 01) both hold key k; main does not. Then s-d and s-c start together and share j.
    const marks: Array<[string, string, string | undefined]> = [];
    const sink: Sink = { onEntry: (e, f, _v, c) => void (f.copyKey && marks.push([f.copyKey, e.pos, c?.method])) };
    const one = (k: string): FakeRec[] => [{ type: "usage", key: k, copyKey: k, input: 1 }];
    const r = await runState([
      { id: "main", records: [{ type: "meta" }] },
      { id: "s-b", parent: "main", start: "2026-01-01T00:00:02Z", records: one("k") },
      { id: "s-a", parent: "main", start: "2026-01-01T00:00:01Z", records: one("k") },
      { id: "s-d", parent: "main", start: "2026-01-01T00:00:03Z", records: one("j") },
      { id: "s-c", parent: "main", start: "2026-01-01T00:00:03Z", records: one("j") },
    ], { sinks: [sink] });
    const c = (id: string) => r.state.threads.find((t) => t.nativeId === id)!.copied;
    expect([c("s-a"), c("s-b"), c("s-c"), c("s-d")]).toEqual([0, 1, 0, 1]);
    expect(marks.filter((m) => m[2] === "key")).toHaveLength(2);
  });

  it("the same thread repeating a key is not a copy, and a thread continued in a second file is one thread", async () => {
    const r = await runState([{ id: "main", records: [...history(3, "u"), ...history(3, "u")] }]);
    expect(r.state.threads[0]).toMatchObject({ copied: 0, modelCalls: 3 });
    expect(r.warnings.some((w) => w.code === "copied_history")).toBe(false);
  });

  it("AC2: a Codex-style child copies 10 parent turn records: they leave the child's turn and token totals", async () => {
    // Scenario: parent turn T1 holds 10 records keyed by turn id; the child replays them (same key) then runs its own turn T2.
    const parentRecs: FakeRec[] = Array.from({ length: 10 }, (_, i): FakeRec => ({ type: "usage", key: `p${i}`, copyKey: "T1", input: 5 }));
    const r = await runState([
      { id: "main", records: [{ type: "prompt", text: "a", key: "T1" }, ...parentRecs] },
      {
        id: "child", parent: "main", start: "2026-01-01T00:00:01Z",
        records: [...parentRecs.map((x, i) => ({ ...x, key: `c${i}` })), { type: "prompt", text: "own", key: "T2", copyKey: "T2" }, { type: "usage", key: "own", copyKey: "T2", input: 7 }],
      },
    ]);
    const child = r.state.threads.find((t) => t.nativeId === "child")!;
    expect(child.copied).toBe(10);
    expect(child.turns).toHaveLength(1);
    expect(child.turns[0]?.tokens).toEqual({ input: 7 });
    expect(child.tokens).toEqual([{ model: "unknown", input: 7 }]);
    expect(r.state.stats?.counts.tokens.input).toBe(57);
  });
});

describe("heuristic marks (FR-TRNS-0051)", () => {
  it("a dialect `copied` mark without owner takes the parent thread, method heuristic, same position", async () => {
    const seen: CopyMark[] = [];
    const sink: Sink = { onEntry: (_e, _f, _v, c) => void (c && seen.push(c)) };
    const r = await runState([
      { id: "main", records: [{ type: "meta" }] },
      { id: "kid", parent: "main", records: [{ type: "usage", key: "h", input: 3, copied: true }, { type: "usage", key: "g", input: 4, copied: true, owner: "other" }, { type: "usage", key: "own", input: 1 }] },
    ], { sinks: [sink] });
    expect(seen).toEqual([
      { method: "heuristic", owner: { thread: "main", pos: "1" } },
      { method: "heuristic", owner: { thread: "other", pos: "2" } },
    ]);
    expect(r.state.stats?.counts.tokens.input).toBe(1);
    expect(r.warnings.find((w) => w.code === "copied_history")?.count).toBe(2);
  });
});

describe("dig index mode (FR-TRNS-0051.AC3)", () => {
  it("keeps key to owning ref for watched keys only, and a copied record reaches the sink with the owning ref", async () => {
    // Scenario: main holds a, b, c; the in-area thread holds a and c (K = {a, c}); b is never stored.
    const idx = new CopyIndex({ keep: "ref", watch: new Set(["a", "c"]) });
    const owners: Array<CopyMark | undefined> = [];
    const sink: Sink = { onEntry: (_e, f, _v, c) => void (f.copyKey && owners.push(c)) };
    const rec = (k: string): FakeRec => ({ type: "usage", key: k, copyKey: k });
    await runState([
      { id: "main", records: [rec("a"), rec("b"), rec("c")] },
      { id: "s1", parent: "main", start: "2026-01-01T00:00:01Z", records: [rec("a"), rec("c"), rec("z")] },
    ], { copies: idx, sinks: [sink], profile: "index" });
    expect(idx.size()).toBe(2);
    expect(idx.ownerOf("a")).toEqual({ thread: "main", pos: "1" });
    expect(idx.ownerOf("b")).toBeUndefined();
    expect(owners).toEqual([undefined, undefined, undefined, { method: "key", owner: { thread: "main", pos: "1" } }, { method: "key", owner: { thread: "main", pos: "3" } }, undefined]);
  });

  it("membership mode keeps no positions", () => {
    const idx = new CopyIndex();
    expect(idx.decide("m", "1", [{ type: "x", discriminators: [], copyKey: "k" }])).toBeUndefined();
    const mark = idx.decide("s", "1", [{ type: "x", discriminators: [], copyKey: "k" }]);
    expect(mark).toEqual({ method: "key" });
    expect(idx.ownerOf("k")).toBeUndefined();
    expect(idx.count()).toBe(1);
  });
});
