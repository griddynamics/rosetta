/**
 * Codex code-mode `exec` scripts that call `tools.collaboration__*` (FR-TRNS-0114) and are classed by their tool calls (FR-TRNS-0119).
 *
 * Scenario (spawn, poll, link):
 *   main ──exec(spawn_agent k)──▶ SubAgentActivity started (id exec-…, agent_path /root/k) ──▶ child thread k
 *   main ──exec(wait_agent 20000)──▶ output {"timed_out":true}  (x2, a poll loop)
 *   main ──exec(send_message + followup_task)──▶ two sent messages from one script
 */
import { describe, expect, it } from "vitest";
import { collabCalls, objectLiteral, scriptCalls } from "../../../../src/commands/transcript/heuristics/code-mode.js";
import { classPathsOf } from "../../../../src/commands/transcript/engine/diag/roles.js";
import { CodexThread, idOf } from "../../../fixtures/transcript/codex.js";
import { codexRunner, threadOf } from "./codex-helpers.js";

const run = codexRunner();
const A = idOf(1);
const K = idOf(2);
const u = (input: number) => new CodexThread("x").usage(input, 0, 1);
const base = (): CodexThread => new CodexThread(A).meta().started("a").context("a").user("a", "go");
const caption = (secs: number, body: string) => [
  { type: "input_text", text: `Script completed\nWall time ${secs} seconds\nOutput:\n` }, { type: "input_text", text: body },
];
const SPAWN = 'const a = await tools.collaboration__spawn_agent({task_name:"k",agent_type:"discoverer",fork_turns:"none",message:"read the docs"}); text(a);\n';
const WAIT = "const r = await tools.collaboration__wait_agent({timeout_ms:20000}); text(r);\n";
const kid = (): CodexThread => new CodexThread(K, { parent: A, sessionId: A }).meta().started("k").context("k").reason("k").tur("k", "rk", u(5)).complete("k");

describe("scanner (read as text, never run)", () => {
  it("takes literal arguments and leaves out any other value", () => {
    const calls = collabCalls(`${SPAWN}await tools.collaboration__send_message({target:who, message:"a " + b, id:'x\\'y', n: 2_000, ok: true, z: null, o: {a: 1}});`);
    expect(calls.map((c) => c.fn)).toEqual(["spawn_agent", "send_message"]);
    expect(calls[0]?.args).toEqual({ task_name: "k", agent_type: "discoverer", fork_turns: "none", message: "read the docs" });
    expect(calls[1]?.args).toEqual({ id: "x'y", n: 2000, ok: true, z: null });
  });
  it("finds no call without the namespace, and an argument that is no object gives no arguments", () => {
    expect(collabCalls("await tools.exec_command({cmd:'ls'})")).toEqual([]);
    expect(scriptCalls("tools.collaboration__list_agents(x)")).toEqual([{ fn: "collaboration__list_agents", args: {} }]);
    expect(objectLiteral('{"q": `a${b}`, t: `plain`, ...rest, s}', 0)).toEqual({ t: "plain" });
    expect(objectLiteral("x", 0)).toEqual({});
  });
});

