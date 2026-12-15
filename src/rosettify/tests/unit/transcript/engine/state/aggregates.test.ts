/** Aggregates with capped refs, skills, rules, hooks, spawns. FR-TRNS-0063, 0082, 0083 (engine side). */
import { describe, it, expect } from "vitest";
import { ranked, newBucket } from "../../../../../src/commands/transcript/engine/aggregates.js";
import type { Artifact } from "../../../../../src/commands/transcript/types.js";
import type { FakeRec } from "../../../../fixtures/transcript/fake-dialect.js";
import { runState } from "./helpers.js";
import { aggregatesOf } from "../../../../../src/commands/transcript/engine/overview-agg.js";
import { resolveParams } from "../../../../../src/commands/transcript/params.js";
import { claudeTable } from "../../../../../src/commands/transcript/tables/claude.js";


const read = (path: string, method: Artifact["method"] = "native"): Artifact => ({ kind: "file", value: path, op: "read", method });
const agg = async (records: FakeRec[], topN = 20) => {
  const r = await runState([{ id: "main", records }], { params: { top_n: topN } });
  return { r, s: r.state.aggregates!.session, t: r.state.aggregates!.threads.get("main")! };
};

describe("files (0063)", () => {
  it("AC1: a file read 30 times with top_n 20 has count 30 and 20 refs (10 omitted), in session and thread", async () => {
    const { s, t } = await agg(Array.from({ length: 30 }, (): FakeRec => ({ type: "call", tool: "Read", kind: "read", art: [read("a.ts")] })));
    for (const b of [s, t]) {
      const f = [...b.files.values()][0]!;
      expect(f).toMatchObject({ path: "a.ts", op: "read", count: 30 });
      expect(f.refs).toHaveLength(20);
      expect(f.count - f.refs.length).toBe(10);
      expect(f.refs[0]).toEqual({ thread: "main", pos: "1" });
    }
  });
  it("lists are ordered by count descending; op and method are part of the item; one path with two ops is two items", async () => {
    const { s } = await agg([
      { type: "call", art: [read("a")] }, { type: "call", art: [read("b")] }, { type: "call", art: [read("b")] },
      { type: "call", art: [{ kind: "file", value: "a", op: "edit", method: "patch" }, { kind: "file", value: "a", op: "read", method: "shell-heuristic" }] },
    ]);
    const list = ranked(s.files.values());
    expect(list.map((f) => [f.path, f.op, f.count])).toEqual([["a", "read", 2], ["b", "read", 2], ["a", "edit", 1]]);
    expect([...list[0]!.methods]).toEqual(["native", "shell-heuristic"]);
  });
  it("an operation with no op is listed as unspecified; read output chars attach to a single read; several shell reads are marked shared", async () => {
    const { s } = await agg([
      { type: "call", id: "c1", art: [{ kind: "file", value: "g", method: "shell-heuristic" }] },
      { type: "call", id: "c2", art: [read("one")] }, { type: "result", id: "c2", outChars: 120 },
      { type: "call", id: "c3", art: [read("x", "shell-heuristic"), read("y", "shell-heuristic")] }, { type: "result", id: "c3", outChars: 50 },
    ]);
    const by = (p: string) => [...s.files.values()].find((f) => f.path === p)!;
    expect(by("g").op).toBe("unspecified");
    expect(by("one").readChars).toBe(120);
    expect(by("x")).toMatchObject({ shared: true });
    expect(by("x").readChars).toBeUndefined();
    expect(by("one").shared).toBeUndefined();
  });
});

describe("tools, mcp, web (0063)", () => {
  it("tool failures come from the paired result; item layer is its own row", async () => {
    const { s } = await agg([
      { type: "call", id: "1", tool: "Bash" }, { type: "result", id: "1", failed: "format" },
      { type: "call", id: "2", tool: "Bash" }, { type: "result", id: "2" },
      { type: "call", id: "3", tool: "Bash", layer: "item" }, { type: "result", id: "3", failed: "text-heuristic" },
    ]);
    expect([...s.tools.values()].map((t) => [t.tool, t.layer, t.count, t.failed])).toEqual([["Bash", undefined, 2, 1], ["Bash", "item", 1, 1]]);
  });
  it("MCP calls per server and tool with failures; a missing namespace is `unknown`", async () => {
    const { s } = await agg([
      { type: "call", id: "1", tool: "search", kind: "mcp", ns: "docs" }, { type: "result", id: "1", failed: "format" },
      { type: "call", tool: "other", kind: "mcp" },
    ]);
    expect([...s.mcp.values()].map((m) => [m.server, m.tool, m.count, m.failed])).toEqual([["docs", "search", 1, 1], ["unknown", "other", 1, 0]]);
  });
  it("web: urls always, queries only from search or fetch tools (a grep pattern is not a web request)", async () => {
    const { s } = await agg([
      { type: "call", tool: "WebSearch", kind: "websearch", art: [{ kind: "query", value: "q1", method: "native" }] },
      { type: "call", tool: "Bash", kind: "shell", art: [{ kind: "query", value: "pattern", op: "search", method: "shell-heuristic" }, { kind: "url", value: "https://h.example/x", method: "shell-heuristic" }] },
    ]);
    expect([...s.web.values()].map((w) => [w.kind, w.value])).toEqual([["query", "q1"], ["url", "https://h.example/x"]]);
  });
});

