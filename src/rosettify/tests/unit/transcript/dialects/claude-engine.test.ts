/** Claude dialect through the engine, on synthetic sessions. FR-TRNS-0023, 0040, 0050, 0051, 0066, 0068, 0069, 0073. */
import { describe, expect, it } from "vitest";
import { SESSION_ID, Thread, textBlock, thinkingBlock, toolUse, usage } from "../../../fixtures/transcript/claude.js";
import { claudeRunner, threadOf } from "./claude-helpers.js";

const runC = claudeRunner();
const bash = (id: string, command: string) => toolUse(id, "Bash", { command });

const run = claudeRunner();
const sub = (id: string) => new Thread(true, id);

/** main spawns aa11; aa11 spawns ab22 (nested, same flat folder). */
function nested() {
  const main = new Thread().prompt("go").tick(1)
    .assistant("m1", [toolUse("tm", "Agent", { subagent_type: "reviewer", prompt: "do it please" })], usage(10, 100, 5, 20)).tick(1)
    .result("tm", "started", { toolUseResult: { agentId: "aa11" } });
  const a = sub("aa11").plain("task").tick(1)
    .assistant("a1", [toolUse("ta", "Agent", { subagent_type: "helper", prompt: "x" })], usage(2, 0, 0, 3)).tick(1)
    .result("ta", "started", { toolUseResult: { agentId: "ab22" } });
  const b = sub("ab22").plain("sub task").tick(1).assistant("b1", [textBlock("done")], usage(1, 0, 0, 1));
  return { main, subs: [{ agentId: "aa11", thread: a, meta: { agentType: "meta-type", toolUseId: "tm", model: "opus" } }, { agentId: "ab22", thread: b, meta: { toolUseId: "ta" } }] };
}

describe("threads and links", () => {
  it("links a subagent spawned by another subagent to that subagent (0050.AC1) with the agentId link (0023.AC1)", async () => {
    const r = await run(nested());
    expect(r.state.threads.map((t) => t.nativeId)).toEqual([SESSION_ID, "aa11", "ab22"]);
    expect(threadOf(r, "ab22").parent).toBe("aa11");
    expect(threadOf(r, "ab22").spawnRef).toEqual({ thread: "aa11", pos: "2" });
    expect(threadOf(r, "aa11").parent).toBe(SESSION_ID);
    expect(threadOf(r, "aa11").unlinked).toBe(false);
    expect(r.warnings).toEqual([]);
  });
  it("takes the thread role from the spawn's subagent_type without the sidecar, and from the sidecar when it is read (0023.AC1, 0022.AC1)", async () => {
    const off = await run(nested());
    expect(threadOf(off, "aa11").role).toBe("reviewer");
    expect(threadOf(off, "ab22").role).toBe("helper");
    const on = await run(nested(), { include_subagent_meta: true });
    expect(threadOf(on, "aa11").role).toBe("meta-type");
  });
  it("links through the sidecar toolUseId when the spawn result has no agentId (0050)", async () => {
    const main = new Thread().prompt("go").assistant("m1", [toolUse("tm", "Agent", { subagent_type: "r", prompt: "p" })], usage(1)).result("tm", "failed", {}, true);
    const spec = { main, subs: [{ agentId: "aa11", thread: sub("aa11").plain("t"), meta: { toolUseId: "tm" } }] };
    const without = await run(spec);
    expect(threadOf(without, "aa11").unlinked).toBe(true);
    // the unlinked thread, and the spawn row with no child names the switch that links it (FR-TRNS-0085)
    expect(without.warnings.map((w) => w.code)).toEqual(["unlinked_thread", "unlinked_thread"]);
    expect(without.warnings[1]!.message).toContain("--include-subagent-meta");
    const withMeta = await run(spec, { include_subagent_meta: true });
    expect(threadOf(withMeta, "aa11")).toMatchObject({ parent: SESSION_ID, unlinked: false, spawnRef: { thread: SESSION_ID, pos: "2" }, role: "r" });
    expect(withMeta.warnings).toEqual([]);
  });
  it("gives every entry the same ref with and without the sidecar switch (0040.AC1)", async () => {
    const a = await run(nested());
    const b = await run(nested(), { include_subagent_meta: true });
    const view = (r: typeof a) => r.state.threads.map((t) => [t.nativeId, t.firstPos, t.lastPos, t.peakContext?.pos, t.turns.map((u) => u.firstPos)]);
    expect(view(a)).toEqual(view(b));
  });
  it("gives a tool result on line 140 the position 140 (0040.AC2)", async () => {
    const main = new Thread().prompt("go").assistant("m1", [toolUse("t1", "Bash", {})], usage(1));
    while (main.lines.length < 139) main.noise("mode");
    main.result("t1", "ok");
    expect(main.lines).toHaveLength(140);
    const r = await run({ main });
    const bash = r.state.aggregates?.session.tools.get("Bash\0call");
    expect(bash?.refs[0]).toEqual({ thread: SESSION_ID, pos: "2" });
    expect(threadOf(r, SESSION_ID).lastPos).toBe("140");
  });
});

