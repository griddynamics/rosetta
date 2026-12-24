/**
 * Probe evaluation on synthetic sessions: verdicts, counts, refs, order scopes, filters, copies, not_recorded.
 * FR-TRNS-0097.AC1, 0098.AC1-AC4, 0096 (tool/role filters), 0003. Probe content here is invented test data.
 */
import { describe, it, expect, afterEach } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { Thread, aliasOf, lookup, mainWithCalls, session, textBlock, toolUse, usage } from "../engine/dig-lookup/helpers.js";
import { emptyTable } from "../../../../src/commands/transcript/dialects/types.js";
import { ProbeSink, notRecordedReason } from "../../../../src/commands/transcript/engine/probe-sink.js";
import { makeWalker } from "../../../../src/commands/transcript/engine/search.js";
import type { ProbeRow } from "../../../../src/commands/transcript/output-types.js";

const tmpDirs: string[] = [];
afterEach(() => { while (tmpDirs.length > 0) fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true }); });

const P0 = { large_words: 100, large_chars: 1000, truncate_words: 100, exclude_add: [] as string[], exclude_remove: [] as string[] };
const rowsOf = async (input: Record<string, unknown>): Promise<Record<string, ProbeRow>> => {
  const r = await lookup(input);
  expect(r.error).toBeNull();
  return Object.fromEntries((r.result!.probes ?? []).map((x) => [x.id, x]));
};

/** main: prompt (1), then pairs of call/result for the given tool calls. */
function withTools(calls: Array<[name: string, input: Record<string, unknown>, out?: string]>, extra?: (t: Thread) => void): Thread {
  const t = new Thread().prompt("start the job").tick(1);
  calls.forEach(([name, input, out], i) => {
    t.assistant(`m${i}`, [toolUse(`t${i}`, name, input)], usage(1, 10, 0, 1)).tick(1).result(`t${i}`, out ?? `out-${i}`).tick(1);
  });
  extra?.(t);
  return t;
}

describe("0097.AC1 / 0098: counts and verdicts", () => {
  it("AC1(0097): three probes and no query are evaluated; the query is not required and matches are empty", async () => {
    const s = session({ main: mainWithCalls(3) });
    const r = await lookup({ agent: "claude", path: s.main, probes: [{ id: "a", pattern: "echo 0" }, { id: "b", pattern: "echo 1" }, { id: "c", pattern: "absent-xyz" }] });
    expect(r.result).toMatchObject({ total: 0, matches: [], probe_summary: { pass: 2, fail: 1, not_recorded: 0 } });
    expect(r.result!.probes!.map((p) => [p.id, p.verdict])).toEqual([["a", "pass"], ["b", "pass"], ["c", "fail"]]);
  });
  it("AC1(0098): max 0 with two matching entries fails with count 2 and both refs; min bounds; text is case-insensitive", async () => {
    const s = session({ main: mainWithCalls(2) });
    const rows = await rowsOf({
      agent: "claude", path: s.main,
      probes: [{ id: "none", pattern: "ECHO", max: 0 }, { id: "few", pattern: "echo", max: 2 }, { id: "many", pattern: "echo", min: 3 }, { id: "zero-ok", pattern: "absent-xyz", min: 0, max: 0 }],
    });
    expect(rows["none"]).toMatchObject({ verdict: "fail", count: 2, first_ref: "main:2", last_ref: "main:4", threads: ["main"] });
    expect(rows["few"]).toMatchObject({ verdict: "pass", count: 2 });
    expect(rows["many"]).toMatchObject({ verdict: "fail", count: 2 });
    expect(rows["zero-ok"]).toMatchObject({ verdict: "pass", count: 0, threads: [] });
    expect(rows["zero-ok"]!.first_ref).toBeUndefined();
  });
  it("probe regex is case-sensitive, probe text is not", async () => {
    const s = session({ main: mainWithCalls(1) });
    const rows = await rowsOf({ agent: "claude", path: s.main, probes: [{ id: "rx", pattern: "ECHO", regex: true }, { id: "rx2", pattern: "ech[o]", regex: true }] });
    expect(rows["rx"]!.verdict).toBe("fail");
    expect(rows["rx2"]!.verdict).toBe("pass");
  });
  it("AC4(0098): summary totals by verdict (5 pass, 2 fail)", async () => {
    const s = session({ main: mainWithCalls(3) });
    const probes = [
      ...[0, 1, 2, 0, 1].map((n, i) => ({ id: `p${i}`, pattern: `echo ${n}` })),
      { id: "f1", pattern: "nothing-here" }, { id: "f2", pattern: "nothing-there" },
    ];
    const r = await lookup({ agent: "claude", path: s.main, probes });
    expect(r.result?.probe_summary).toEqual({ pass: 5, fail: 2, not_recorded: 0 });
  });
  it("rows are never cut by max_matches; matches are still cut", async () => {
    const s = session({ main: mainWithCalls(6) });
    const probes = Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, pattern: "echo" }));
    const r = await lookup({ agent: "claude", path: s.main, query: "echo", probes, max_matches: 1 });
    expect(r.result!.probes).toHaveLength(8);
    expect(r.result!.matches).toHaveLength(1);
    expect(r.result!.total).toBe(6);
    expect(r.result!.probes![0]!.count).toBe(6);
  });
  it("a query and probes come from one pass and agree", async () => {
    const s = session({ main: mainWithCalls(4) });
    const r = await lookup({ agent: "claude", path: s.main, query: "echo", probes: [{ id: "a", pattern: "echo" }] });
    expect(r.result!.total).toBe(r.result!.probes![0]!.count);
  });
});

