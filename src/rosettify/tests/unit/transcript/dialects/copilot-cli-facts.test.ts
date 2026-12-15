/** Copilot CLI facts: turns, model calls, tokens, calls and results, hooks, diagnostics facts. FR-TRNS-0052, 0059, 0066, 0068, 0069, 0073, 0075, 0077, 0079, 0080, 0082-0087, 0096. */
import { afterEach, describe, expect, it } from "vitest";
import { transcriptToolDef } from "../../../../src/commands/transcript/index.js";
import { copilotCliDialect } from "../../../../src/commands/transcript/dialects/copilot-cli.js";
import { copilotCliTable } from "../../../../src/commands/transcript/tables/copilot.js";
import type { ThreadState } from "../../../../src/commands/transcript/dialects/types.js";
import { CliLog, cid, oracleShapedCli, tmp, type Tmp } from "../../../fixtures/transcript/copilot.js";
import { factsOf, flat, opened, run, threadOf } from "./copilot-helpers.js";


let t: Tmp;
afterEach(() => t?.cleanup());
const make = (): Tmp => (t = tmp());

describe("turns and time (0066, 0069)", () => {
  it("a turn starts at each user.message; the end is the turn's last turn_end or abort, not the shutdown or resume after it", async () => {
    const T = make();
    const L = oracleShapedCli();
    const r = await run(L.write(T.dir));
    const main = threadOf(r, cid(1));
    expect(main.turns).toHaveLength(8);
    expect(main.turns[0]?.prompt).toBeDefined();
    // turn 1 lasts until its assistant.turn_end, although the shutdown comes 60 s later
    expect(main.turns[0]?.durationS).toBeLessThan(30);
    expect(main.turns[5]?.status).toBe("aborted");
    expect(main.failedTurns).toBe(1);
    expect(threadOf(r, "call-task").turns).toHaveLength(0);
  });

  it("idle after the last turn's end (a shutdown 600 s later) is wait_user, not active time (0077)", async () => {
    const T = make();
    const L = new CliLog(cid(7)).start().tick().system().user("a").turnStart("0").tick().msg("m1", { out: 5, content: "hi" }).turnEnd("0").tick(600).shutdown({ input: 1, output: 2 });
    const r = (await transcriptToolDef.run({ subcommand: "extract", agent: "copilot", path: L.write(T.dir) } as never)) as unknown as
      { result: { stats: { wall_s: number; active_s: number; wait_user_s: number }; threads: Array<{ time: { wait_user_s: number; active_s: number } }> } };
    expect(r.result.stats).toMatchObject({ wall_s: 602, wait_user_s: 600, active_s: 2 });
    expect(r.result.threads[0]?.time).toMatchObject({ wait_user_s: 600, active_s: 2 });
  });

  it("system.message is an injected input without a time of its own (the human wait ends at the prompt)", async () => {
    const T = make();
    const L = new CliLog(cid(2)).start().tick().model("model-a").tick().user("first").turnStart("0").tick().msg("m", { out: 1 }).tick().turnEnd("0").tick(100).system().tick(0.1).user("go").turnStart("1").tick().msg("n", { out: 1 }).tick().turnEnd("1");
    const o = await opened(L.write(T.dir));
    const sys = (await factsOf(o)).filter((x) => (x.e.record as { type: string }).type === "system.message").pop();
    expect(sys?.facts[0]).toMatchObject({ role: "injected", turn: { injected: "system" } });
    expect(sys?.facts[0]?.time).toBeUndefined();
    const r = await run(L.write(T.dir));
    expect(r.state.stats?.counts.waitUserS).toBeGreaterThan(100);
  });
});