describe("skills and rules (0082)", () => {
  it("AC1: a SKILL.md read gives a loaded skill with method shell-heuristic", async () => {
    const { s } = await agg([{ type: "call", art: [{ kind: "skill", value: "x", op: "read", method: "shell-heuristic" }] }]);
    expect([...s.skillsLoaded.values()].map((k) => [k.name, [...k.methods]])).toEqual([["x", ["shell-heuristic"]]]);
  });
  it("AC2: 40 available skills and one loaded (coding) are reported separately", async () => {
    const names = Array.from({ length: 40 }, (_, i) => `s${i}`);
    const { s } = await agg([
      { type: "fact", skill: { state: "available", names } },
      { type: "fact", skill: { state: "loaded", name: "coding" } },
    ]);
    expect(s.skillsAvailable).toEqual({ names: new Set(names), listings: 1 });
    expect([...s.skillsLoaded.keys()]).toEqual(["coding"]);
  });
  it("listings repeated per call share one distinct name set in the session; the thread keeps only the listing count", async () => {
    const { s, t } = await agg([
      { type: "fact", skill: { state: "available", names: ["a", "b"] } },
      { type: "fact", skill: { state: "available", names: ["b", "c"] } },
      { type: "fact", skill: { state: "available", names: ["a", "b"] } },
    ]);
    expect(s.skillsAvailable).toEqual({ names: new Set(["a", "b", "c"]), listings: 3 });
    expect(t.skillsAvailable).toEqual({ listings: 3 });
  });
  it("rules from facts and from artifacts merge by path with both methods", async () => {
    const { s } = await agg([
      { type: "fact", rule: "AGENTS.md" },
      { type: "call", art: [{ kind: "rule", value: "AGENTS.md", op: "read", method: "native" }] },
    ]);
    expect([...s.rules.values()].map((r) => [r.path, r.count, [...r.methods]])).toEqual([["AGENTS.md", 2, ["native"]]]);
  });
});

describe("hooks (0083)", () => {
  it("AC1: a failed hook end counts one failure for its event; durations add; a start phase is not a run", async () => {
    const { s } = await agg([
      { type: "fact", hook: { event: "PreToolUse", phase: "start", key: "k" } },
      { type: "fact", hook: { event: "PreToolUse", phase: "end", key: "k", ok: false, duration_ms: 30 } },
      { type: "fact", hook: { event: "PreToolUse", ok: true, duration_ms: 20 } },
    ]);
    expect([...s.hooks.values()]).toMatchObject([{ event: "PreToolUse", runs: 2, failed: 1, durationMs: 50 }]);
  });
  it("AC2: async responses with no phase count as runs of their event", async () => {
    const { s } = await agg([{ type: "fact", hook: { event: "PostToolUse" } }, { type: "fact", hook: { event: "PostToolUse" } }]);
    expect([...s.hooks.values()][0]).toMatchObject({ event: "PostToolUse", runs: 2, failed: 0 });
  });
});

describe("spawns, injected, messages (0063.AC2)", () => {
  it("AC2: a spawn keeps the arguments the format records; the child is set when the result links it", async () => {
    const { s, t } = await agg([
      { type: "call", id: "sp", tool: "spawn", kind: "spawn", spawnArgs: { fork_context: true }, spawnType: "worker", model: "mm" },
      { type: "result", id: "sp", spawn: "child-1" },
    ]);
    for (const b of [s, t]) expect(b.spawns).toMatchObject([{ args: { fork_context: true }, type: "worker", model: "mm", child: "child-1", count: 1 }]);
  });
  it("injected kinds and message directions are counted per scope", async () => {
    const { s } = await agg([
      { type: "inject", label: "reminder" }, { type: "inject", label: "reminder" },
      { type: "msg", dir: "sent", x: { message: { dir: "sent", peer: "p" } } }, { type: "msg", dir: "received" },
    ]);
    expect(s.injected.get("reminder")).toBe(2);
    expect(s.messages).toMatchObject({ sent: 1, received: 1 });
    expect(s.messages.peers.get("p")).toEqual({ sent: 1, received: 0 });
  });
  it("per-thread buckets are separate from the session bucket; session sums the threads", async () => {
    const r = await runState([
      { id: "main", records: [{ type: "call", art: [read("a")] }] },
      { id: "kid", parent: "main", records: [{ type: "call", art: [read("a")] }, { type: "call", art: [read("a")] }] },
    ]);
    const a = r.state.aggregates!;
    expect([...a.session.files.values()][0]?.count).toBe(3);
    expect([...a.threads.get("kid")!.files.values()][0]?.count).toBe(2);
    expect([...a.threads.get("main")!.files.values()][0]?.refs).toEqual([{ thread: "main", pos: "1" }]);
  });
  it("tool output chars sum from results", async () => {
    const { s, t } = await agg([{ type: "result", outChars: 5 }, { type: "result", outChars: 7 }]);
    expect([s.toolOutputChars, t.toolOutputChars]).toEqual([12, 12]);
  });
});

describe("skill names are paged like the other aggregate lists (0063, 0100)", () => {
  it("a limit keeps that many names from the offset; the rest are counted in omitted_items", () => {
    const b = newBucket();
    b.skillsAvailable = { listings: 1, names: new Set(Array.from({ length: 30 }, (_, i) => `s${i}`)) };
    const params = resolveParams({ subcommand: "extract", agent: "claude", path: "/x", top_n: 5, offset: 10 } as never, "extract");
    const out = aggregatesOf(b, { alias: (x) => x, table: claudeTable, params, hooksRecorded: true });
    expect(out.skills_available.names).toEqual(["s10", "s11", "s12", "s13", "s14"]);
    expect(out.omitted_items?.["skills_available.names"]).toBe(15);
    const whole = aggregatesOf(b, { alias: (x) => x, table: claudeTable, params: resolveParams({ subcommand: "extract", agent: "claude", path: "/x" } as never, "extract"), hooksRecorded: true });
    expect(whole.skills_available.names).toHaveLength(30);
  });
});