describe("model calls and tokens", () => {
  it("counts one call per message.id, takes usage from the last record, skips synthetic groups, names the peak by its last record (0068.AC1, AC4)", async () => {
    const main = new Thread().prompt("go")
      .assistant("m1", [thinkingBlock(), toolUse("t1", "Bash", {})], usage(5, 50, 5, 40), { first: 3, model: "claude-real-9" })
      .result("t1", "x").assistant("m2", [textBlock("a")], usage(7, 500, 20, 9), { model: "claude-real-9" }).synthetic();
    const r = await run({ main }, { include_subagent_meta: true });
    const t = threadOf(r, SESSION_ID);
    expect(t.modelCalls).toBe(2);
    expect(t.tokens).toEqual([{ model: "claude-real-9", input: 12, cache_read: 550, cache_write: 25, output: 49 }]);
    expect(t.apiErrors).toBe(1);
    expect(t.peakContext).toMatchObject({ tokens: 527, pos: "5" });
    expect(r.state.models).toEqual(["claude-real-9"]);
  });
  it("reports the model of the records, not the sidecar alias (0068.AC4)", async () => {
    const r = await run(nested(), { include_subagent_meta: true });
    expect(threadOf(r, "aa11").models).toEqual(["claude-test-1"]);
    expect(r.state.models).toEqual(["claude-test-1"]);
  });
  it("counts usage that arrives at thread end into the turn that holds the call", async () => {
    const main = new Thread().prompt("one").assistant("m1", [textBlock("a")], usage(1, 0, 0, 1)).prompt("two").assistant("m2", [textBlock("b")], usage(2, 0, 0, 2));
    const t = threadOf(await run({ main }), SESSION_ID);
    expect(t.turns.map((u) => [u.modelCalls, u.tokens.output])).toEqual([[1, 1], [1, 2]]);
  });
});

describe("turns", () => {
  it("counts origin-human prompts as turns, the originless ones as injected, and queued prompts as injected (0066)", async () => {
    const main = new Thread().noise("last-prompt").prompt("a").plain("older style").attach("queued_command", { commandMode: "prompt", humanTurn: true })
      .origin("task-notification", "n").prompt("b");
    const t = threadOf(await run({ main }), SESSION_ID);
    expect(t.turns.map((u) => u.firstPos)).toEqual(["2", "6"]);
    expect(t.turns[0]?.injected).toEqual({ untagged: 1, queued_command: 1, "task-notification": 1 });
  });
  it("makes every originless prompt a turn in a thread that records no origin (0066)", async () => {
    const main = new Thread().plain("a").plain("b");
    expect(threadOf(await run({ main }), SESSION_ID).turns).toHaveLength(2);
  });
  it("starts a subagent turn at its first record and each later non-meta user record (0066)", async () => {
    const main = new Thread().prompt("go");
    const s = sub("aa11").plain("task").assistant("a1", [textBlock("x")], usage(1)).origin("peer", "msg", { from: SESSION_ID }).plain("again");
    const r = await run({ main, subs: [{ agentId: "aa11", thread: s }] });
    expect(threadOf(r, "aa11").turns.map((u) => u.firstPos)).toEqual(["1", "4"]);
    expect(threadOf(r, "aa11").turns[0]?.injected).toEqual({ peer: 1 });
    expect(threadOf(r, "aa11").msgsReceived).toBe(1);
  });
  it("measures a turn to the last timestamped record before the next prompt (0069)", async () => {
    const main = new Thread().prompt("a").tick(5).assistant("m1", [textBlock("x")], usage(1)).tick(20).attach("date").tick(100).prompt("b");
    const t = threadOf(await run({ main }), SESSION_ID);
    expect(t.turns.map((u) => u.durationS)).toEqual([25, 0]);
  });
});

describe("tool calls and time", () => {
  it("counts a failed call by format and pairs results that have no toolUseResult (0073.AC1)", async () => {
    const main = new Thread().prompt("go").assistant("m1", [toolUse("t1", "Bash", {}), toolUse("t2", "Read", { file_path: "/a" })], usage(1))
      .results([{ id: "t1", content: "err", error: true }, { id: "t2", content: "fine" }]);
    const r = await run({ main });
    const t = threadOf(r, SESSION_ID);
    expect(t.toolCalls).toBe(2);
    expect(t.failedCalls).toEqual({ count: 1, by_method: { format: 1 } });
    expect(r.state.stats?.facets.failed_tool.get("Bash")).toBe(1);
  });
  it("lists gaps in file order and measures calls by their timestamps; a backward step is no gap (0069.AC1)", async () => {
    const main = new Thread().prompt("go").tick(10).assistant("m1", [toolUse("t1", "Bash", {})], usage(1)).tick(75).result("t1", "ok").tick(-200).attach("date").tick(30).attach("date");
    const t = threadOf(await run({ main }), SESSION_ID);
    expect(t.gaps).toEqual([{ s: 75, from: "2", to: "3", nextRole: "tool_result" }]);
    expect(r_calls(t)).toEqual([75000]);
  });
  it("reports a negative tool duration as one anomaly and no duration (0069.AC2)", async () => {
    const main = new Thread().prompt("go").tick(10).assistant("m1", [toolUse("t1", "Bash", {})], usage(1)).tick(-5).result("t1", "ok");
    const r = await run({ main });
    expect(r.warnings.filter((w) => w.code === "anomaly")).toHaveLength(1);
  });
  it("warns once for a record type the table does not list (0036)", async () => {
    const main = new Thread().prompt("go").noise("brand-new").noise("brand-new");
    const r = await run({ main });
    expect(r.warnings.filter((w) => w.code === "unknown_type").map((w) => [w.first_ref, w.count])).toEqual([["main:2", 2]]);
  });
  it("reports a compaction with its sizes (0068)", async () => {
    const main = new Thread().prompt("go").system("compact_boundary", { compactMetadata: { preTokens: 900, postTokens: 90 } });
    expect(threadOf(await run({ main }), SESSION_ID).compactions).toEqual([{ pos: "2", pre: 900, post: 90 }]);
  });
});

