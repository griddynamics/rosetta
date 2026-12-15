/** Overview rows on the fake dialect. FR-TRNS-0060-0063, 0070, 0072, 0074. */
import { describe, it, expect } from "vitest";
import type { CollapsedRun } from "../../../../../src/commands/transcript/output-types.js";
import type { FakeRec } from "../../../../fixtures/transcript/fake-dialect.js";
import { effectiveTable } from "../../../../../src/commands/transcript/engine/overview.js";
import { cursorTable } from "../../../../../src/commands/transcript/tables/cursor.js";
import type { Params } from "../../../../../src/commands/transcript/types.js";
import { aliasOf } from "../state/helpers.js";
import { call, overviewOf, prompt, recordedTable, result } from "./helpers.js";

const read = (path: string): FakeRec => ({ type: "call", tool: "Read", kind: "read", art: [{ kind: "file", value: path, op: "read", method: "native" }] });
const use = (key: string, extra: Partial<FakeRec> = {}): FakeRec => ({ type: "usage", key, model: "m1", input: 10, cache_read: 100, output: 5, context: 110, ...extra });

describe("0062 turn rows", () => {
  it("AC1: 12 consecutive Read calls collapse into one item with a ref range", async () => {
    const recs: FakeRec[] = [prompt(), ...Array.from({ length: 12 }, (_, i) => call(`r${i}`, "Read")), call("w", "Write")];
    const { ov } = await overviewOf([{ id: "main", records: recs }]);
    expect(ov.turns["main"]![0]!.calls).toEqual([
      { tool: "Read", count: 12, failed: 0, refs: "main:2-13" }, { tool: "Write", ref: "main:14" },
    ]);
  });
  it("runs below collapse_min stay single items; collapse_min is respected", async () => {
    const recs: FakeRec[] = [prompt(), call("a", "Read"), call("b", "Read"), call("c", "Bash")];
    const two = await overviewOf([{ id: "main", records: recs }]);
    expect((two.ov.turns["main"]![0]!.calls[0] as CollapsedRun).count).toBe(2);
    const three = await overviewOf([{ id: "main", records: recs }], { params: { collapse_min: 3 } });
    expect(three.ov.turns["main"]![0]!.calls).toHaveLength(3);
  });
  it("AC2: a main turn that spawns a subagent lists its alias and sums tokens by class over 6 model calls", async () => {
    const recs: FakeRec[] = [prompt("p", { ts: "2026-01-01T00:00:00.000Z" }), ...Array.from({ length: 6 }, (_, i) => use(`u${i}`)),
      call("sp", "Agent", { spawnArgs: {} }), result("sp")];
    recs[recs.length - 1] = { type: "result", id: "sp", spawn: "kid" };
    const { ov, r } = await overviewOf([{ id: "main", records: recs }, { id: "kid", parent: "main", records: [prompt("k")] }]);
    const row = ov.turns["main"]![0]!;
    expect(row.model_calls).toBe(6);
    expect(row.tokens).toEqual({ input: 60, cache_read: 600, output: 30 });
    expect(row.spawned).toEqual([aliasOf(r, "kid")]);
  });
  it("renders a large prompt as a descriptor with its ref and a small one whole", async () => {
    const big = Array.from({ length: 150 }, () => "w").join(" ");
    const { ov } = await overviewOf([{ id: "main", records: [prompt("short"), prompt(big)] }]);
    const [a, b] = ov.turns["main"]!;
    expect(a!.prompt).toBe("short");
    expect(b!.prompt).toMatchObject({ $descriptor: { kind: "text", words: 150, ref: "main:2" } });
  });
});