describe("collaboration calls inside exec (0114)", () => {
  it("counts the spawn, links the child by agent path, keeps tool_calls at the call layer (0114.AC1)", async () => {
    const t = base().reason("a").custom("a", "x1", "exec", SPAWN)
      .item("a", { type: "SubAgentActivity", id: "exec-1", kind: "started", agent_thread_id: K, agent_path: "/root/k" })
      .tur("a", "r1", u(10)).output("a", "x1", caption(0.1, '{"task_name":"/root/k"}'), true).complete("a");
    const r = await run([{ thread: t }, { thread: kid() }]);
    const s = r.state.stats!.counts;
    expect(s.subagents).toBe(1);
    expect(s.toolCalls).toBe(1);
    expect(r.state.diag?.delegation?.spawnRows[0]).toMatchObject({ promptWords: 3, mode: "none" });
    expect(threadOf(r, K)).toMatchObject({ parent: A, spawnRef: { thread: A, pos: "6" } });
    expect(r.state.diag?.eventRefs?.spawn?.count).toBe(1);
  });
  it("gives the exec call its calls' role and timeout; a run of waits is a poll loop with timeouts and timed-out returns (0114.AC2)", async () => {
    let t = base().reason("a");
    for (const [i, out] of ['{"message":"Wait timed out.","timed_out":true}', '{"message":"Wait completed.","timed_out":false}'].entries()) {
      t = t.custom("a", `w${i}`, "exec", WAIT).tick(20).output("a", `w${i}`, caption(20, out), true);
    }
    t = t.tur("a", "r1", u(10)).complete("a");
    const r = await run([{ thread: t }]);
    const calls = threadOf(r, A).turns[0]!.calls.filter((c) => c.layer === "call");
    expect(calls.map((c) => c.role)).toEqual(["wait", "wait"]);
    expect(r.state.diag?.repetition?.polling.items[0]).toMatchObject({ count: 2, timeoutsMs: [20000], timedOut: 1, tools: { wait_agent: 2 } });
    expect(r.state.stats!.counts.pollingCalls).toBe(2);
    expect(threadOf(r, A).time).toMatchObject({ wait_subagents_s: 40 });
  });
  it("a script with a wait and a list takes the wait role; a plain exec between two waits breaks the loop (0114.AC3)", async () => {
    const t = base().reason("a")
      .custom("a", "w1", "exec", `${WAIT}await tools.collaboration__list_agents({});`).output("a", "w1", caption(1, "{}"), true)
      .custom("a", "e1", "exec", "await tools.exec_command({cmd:'ls'})").output("a", "e1", caption(0, "x"), true)
      .custom("a", "w2", "exec", WAIT).output("a", "w2", caption(1, "{}"), true)
      .tur("a", "r1", u(10));
    const r = await run([{ thread: t }]);
    expect(threadOf(r, A).turns[0]!.calls.filter((c) => c.layer === "call").map((c) => c.role)).toEqual(["wait", undefined, "wait"]);
    expect(r.state.stats!.counts.pollingCalls).toBe(0);
  });
  it("two messages in one script are two sent messages and two item-layer calls (0114.AC4)", async () => {
    const t = base().reason("a")
      .custom("a", "m1", "exec", 'text(await tools.collaboration__send_message({target:"/root/k",message:"a"})); text(await tools.collaboration__followup_task({target:"/root/j",message:"b"}));')
      .output("a", "m1", caption(0, ""), true).tur("a", "r1", u(10));
    const r = await run([{ thread: t }]);
    const th = threadOf(r, A);
    expect(th.msgsSent).toBe(2);
    expect(th.layers?.item.tool_calls).toBe(2);
    expect(r.state.stats!.counts.toolCalls).toBe(1);
  });
  it("links two spawns of one script to their children by agent path, whatever the start order (0114.AC1)", async () => {
    const J = idOf(3);
    const t = base().reason("a")
      .custom("a", "x1", "exec", `${SPAWN}await tools.collaboration__spawn_agent({task_name:"j",agent_type:"architect",message:"x"});`)
      .item("a", { type: "SubAgentActivity", id: "exec-2", kind: "started", agent_thread_id: J, agent_path: "/root/j" })
      .item("a", { type: "SubAgentActivity", id: "exec-1", kind: "started", agent_thread_id: K, agent_path: "/root/k" })
      .output("a", "x1", caption(0, ""), true).tur("a", "r1", u(10)).complete("a");
    const j = new CodexThread(J, { parent: A, sessionId: A }).meta().started("j").context("j").reason("j").tur("j", "rj", u(5)).complete("j");
    const r = await run([{ thread: t }, { thread: kid() }, { thread: j }]);
    const rows = r.state.diag?.delegation?.spawnRows ?? [];
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((x) => x.child))).toEqual(new Set([K, J]));
    expect(rows.find((x) => x.child === J)).toMatchObject({ promptWords: 1 });
  });
});

describe("class paths of a code-mode script (0119)", () => {
  const fact = (input: string) => ({ type: "x", discriminators: [], call: { tool: { raw: "exec", name: "exec", kind: "other" as const }, inputKey: input } });
  it("takes the cmd paths of its tool calls, not a workdir literal (0119.AC1)", () => {
    expect(classPathsOf(fact('await tools.exec_command({cmd:"cat .agents/skills/a/SKILL.md .agents/skills/b/SKILL.md","workdir":"/w/proj"})')))
      .toEqual([".agents/skills/a/SKILL.md", ".agents/skills/b/SKILL.md"]);
    expect(classPathsOf(fact('await tools.view_image({path:"/w/a.png"})'))).toEqual(["/w/a.png"]);
    expect(classPathsOf(fact('await tools.exec_command({cmd:"ls","workdir":"/w/proj"})'))).toBeUndefined();
    expect(classPathsOf(fact("cat /w/a/b.md"))).toEqual(["/w/a/b.md"]);
  });
});