function r_calls(t: ReturnType<typeof threadOf>): Array<number | undefined> {
  return t.turns.flatMap((u) => u.calls.map((c) => c.ms));
}

describe("fork agents with shared records", () => {
  /** Two fork children share a prefix of records (same uuids): a prompt, one model call, its result. */
  function forks() {
    const prefix = sub("aa11").plain("shared task").tick(1).assistant("p1", [toolUse("tp", "Bash", {})], usage(100, 1000, 10, 50)).tick(1).result("tp", "ok");
    const first = sub("aa11");
    first.lines.push(...prefix.lines);
    first.sec = prefix.sec;
    first.tick(5).assistant("o1", [textBlock("own one")], usage(3, 0, 0, 4)).tick(5).plain("own prompt one");
    const second = sub("ab22");
    second.lines.push(...prefix.lines);
    second.sec = prefix.sec;
    second.tick(60).plain("own prompt two").tick(5).assistant("o2", [textBlock("own two")], usage(7, 0, 0, 8));
    return { main: new Thread().prompt("go"), subs: [{ agentId: "aa11", thread: first }, { agentId: "ab22", thread: second }] };
  }
  it("counts the shared prefix once: only in the thread that holds it first (0051.AC1)", async () => {
    const r = await run(forks());
    const a = threadOf(r, "aa11");
    const b = threadOf(r, "ab22");
    expect(a.modelCalls).toBe(2);
    expect(a.tokens[0]).toMatchObject({ input: 103, output: 54 });
    expect(a.toolCalls).toBe(1);
    expect(b.copied).toBe(3);
    expect(b.modelCalls).toBe(1);
    expect(b.tokens[0]).toMatchObject({ input: 7, output: 8 });
    expect(b.toolCalls).toBe(0);
    expect(b.turns.map((u) => u.firstPos)).toEqual(["4"]);
    expect(r.state.stats?.counts.modelCalls).toBe(3);
    expect(r.state.copiedRecords).toBe(3);
    expect(r.warnings.map((w) => w.code)).toEqual(expect.arrayContaining(["copied_history"]));
  });
  it("keeps the copied child's turn duration out of the shared prefix", async () => {
    const r = await run(forks());
    const b = threadOf(r, "ab22");
    expect(b.turns[0]?.durationS).toBe(5);
    expect(b.firstPos).toBe("1");
  });
});

describe("nested Claude subagents linked from the transcript alone (0126)", () => {
  it("a subagent's Agent result with no toolUseResult links the child named on its `agentId:` line (0126.AC1)", async () => {
    const main = new Thread().prompt("go").tick(1)
      .assistant("m1", [toolUse("t1", "Agent", { prompt: "p", subagent_type: "architect" })], usage(1, 0, 0, 1))
      .result("t1", "started", { toolUseResult: { agentId: "aa11" } });
    const arch = new Thread(true, "aa11").plain("architect task").tick(1)
      .assistant("k1", [toolUse("t2", "Agent", { prompt: "read", subagent_type: "discoverer" })], usage(1, 0, 0, 1))
      .result("t2", [{ type: "text", text: "report\nagentId: ab22 (use SendMessage with to: 'ab22')" }]);
    const disc = new Thread(true, "ab22").plain("read").tick(1).assistant("d1", [textBlock("done")], usage(1, 0, 0, 1));
    const r = await runC({ main, subs: [{ agentId: "aa11", thread: arch }, { agentId: "ab22", thread: disc }] });
    const nested = r.state.threads.find((t) => t.nativeId === "ab22");
    expect(nested).toMatchObject({ parent: "aa11", unlinked: false });
    expect(r.warnings.filter((w) => w.code === "unlinked_thread")).toEqual([]);
  });
  it("an `agentId:` line in the result of a call that is no spawn links nothing", async () => {
    const main = new Thread().prompt("go").tick(1).assistant("m1", [bash("b1", "cat notes")], usage(1, 0, 0, 1)).result("b1", "agentId: ab22");
    const r = await runC({ main });
    expect(r.state.threads).toHaveLength(1);
  });
});
