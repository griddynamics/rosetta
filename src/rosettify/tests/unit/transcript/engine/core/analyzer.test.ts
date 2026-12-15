/** Analyzer core over the fake dialect. FR-TRNS-0036, 0050, 0061, 0062, 0066, 0068, 0069, 0073. */
import { describe, it, expect } from "vitest";
import { type FakeRec } from "../../../../fixtures/transcript/fake-dialect.js";
import { mainOnly, runFake, thread } from "./helpers.js";

const T = (s: number): string => new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString();

describe("thread tree (FR-TRNS-0050)", () => {
  it("AC1: a subagent spawned by another subagent reports that subagent as parent, with the spawning call ref", async () => {
    const r = await runFake([
      { id: "main", records: [{ type: "call", id: "a", tool: "Agent" }, { type: "result", id: "a", spawn: "sa" }] },
      { id: "sa", start: T(1), records: [{ type: "meta" }, { type: "call", id: "b", tool: "Agent" }, { type: "result", id: "b", spawn: "sb" }] },
      { id: "sb", start: T(2), records: [{ type: "meta" }] },
    ]);
    expect(thread(r, "sa")).toMatchObject({ parent: "main", spawnRef: { thread: "main", pos: "1" }, unlinked: false });
    expect(thread(r, "sb")).toMatchObject({ parent: "sa", spawnRef: { thread: "sa", pos: "2" }, unlinked: false });
    expect(r.warnings).toEqual([]);
  });
  it("a recorded parent without a spawning call keeps a null spawn ref and no warning (folder nesting)", async () => {
    const r = await runFake([{ id: "main", records: [{ type: "meta" }] }, { id: "c", parent: "main", records: [{ type: "meta" }] }]);
    expect(thread(r, "c")).toMatchObject({ parent: "main", spawnRef: null, unlinked: false });
    expect(r.warnings).toEqual([]);
  });
  it("the spawn is listed on the turn in which the call was made", async () => {
    const r = await runFake([
      {
        id: "main",
        records: [
          { type: "prompt", text: "one" }, { type: "prompt", text: "two" },
          { type: "call", id: "a", tool: "Agent" }, { type: "prompt", text: "three" }, { type: "result", id: "a", spawn: "sa" },
        ],
      },
      { id: "sa", start: T(1), records: [{ type: "meta" }] },
    ]);
    expect(thread(r, "main").turns.map((t) => t.spawned)).toEqual([[], ["sa"], []]);
  });
  it("a spawn link on a result with no paired call gives the parent and a null ref", async () => {
    const r = await runFake([
      { id: "main", records: [{ type: "result", spawn: "sa" }] },
      { id: "sa", start: T(1), records: [{ type: "meta" }] },
    ]);
    expect(thread(r, "sa")).toMatchObject({ parent: "main", spawnRef: null, unlinked: false });
  });
  it("role and effort come from facts, role from discovery too; the first value wins", async () => {
    const r = await runFake([
      { id: "main", records: [{ type: "meta", effort: "high", version: "1.2", model: "m1" }, { type: "meta", effort: "low", role: "boss", version: "1.2", model: "m2" }] },
      { id: "w", parent: "main", role: "worker", records: [{ type: "meta" }] },
    ]);
    expect(thread(r, "main")).toMatchObject({ effort: "high", role: "boss", models: ["m1", "m2"] });
    expect(thread(r, "w").role).toBe("worker");
    expect(r.state).toMatchObject({ versions: ["1.2"], models: ["m1", "m2"] });
  });
});