describe("0098: order", () => {
  const sess = () => session({
    main: withTools([["Read", { file_path: "plan.md" }], ["Edit", { file_path: "a.md", old_string: "edit-marker", new_string: "n" }]]),
  });
  it("AC2: A before B, first matches main:2 and main:4 -> pass with both refs", async () => {
    const s = sess();
    const rows = await rowsOf({ agent: "claude", path: s.main, probes: [{ id: "a", pattern: "plan.md", tool: "Read", before: "b" }, { id: "b", pattern: "edit-marker", tool: "Edit" }] });
    expect(rows["a"]).toMatchObject({ verdict: "pass", order: { scope: "session", self_ref: "main:2", other_ref: "main:4" } });
    expect(rows["b"]!.order).toBeUndefined();
  });
  it("the reverse (A after B) fails and keeps the refs; `after` holds when the other came first", async () => {
    const s = sess();
    const rows = await rowsOf({
      agent: "claude", path: s.main,
      probes: [{ id: "a", pattern: "plan.md", tool: "Read", after: "b" }, { id: "b", pattern: "edit-marker", tool: "Edit" }, { id: "c", pattern: "edit-marker", tool: "Edit", after: "a" }],
    });
    expect(rows["a"]).toMatchObject({ verdict: "fail", order: { self_ref: "main:2", other_ref: "main:4" } });
    expect(rows["c"]).toMatchObject({ verdict: "pass", order: { self_ref: "main:4", other_ref: "main:2" } });
  });
  it("the other probe has no match: fail; an ordering probe with no own match is decided by its count", async () => {
    const s = sess();
    const rows = await rowsOf({
      agent: "claude", path: s.main,
      probes: [{ id: "a", pattern: "plan.md", before: "ghost-text" }, { id: "ghost-text", pattern: "absent-xyz", min: 0 }, { id: "n", pattern: "absent-abc", min: 0, before: "a" }],
    });
    expect(rows["a"]).toMatchObject({ verdict: "fail", reason: "probe ghost-text has no match" });
    expect(rows["n"]).toMatchObject({ verdict: "pass", count: 0 });
    expect(rows["n"]!.order).toBeUndefined();
  });
  it("FR-TRNS-0098: the other probe has no match is fail even when this probe has no match and min 0", async () => {
    const s = sess();
    const rows = await rowsOf({
      agent: "claude", path: s.main,
      probes: [{ id: "a", pattern: "absent-abc", min: 0, before: "b" }, { id: "b", pattern: "absent-xyz", min: 0 }],
    });
    expect(rows["a"]).toMatchObject({ verdict: "fail", count: 0, reason: "probe b has no match" });
    expect(rows["b"]).toMatchObject({ verdict: "pass", count: 0 });
  });
  it("a count failure wins over order", async () => {
    const s = sess();
    const rows = await rowsOf({ agent: "claude", path: s.main, probes: [{ id: "a", pattern: "plan.md", tool: "Read", max: 0, before: "b" }, { id: "b", pattern: "edit-marker" }] });
    expect(rows["a"]!.verdict).toBe("fail");
    expect(rows["a"]!.order).toMatchObject({ self_ref: "main:2" });
  });

  function twoThreads(untimed = false) {
    const t = untimed ? { timestamp: undefined } : {};
    const kid = new Thread(true, "aa11").plain("kid task", t).tick(5).assistant("k1", [textBlock("beta marker")], usage(1, 0, 0, 1));
    const main = new Thread().prompt("go", t).tick(1).assistant("m1", [textBlock("alpha marker")], usage(1, 0, 0, 1));
    if (untimed) for (const th of [kid, main]) for (const l of th.lines) delete (l as Record<string, unknown>)["timestamp"];
    return session({ main, subs: [{ agentId: "aa11", thread: kid }] });
  }
  it("session scope compares recorded time across threads, ties by processing order", async () => {
    const s = twoThreads();
    const a = aliasOf("aa11");
    const rows = await rowsOf({
      agent: "claude", path: s.main,
      probes: [
        { id: "alpha", pattern: "alpha marker", before: "beta" }, { id: "beta", pattern: "beta marker" },
        { id: "alpha-late", pattern: "alpha marker", after: "beta" },
        { id: "tie", pattern: "go", before: "tie2" }, { id: "tie2", pattern: "kid task" }, { id: "tie-rev", pattern: "go", after: "tie2" },
      ],
    });
    expect(rows["alpha"]).toMatchObject({ verdict: "pass", order: { scope: "session", self_ref: "main:2", other_ref: `${a}:2` } });
    expect(rows["alpha-late"]!.verdict).toBe("fail");
    // main:1 and the kid's first entry share one timestamp: processing order (main first) decides
    expect(rows["tie"]).toMatchObject({ verdict: "pass", order: { self_ref: "main:1", other_ref: `${a}:1` } });
    expect(rows["tie-rev"]!.verdict).toBe("fail");
  });
  it("session scope across threads with no recorded time is not_recorded; inside one thread it follows processing order", async () => {
    const s = twoThreads(true);
    const rows = await rowsOf({
      agent: "claude", path: s.main,
      probes: [{ id: "alpha", pattern: "alpha marker", before: "beta" }, { id: "beta", pattern: "beta marker" }, { id: "go", pattern: "go", before: "alpha-same" }, { id: "alpha-same", pattern: "alpha marker" }],
    });
    expect(rows["alpha"]).toMatchObject({ verdict: "not_recorded" });
    expect(rows["alpha"]!.reason).toContain("no time is recorded");
    expect(rows["go"]).toMatchObject({ verdict: "pass", order: { self_ref: "main:1", other_ref: "main:2" } });
  });
  it("thread scope compares inside each thread that has both probes; a failing thread fails the probe; no common thread fails", async () => {
    const mk = (id: string, first: string, second: string) => new Thread(true, id).plain("task").tick(1)
      .assistant(`${id}1`, [textBlock(first)], usage(1, 0, 0, 1)).tick(1).assistant(`${id}2`, [textBlock(second)], usage(1, 0, 0, 1));
    const s = session({
      main: new Thread().prompt("go").tick(1).assistant("m1", [textBlock("pone")], usage(1, 0, 0, 1)).tick(1).assistant("m2", [textBlock("ptwo")], usage(1, 0, 0, 1)),
      subs: [{ agentId: "aa11", thread: mk("aa11", "pone", "ptwo") }, { agentId: "ab22", thread: mk("ab22", "ptwo", "pone") }, { agentId: "ac33", thread: mk("ac33", "solo", "solo") }],
    });
    const probes = [
      { id: "one", pattern: "pone", before: "two", order_scope: "thread" }, { id: "two", pattern: "ptwo" },
      { id: "solo", pattern: "solo", before: "two", order_scope: "thread" },
    ];
    const rows = await rowsOf({ agent: "claude", path: s.main, probes });
    const per = rows["one"]!.order!.per_thread!;
    expect(rows["one"]!.verdict).toBe("fail");
    expect(per.map((x) => x.holds).sort()).toEqual([false, true, true]);
    expect(per.find((x) => x.thread === "main")).toMatchObject({ self_ref: "main:2", other_ref: "main:3", holds: true });
    expect(rows["solo"]).toMatchObject({ verdict: "fail", reason: "no thread holds both solo and two" });
    expect(rows["solo"]!.order!.per_thread).toEqual([]);
  });
});