describe("0061 thread rows", () => {
  it("AC1: reports model calls and tokens by class per model", async () => {
    const recs: FakeRec[] = [prompt(), ...Array.from({ length: 40 }, (_, i) => use(`u${i}`))];
    const { ov } = await overviewOf([{ id: "main", records: recs }]);
    expect(ov.threads[0]).toMatchObject({ model_calls: 40, tokens: [{ model: "m1", input: 400, cache_read: 4000, output: 200 }], refs: "main:1-41" });
  });
  it("AC2: role and effort of a child appear on its row, with the parent alias and spawn ref", async () => {
    const recs: FakeRec[] = [prompt(), call("sp", "Agent", { spawnArgs: {} }), { type: "result", id: "sp", spawn: "kid" }];
    const { ov, r } = await overviewOf([
      { id: "main", records: recs },
      { id: "kid", parent: "main", records: [{ type: "meta", role: "worker", effort: "high" }, prompt("k")] },
    ]);
    expect(ov.threads[1]).toMatchObject({ alias: aliasOf(r, "kid"), role: "worker", effort: "high", parent: "main", spawn_ref: "main:2" });
    expect(ov.threads[0]!).not.toHaveProperty("spawn_ref");
  });
  it("carries time, subtree, output chars, cache share and last text where recorded, and none of them when an area narrows the call", async () => {
    const recs: FakeRec[] = [prompt("p", { ts: "2026-01-01T00:00:00.000Z" }), use("u1", { ts: "2026-01-01T00:00:10.000Z" }),
      { type: "fact", x: { assistantText: { words: 3, chars: 12, lines: 1, kind: "text" } as never } }];
    const full = await overviewOf([{ id: "main", records: recs }]);
    const t = full.ov.threads[0]!;
    expect(t.time).toBeDefined();
    expect(t.subtree).toMatchObject({ model_calls: 1, tool_calls: 0 });
    expect(t.last_text?.descriptor.$descriptor).toMatchObject({ kind: "text", words: 3, ref: "main:3" });
    expect(t.cache_read_share).toBeDefined();
    const narrow = await overviewOf([{ id: "main", records: recs }], { area: "main:1-2" });
    const n = narrow.ov.threads[0]!;
    expect([n.time, n.last_text, n.cache_read_share, n.output_chars]).toEqual([undefined, undefined, undefined, undefined]);
    expect(n.model_calls).toBe(1);
  });
  it("an area naming the whole thread keeps time, cache share and output chars on its row (FR-TRNS-0077, 0089)", async () => {
    const recs: FakeRec[] = [prompt("p", { ts: "2026-01-01T00:00:00.000Z" }), use("u1", { ts: "2026-01-01T00:00:10.000Z" })];
    const whole = await overviewOf([{ id: "main", records: recs }], { area: "main" });
    expect(whole.ov.threads[0]!.time).toBeDefined();
    expect(whole.ov.threads[0]!.cache_read_share).toBeDefined();
  });
  it("omits subtree tokens when no thread of the subtree recorded any (0070.AC2)", async () => {
    const full = await overviewOf([{ id: "main", records: [prompt("p"), { type: "usage", key: "u1", model: "m1" }, call("c1", "Read")] }]);
    const sub = full.ov.threads[0]!.subtree!;
    expect(sub).not.toHaveProperty("tokens");
    expect(sub.tool_calls).toBe(1);
  });
  it("includes the 0061 counters of messages, failed turns and API errors only when recorded (0070)", async () => {
    const recs: FakeRec[] = [prompt(), { type: "msg", dir: "sent" }, { type: "api_error" }, { type: "turn_end", status: "failed" }];
    const on = await overviewOf([{ id: "main", records: recs }]);
    expect(on.ov.threads[0]).toMatchObject({ msgs_sent: 1, msgs_received: 0, failed_turns: 1, api_errors: 1 });
    const off = await overviewOf([{ id: "main", records: recs }], { table: recordedTable(["messages", "api_errors", "turn_status"]) });
    const row = off.ov.threads[0]!;
    expect([row.msgs_sent, row.failed_turns, row.api_errors]).toEqual([undefined, undefined, undefined]);
    expect(off.ov.stats.failed_turns).toBeUndefined();
  });
});