describe("turns (FR-TRNS-0062, 0066)", () => {
  it("AC1: an injected input on a thread with human origin is counted on the current turn, not a turn start", async () => {
    const r = await runFake(mainOnly([
      { type: "prompt", text: "go", origin: "human" }, { type: "inject", label: "task-notification" },
      { type: "inject", label: "task-notification" }, { type: "inject", label: "reminder" },
      { type: "prompt", text: "next", origin: "human" },
    ]));
    const turns = thread(r, "main").turns;
    expect(turns).toHaveLength(2);
    expect(turns[0]).toMatchObject({ firstPos: "1", lastPos: "4", origin: "human", prompt: "go", injected: { "task-notification": 2, reminder: 1 } });
    expect(turns[1]).toMatchObject({ firstPos: "5", lastPos: "5", injected: {} });
  });
  it("fallback candidates: with an origin anywhere in the thread they become injected inputs of the current turn", async () => {
    const r = await runFake(mainOnly([
      { type: "prompt", text: "a", fallback: true, origin: "peer" },
      { type: "prompt", text: "b", origin: "human" }, { type: "prompt", text: "c", fallback: true, origin: "peer" },
      { type: "prompt", text: "d", fallback: true },
    ]));
    const turns = thread(r, "main").turns;
    expect(turns).toHaveLength(1);
    expect(turns[0]?.injected).toEqual({ peer: 1, untagged: 1 });
  });
  it("fallback candidates: with no origin anywhere in the thread every candidate starts a turn", async () => {
    const r = await runFake(mainOnly([{ type: "prompt", text: "a", fallback: true }, { type: "call", tool: "Read" }, { type: "prompt", text: "b", fallback: true }]));
    expect(thread(r, "main").turns.map((t) => [t.firstPos, t.lastPos, t.calls.length])).toEqual([["1", "2", 1], ["3", "3", 0]]);
  });
  it("calls are assigned to the turn they occurred in at thread end, in order, with failed and layer", async () => {
    const r = await runFake(mainOnly([
      { type: "call", id: "x", tool: "Pre" },
      { type: "prompt", text: "a" }, { type: "call", id: "c1", tool: "Read" }, { type: "call", id: "c2", tool: "Bash", layer: "item" },
      { type: "result", id: "c2", failed: "format" },
      { type: "prompt", text: "b" }, { type: "call", tool: "Grep" },
    ]));
    const m = thread(r, "main");
    expect(m.turns[0]?.calls).toEqual([
      { tool: "Read", pos: "3", layer: "call", failed: false },
      { tool: "Bash", pos: "4", layer: "item", failed: true },
    ]);
    expect(m.turns[1]?.calls.map((c) => c.tool)).toEqual(["Grep"]);
    expect(m.toolCalls).toBe(3);
  });
  it("AC3: a turn start with no matching end has no status and no duration; ended turns match by key", async () => {
    const r = await runFake(mainOnly([
      { type: "prompt", text: "a", key: "k1", ts: T(0) }, { type: "prompt", text: "b", key: "k2", ts: T(10) },
      { type: "turn_end", key: "k1", status: "aborted", duration_ms: 4500, ts: T(11) },
      { type: "prompt", text: "c", key: "k3", ts: T(20) }, { type: "turn_end", key: "k3", status: "ok", ts: T(26) },
    ]));
    const t = thread(r, "main").turns;
    expect(t[0]).toMatchObject({ status: "aborted", durationS: 4.5, start: T(0) });
    expect(t[1]).not.toHaveProperty("status");
    expect(t[1]).not.toHaveProperty("durationS");
    expect(t[2]).toMatchObject({ status: "ok", durationS: 6 });
    expect(thread(r, "main").failedTurns).toBe(1);
  });
  it("an end with no key closes the turn it falls in; a key of no turn is ignored; no prompt means no turns", async () => {
    const r = await runFake(mainOnly([{ type: "prompt", text: "a" }, { type: "turn_end", status: "canceled" }, { type: "turn_end", key: "zz", status: "failed" }]));
    expect(thread(r, "main").turns[0]?.status).toBe("canceled");
    expect(thread(r, "main").failedTurns).toBe(1);
    const none = await runFake(mainOnly([{ type: "call", tool: "Read" }, { type: "turn_end", status: "failed" }]));
    expect(thread(none, "main")).toMatchObject({ turns: [], toolCalls: 1, failedTurns: 0 });
  });
  it("fallback prompt before the first real turn demotes without a turn to land in", async () => {
    const r = await runFake(mainOnly([{ type: "prompt", fallback: true, origin: "x" }, { type: "prompt", origin: "human" }]));
    expect(thread(r, "main").turns).toHaveLength(1);
    expect(thread(r, "main").turns[0]?.injected).toEqual({});
  });
});