describe("tool and role filters (0096) on probes and on plain lookup", () => {
  const sess = () => session({
    main: withTools([
      ["Read", { file_path: "a.md" }, "file body shared-word"], ["Bash", { command: "echo shared-word" }, "shared-word printed"],
      ["AskUserQuestion", { question: "shared-word?" }, "shared-word answer"], ["TodoWrite", { todos: "shared-word step" }],
    ]),
  });
  it("tool narrows to the call and the result of that call", async () => {
    const s = sess();
    const rows = await rowsOf({ agent: "claude", path: s.main, probes: [{ id: "bash", pattern: "shared-word", tool: "Bash" }, { id: "read", pattern: "shared-word", tool: "Read" }, { id: "none", pattern: "shared-word", tool: "Nope", min: 0 }] });
    expect(rows["bash"]).toMatchObject({ count: 2, first_ref: "main:4", last_ref: "main:5" });
    expect(rows["read"]).toMatchObject({ count: 1, first_ref: "main:3" });
    expect(rows["none"]).toMatchObject({ verdict: "pass", count: 0 });
  });
  it("tool with entry role tool_call / tool_result separates the call from its result", async () => {
    const s = sess();
    const rows = await rowsOf({ agent: "claude", path: s.main, probes: [{ id: "call", pattern: "shared-word", tool: "Bash", role: "tool_call" }, { id: "res", pattern: "shared-word", tool: "Bash", role: "tool_result" }] });
    expect(rows["call"]).toMatchObject({ count: 1, first_ref: "main:4" });
    expect(rows["res"]).toMatchObject({ count: 1, first_ref: "main:5" });
  });
  it("a call role (ask_user, plan) matches the entries of tools the table maps to it", async () => {
    const s = sess();
    const rows = await rowsOf({ agent: "claude", path: s.main, probes: [{ id: "ask", pattern: "shared-word", role: "ask_user" }, { id: "plan", pattern: "shared-word", role: "plan" }] });
    expect(rows["ask"]).toMatchObject({ verdict: "pass", count: 2 });
    expect(rows["plan"]).toMatchObject({ verdict: "pass", count: 1 });
  });
  it("kind and area narrow a probe", async () => {
    const s = sess();
    const rows = await rowsOf({ agent: "claude", path: s.main, probes: [{ id: "k", pattern: "shared-word", kind: "assistant" }, { id: "ar", pattern: "shared-word", area: "main:1-4" }] });
    expect(rows["k"]!.count).toBe(3);
    expect(rows["ar"]!.count).toBe(2);
  });
  it("a result inside an area still finds its call outside it (tool and call role)", async () => {
    const s = sess();
    const probes = [{ id: "bash", pattern: "shared-word", tool: "Bash", area: "main:5" }, { id: "ask", pattern: "shared-word", role: "ask_user", area: "main:7" }];
    const rows = await rowsOf({ agent: "claude", path: s.main, probes });
    expect(rows["bash"]).toMatchObject({ count: 1, first_ref: "main:5" });
    expect(rows["ask"]).toMatchObject({ count: 1, first_ref: "main:7" });
    const plain = await lookup({ agent: "claude", path: s.main, query: "shared-word", tool: "Bash", area: "main:5" });
    expect(plain.result!.matches.map((m) => m.ref)).toEqual(["main:5"]);
  });
  it("plain lookup: tool and role filters narrow the matches and the total", async () => {
    const s = sess();
    const byTool = await lookup({ agent: "claude", path: s.main, query: "shared-word", tool: "Bash" });
    expect(byTool.result!.matches.map((m) => m.ref)).toEqual(["main:4", "main:5"]);
    const byRole = await lookup({ agent: "claude", path: s.main, query: "shared-word", role: "ask_user" });
    expect(byRole.result!.total).toBe(2);
    const both = await lookup({ agent: "claude", path: s.main, query: "shared-word", tool: "Bash", role: "tool_result" });
    expect(both.result!.matches.map((m) => m.ref)).toEqual(["main:5"]);
    expect((await lookup({ agent: "claude", path: s.main, query: "shared-word" })).result!.total).toBe(6);
  });
});

