/** Claude diagnostics facts through the engine: one test per unit and acceptance clause. FR-TRNS-0052, 0059, 0075-0079, 0084-0089, 0096. */
import { describe, expect, it } from "vitest";
import { claudeTable } from "../../../../src/commands/transcript/tables/claude.js";
import { SESSION_ID, Thread, textBlock, thinkingBlock, toolUse, usage } from "../../../fixtures/transcript/claude.js";
import { claudeRunner, threadOf } from "./claude-helpers.js";

const run = claudeRunner();
const sub = (id: string) => new Thread(true, id);
const diag = async (...a: Parameters<typeof run>) => {
  const r = await run(...a);
  if (!r.state.diag) throw new Error("no diagnostics");
  return { r, d: r.state.diag };
};

describe("call roles, assistant text, output characters", () => {
  it("gives Monitor, AskUserQuestion, TodoWrite and a sleep command their roles; other tools none (0052)", async () => {
    const main = new Thread().prompt("go").assistant("m1", [
      toolUse("t1", "Monitor", {}), toolUse("t2", "AskUserQuestion", {}), toolUse("t3", "TodoWrite", { todos: [] }),
      toolUse("t4", "Bash", { command: "sleep 3" }), toolUse("t5", "Bash", { command: "ls" }),
    ], usage(1));
    const calls = threadOf((await diag({ main })).r, SESSION_ID).turns[0]!.calls;
    expect(calls.map((c) => c.role)).toEqual(["wait", "ask_user", "plan", "sleep", undefined]);
  });
  it("counts assistant text messages per turn and names the last (0059.AC1)", async () => {
    const main = new Thread().prompt("go").assistant("m1", [textBlock("a")], usage(1)).assistant("m2", [textBlock("b")], usage(1)).assistant("m3", [textBlock("c")], usage(1)).prompt("two");
    const t = threadOf((await diag({ main })).r, SESSION_ID);
    expect(t.turns[0]).toMatchObject({ assistantTexts: 3, lastTextPos: "4" });
    expect(t.lastText?.pos).toBe("4");
  });
  it("attributes output characters to class, tool and thread; a shell command over both classes is mixed (0075.AC1, AC2)", async () => {
    const main = new Thread().prompt("go").assistant("m1", [
      toolUse("t1", "Read", { file_path: "/w/skills/a/SKILL.md" }), toolUse("t2", "Bash", { command: "cat /w/src/x.ts /w/skills/b.md" }), toolUse("t3", "Bash", { command: "echo hi" }),
    ], usage(1)).results([{ id: "t1", content: "x".repeat(4000) }, { id: "t2", content: "y".repeat(10) }, { id: "t3", content: "z".repeat(3) }]);
    const { r, d } = await diag({ main }, { path_classes: [{ pattern: "**/skills/**", class: "instruction", instruction: true }, { pattern: "/w/**", class: "project" }], path_classes_table: "caller" });
    expect(threadOf(r, SESSION_ID).outputChars).toMatchObject({ chars: 4013, byClass: { instruction: 4000, mixed: 10, none: 3 }, byTool: { Read: 4000, Bash: 13 } });
    expect(d.outputChars?.classes.map((c) => c.class).sort()).toEqual(["instruction", "mixed", "none"]);
    expect(r.state.stats?.counts.toolOutputChars).toBe(4013);
  });
});

