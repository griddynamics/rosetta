/** Codex diagnostics facts through the engine: one test per unit and acceptance clause. FR-TRNS-0052, 0059, 0075-0079, 0084-0089, 0096. */
import { describe, expect, it } from "vitest";
import { codexTable } from "../../../../src/commands/transcript/tables/codex.js";
import { CodexThread, idOf } from "../../../fixtures/transcript/codex.js";
import { codexRunner, threadOf } from "./codex-helpers.js";

const run = codexRunner();
const A = idOf(1);
const u = (input: number, cached = 0, output = 0) => new CodexThread("x").usage(input, cached, output);
const base = (): CodexThread => new CodexThread(A).meta().started("a").context("a").user("a", "go");
const diag = async (t: CodexThread, over = {}, more: Array<{ thread: CodexThread }> = []) => {
  const r = await run([{ thread: t }, ...more], over);
  if (!r.state.diag) throw new Error("no diagnostics");
  return { r, d: r.state.diag };
};

describe("roles, text, output", () => {
  it("gives wait_agent, wait, list_agents, request_user_input, update_plan and a sleep command their roles (0052.AC1)", async () => {
    const t = base().reason("a").call("a", "c1", "wait_agent", {}, "collaboration").call("a", "c2", "wait", {}).call("a", "c3", "list_agents", {}).call("a", "c4", "request_user_input", {})
      .call("a", "c5", "update_plan", { plan: [] }).call("a", "c6", "exec_command", { cmd: "sleep 2" }).call("a", "c7", "exec_command", { cmd: "ls" }).tur("a", "r1", u(1));
    const calls = threadOf((await diag(t)).r, A).turns[0]!.calls;
    expect(calls.map((c) => c.role)).toEqual(["wait", "wait", "status", "ask_user", "plan", "sleep", undefined]);
  });
  it("counts assistant text messages per turn and names the last (0059.AC1)", async () => {
    const t = base().reason("a").say("a", "one").say("a", "two words").say("a", "three").tur("a", "r1", u(1)).complete("a");
    const th = threadOf((await diag(t)).r, A);
    expect(th.turns[0]).toMatchObject({ assistantTexts: 3, lastTextPos: "8" });
    expect(th.lastText).toMatchObject({ pos: "8", words: 1 });
  });
  it("counts call-layer output characters by class and tool, not the item layer twice (0075.AC1, AC2)", async () => {
    const t = base().reason("a").call("a", "c1", "exec_command", { cmd: "cat skills/a/SKILL.md" }).output("a", "c1", `Process exited with code 0\nOutput:\n${"x".repeat(100)}`)
      .call("a", "c2", "exec_command", { cmd: "cat src/x.ts skills/b.md" }).output("a", "c2", "y".repeat(10))
      .item("a", { type: "CommandExecution", id: "i1", command: ["sh", "-c", "cat src/x.ts"], aggregated_output: "z".repeat(999), parsed_cmd: [], status: "completed", exit_code: 0 })
      .tur("a", "r1", u(1));
    const { r } = await diag(t, { path_classes: [{ pattern: "**/skills/**", class: "instruction", instruction: true }, { pattern: "src/**", class: "project" }] });
    const oc = threadOf(r, A).outputChars;
    expect(oc?.chars).toBe(`Process exited with code 0\nOutput:\n${"x".repeat(100)}`.length + 10);
    expect(oc?.byClass).toMatchObject({ instruction: 135, mixed: 10 });
    expect(oc?.byTool).toHaveProperty("exec_command");
  });
});