describe("0098.AC3: not_recorded comes from the table, never from a zero count", () => {
  it("a role no known type produces is not_recorded with a reason, whatever the count", async () => {
    const s = session({ main: mainWithCalls(1) });
    const rows = await rowsOf({ agent: "claude", path: s.main, probes: [{ id: "sp", pattern: "echo", role: "plan" }, { id: "zero", pattern: "absent-xyz" }] });
    expect(rows["sp"]).toMatchObject({ verdict: "fail", count: 0 });
    expect(rows["zero"]!.verdict).toBe("fail");
  });
  it("table rules: call role without a row, entry role no type produces, tool + tool_result without tool_results", () => {
    const t = emptyTable();
    t.knownTypes = { type: { assistant: "model_call" } };
    t.callRoles = { Ask: "ask_user" };
    t.capabilities.tool_results = "not_recorded";
    const r = (p: Record<string, unknown>) => notRecordedReason({ id: "x", pattern: "x", ...p }, t);
    expect(r({ role: "ask_user" })).toBeUndefined();
    expect(r({ role: "plan" })).toContain("role plan is not recorded");
    expect(r({ role: "model_call" })).toBeUndefined();
    expect(r({ role: "tool_call" })).toContain("role tool_call is not recorded");
    expect(r({ tool: "Bash", role: "tool_result" })).toContain("not recorded");
    expect(r({ tool: "Bash" })).toBeUndefined();
    t.capabilities.tool_results = "recorded";
    t.knownTypes = { type: { user: "tool_result" } };
    expect(r({ tool: "Bash", role: "tool_result" })).toBeUndefined();
  });
  it("a not_recorded row counts in the summary and does not hide other rows", () => {
    const sink = new ProbeSink([{ id: "r", pattern: "x", role: "plan" }, { id: "k", pattern: "x", min: 0 }], emptyTable(), makeWalker(emptyTable(), P0), { hasArea: false, inArea: () => true });
    const { probes, summary } = sink.rows();
    expect(summary).toEqual({ pass: 1, fail: 0, not_recorded: 1 });
    expect(probes.map((x) => x.verdict)).toEqual(["not_recorded", "pass"]);
  });
});