describe("context, time, cache", () => {
  it("lists the largest context increase with the tool result before it, labelled heuristic (0076.AC1)", async () => {
    const main = new Thread().prompt("go").assistant("m1", [toolUse("t1", "Read", { file_path: "/a" })], usage(1000, 0, 0, 5)).result("t1", "r".repeat(30000))
      .assistant("m2", [textBlock("x")], usage(41000, 0, 0, 5));
    const j = (await diag({ main })).d.contextJumps?.items[0];
    expect(j).toMatchObject({ pos: "4", increase: 40000, method: "heuristic", cause: { pos: "3" } });
  });
  it("adds the wait for the next prompt to wait_user and keeps it out of active (0077.AC1)", async () => {
    const main = new Thread().prompt("go").tick(2).assistant("m1", [textBlock("done")], usage(1)).tick(600).prompt("next").tick(1).assistant("m2", [textBlock("x")], usage(1));
    const t = threadOf((await diag({ main })).r, SESSION_ID);
    expect(t.time?.wait_user_s).toBe(600);
    expect(t.time!.active_s).toBeLessThan(t.time!.wait_user_s! + 10);
    expect(t.time?.recorded).toBeUndefined();
  });
  it("counts the wait for a task notification as wait_subagents, the call of a wait tool too (0077)", async () => {
    const main = new Thread().prompt("go").assistant("m1", [toolUse("t1", "Monitor", { timeout_ms: 1000 })], usage(1)).tick(120).result("t1", "late")
      .tick(1).assistant("m2", [textBlock("x")], usage(1)).tick(90).origin("task-notification", "n").tick(1).assistant("m3", [textBlock("y")], usage(1));
    const t = threadOf((await diag({ main })).r, SESSION_ID);
    expect(t.time?.wait_subagents_s).toBeGreaterThanOrEqual(210);
  });
  it("labels a gap with the next model call and its thinking duration (0077.AC3)", async () => {
    const main = new Thread().prompt("go").tick(90).assistant("m1", [thinkingBlock()], usage(1), { extra: { thinkingDurationMs: 80000 } }).assistant("m1", [textBlock("x")], usage(1));
    const g = threadOf((await diag({ main })).r, SESSION_ID).gaps[0];
    expect(g).toMatchObject({ s: 90, nextThinkingMs: 80000 });
    expect(threadOf((await diag({ main })).r, SESSION_ID).time?.recorded).toEqual({ thinking_ms: 80000 });
  });
  it("computes the cache-read share and lists a drop after a model change (0089.AC1, AC2)", async () => {
    const main = new Thread().prompt("go").assistant("m1", [textBlock("a")], usage(100, 900, 0, 1), { model: "claude-a" })
      .assistant("m2", [textBlock("b")], usage(1000, 10, 0, 1), { model: "claude-b" });
    const { r, d } = await diag({ main });
    expect(threadOf(r, SESSION_ID).cacheReadShare).toBeCloseTo((0.9 + 10 / 1010) / 2, 3);
    expect(d.cache?.drops[0]).toMatchObject({ pos: "3", prevPos: "2", drop: 890, cause: "model_change" });
  });
  it("computes a share of 0.9 for 900 cached of 1,000 (0089.AC1)", async () => {
    const main = new Thread().prompt("go").assistant("m1", [textBlock("a")], usage(100, 900, 0, 1));
    expect(threadOf((await diag({ main })).r, SESSION_ID).cacheReadShare).toBeCloseTo(0.9, 5);
  });
});

describe("repetition, failures, interventions", () => {
  it("lists a call repeated 4 times, a file edited 5 times, a polling loop and a failure run (0078.AC1, AC2)", async () => {
    const main = new Thread().prompt("go").assistant("m1", [
      ...[1, 2, 3, 4].map((i) => toolUse(`r${i}`, "Read", { file_path: "/a" })),
      ...[1, 2, 3, 4, 5].map((i) => toolUse(`e${i}`, "Edit", { file_path: "/w/f.ts" })),
      toolUse("p1", "Monitor", { timeout_ms: 30000 }), toolUse("p2", "Monitor", { timeout_ms: 30000 }),
      toolUse("f1", "Bash", {}), toolUse("f2", "Bash", {}),
    ], usage(1)).results([...["r1", "r2", "r3", "r4", "e1", "e2", "e3", "e4", "e5", "p1", "p2"].map((id) => ({ id })), { id: "f1", error: true }, { id: "f2", error: true }]);
    const { d, r } = await diag({ main });
    const read = d.repetition?.repeated.items.find((x) => x.tool === "Read");
    expect(read).toMatchObject({ count: 4 });
    expect(read?.refs).toHaveLength(4);
    expect(d.repetition?.rewritten.items[0]).toMatchObject({ path: "/w/f.ts", count: 5 });
    expect(d.repetition?.polling.items[0]).toMatchObject({ count: 2, timeoutsMs: [30000] });
    expect(d.repetition?.failureRuns.items[0]).toMatchObject({ length: 2, tools: ["Bash"] });
    expect(r.state.stats?.counts).toMatchObject({ repeatedCalls: 4, failureRuns: 1, pollingCalls: 2 });
  });
  it("groups three failures with different paths into one signature (0079.AC1)", async () => {
    const main = new Thread().prompt("go").assistant("m1", [toolUse("a", "Bash", {}), toolUse("b", "Bash", {}), toolUse("c", "Bash", {})], usage(1))
      .results([{ id: "a", content: "ls: /tmp/a1: No such file", error: true }, { id: "b", content: "ls: /tmp/b2: No such file", error: true }, { id: "c", content: "ls: /tmp/c3: No such file", error: true }]);
    const s = (await diag({ main })).d.signatures;
    expect(s?.items).toHaveLength(1);
    expect(s?.items[0]).toMatchObject({ count: 3, signature: "Bash: ls: <path>: No such file" });
  });
  it("counts a result with toolDenialKind in the permission_denial facet and a stop-hook block in hook_block (0079.AC2)", async () => {
    const main = new Thread().prompt("go").assistant("m1", [toolUse("a", "Bash", {})], usage(1)).result("a", "denied", { toolDenialKind: "automode-blocked" }, true)
      .system("stop_hook_summary", { preventedContinuation: true });
    const f = (await diag({ main })).r.state.stats!.facets;
    expect(f.permission_denial.get("Bash")).toBe(1);
    expect(f.hook_block.get("unknown")).toBe(1);
  });
  it("lists an interrupt, an answered question, a rejected call and a mid-turn message (0084, 0084.AC2)", async () => {
    const main = new Thread().prompt("go").assistant("m1", [toolUse("q", "AskUserQuestion", {}), toolUse("x", "Bash", {})], usage(1))
      .result("q", "answer").result("x", "no", { toolDenialKind: "user-rejected" }, true)
      .add({ type: "user", message: { content: [{ type: "text", text: "[stop]" }] }, interruptedMessageId: "m", timestamp: "2026-01-01T00:00:00.000Z" })
      .attach("queued_command", { commandMode: "prompt", humanTurn: true });
    const iv = (await diag({ main })).d.interventions;
    expect(iv?.counts).toEqual({ user_question: 1, rejected_call: 1, interrupt: 1, mid_turn_message: 1 });
    expect(iv?.items.find((i) => i.kind === "user_question")).toMatchObject({ pos: "2", answered: true });
  });
});