describe("model calls and tokens (0068)", () => {
  it("one model call per distinct messageId; tokens are the output tokens per agent; models per thread", async () => {
    const T = make();
    const r = await run(oracleShapedCli().write(T.dir));
    const main = threadOf(r, cid(1));
    const sub = threadOf(r, "call-task");
    expect(main.modelCalls).toBe(9);
    expect(sub.modelCalls).toBe(2);
    expect(main.tokens).toEqual([{ model: "model-a", output: 100 + 200 + 300 + 4 * 50 + 70 + 80 }]);
    expect(sub.tokens).toEqual([{ model: "model-b", output: 30 }]);
    expect(sub.models).toEqual(["model-b"]);
  });

  it("a repeated messageId counts one call; a message without outputTokens still opens its call", async () => {
    const T = make();
    const L = new CliLog(cid(3)).start().user("a").turnStart("0").msg("m1", { out: 5 }).msg("m1", { out: 5 }).msg("m2", {});
    const r = await run(L.write(T.dir));
    const main = threadOf(r, cid(3));
    expect(main.modelCalls).toBe(2);
    expect(main.tokens).toEqual([{ model: "model-a", output: 5 }]);
  });

  it("0068.AC3: session tokens are the sum of the three shutdown segments; models and context snapshot", async () => {
    const T = make();
    const r = await run(oracleShapedCli().write(T.dir));
    expect(r.state.session?.tokens).toEqual({ input: 22, cache_read: 220, cache_write: 20, output: 550 });
    expect(r.state.session?.models?.sort()).toEqual(["model-a", "model-b"]);
    expect(r.state.session?.context_snapshot).toBe(900);
  });

  it("endSession with no shutdown reports no tokens", async () => {
    const T = make();
    const r = await run(new CliLog(cid(4)).start().user("x").write(T.dir));
    expect(r.state.session?.tokens).toBeUndefined();
  });
});

describe("calls and results (0073, 0075, 0079, 0080)", () => {
  it("a failed call is counted once with method format, its errorText is the first error line, outputChars the content length", async () => {
    const T = make();
    const o = await opened(oracleShapedCli().write(T.dir));
    const all = flat(await factsOf(o));
    const failed = all.find((f) => f.result?.failed);
    expect(failed?.result).toMatchObject({ callId: "c3", failed: { method: "format" }, errorText: "file not found", isError: true, outputChars: 0 });
    const ok = all.find((f) => f.result?.callId === "c1");
    expect(ok?.result).toMatchObject({ outputChars: "listing".length, isError: false });
    const r = await run(oracleShapedCli().write(T.dir));
    expect(threadOf(r, cid(1)).failedCalls).toEqual({ count: 1, by_method: { format: 1 } });
  });

  it("call facts: model call link, shell verb, native and format artifacts, spawn row, mcp naming", async () => {
    const T = make();
    const L = new CliLog(cid(5)).start().user("x").turnStart("0").msg("m1", { out: 1, tools: ["a", "b", "c", "d", "e"] });
    L.toolStart("a", "bash", { command: "echo hi > out.txt" }, { shell: { possiblePaths: ["/work/p/in.txt"], hasWriteFileRedirection: true } });
    L.toolStart("b", "view", { path: "/work/p/a.ts" });
    L.toolStart("c", "rosetta-query", { query: "q" }, { mcp: ["rosetta", "query"] });
    L.toolStart("d", "task", { agent_type: "explore", prompt: "one two three" });
    L.toolStart("e", "glob", { pattern: "*", paths: ["/work/p/x", "/work/p/y"] });
    const all = flat(await factsOf(await opened(L.write(T.dir)))).filter((f) => f.call);
    const by = (id: string) => all.find((f) => f.call?.id === id) as NonNullable<(typeof all)[number]>;
    expect(by("a").call).toMatchObject({ mc: "m1", shellVerb: "echo", tool: { name: "bash", kind: "shell", layer: "call" } });
    const art = by("a").artifacts ?? [];
    expect(art).toContainEqual({ kind: "file", value: "/work/p/in.txt", op: "write", method: "format", layer: "call" });
    expect(art.some((x) => x.value === "out.txt" && x.method === "shell-heuristic")).toBe(true);
    expect(by("b").artifacts).toContainEqual({ kind: "file", value: "/work/p/a.ts", op: "read", method: "native", layer: "call" });
    expect(by("c").call?.tool).toMatchObject({ name: "mcp__rosetta__query", ns: "rosetta", kind: "mcp" });
    expect(by("d").call?.spawn).toEqual({ args: {}, type: "explore", promptWords: 3 });
    expect(by("e").artifacts?.map((x) => x.value)).toEqual(["/work/p/x", "/work/p/y"]);
  });

  it("the spawn result links the child thread only when the session has that thread", async () => {
    const T = make();
    const r = await run(oracleShapedCli().write(T.dir));
    const o = await opened(oracleShapedCli().write(T.dir));
    const links = flat(await factsOf(o)).filter((f) => f.result?.spawnLink !== undefined);
    expect(links).toHaveLength(1);
    expect(links[0]?.result?.spawnLink).toBe("call-task");
    expect(r.state.stats?.counts.subagents).toBe(1);
  });

  it("0075: tool output characters are the model-visible content, per call", async () => {
    const T = make();
    const r = await run(oracleShapedCli().write(T.dir));
    // listing(7) + subagent result(15) + a.ts(4) + failed(0) + skill body(16)
    expect(r.state.stats?.counts.toolOutputChars).toBe(7 + 15 + 4 + 0 + 16);
  });
});