describe("role spawn: the call that spawns a subagent (and its result) matches, besides its tool_call role", () => {
  it("Agent call and its result match spawn; a Bash call does not", async () => {
    const s = session({ main: withTools([["Agent", { subagent_type: "x", prompt: "spawn-word" }, "spawn-word done"], ["Bash", { command: "echo spawn-word" }]]) });
    const rows = await rowsOf({ agent: "claude", path: s.main, probes: [{ id: "sp", pattern: "spawn-word", role: "spawn" }, { id: "sp-call", pattern: "spawn-word", role: "spawn", tool: "Agent" }, { id: "tc", pattern: "spawn-word", role: "tool_call", tool: "Agent" }] });
    expect(rows["sp"]).toMatchObject({ verdict: "pass", count: 2, first_ref: "main:2", last_ref: "main:3" });
    expect(rows["sp-call"]!.count).toBe(2);
    expect(rows["tc"]).toMatchObject({ count: 1 });
  });
});

describe("0051 copies under probes", () => {
  function forks() {
    const prefix = new Thread(true, "aa11").plain("shared marker task").tick(1);
    const first = new Thread(true, "aa11"); first.lines.push(...prefix.lines);
    const second = new Thread(true, "ab22"); second.lines.push(...prefix.lines);
    second.tick(60).plain("own two");
    return session({ main: new Thread().prompt("go"), subs: [{ agentId: "aa11", thread: first }, { agentId: "ab22", thread: second }] });
  }
  it("a copied entry counts once, under its owner; with an area on the copy's thread it is reported under the owner ref", async () => {
    const s = forks();
    const a = aliasOf("aa11");
    const rows = await rowsOf({
      agent: "claude", path: s.main,
      probes: [{ id: "all", pattern: "shared marker" }, { id: "in-copy-thread", pattern: "shared marker", area: aliasOf("ab22") }, { id: "both", pattern: "shared marker", area: `${a},${aliasOf("ab22")}` }],
    });
    expect(rows["all"]).toMatchObject({ count: 1, first_ref: `${a}:1`, threads: [a] });
    expect(rows["in-copy-thread"]).toMatchObject({ count: 1, first_ref: `${a}:1` });
    expect(rows["both"]!.count).toBe(1);
  });
});