describe("0070 unrecorded metrics are omitted, never 0", () => {
  it("omits tokens, models, calls, context and timestamps from rows and the session when not recorded", async () => {
    const recs: FakeRec[] = [prompt("p", { ts: "2026-01-01T00:00:00.000Z" }), use("u1", { ts: "2026-01-01T00:00:05.000Z" })];
    const t = recordedTable(["tokens", "model", "model_calls", "per_call_context", "per_call_input", "timestamps", "hooks", "per_call_failures"]);
    const { ov } = await overviewOf([{ id: "main", records: recs }], { table: t });
    const row = ov.threads[0]!;
    for (const k of ["tokens", "models", "model_calls", "peak_context", "first_call", "start", "end", "span_s", "failed_calls"] as const) expect(row[k], k).toBeUndefined();
    expect(ov.turns["main"]![0]).not.toHaveProperty("tokens");
    expect(ov.session).not.toHaveProperty("wall_s");
    expect(ov.session).not.toHaveProperty("models");
    for (const k of ["tokens", "model_calls", "wall_s", "hook_runs", "failed_calls"] as const) expect(ov.stats[k], k).toBeUndefined();
    expect(ov.facets).not.toHaveProperty("model");
    expect(ov.facets).not.toHaveProperty("hook_event");
    expect(ov.aggregates.session).not.toHaveProperty("hooks");
  });
});

describe("0060 session and 0067 no cost", () => {
  it("reports cwd, versions, models and the switches in effect", async () => {
    const recs: FakeRec[] = [{ type: "meta", cwd: "/work/p", version: "1.2.3", model: "model-a" }, prompt("p", { ts: "2026-01-01T00:00:00.000Z" }), use("u", { model: "model-b", ts: "2026-01-01T00:01:00.000Z" })];
    const { ov } = await overviewOf([{ id: "main", records: recs }], { params: { include_subagent_meta: true } });
    expect(ov.session).toMatchObject({
      agent: "claude", session_id: "sid", cwd: "/work/p", versions: ["1.2.3"], wall_s: 60,
      switches: { include_sqlite: false, include_subagent_meta: true, include_tool_results: false, include_workspace_meta: false },
    });
    expect([...(ov.session.models ?? [])].sort()).toEqual(["model-a", "model-b"]);
  });
  it("0067.AC1: no key of session, threads, turns or aggregates names a cost, price or currency", async () => {
    const recs: FakeRec[] = [prompt(), use("u1"), read("a.ts"), { type: "fact", x: { raw: { "cost-state": 1 } } as never }];
    const { ov } = await overviewOf([{ id: "main", records: recs }]);
    const keys = new Set<string>();
    const walk = (v: unknown): void => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { keys.add(k); walk(x); }
    };
    walk({ s: ov.session, t: ov.threads, u: ov.turns, a: ov.aggregates });
    expect([...keys].filter((k) => /cost|price|currency|usd/i.test(k))).toEqual([]);
  });
});

describe("0063 aggregates", () => {
  it("AC1: a file read 30 times with top_n 20 lists count 30, 20 refs and omitted 10", async () => {
    const recs: FakeRec[] = [prompt(), ...Array.from({ length: 30 }, () => read("src/a.ts")), read("src/b.ts")];
    const { ov } = await overviewOf([{ id: "main", records: recs }]);
    const files = ov.aggregates.session.files;
    expect(files[0]).toMatchObject({ path: "src/a.ts", op: "read", count: 30, omitted: 10, methods: ["native"] });
    expect(files[0]!.refs).toHaveLength(20);
    expect(files[0]!.refs![0]).toBe("main:2");
    expect(files[1]).toMatchObject({ path: "src/b.ts", count: 1, omitted: 0 });
    expect(ov.aggregates.threads?.["main"]?.files[0]?.count).toBe(30);
  });
  it("AC2: a spawn with fork_context true reports it, with the child alias; lists are ordered by count", async () => {
    const recs: FakeRec[] = [prompt(), call("sp", "Agent", { spawnArgs: { fork_context: true }, spawnType: "worker", model: "m2" }), { type: "result", id: "sp", spawn: "kid" },
      call("a", "Bash"), call("b", "Bash"), call("c", "Read")];
    const { ov, r } = await overviewOf([{ id: "main", records: recs }, { id: "kid", parent: "main", records: [prompt("k")] }]);
    expect(ov.aggregates.session.spawns[0]).toMatchObject({ alias: aliasOf(r, "kid"), type: "worker", model: "m2", args: { fork_context: true }, count: 1 });
    expect(ov.aggregates.session.tools.map((t) => [t.tool, t.count])).toEqual([["Bash", 2], ["Agent", 1], ["Read", 1]]);
  });
  it("renders large spawn argument values as descriptors", async () => {
    const big = Array.from({ length: 150 }, () => "w").join(" ");
    const { ov } = await overviewOf([{ id: "main", records: [prompt(), call("sp", "Agent", { spawnArgs: { note: big, fork_context: false } })] }]);
    expect(ov.aggregates.session.spawns[0]!.args).toMatchObject({ fork_context: false, note: { $descriptor: { kind: "text", words: 150 } } });
  });
});