describe("delegation, ledger, instructions, outcome", () => {
  it("reports a spawn row with prompt words, the child's first call and its re-reads, and subtree totals (0085.AC1, AC2)", async () => {
    const main = new Thread().prompt("go").assistant("m1", [toolUse("r", "Read", { file_path: "/w/a" }), toolUse("tm", "Agent", { subagent_type: "x", prompt: "one two three" })], usage(10, 20, 0, 5))
      .result("tm", "ok", { toolUseResult: { agentId: "aa11" } });
    const a = sub("aa11").plain("task").assistant("a1", [toolUse("ra", "Read", { file_path: "/w/a" }), toolUse("ta", "Agent", { subagent_type: "y", prompt: "z" })], usage(2, 4, 0, 3))
      .result("ta", "ok", { toolUseResult: { agentId: "ab22" } });
    const b = sub("ab22").plain("t").assistant("b1", [textBlock("x")], usage(1, 0, 0, 1));
    const { d, r } = await diag({ main, subs: [{ agentId: "aa11", thread: a }, { agentId: "ab22", thread: b }] });
    const row = d.delegation?.spawnRows.find((x) => x.child === "aa11");
    expect(row).toMatchObject({ promptWords: 3, firstCall: { input: 2, cache_read: 4 }, rereads: { count: 1 } });
    expect(threadOf(r, "aa11").subtree?.tokens.output).toBe(4);
    expect(threadOf(r, SESSION_ID).subtree).toMatchObject({ threads: 3, modelCalls: 3 });
  });
  it("lists a file read by main and two subagents with 3 threads (0085.AC3)", async () => {
    const rd = (id: string) => toolUse(id, "Read", { file_path: "/w/shared.ts" });
    const main = new Thread().prompt("go").assistant("m1", [rd("r")], usage(1));
    const subs = ["aa11", "ab22"].map((id) => ({ agentId: id, thread: sub(id).plain("t").assistant(`${id}m`, [rd(`${id}r`)], usage(1)) }));
    const x = (await diag({ main, subs })).d.delegation?.crossThreadReads.items[0];
    expect(x).toMatchObject({ path: "/w/shared.ts", reads: 3 });
    expect(x?.threads).toHaveLength(3);
  });
  it("replays a TodoWrite list into 5 items, 3 completed, 2 open; no plan call, no ledger (0086.AC1, AC2)", async () => {
    const todos = ["completed", "completed", "completed", "pending", "in_progress"].map((status, i) => ({ content: `item ${i}`, status }));
    const main = new Thread().prompt("go").assistant("m1", [toolUse("w", "TodoWrite", { todos })], usage(1));
    const s = sub("aa11").plain("t").assistant("a1", [textBlock("x")], usage(1));
    const l = (await diag({ main, subs: [{ agentId: "aa11", thread: s }] })).d.ledger;
    expect(l?.threads.get(SESSION_ID)).toMatchObject({ created: 5, completed: 3, openAtEnd: 2 });
    expect(l?.threads.has("aa11")).toBe(false);
  });
  it("lists a skill loaded twice as a duplicate, hook context, and threads without hook context (0087.AC1, AC2)", async () => {
    const load = (m: Thread, id: string, msg: string) => m.assistant(msg, [toolUse(id, "Skill", { skill: "coding" })], usage(1)).result(id, "ok").meta("Base directory for this skill: /w/skills/coding\nbody", { sourceToolUseID: id });
    const main = new Thread().prompt("go").attach("hook_additional_context", { hookName: "SessionStart:startup", hookEvent: "SessionStart", content: ["abc"] });
    load(load(main, "s1", "m1"), "s2", "m2");
    const s = sub("aa11").plain("t").assistant("a1", [textBlock("x")], usage(1));
    const { d } = await diag({ main, subs: [{ agentId: "aa11", thread: s }] });
    const tl = d.instructions?.threads.get(SESSION_ID);
    expect(tl?.duplicates).toEqual([expect.objectContaining({ kind: "skill", name: "coding", count: 2 })]);
    expect(tl?.kindCounts).toEqual({ hook_context: 1, skill: 2 });
    expect(tl?.loads.find((l) => l.kind === "skill")?.chars).toBeGreaterThan(10);
    expect(d.instructions?.noHookContext).toEqual(["aa11"]);
  });
  it("counts one instructions attachment naming two files as one rule load, characters summed; a shell read of SKILL.md is no load, counted in shellReads (0087.AC4, AC5)", async () => {
    const main = new Thread().prompt("go")
      .attach("instructions", { files: [{ path: "/w/CLAUDE.md", content: "abc" }, { path: "/w/AGENTS.md", content: "defgh" }] })
      .assistant("m1", [toolUse("b", "Bash", { command: "cat /w/skills/x/SKILL.md" }), toolUse("r", "Read", { file_path: "/w/skills/y/SKILL.md" })], usage(1))
      .results([{ id: "b", content: "s" }, { id: "r", content: "t" }]);
    const tl = (await diag({ main })).d.instructions?.threads.get(SESSION_ID);
    expect(tl?.kindCounts).toEqual({ rule: 1, skill: 1 });
    expect(tl?.total).toBe(2);
    expect(tl?.shellReads).toBe(1);
    expect(tl?.loads.find((l) => l.kind === "rule")?.chars).toBe(8);
  });
  it("lists a read of a workflows file as a load of the class when path_classes marks it instruction (0087.AC3)", async () => {
    const main = new Thread().prompt("go").assistant("m1", [toolUse("r", "Read", { file_path: "/w/workflows/a.md" })], usage(1)).result("r", "w".repeat(77));
    const { d } = await diag({ main }, { path_classes: [{ pattern: "**/workflows/**", class: "workflow", instruction: true }] });
    expect(d.instructions?.threads.get(SESSION_ID)?.loads).toEqual([expect.objectContaining({ kind: "workflow", name: "/w/workflows/a.md", chars: 77 })]);
  });
  it("reports a file written, edited twice, then deleted as deleted, and the last text of each thread (0088.AC1, AC2)", async () => {
    const main = new Thread().prompt("go").assistant("m1", [
      toolUse("w", "Write", { file_path: "/w/n.ts" }), toolUse("e1", "Edit", { file_path: "/w/n.ts" }), toolUse("e2", "Edit", { file_path: "/w/n.ts" }), toolUse("d", "Bash", { command: "rm /w/n.ts" }),
    ], usage(1)).assistant("m2", [textBlock("final words")], usage(1));
    const { d, r } = await diag({ main });
    expect(d.outcome?.files).toEqual([expect.objectContaining({ path: "/w/n.ts", state: "deleted" })]);
    expect(r.state.stats?.counts).toMatchObject({ filesCreated: 0, filesDeleted: 1 });
    expect(threadOf(r, SESSION_ID).lastText).toMatchObject({ pos: "6", words: 2 });
  });
});

describe("table rows", () => {
  it("names the instruction text fields lookup searches even when excluded (0096)", () => {
    expect(claudeTable.instructionPaths).toEqual(["attachment.systemPrompt[]", "attachment.content", "attachment.files[].content"]);
    expect(claudeTable.exclude.truncated).toContain("attachment.systemPrompt");
  });
  it("lists the notification kinds that end a wait_subagents gap (0077)", () => {
    expect(claudeTable.notificationKinds).toEqual(expect.arrayContaining(["task-notification", "peer"]));
  });
  it("reports only what the format cannot record as not recorded (0070)", async () => {
    const { d } = await diag({ main: new Thread().prompt("go") });
    expect(d.notRecorded).toEqual(["agent_definition"]);
  });
});