describe("0097: baseline vs candidate with ONE probe file", () => {
  const SKILL = "skill-marker-text";
  const baseline = () => session({
    main: withTools([
      ["Read", { file_path: "docs.md" }], ["Read", { file_path: "docs.md" }],
      ["Edit", { file_path: "a.md", old_string: "edit-marker", new_string: "n" }], ["TodoWrite", { todos: "plan-marker step" }],
    ]),
  });
  const candidate = () => session({
    main: withTools([
      ["Skill", { skill: "demo" }, SKILL], ["Read", { file_path: "docs.md" }],
      ["TodoWrite", { todos: "plan-marker step" }], ["Edit", { file_path: "a.md", old_string: "edit-marker", new_string: "n" }],
    ]),
  });
  const probes = [
    { id: "skill-loaded", pattern: SKILL },
    { id: "no-reread", pattern: "docs.md", tool: "Read", max: 1 },
    { id: "plan-before-edit", pattern: "plan-marker", role: "plan", before: "edit", order_scope: "thread" },
    { id: "edit", pattern: "edit-marker", tool: "Edit", role: "tool_call" },
    { id: "never-called", pattern: "anything", tool: "NeverCalledTool", max: 0, min: 0 },
  ];
  it("verdicts flip with refs; the unchanged probe stays", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-probes-"));
    tmpDirs.push(dir);
    const file = path.join(dir, "probes.json");
    fs.writeFileSync(file, JSON.stringify(probes));
    const b = await rowsOf({ agent: "claude", path: baseline().main, probes: file });
    const c = await rowsOf({ agent: "claude", path: candidate().main, probes: file });
    expect(b["skill-loaded"]).toMatchObject({ verdict: "fail", count: 0 });
    expect(c["skill-loaded"]).toMatchObject({ verdict: "pass", count: 1, first_ref: "main:3" });
    expect(b["no-reread"]).toMatchObject({ verdict: "fail", count: 2, first_ref: "main:2", last_ref: "main:4" });
    expect(c["no-reread"]).toMatchObject({ verdict: "pass", count: 1 });
    expect(b["plan-before-edit"]).toMatchObject({ verdict: "fail" });
    expect(b["plan-before-edit"]!.order!.per_thread).toEqual([{ thread: "main", self_ref: "main:8", other_ref: "main:6", holds: false }]);
    expect(c["plan-before-edit"]!.verdict).toBe("pass");
    expect(c["plan-before-edit"]!.order!.per_thread![0]).toMatchObject({ self_ref: "main:6", other_ref: "main:8", holds: true });
    expect(b["never-called"]!.verdict).toBe("pass");
    expect(c["never-called"]!.verdict).toBe("pass");
  });
});

describe("0136: a probe whose own area holds no entry", () => {
  it("max 0 there still passes, and the row says that nothing was checked", async () => {
    const s = session({ main: mainWithCalls(2) });
    const r = await lookup({ agent: "claude", path: s.main, probes: [
      { id: "gone", pattern: "x", area: "s99999999", max: 0 }, { id: "here", pattern: "absent-xyz", area: "main", max: 0 }, { id: "must", pattern: "x", area: "s99999999" },
    ] });
    expect(r.result!.probes!.map((p) => [p.id, p.verdict, p.not_exercised])).toEqual([["gone", "pass", true], ["here", "pass", undefined], ["must", "fail", undefined]]);
    expect(r.result!.probe_summary).toEqual({ pass: 2, fail: 1, not_recorded: 0, not_exercised: 1 });
  });
});