describe("hooks, interventions, compaction, instructions", () => {
  it("0083.AC1: a hook.end with success false is one failure for that hook type; runs are counted at the end event with its duration", async () => {
    const T = make();
    const L = new CliLog(cid(6)).start().user("x").turnStart("0").hook("h1", "preToolUse", { ok: false, gap: 2 }).hook("h2", "preToolUse").hook("h3", "agentStop");
    const r = await run(L.write(T.dir));
    const hooks = r.state.aggregates?.session.hooks;
    const pre = [...(hooks?.values() ?? [])].find((h) => h.event === "preToolUse");
    expect(pre).toMatchObject({ runs: 2, failed: 1 });
    expect(pre?.durationMs).toBe(2100);
    expect(r.state.stats?.counts.hookRuns).toBe(3);
  });

  it("0084/0059: abort user_initiated is an interrupt (format); permission denied is an unverified permission_denial; assistant text shape", async () => {
    const T = make();
    const L = new CliLog(cid(7)).start().user("x").turnStart("0").msg("m1", { out: 1, content: "two words" }).permission("approved").permission("denied-interactively-by-user").abort();
    const all = flat(await factsOf(await opened(L.write(T.dir))));
    expect(all.find((f) => f.intervention)?.intervention).toEqual({ kind: "interrupt", method: "format" });
    expect(all.filter((f) => f.block)).toHaveLength(1);
    expect(all.find((f) => f.block)?.block).toEqual({ kind: "permission_denial", unverified: true });
    expect(all.find((f) => f.assistantText)?.assistantText).toMatchObject({ words: 2, chars: 9, lines: 1 });
  });

  it("0068: compaction_complete gives pre and post tokens", async () => {
    const T = make();
    const r = await run(oracleShapedCli().write(T.dir));
    expect(threadOf(r, cid(1)).compactions).toEqual([expect.objectContaining({ pre: 3000, post: 2000 })]);
  });

  it("0082/0087: a skill call is one load at the call with the result's characters; skill.invoked is the same load, not a second", async () => {
    const T = make();
    const L = new CliLog(cid(8)).start().user("x").turnStart("0").msg("m1", { out: 1, tools: ["s1", "s2"] });
    L.toolStart("s1", "skill", { skill: "coding" }).toolEnd("s1", { content: "body body" });
    L.toolStart("s2", "skill", { skill: "testing" }).raw("skill.invoked", { name: "testing", content: "twelve chars" }).toolEnd("s2", { content: "ignored" });
    L.raw("skill.invoked", { name: "alone", content: "abc" });
    const o = await opened(L.write(T.dir));
    const loads = flat(await factsOf(o)).filter((f) => f.skill);
    expect(loads.map((f) => [f.skill?.name, f.instruction?.chars])).toEqual([["coding", 9], ["testing", 12], ["alone", 3]]);
    const r = await run(L.write(T.dir));
    expect(r.state.stats?.counts.skillsLoaded).toBe(3);
  });

  it("0086/0087: hook output is a hook_context load with its characters", async () => {
    const T = make();
    const L = new CliLog(cid(9)).start().hook("h1", "sessionStart", { output: { additionalContext: "twelve chars" } });
    const loads = flat(await factsOf(await opened(L.write(T.dir)))).filter((f) => f.instruction);
    expect(loads.map((f) => f.instruction)).toEqual([{ kind: "hook_context", chars: 12 }]);
    // an empty output object (agentStop) is no context
    const empty = new CliLog(cid(13)).start().hook("h2", "agentStop", { output: {} });
    expect(flat(await factsOf(await opened(empty.write(T.dir)))).filter((f) => f.instruction)).toEqual([]);
  });

  it("subagent.configured gives the subagent thread its model", async () => {
    const T = make();
    const L = new CliLog(cid(10)).start().user("x").raw("subagent.configured", { model: "model-z" }, { agent: "ag" });
    const r = await run(L.write(T.dir));
    expect(threadOf(r, "ag").models).toEqual(["model-z"]);
  });
});

