/** Repetition signals and failure signatures. FR-TRNS-0078, 0079. */
import { describe, it, expect } from "vitest";
import { normalizeError, MAX_DISTINCT } from "../../../../../src/commands/transcript/engine/diag/signatures.js";
import { art, call, prompt, result, runDiag, tableB } from "./helpers.js";


describe("0078 repetition", () => {
  it("AC1: one thread calls Read with the same input 4 times -> one item, count 4, 4 refs", async () => {
    const recs = [prompt()];
    for (let i = 0; i < 4; i++) recs.push(call(`c${i}`, "Read", { inputKey: "a.ts" }), result(`c${i}`));
    recs.push(call("o", "Read", { inputKey: "b.ts" }), result("o"));
    const r = await runDiag(recs);
    const rep = r.state.diag!.repetition!;
    expect(rep.repeated.total).toBe(1);
    expect(rep.repeated.items[0]).toMatchObject({ tool: "Read", thread: "main", count: 4 });
    expect(rep.repeated.items[0]!.refs.map((x) => x.pos)).toEqual(["2", "4", "6", "8"]);
    expect(r.state.stats!.counts.repeatedCalls).toBe(1);
  });
  it("FR-TRNS-0108 no call repeats: the first call with an input is kept as the session's highest count of 1; a call with no input key is not (0108)", async () => {
    const r = await runDiag([prompt(), call("n", "Glob", {}), result("n"), call("a", "Read", { inputKey: "a.ts" }), result("a"), call("b", "Read", { inputKey: "b.ts" }), result("b")]);
    const rep = r.state.diag!.repetition!;
    expect(rep.repeated.items).toEqual([]);
    expect(rep.firstCall).toEqual({ thread: "main", tool: "Read", pos: "4" });
  });
  it("keys on tool plus input; another tool with the same input, other threads and item-layer calls do not join; refs cap at top_n", async () => {
    const recs = [prompt(), call("1", "Read", { inputKey: "x" }), call("2", "Grep", { inputKey: "x" }),
      { ...call("3", "Read", { inputKey: "x" }), layer: "item" as const }, call("4", "Read", { inputKey: "x" }), call("5", "Read", { inputKey: "x" })];
    const r = await runDiag([{ id: "main", records: recs }, { id: "k", parent: "main", records: [prompt(), call("1", "Read", { inputKey: "x" })] }], { params: { top_n: 2 } });
    const it = r.state.diag!.repetition!.repeated.items;
    expect(it).toHaveLength(1);
    expect(it[0]).toMatchObject({ tool: "Read", count: 3 });
    expect(it[0]!.refs).toHaveLength(2);
  });
  it("only facts in the area count", async () => {
    const recs = [prompt(), call("1", "Read", { inputKey: "x" }), call("2", "Read", { inputKey: "x" }), call("3", "Read", { inputKey: "x" })];
    const r = await runDiag(recs, { area: "main:3-4" });
    expect(r.state.diag!.repetition!.repeated.items[0]!.count).toBe(2);
  });
  it("failure runs: 2+ consecutive failed calls with length, tools and range; a success breaks the run; a lone failure is no run", async () => {
    const f = (id: string, tool: string) => [call(id, tool), result(id, {}, { failed: "format" })];
    const recs = [prompt(), ...f("1", "Bash"), ...f("2", "Edit"), ...f("3", "Bash"),
      call("4", "Read"), result("4"), ...f("5", "Bash"), call("6", "Read"), result("6"), ...f("7", "Bash"), ...f("8", "Bash")];
    const r = await runDiag(recs);
    const runs = r.state.diag!.repetition!.failureRuns;
    expect(runs.total).toBe(2);
    expect(runs.items[0]).toMatchObject({ thread: "main", length: 3, tools: ["Bash", "Edit"], first: "3", last: "7" });
    expect(runs.items[1]).toMatchObject({ length: 2 });
    expect(r.state.stats!.counts.failureRuns).toBe(2);
  });
  it("AC2: a file edited 5 times is listed under rewritten files with count 5; a create/write counts; one write does not; reads do not", async () => {
    const e = (i: number, op: string, p: string) => ({ type: "call", id: `e${i}`, tool: "Edit", art: [art(op, p), art(op, p, "format")] });
    const recs = [prompt(), ...[1, 2, 3, 4, 5].map((i) => e(i, "edit", "a.ts")), e(6, "write", "b.ts"), { type: "call", id: "r", tool: "Read", art: [art("read", "b.ts")] }, { type: "call", id: "r2", tool: "Read", art: [art("read", "b.ts")] }];
    const r = await runDiag(recs);
    const rw = r.state.diag!.repetition!.rewritten;
    expect(rw.total).toBe(1);
    expect(rw.items[0]).toMatchObject({ path: "a.ts", count: 5 });
    expect(rw.items[0]!.refs).toHaveLength(5);
    expect(r.state.stats!.counts.rewrittenFiles).toBe(1);
  });
  it("AC2: shell appends (op append, method shell-heuristic) are not rewrites; shell writes still are", async () => {
    const sh = (i: number, op: string, p: string) => ({ type: "call", id: `s${i}`, tool: "Bash", art: [art(op, p, "shell-heuristic")] });
    const recs = [prompt(), ...[1, 2, 3, 4, 5].map((i) => sh(i, "append", "notes.md")), sh(6, "write", "w.txt"), sh(7, "write", "w.txt")];
    const r = await runDiag(recs);
    const rw = r.state.diag!.repetition!.rewritten;
    expect(rw.items.map((x) => [x.path, x.count])).toEqual([["w.txt", 2]]);
    expect(r.state.stats!.counts.rewrittenFiles).toBe(1);
  });
  it("AC3: wait_agent called 6 times in a row with timeout_ms 30000 -> one polling loop, count 6, timeout 30000; timed-out results are counted", async () => {
    const recs = [prompt()];
    for (let i = 0; i < 6; i++) recs.push(call(`w${i}`, "wait_agent", { timeoutMs: 30000 }), result(`w${i}`, i < 2 ? { timedOut: true } : {}));
    const r = await runDiag(recs);
    const p = r.state.diag!.repetition!.polling;
    expect(p.items).toEqual([{ thread: "main", count: 6, roles: ["wait"], tools: { wait_agent: 6 }, timeoutsMs: [30000], timedOut: 2, first: "2", last: "12" }]);
    expect(p.calls).toBe(6);
    expect([p.byTool, p.byThread]).toEqual([{ wait_agent: 6 }, { main: 6 }]);
    expect(r.state.stats!.counts.pollingCalls).toBe(6);
  });
  it("polling: roles wait, sleep and status join one loop; another call ends it; a single poll is no loop; no timeout fact -> no timed_out", async () => {
    const recs = [prompt(), call("1", "wait_agent"), call("2", "Bash", { shellVerb: "sleep" }), call("3", "list_agents"), call("4", "Read"),
      call("5", "wait_agent", { timeoutMs: 5 }), call("6", "Read"), call("7", "wait_agent", { timeoutMs: 9 }), call("8", "wait_agent", { timeoutMs: 5 })];
    const r = await runDiag(recs);
    const p = r.state.diag!.repetition!.polling;
    expect(p.items.map((x) => [x.count, x.roles, x.timeoutsMs, x.timedOut])).toEqual([[3, ["wait", "sleep", "status"], [], undefined], [2, ["wait"], [5, 9], undefined]]);
    expect(p.calls).toBe(5);
  });
});