describe("0072 and 0074 area and stats shape", () => {
  const threads = (): Array<{ id: string; parent?: string; records: FakeRec[] }> => [
    { id: "main", records: [prompt(), call("r", "Read"), call("sp", "Agent", { spawnArgs: {} }), { type: "result", id: "sp", spawn: "kid" }] },
    { id: "kid", parent: "main", records: [prompt("q"), call("b", "Bash"), call("b2", "Bash"), use("u")] },
  ];
  it("0072.AC1: with an area of one subagent, turn rows and thread rows are that thread's only", async () => {
    const probe = await overviewOf(threads());
    const kid = probe.ov.threads[1]!.alias;
    const { ov } = await overviewOf(threads(), { area: kid });
    expect(Object.keys(ov.turns)).toEqual([kid]);
    expect(ov.threads.map((t) => t.alias)).toEqual([kid]);
    expect(ov.threads[0]!.tool_calls).toBe(2);
    expect(Object.keys(ov.aggregates.threads ?? {})).toEqual([kid]);
    expect(ov.session.files).toHaveLength(2);
  });
  it("0074: stats and facets come from the area only; facets of recorded dimensions are listed even when empty", async () => {
    const probe = await overviewOf(threads());
    const kid = probe.ov.threads[1]!.alias;
    const whole = probe.ov;
    expect(whole.stats).toMatchObject({ threads: 2, turns: 2, prompts: 2, tool_calls: 4, model_calls: 1, subagents: 1 });
    expect(whole.facets["tool"]).toEqual([{ value: "Bash", count: 2 }, { value: "Agent", count: 1 }, { value: "Read", count: 1 }]);
    const { ov } = await overviewOf(threads(), { area: kid });
    expect(ov.stats).toMatchObject({ threads: 1, turns: 1, tool_calls: 2, subagents: 0 });
    expect(ov.facets["tool"]).toEqual([{ value: "Bash", count: 2 }]);
    expect(ov.facets["thread"]).toEqual([{ value: kid, count: 4 }]);
    expect(ov.facets["permission_denial"]).toEqual([]);
  });
  it("0074.AC3: a metric the table does not record drops its stats and facet", async () => {
    const t = recordedTable(["tokens", "model", "model_calls"]);
    const { ov } = await overviewOf(threads(), { table: t });
    expect(ov.stats).not.toHaveProperty("tokens");
    expect(ov.stats).not.toHaveProperty("model_calls");
    expect(ov.facets).not.toHaveProperty("model");
  });
});

describe("effectiveTable with include_sqlite (0021.AC1, AC2)", () => {
  const on = { include_sqlite: true } as Params;
  it("marks model and context use recorded only for the values the database gave", () => {
    const got = effectiveTable(cursorTable, on, { model: "m" }).capabilities;
    expect([got.model, got.context_pct]).toEqual(["recorded", { switch: "include_sqlite" }]);
    expect(effectiveTable(cursorTable, on, { model: "m", context_pct: 3 }).capabilities.context_pct).toBe("recorded");
    expect(effectiveTable(cursorTable, on).capabilities.model).toEqual({ switch: "include_sqlite" });
  });
});