describe("pairing and failures (FR-TRNS-0036.AC1, 0073)", () => {
  it("0036.AC1: a result pairs with its call by id; the open map is freed, so a repeated id pairs a later call", async () => {
    const r = await runFake(mainOnly([
      { type: "prompt", text: "p" }, { type: "call", id: "same", tool: "A" }, { type: "result", id: "same", failed: "format" },
      { type: "call", id: "same", tool: "B" }, { type: "result", id: "same" },
    ]));
    expect(thread(r, "main").turns[0]?.calls.map((c) => [c.tool, c.failed])).toEqual([["A", true], ["B", false]]);
  });
  it("AC1: a failed result with is_error counts one failed call with method format", async () => {
    const r = await runFake(mainOnly([{ type: "call", id: "a", tool: "A" }, { type: "result", id: "a", failed: "format" }]));
    expect(thread(r, "main").failedCalls).toEqual({ count: 1, by_method: { format: 1 } });
  });
  it("AC2: a text-heuristic failure is counted with its method; methods are listed only when seen", async () => {
    const r = await runFake(mainOnly([
      { type: "call", id: "a", tool: "A" }, { type: "result", id: "a", failed: "text-heuristic" },
      { type: "call", id: "b", tool: "B" }, { type: "result", id: "b" },
    ]));
    expect(thread(r, "main").failedCalls).toEqual({ count: 1, by_method: { "text-heuristic": 1 } });
  });
  it("failures and calls are reported per layer when a layer is recorded; tool_calls counts the call layer", async () => {
    const r = await runFake(mainOnly([
      { type: "call", id: "a", tool: "exec", layer: "call" }, { type: "result", id: "a", failed: "text-heuristic" },
      { type: "call", id: "i", tool: "exec", layer: "item" }, { type: "result", id: "i", failed: "format" },
      { type: "call", id: "j", tool: "patch", layer: "item" }, { type: "result", id: "j" },
    ]));
    const m = thread(r, "main");
    expect(m.layers).toEqual({ call: { tool_calls: 1, failed_calls: 1 }, item: { tool_calls: 2, failed_calls: 1 } });
    expect(m.toolCalls).toBe(1);
    expect(m.failedCalls.count).toBe(2);
  });
  it("no layer fact means no layers object; a failed result without a call still counts", async () => {
    const r = await runFake(mainOnly([{ type: "call", tool: "A" }, { type: "result", id: "ghost", failed: "format" }]));
    expect(thread(r, "main")).not.toHaveProperty("layers");
    expect(thread(r, "main").failedCalls.count).toBe(1);
  });
});