describe("0079 failure signatures", () => {
  it("normalizeError masks paths, hex ids and digits and cuts to 120", () => {
    expect(normalizeError("\n  ls: /tmp/a1: No such file")).toBe("ls: <path>: No such file");
    expect(normalizeError("Error: ENOENT: no such file 'C:\\x\\y.txt' at 12:5")).toBe("Error: ENOENT: no such file '<path>' at #:#");
    expect(normalizeError("bad id 3f9a1c2b7d and 0xdeadBEEF, uuid 123e4567-e89b-12d3-a456-426614174000")).toBe("bad id <id> and <id>, uuid <id>");
    expect(normalizeError("x".repeat(300))).toHaveLength(120);
    expect(normalizeError("   \n ")).toBeUndefined();
    expect(normalizeError("see ./a/b.ts and ~/c and src/d.ts")).toBe("see <path> and <path> and <path>");
  });
  it("keeps a word pair such as aborted/interrupted as text and still masks path-like tokens (0079)", () => {
    expect(normalizeError("Request aborted/interrupted by user")).toBe("Request aborted/interrupted by user");
    expect(normalizeError("User aborted request, and/or cancelled")).toBe("User aborted request, and/or cancelled");
    expect(normalizeError("open src/a/b failed, see lib/x.js, then /root and aborted/interrupted")).toBe("open <path> failed, see <path>, then <path> and aborted/interrupted");
  });
  it("AC1: 3 Bash calls fail with ls: /tmp/a1, /tmp/b2, /tmp/c3 -> one signature with count 3", async () => {
    const recs = [prompt()];
    for (const p of ["a1", "b2", "c3"]) recs.push(call(p, "Bash"), result(p, { errorText: `ls: /tmp/${p}: No such file` }, { failed: "format" }));
    const r = await runDiag(recs);
    const s = r.state.diag!.signatures!;
    expect(s.items).toEqual([{ signature: "Bash: ls: <path>: No such file", count: 3, firstRef: { thread: "main", pos: "3" }, lastRef: { thread: "main", pos: "7" }, threads: ["main"] }]);
    expect(s.total).toBe(3);
  });
  it("the signature lists the threads, top_n signatures by count; failures without error text are counted apart; unfailed results are ignored", async () => {
    const fail = (id: string, tool: string, text?: string) => [call(id, tool), result(id, text !== undefined ? { errorText: text } : {}, { failed: "text-heuristic" })];
    const r = await runDiag([
      { id: "main", records: [prompt(), ...fail("1", "Bash", "boom 1"), ...fail("2", "Bash", "boom 2"), ...fail("3", "Edit", "bad"), ...fail("4", "Edit"), call("5", "Bash"), result("5", { errorText: "fine" })] },
      { id: "k", parent: "main", records: [prompt(), ...fail("1", "Bash", "boom 9"), ...fail("2", "Read", "other")] },
    ], { params: { top_n: 2 } });
    const s = r.state.diag!.signatures!;
    expect(s.items).toHaveLength(2);
    expect(s.items[0]).toMatchObject({ signature: "Bash: boom #", count: 3, threads: ["main", "k"] });
    expect(s.noText).toBe(1);
    expect(s.total).toBe(5);
  });
  it("a cursor-like turn end with an error text is a turn-level signature", async () => {
    const r = await runDiag([prompt(), { type: "turn_end", x: { turn: { end: { errorText: "Quota exceeded for 42 requests" } } } }, prompt("q"), { type: "turn_end", x: { turn: { end: { errorText: "Quota exceeded for 7 requests" } } } }]);
    expect(r.state.diag!.signatures!.turnItems).toMatchObject([{ signature: "turn: Quota exceeded for # requests", count: 2 }]);
    expect(r.state.diag!.signatures!.items).toEqual([]);
    expect(r.state.diag!.signatures!.turnDistinct).toBe(1);
  });
  it("tracking is capped: past the cap singletons are dropped and the loss is counted", async () => {
    const recs = [prompt()];
    for (let i = 0; i < MAX_DISTINCT + 10; i++) recs.push({ type: "turn_end", x: { turn: { end: { errorText: `unique ${"x".repeat(i % 7)}${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + ((i / 26) | 0) % 26)}${String.fromCharCode(97 + ((i / 676) | 0) % 26)}${String.fromCharCode(97 + ((i / 17576) | 0) % 26)}` } } } });
    const r = await runDiag(recs);
    const s = r.state.diag!.signatures!;
    expect(s.distinct).toBeLessThanOrEqual(MAX_DISTINCT);
    expect(s.total).toBe(MAX_DISTINCT + 10);
    expect(s.distinct + s.untracked).toBeGreaterThanOrEqual(1);
  });
  it("permission_denial and hook_block facets count (block facts); a format without them reports both not recorded", async () => {
    const r = await runDiag([prompt(), call("1", "Bash"), result("1", {}, { block: { kind: "permission_denial" } }), { type: "meta", block: { kind: "hook_block" } }], { table: tableB() });
    expect(r.state.stats!.facets.permission_denial.get("Bash")).toBe(1);
    expect(r.state.stats!.facets.hook_block.get("unknown")).toBe(1);
    expect(r.state.diag!.notRecorded).not.toContain("permission_denial");
    const n = await runDiag([prompt()], { table: tableB([]) });
    expect(n.state.diag!.notRecorded).toEqual(expect.arrayContaining(["permission_denial", "hook_block", "interrupt", "hook_context", "fork_mode"]));
  });
});

describe("signature path mask (0079)", () => {
  it("a rooted path runs to whitespace, a colon or a quote: a trailing comma is part of it", () => {
    expect(normalizeError("isolated in /w/a/b, use it")).toBe("isolated in <path> use it");
    expect(normalizeError("ls: /tmp/a1: No such file")).toBe("ls: <path>: No such file");
    expect(normalizeError("open '/x/y.txt' failed")).toBe("open '<path>' failed");
  });
});