describe("table rows (0052, 0096, 0076, 0089)", () => {
  it("callRoles, instruction paths and notification kinds", () => {
    expect(copilotCliTable.callRoles).toEqual({ "shell:sleep": "sleep" });
    expect(copilotCliTable.instructionPaths).toEqual(["data.content", "data.output"]);
    expect(copilotCliTable.notificationKinds).toEqual([]);
  });

  it("0076/0089 (cache and context jumps) are not recorded; durations and tool output are", () => {
    const c = copilotCliTable.capabilities;
    expect(c.cache_reuse).toBe("not_recorded");
    expect(c.context_jumps).toBe("not_recorded");
    expect(c.per_call_input).toBe("not_recorded");
    expect(c.messages).toBe("not_recorded");
    expect(c.tool_output_chars).toBe("recorded");
    expect(c.time_breakdown).toBe("recorded");
    expect(c.interrupt).toBe("recorded");
    expect(c.permission_denial).toBe("recorded");
  });

  it("a shell sleep call has the sleep role through the table", async () => {
    const T = make();
    const L = new CliLog(cid(11)).start().user("x").turnStart("0").msg("m1", { out: 1, tools: ["z"] }).toolStart("z", "bash", { command: "sleep 5" }).toolEnd("z");
    const r = await run(L.write(T.dir));
    expect(threadOf(r, cid(11)).turns[0]?.calls[0]).toMatchObject({ tool: "bash", role: "sleep" });
  });
});

describe("robustness", () => {
  it("a record that is not an object yields no facts; an unknown type is metadata", () => {
    const st: ThreadState = { nativeId: "t", flags: {}, priv: undefined };
    const e = { file: 0, line: 1, offset: 0, pos: "1", phys: [0, 1, 0] as [number, number, number] };
    expect(copilotCliDialect.facts({ ...e, record: 5 }, st)).toEqual([]);
    const f = copilotCliDialect.facts({ ...e, record: { type: "x.y", data: {}, timestamp: "2026-01-01T00:00:00Z" } }, st);
    expect(f[0]).toMatchObject({ type: "x.y", role: "metadata" });
  });

  it("an unknown record type warns once in a run; the synthetic session has none", async () => {
    const T = make();
    const L = new CliLog(cid(12)).start().raw("brand.new", {}).raw("brand.new", {});
    const r = await run(L.write(T.dir));
    expect(r.warnings.filter((w) => w.code === "unknown_type")).toHaveLength(1);
    const clean = await run(oracleShapedCli().write(T.dir));
    expect(clean.warnings.filter((w) => w.code === "unknown_type")).toEqual([]);
  });
});

describe("Copilot CLI record_type facet counts the records, not the closings it adds", () => {
  it("assistant.turn_end counts the turn_end records of the file", async () => {
    const T = tmp();
    try {
      const L = new CliLog(cid(3)).start().tick().system().user("a").turnStart("0").tick().msg("m1", { out: 1 }).tick()
        .user("b").turnStart("1").tick().msg("m2", { out: 1 }).tick().turnEnd("1").tick().user("c").turnStart("2").tick().msg("m3", { out: 1 }).tick().turnEnd("2");
      const r = (await transcriptToolDef.run({ subcommand: "extract", agent: "copilot", path: L.write(T.dir), sections: "facets", top_n: 60 } as never)) as unknown as
        { result: { facets: { record_type: Array<{ value: string; count: number }> } } };
      const n = (v: string): number => r.result.facets.record_type.find((x) => x.value === v)?.count ?? 0;
      expect(n("assistant.turn_end")).toBe(2);
      expect(n("assistant.turn_start")).toBe(3);
    } finally {
      T.cleanup();
    }
  });
});