describe("model calls and tokens (FR-TRNS-0068, 0061)", () => {
  const usage = (i: number, extra: Partial<FakeRec> = {}): FakeRec => ({
    type: "usage", key: `m${i}`, model: "mod-a", input: 10, cache_read: 5, cache_write: 1, output: 3, context: 100 + i, ...extra,
  });
  it("0061.AC1: 40 calls on one model report 40 calls and the summed classes for that model", async () => {
    const r = await runFake(mainOnly(Array.from({ length: 40 }, (_, i) => usage(i))));
    const m = thread(r, "main");
    expect(m.modelCalls).toBe(40);
    expect(m.tokens).toEqual([{ model: "mod-a", input: 400, cache_read: 200, cache_write: 40, output: 120 }]);
    expect(m.peakContext).toMatchObject({ tokens: 139, ref: "main:40", pos: "40" });
    expect(m.firstCall).toEqual({ input: 10, cache_read: 5, cache_write: 1, context: 100 });
  });
  it("0068.AC1: one key is one model call: a repeated key is not counted twice; classes never recorded stay absent", async () => {
    const r = await runFake(mainOnly([usage(1), usage(1, { input: 999 }), { type: "usage", key: "r", model: "mod-b", output: 7, reasoning: 2 }]));
    const m = thread(r, "main");
    expect(m.modelCalls).toBe(2);
    expect(m.tokens).toEqual([
      { model: "mod-a", input: 10, cache_read: 5, cache_write: 1, output: 3 }, { model: "mod-b", output: 7, reasoning: 2 },
    ]);
    expect(m.models).toEqual(["mod-a", "mod-b"]);
  });
  it("a call without a model takes the thread's last model, else unknown (not added to session models)", async () => {
    const r = await runFake(mainOnly([{ type: "usage", key: "a", output: 1 }, { type: "meta", model: "set" }, { type: "usage", key: "b", output: 2 }]));
    expect(thread(r, "main").tokens).toEqual([{ model: "unknown", output: 1 }, { model: "set", output: 2 }]);
    expect(r.state.models).toEqual(["set"]);
  });
  it("a deferred usage fact (group closed at thread end) lands in the turn of its record and keeps its position", async () => {
    const r = await runFake(mainOnly([
      { type: "prompt", text: "a" }, usage(1, { deferred: true, context: 500 }), { type: "prompt", text: "b" }, { type: "call", tool: "Read" },
    ]));
    const m = thread(r, "main");
    expect(m.turns.map((t) => t.modelCalls)).toEqual([1, 0]);
    expect(m.turns[0]?.tokens).toEqual({ input: 10, cache_read: 5, cache_write: 1, output: 3 });
    expect(m.peakContext?.ref).toBe("main:2");
  });
  it("per turn: tokens, model calls and calls per model call (max and mean) from the calls' model-call keys", async () => {
    const r = await runFake(mainOnly([
      { type: "prompt", text: "a" },
      { type: "call", tool: "R", mc: "x" }, { type: "call", tool: "R", mc: "x" }, { type: "call", tool: "R", mc: "x" },
      { type: "call", tool: "R", mc: "y" }, usage(0, { key: "x" }), usage(1, { key: "y" }), usage(2, { key: "z" }),
    ]));
    const t = thread(r, "main").turns[0];
    expect(t?.modelCalls).toBe(3);
    expect(t?.callsPerModelCall).toEqual({ max: 3, mean: 1.33 });
    expect(thread(r, "main").modelCalls).toBe(3);
  });
  it("a model call known only from its calls still counts; no keys on calls means no calls-per-call stat", async () => {
    const r = await runFake(mainOnly([{ type: "prompt", text: "a" }, { type: "call", tool: "R", mc: "only" }, { type: "prompt", text: "b" }, { type: "call", tool: "R" }, usage(0)]));
    const t = thread(r, "main").turns;
    expect(t[0]).toMatchObject({ modelCalls: 1, callsPerModelCall: { max: 1, mean: 1 } });
    expect(t[1]?.callsPerModelCall).toBeUndefined();
  });
  it("api errors, messages and compactions are counted per thread", async () => {
    const r = await runFake(mainOnly([
      { type: "api_error" }, { type: "api_error" }, { type: "msg", dir: "sent" }, { type: "msg", dir: "received" }, { type: "msg" },
      { type: "compact", pre: 900, post: 100 }, { type: "compact" },
    ]));
    expect(thread(r, "main")).toMatchObject({ apiErrors: 2, msgsSent: 2, msgsReceived: 1, compactions: [{ pos: "6", pre: 900, post: 100 }, { pos: "7" }] });
  });
});