describe("context, time, cache", () => {
  it("lists the largest context increase with the tool result between the two usage records (0076)", async () => {
    // file order as Codex writes it: the call, its usage record, then the call's output, then the next call's usage
    const t = base().reason("a").call("a", "c1", "exec_command", { cmd: "cat a" }).tur("a", "r1", u(1000)).output("a", "c1", "r".repeat(500)).reason("a").tur("a", "r2", u(41000)).complete("a");
    const j = (await diag(t)).d.contextJumps?.items[0];
    expect(j).toMatchObject({ increase: 40000, method: "heuristic" });
    expect(j?.cause).toBeDefined();
    expect(j?.largest?.chars).toBeGreaterThanOrEqual(500);
  });
  it("adds a 120 s wait_agent call to wait_subagents and shows recorded durations beside the derived ones (0077.AC2)", async () => {
    const t = base().tick(1).reason("a").call("a", "c1", "wait_agent", { timeout_ms: 30000 }).tur("a", "r1", u(1)).tick(120).output("a", "c1", '{"timed_out":true}').tick(1).reason("a").tur("a", "r2", u(1))
      .complete("a", { duration_ms: 125000, time_to_first_token_ms: 800 });
    const th = threadOf((await diag(t)).r, A);
    expect(th.time?.wait_subagents_s).toBeGreaterThanOrEqual(120);
    expect(th.time?.recorded).toEqual({ turn_ms: 125000, ttft_ms: 800 });
  });
  it("computes the cache-read share and lists a drop (0089)", async () => {
    const t = base().reason("a").tur("a", "r1", u(1000, 900)).reason("a").tur("a", "r2", u(2000, 10)).complete("a");
    const { r, d } = await diag(t);
    expect(threadOf(r, A).cacheReadShare).toBeCloseTo((0.9 + 0.005) / 2, 3);
    expect(d.cache?.drops[0]).toMatchObject({ drop: 890 });
  });
});

describe("repetition, failures, interventions", () => {
  it("lists one polling loop of 6 wait_agent calls with timeout 30000, and counts the timeouts (0078.AC3)", async () => {
    const t = base().reason("a");
    for (let i = 0; i < 6; i++) t.call("a", `w${i}`, "wait_agent", { targets: ["k"], timeout_ms: 30000 }, "collaboration").output("a", `w${i}`, '{"message":"Wait timed out.","timed_out":true}');
    t.tur("a", "r1", u(1));
    const d = (await diag(t)).d;
    expect(d.repetition?.polling.items[0]).toMatchObject({ count: 6, timeoutsMs: [30000] });
    expect(d.repetition?.repeated.items.find((x) => x.tool === "wait_agent")).toMatchObject({ count: 6 });
  });
  it("groups failures with different paths and digits into one signature (0079)", async () => {
    const t = base().reason("a");
    for (const [i, p] of ["/tmp/a1", "/tmp/b2", "/tmp/c3"].entries()) {
      t.call("a", `c${i}`, "exec_command", { cmd: `ls ${p}` }).output("a", `c${i}`, `Chunk ID: ${i}\nWall time: 0.1 seconds\nProcess exited with code 2\nOutput:\nls: ${p}: No such file`);
    }
    t.tur("a", "r1", u(1));
    const s = (await diag(t)).d.signatures;
    expect(s?.items).toHaveLength(1);
    // the first non-empty line of the call-layer output (FR-TRNS-0079): the chunk header, digits masked
    expect(s?.items[0]).toMatchObject({ count: 3, signature: "exec_command: Chunk ID: #" });
  });
  it("a call whose items failed counts once, under the first line of its output; that call adds no failure of its own (0079.AC4, 0109)", async () => {
    const fail = (id: string) => ({ type: "CommandExecution", id, command: ["sh", "-c", "false"], parsed_cmd: [], status: "failed", exit_code: 1 });
    const t = base().reason("a").custom("a", "x1", "exec", "run()")
      .item("a", fail("i1")).item("a", fail("i2"))
      .output("a", "x1", [{ type: "input_text", text: "Script failed\nWall time 0.1 seconds\nOutput:\n" }, { type: "input_text", text: "Script error:\nzsh:1: command not found: ffmpeg" }], true)
      .tur("a", "r1", u(1));
    const s = (await diag(t)).d.signatures;
    expect(s?.items).toEqual([expect.objectContaining({ signature: "exec: Script failed", count: 1 })]);
    expect(s?.total).toBe(1);
  });
  it("lists a turn_aborted interrupt and an answered user question (0084.AC1)", async () => {
    const t = base().reason("a").call("a", "q", "request_user_input", {}).output("a", "q", "{}").tur("a", "r1", u(1)).aborted("a", "interrupted");
    const iv = (await diag(t)).d.interventions;
    expect(iv?.counts).toEqual({ user_question: 1, interrupt: 1 });
    expect(iv?.items.find((i) => i.kind === "user_question")).toMatchObject({ answered: true });
  });
});