describe("timing, gaps and anomalies (FR-TRNS-0069)", () => {
  it("AC1: two consecutive entries 75 s apart give one gap with both refs; exactly gap_seconds is not a gap", async () => {
    const r = await runFake(mainOnly([
      { type: "meta", ts: T(0) }, { type: "meta", ts: T(60) }, { type: "meta", ts: T(135) }, { type: "meta", ts: T(140) },
    ]));
    expect(thread(r, "main").gaps).toEqual([{ s: 75, from: "2", to: "3" }]);
  });
  it("gaps follow file order: a timestamp stepping backward is no gap and the next one measures from it", async () => {
    const r = await runFake(mainOnly([{ type: "meta", ts: T(500) }, { type: "meta", ts: T(10) }, { type: "meta", ts: T(100) }]), { params: { gap_seconds: 60 } });
    expect(thread(r, "main").gaps).toEqual([{ s: 90, from: "2", to: "3" }]);
    expect(thread(r, "main")).toMatchObject({ start: T(10), end: T(500), spanS: 490 });
    expect(thread(r, "main").steps).toEqual({ longest: { ms: 90_000, from: "main:2", to: "main:3" }, backward: 1 });
  });
  it("prompt phases: every prompt record starts a phase (mid-turn too); a call belongs to the phase where its usage is recorded", async () => {
    const r = await runFake(mainOnly([
      { type: "usage", key: "pre", input: 1, model: "m" }, { type: "prompt", text: "p" }, { type: "usage", key: "a", input: 10, model: "m" },
      { type: "fact", x: { role: "prompt" } }, { type: "usage", key: "b", input: 100, model: "m" },
    ]));
    const ph = thread(r, "main").promptPhases!;
    expect(ph.map((p) => p.tokens.input)).toEqual([1, 10, 100]);
    expect(ph.map((p) => p.ref)).toEqual([undefined, "main:2", "main:4"]);
    expect(thread(r, "main").turns).toHaveLength(1);
  });
  it("the longest step is chosen by exact ms (gaps that round alike keep their order) and the first wins a true tie", async () => {
    const ms = (n: number): string => new Date(Date.UTC(2026, 0, 1) + n).toISOString();
    const r = await runFake(mainOnly([
      { type: "meta", ts: ms(0) }, { type: "meta", ts: ms(3_300_111) }, { type: "meta", ts: ms(6_600_233) }, { type: "meta", ts: ms(9_900_355) },
    ]), { params: { gap_seconds: 60 } });
    expect(thread(r, "main").gaps.map((g) => g.s)).toEqual([3300.1, 3300.1, 3300.1]);
    expect(thread(r, "main").steps).toEqual({ longest: { ms: 3_300_122, from: "main:2", to: "main:3" }, backward: 0 });
  });
  it("gap_seconds is a parameter; entries with no time and approximate times take no part", async () => {
    const r = await runFake(mainOnly([
      { type: "meta", ts: T(0) }, { type: "meta" }, { type: "meta", ts: T(30) }, { type: "meta", ts: T(3000), approx: true },
    ]), { params: { gap_seconds: 10 } });
    expect(thread(r, "main").gaps).toEqual([{ s: 30, from: "1", to: "3" }]);
    expect(r.state.approx).toBe(true);
  });
  it("AC2: a result stamped before its call omits the duration and adds one anomaly warning", async () => {
    const r = await runFake(mainOnly([
      { type: "prompt", text: "p" },
      { type: "call", id: "a", tool: "A", ts: T(10) }, { type: "result", id: "a", ts: T(8) },
      { type: "call", id: "b", tool: "B", ts: T(20) }, { type: "result", id: "b", ts: T(25) },
      { type: "call", id: "c", tool: "C", ts: T(30) }, { type: "result", id: "c", ts: T(20) },
    ]));
    const calls = thread(r, "main").turns[0]?.calls;
    expect(calls?.map((c) => c.ms)).toEqual([undefined, 5000, undefined]);
    const w = r.warnings.filter((x) => x.code === "anomaly");
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ count: 2, first_ref: "main:3" });
  });
  it("the offset of a time fact is kept as the session start offset", async () => {
    const none = await runFake(mainOnly([{ type: "meta", ts: T(1) }]));
    expect(none.state).not.toHaveProperty("startOffset");
    const r = await runFake(mainOnly([{ type: "meta", ts: T(1), offset: "+02:00" }, { type: "meta", ts: T(2), offset: "+03:00" }]));
    expect(r.state.startOffset).toBe("+02:00");
  });
});