describe("delegation, ledger, instructions, outcome", () => {
  it("reports a spawn row with prompt words, fork mode and the child's first call (0085.AC1)", async () => {
    const main = base().reason("a").call("a", "c1", "spawn_agent", { message: "one two three", fork_turns: "all", task_name: "k" }, "collaboration")
      .item("a", { type: "SubAgentActivity", id: "c1", kind: "started", agent_thread_id: idOf(2), agent_path: "/root/k" }).tur("a", "r1", u(10, 5)).output("a", "c1", '{"task_name":"/root/k"}');
    const kid = new CodexThread(idOf(2), { parent: A, sessionId: A }).meta().started("k").context("k").reason("k").tur("k", "rk", u(30, 20, 2)).complete("k");
    const { d } = await diag(main, {}, [{ thread: kid }]);
    expect(d.delegation?.spawnRows[0]).toMatchObject({ promptWords: 3, mode: "all", firstCall: { input: 10, cache_read: 20 } });
  });
  it("lists a file read natively (parsed_cmd read) by main and a child with 2 threads; a shell-heuristic read alone is not listed (0085.AC3, 0102)", async () => {
    const rd = (t: CodexThread, turn: string, id: string) => t.reason(turn)
      .call(turn, id, "exec_command", { cmd: "cat docs/shell-only.md" }).output(turn, id, "Process exited with code 0\nOutput:\nx")
      .item(turn, { type: "CommandExecution", id: `i${id}`, command: "cat docs/shared.md", parsed_cmd: [{ type: "read", path: "docs/shared.md" }], status: "completed", exit_code: 0 })
      .tur(turn, `r${id}`, u(1));
    const main = rd(base(), "a", "c1");
    const kid = rd(new CodexThread(idOf(2), { parent: A, sessionId: A }).meta().started("k").context("k"), "k", "k1").complete("k");
    const items = (await diag(main, {}, [{ thread: kid }])).d.delegation?.crossThreadReads.items ?? [];
    expect(items.map((x) => x.path)).toEqual(["docs/shared.md"]);
    expect(items[0]).toMatchObject({ reads: 2 });
    expect(items[0]?.threads).toHaveLength(2);
  });
  it("counts each parsed_cmd read of one command, in the native scope; an ImageView read is format (0102)", async () => {
    const t = base().reason("a").custom("a", "x1", "exec", "await tools.exec_command({cmd: 'x'})")
      .item("a", { type: "CommandExecution", id: "i1", command: ["/bin/zsh", "-lc", "sed -n 1,9p a.md; sed -n 9,20p a.md"], parsed_cmd: [{ type: "read", path: "a.md" }, { type: "read", path: "a.md" }], status: "completed", exit_code: 0 })
      .item("a", { type: "ImageView", id: "i2", path: "/w/shot.png" })
      .output("a", "x1", [], true).tur("a", "r1", u(1));
    const fs = (await diag(t)).r.state.stats!.counts.fileScopes!;
    expect(fs.native).toMatchObject({ reads: 2, distinct_read: 1 });
    expect(fs.format).toMatchObject({ reads: 1, distinct_read: 1 });
    // a command item run by a code-mode exec call is shell-parsed from the last argv element (0081)
    expect(fs.shell).toMatchObject({ reads: 1, distinct_read: 1 });
  });
  it("does not shell-parse a command item that repeats a direct exec_command call; the operation counts once (0080, 0081)", async () => {
    const t = base().reason("a").call("a", "c1", "exec_command", { cmd: "cat a.md" })
      .item("a", { type: "CommandExecution", id: "c1", command: ["/bin/zsh", "-lc", "cat a.md"], parsed_cmd: [{ type: "read", path: "a.md" }], status: "completed", exit_code: 0 })
      .output("a", "c1", "Process exited with code 0\nOutput:\nx").tur("a", "r1", u(1));
    const fs = (await diag(t)).r.state.stats!.counts.fileScopes!;
    // one operation counts once, at the direct call (FR-TRNS-0080): the item's parsed read repeats the shell read
    expect(fs.shell).toMatchObject({ reads: 1 });
    expect(fs.native).toMatchObject({ reads: 0 });
  });
  it("replays update_plan snapshots into items, completed and open (0086)", async () => {
    const plan = [{ step: "a", status: "completed" }, { step: "b", status: "completed" }, { step: "c", status: "in_progress" }];
    const t = base().reason("a").call("a", "p1", "update_plan", { plan: plan.slice(0, 2).map((x) => ({ ...x, status: "pending" })) }).call("a", "p2", "update_plan", { plan }).tur("a", "r1", u(1));
    expect((await diag(t)).d.ledger?.threads.get(A)).toMatchObject({ created: 3, completed: 2, openAtEnd: 1 });
  });
  it("lists a skill message and a role definition as instruction loads, a duplicate skill with count (0087)", async () => {
    const skill = (t: CodexThread) => t.tagged("user", "a", "skill", "\n<name>coding</name>\n<path>/w/skills/coding/SKILL.md</path>\nbody body");
    const t = base().tagged("developer", "a", "multi_agent_role", "role text");
    skill(skill(t)).reason("a").tur("a", "r1", u(1));
    const tl = (await diag(t)).d.instructions?.threads.get(A);
    expect(tl?.kindCounts).toEqual({ agent_definition: 1, skill: 2 });
    expect(tl?.duplicates).toEqual([expect.objectContaining({ kind: "skill", name: "coding", count: 2 })]);
  });
  it("reports net file state and the last text of a thread (0088)", async () => {
    const t = base().reason("a").item("a", { type: "FileChange", id: "i1", changes: { "n.ts": { type: "add" } }, status: "completed" })
      .item("a", { type: "FileChange", id: "i2", changes: { "n.ts": { type: "update" } }, status: "completed" }).item("a", { type: "FileChange", id: "i3", changes: { "n.ts": { type: "delete" } }, status: "completed" })
      .say("a", "final words").tur("a", "r1", u(1));
    const { d, r } = await diag(t);
    expect(d.outcome?.files).toEqual([expect.objectContaining({ path: "n.ts", state: "deleted" })]);
    expect(threadOf(r, A).lastText).toMatchObject({ words: 2 });
  });
});

describe("table rows (0052, 0077, 0096)", () => {
  it("names the instruction text fields lookup searches even when excluded (0096.AC4)", () => {
    expect(codexTable.instructionPaths).toContain("payload.base_instructions.text");
    expect(codexTable.exclude.truncated).toContain("payload.base_instructions");
  });
  it("lists the notification kind that ends a wait_subagents gap", () => {
    expect(codexTable.notificationKinds).toEqual(["subagent_notification"]);
  });
  it("reports what Codex does not record as not recorded (0070)", async () => {
    const { d } = await diag(base().reason("a").tur("a", "r1", u(1)));
    expect(d.notRecorded).toEqual(["rejected_call", "mid_turn_message", "permission_denial", "hook_block", "hook_context"]);
  });
});
