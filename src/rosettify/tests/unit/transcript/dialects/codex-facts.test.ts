/** Codex facts through the engine: turns, usage, failures, artifacts, names, messages. FR-TRNS-0036, 0037, 0060, 0061, 0063, 0066, 0068, 0070, 0073, 0080, 0082, 0092. */
import { describe, expect, it, afterEach } from "vitest";
import { codexDialect } from "../../../../src/commands/transcript/dialects/codex.js";
import { codexTable } from "../../../../src/commands/transcript/tables/codex.js";
import { CodexThread, idOf, writeCodexStore } from "../../../fixtures/transcript/codex.js";
import { codexRunner, factsOfThread, threadOf } from "./codex-helpers.js";
import type { ThreadAnalysis } from "../../../../src/commands/transcript/engine/analysis-types.js";
import { transcriptToolDef } from "../../../../src/commands/transcript/index.js";
import type { DigResult, LookupResult } from "../../../../src/commands/transcript/output-types.js";
import * as path from "node:path";
import { usage } from "../../../fixtures/transcript/claude.js";

const cleanups: Array<() => void> = [];
async function call<T>(input: Record<string, unknown>): Promise<T> {
  const env = (await transcriptToolDef.run(input as never)) as unknown as { ok: boolean; result: T; error?: string };
  if (!env.ok) throw new Error(env.error);
  return env.result;
}
const thread = (o: Partial<ThreadAnalysis> & { nativeId: string }): ThreadAnalysis =>
  ({ alias: o.nativeId, isMain: false, turns: [], tokens: [], ...o }) as ThreadAnalysis;
afterEach(() => { while (cleanups.length > 0) cleanups.pop()!(); });

const run = codexRunner();
const A = idOf(1);
const mk = (o = {}) => new CodexThread(A, o).meta();
const u = (input: number, cached = 0, output = 0) => new CodexThread("x").usage(input, cached, output);
const agg = (r: Awaited<ReturnType<typeof run>>) => r.state.aggregates!.session;

describe("turns (FR-TRNS-0066)", () => {
  it("starts a turn at task_started, takes the prompt of its first UserMessage, ends it by turn_id", async () => {
    const t = mk().started("a").context("a").user("a", "hello there").reason("a").tur("a", "r1", u(10)).complete("a", { duration_ms: 4000, time_to_first_token_ms: 900 })
      .started("b").context("b").user("b", "second").aborted("b", "interrupted", { duration_ms: 1500 });
    const th = threadOf(await run([{ thread: t }]), A);
    expect(th.turns).toHaveLength(2);
    expect(th.turns[0]).toMatchObject({ firstPos: "1", prompt: "hello there", status: "ok", durationS: 4 });
    expect(th.turns[1]).toMatchObject({ status: "aborted", durationS: 1.5 });
    expect(th.failedTurns).toBe(1);
  });
  it("wait_user runs from the previous turn's task_complete to the next task_started; thread_settings_applied idle at the end is wait_user (0077)", async () => {
    const t = mk().started("a").context("a").user("a", "hello").tick(5).reason("a").tur("a", "r1", u(10)).tick(2).complete("a")
      .tick(600).raw("event_msg", { type: "thread_settings_applied" }).tick(1).started("b").context("b").user("b", "again").tick(3)
      .tur("b", "r2", u(10)).complete("b").tick(5000).raw("event_msg", { type: "thread_settings_applied" });
    const th = threadOf(await run([{ thread: t }]), A);
    expect(th.time?.wait_user_s).toBe(601 + 5000);
    expect(th.turns[0]!.time?.wait_user_s).toBe(601);
  });
  it("a compacted record keeps its window_number on the compaction", async () => {
    const t = mk().started("a").context("a").user("a", "x").raw("compacted", { message: "", window_number: 2 }).complete("a");
    expect(threadOf(await run([{ thread: t }]), A).compactions).toEqual([{ pos: "5", window: 2 }]);
  });
  it("session_meta payload.timestamp is the thread's creation time (it can precede the first record time)", async () => {
    const t = new CodexThread(A).meta({ timestamp: "2026-01-01T00:00:00.000Z" }).started("a").context("a").user("a", "x").complete("a");
    expect(threadOf(await run([{ thread: t }]), A).created).toBe("2026-01-01T00:00:00.000Z");
  });
  it("reports a task_started without end with status and duration not recorded (0066.AC3)", async () => {
    const t = mk().started("a").context("a").user("a", "x").reason("a").tur("a", "r1", u(10));
    const turn = threadOf(await run([{ thread: t }]), A).turns[0];
    expect(turn?.status).toBeUndefined();
    expect(turn?.durationS).toBeUndefined();
  });
  it("counts a later UserMessage of a running turn as injected input, not a second turn; it is a second user prompt in stats (0074)", async () => {
    const t = mk().started("a").context("a").user("a", "one").reason("a").user("a", "steer").tur("a", "r1", u(10)).complete("a");
    const r = await run([{ thread: t }]);
    const th = threadOf(r, A);
    expect(th.turns).toHaveLength(1);
    expect(th.turns[0]?.injected).toEqual({ mid_turn_user: 1 });
    expect(r.state.stats?.counts.prompts).toBe(2);
  });
  it("labels tagged developer and user messages as injected inputs by their tag", async () => {
    const t = mk().started("a").tagged("developer", "a", "permissions").tagged("user", "a", "environment_context").tagged("developer", "a", "multi_agent_role", "role body")
      .raw("response_item", { type: "message", role: "developer", content: [{ type: "input_text", text: "plain" }], internal_chat_message_metadata_passthrough: { turn_id: "a" } }).user("a", "go").complete("a");
    const th = threadOf(await run([{ thread: t }]), A);
    expect(th.turns[0]?.injected).toEqual({ permissions: 1, environment_context: 1, multi_agent_role: 1, developer: 1 });
  });
});

describe("model calls and tokens (FR-TRNS-0068)", () => {
  it("splits input and cached tokens: 1,000 and 800 give input 200, cache_read 800 (AC2)", async () => {
    const t = mk().started("a").context("a", "model-x").user("a", "x").reason("a").tur("a", "r1", u(1000, 800, 50)).complete("a");
    const th = threadOf(await run([{ thread: t }]), A);
    expect(th.tokens).toEqual([expect.objectContaining({ model: "model-x", input: 200, cache_read: 800, output: 50 })]);
    expect(th.peakContext).toMatchObject({ tokens: 1000 });
  });
  it("counts a token_usage_record response id once and ignores token_count events beside records", async () => {
    const t = mk().started("a").context("a").user("a", "x").reason("a").tur("a", "r1", u(100, 0, 5)).count(105, u(100, 0, 5)).reason("a").tur("a", "r1", u(100, 0, 5)).tur("a", "r2", u(200, 0, 5)).complete("a");
    const th = threadOf(await run([{ thread: t }]), A);
    expect(th.modelCalls).toBe(2);
    expect(th.tokens[0]).toMatchObject({ input: 300, output: 10 });
  });
  it("without records counts a token_count only when its total changes, and not a null info", async () => {
    const t = mk().started("a").context("a").user("a", "x").reason("a").count(10, u(10, 0, 1)).count(10, u(10, 0, 1)).raw("event_msg", { type: "token_count", info: null })
      .reason("a").count(30, u(20, 5, 2)).complete("a");
    const th = threadOf(await run([{ thread: t }]), A);
    expect(th.modelCalls).toBe(2);
    expect(th.tokens[0]).toMatchObject({ input: 25, cache_read: 5, output: 3 });
  });
  it("takes the model of the call from the turn context, and effort and cwd from the same record (0060.AC1, 0061.AC2)", async () => {
    const t = mk({ role: "worker" }).started("a").context("a", "model-a", "high").user("a", "x").reason("a").tur("a", "r1", u(1)).complete("a")
      .started("b").context("b", "model-b", "high").reason("b").tur("b", "r2", u(1)).complete("b");
    const r = await run([{ thread: t }]);
    const th = threadOf(r, A);
    expect(th.tokens.map((x) => x.model)).toEqual(["model-a", "model-b"]);
    expect(r.state.models).toEqual(["model-a", "model-b"]);
    expect(r.state.cwd).toBe("/work/proj");
    expect(r.state.versions).toEqual(["0.153.0"]);
    expect(th.effort).toBe("high");
  });
  it("lists a compacted record as a compaction", async () => {
    const t = mk().started("a").context("a").user("a", "x").raw("compacted", { message: "", replacement_history: [] }).complete("a");
    expect(threadOf(await run([{ thread: t }]), A).compactions).toHaveLength(1);
  });
});

describe("tools, failures, layers (FR-TRNS-0036, 0073)", () => {
  it("pairs a call with its output by call_id and fails it on a nonzero exit code, text-heuristic (0036.AC1, 0073.AC2)", async () => {
    const t = mk().started("a").context("a").user("a", "x").reason("a").call("a", "c1", "exec_command", { cmd: "ls /nope" })
      .output("a", "c1", "Chunk ID: 1\nWall time: 0.1 seconds\nProcess exited with code 2\nOriginal token count: 3\nOutput:\nls: /nope: No such file")
      .call("a", "c2", "exec_command", { cmd: "ls" }).output("a", "c2", "Chunk ID: 2\nWall time: 0.1 seconds\nProcess exited with code 0\nOutput:\nok")
      .tur("a", "r1", u(5)).complete("a");
    const th = threadOf(await run([{ thread: t }]), A);
    expect(th.turns[0]?.calls.map((c) => [c.tool, c.failed])).toEqual([["exec_command", true], ["exec_command", false]]);
    expect(th.failedCalls).toEqual({ count: 1, by_method: { "text-heuristic": 1 } });
  });
  it("fails a code-mode exec on Script failed, and an item on status or exit code, each in its layer", async () => {
    const t = mk().started("a").context("a").user("a", "x").reason("a").custom("a", "c1", "exec", "run()")
      .output("a", "c1", [{ type: "input_text", text: "Script failed\nWall time 0.0 seconds\nOutput:\nScript error:\nboom" }], true)
      .item("a", { type: "CommandExecution", id: "i1", command: ["/bin/sh", "-lc", "false"], parsed_cmd: [], status: "failed", exit_code: 1 })
      .item("a", { type: "FileChange", id: "i2", changes: { "a.txt": { type: "add" } }, status: "failed" })
      .item("a", { type: "McpToolCall", id: "i3", server: "srv", tool: "go", status: "failed" })
      .tur("a", "r1", u(5)).complete("a");
    const th = threadOf(await run([{ thread: t }]), A);
    expect(th.toolCalls).toBe(1);
    expect(th.layers).toEqual({ call: { tool_calls: 1, failed_calls: 1 }, item: { tool_calls: 3, failed_calls: 3 } });
    expect(th.failedCalls.by_method).toEqual({ "text-heuristic": 1, format: 3 });
  });
  it("normalizes MCP names from both forms and drops non-MCP namespaces", async () => {
    const t = mk().started("a").context("a").user("a", "x").reason("a").call("a", "c1", "query", {}, "mcp__Srv__")
      .call("a", "c2", "mcp__Srv__query", {}).call("a", "c3", "go", {}, "mcp__Other").call("a", "c4", "spawn_agent", {}, "collaboration").tur("a", "r1", u(1)).complete("a");
    const r = await run([{ thread: t }]);
    expect(threadOf(r, A).turns[0]?.calls.map((c) => c.tool)).toEqual(["mcp__Srv__query", "mcp__Srv__query", "mcp__Other__go", "spawn_agent"]);
    expect(agg(r).mcp.get("Srv\0mcp__Srv__query")).toMatchObject({ count: 2, server: "Srv" });
  });
  it("counts a spawn with fork_context and its arguments (0063.AC2), links the child through the SubAgentActivity item and agent_id", async () => {
    const t = mk().started("a").context("a").user("a", "x").reason("a")
      .call("a", "c1", "spawn_agent", { message: "do the thing now", fork_context: true, agent_type: "worker" })
      .item("a", { type: "SubAgentActivity", id: "c1", kind: "started", agent_thread_id: idOf(2), agent_path: "/root/k" })
      .output("a", "c1", '{"task_name":"/root/k"}')
      .call("a", "c2", "spawn_agent", { message: "x" }).output("a", "c2", `{"agent_id":"${idOf(3)}"}`).tur("a", "r1", u(1)).complete("a");
    const kid = (id: string) => new CodexThread(id, { parent: A, sessionId: A }).meta().started("k" + id).context("k" + id).reason("k" + id).tur("k" + id, "r" + id, u(1)).complete("k" + id);
    const r = await run([{ thread: t }, { thread: kid(idOf(2)) }, { thread: kid(idOf(3)) }]);
    const spawns = agg(r).spawns;
    expect(spawns[0]).toMatchObject({ args: { fork_context: true, agent_type: "worker" }, type: "worker", promptWords: 4, mode: "fork_context", child: idOf(2) });
    expect(spawns[1]?.child).toBe(idOf(3));
    expect(threadOf(r, idOf(2)).spawnRef).toMatchObject({ thread: A });
    expect(threadOf(r, idOf(3)).spawnRef).toMatchObject({ thread: A });
  });
  it("FR-TRNS-0061: messages sent are the agent_message records the thread authored (none here: both were authored by /root/k), received are the ones it holds", async () => {
    const t = mk().started("a").context("a").user("a", "x").reason("a").call("a", "c1", "send_message", { target: "/root/k", message: "m" }).output("a", "c1", "")
      .agentMessage("a", "/root/k", "/root").agentMessage("a", "/root/k", "/root").tur("a", "r1", u(1)).complete("a");
    const th = threadOf(await run([{ thread: t }]), A);
    expect(th).toMatchObject({ msgsSent: 0, msgsReceived: 2 });
  });
});

describe("item ids", () => {
  it("keeps an item that reuses the id of its direct call apart: one failure per layer, the call's own failed", async () => {
    const t = mk().started("a").context("a").user("a", "x").reason("a").call("a", "c1", "exec_command", { cmd: "false" })
      .item("a", { type: "CommandExecution", id: "c1", command: ["sh", "-c", "false"], parsed_cmd: [], status: "failed", exit_code: 1 })
      .output("a", "c1", "Chunk ID: 1\nProcess exited with code 1\nOutput:\nx").tur("a", "r1", u(1)).complete("a");
    const r = await run([{ thread: t }]);
    const th = threadOf(r, A);
    expect(th.layers).toEqual({ call: { tool_calls: 1, failed_calls: 1 }, item: { tool_calls: 1, failed_calls: 1 } });
    const tools = [...agg(r).tools.values()].map((x) => [x.tool, x.layer, x.failed]);
    expect(tools).toEqual([["exec_command", "call", 1], ["CommandExecution", "item", 1]]);
  });
});

describe("one operation, two layers (FR-TRNS-0073, 0080)", () => {
  const patch = (f: string) => `*** Begin Patch\n*** Update File: ${f}\n@@\n-a\n+b\n*** End Patch`;
  it("counts 2 patches repeated by 2 FileChange items as 2 edits, still listing both layers", async () => {
    const t = mk().started("a").context("a").user("a", "x").reason("a");
    for (const [i, f] of ["src/a.ts", "src/b.ts"].entries()) {
      t.custom("a", `p${i}`, "apply_patch", patch(f)).item("a", { type: "FileChange", id: `p${i}`, changes: { [f]: { type: "update" } }, status: "completed" }).output("a", `p${i}`, "Success", true);
    }
    t.tur("a", "r1", u(1)).complete("a");
    const seen: string[] = [];
    const r = await run([{ thread: t }], { sinks: [{ onEntry: (_e, f) => void (f.artifacts && seen.push(...f.artifacts.map((a) => `${a.layer}:${a.method}`))) }] });
    expect(r.state.stats?.counts).toMatchObject({ fileEdits: 2, distinctFiles: 2 });
    expect([...agg(r).files.values()].map((x) => x.count)).toEqual([1, 1]);
    expect(seen.sort()).toEqual(["call:patch", "call:patch", "item:format", "item:format"]);
  });
  it("counts one edit once when its FileChange item has an id other than the apply_patch call id (0078)", async () => {
    const t = mk().started("a").context("a").user("a", "x").reason("a");
    for (let i = 0; i < 2; i++) {
      t.custom("a", `p${i}`, "apply_patch", patch("src/a.ts")).item("a", { type: "FileChange", id: `item-${i}`, changes: { "src/a.ts": { type: "update" } }, status: "completed" }).output("a", `p${i}`, "Success", true);
    }
    t.tur("a", "r1", u(1)).complete("a");
    const r = await run([{ thread: t }]);
    expect(r.state.stats?.counts).toMatchObject({ fileEdits: 2, distinctFiles: 1 });
    expect([...agg(r).files.values()].map((x) => x.count)).toEqual([2]);
    // the outcome carries the call's method only: the repeating item adds nothing to merge (0088)
    expect(r.state.diag?.outcome?.files.map((f) => [f.path, f.methods])).toEqual([["src/a.ts", ["patch"]]]);
  });
  it("counts what the item adds beyond its call, and a failing pair as one failed call with a failure in each layer", async () => {
    const t = mk().started("a").context("a").user("a", "x").reason("a").call("a", "c1", "exec_command", { cmd: "cat docs/a.md" })
      .item("a", { type: "CommandExecution", id: "c1", command: ["sh", "-c", "cat docs/a.md"], parsed_cmd: [{ type: "read", path: "docs/a.md" }, { type: "read", path: "docs/extra.md" }], status: "failed", exit_code: 1 })
      .output("a", "c1", "Chunk ID: 1\nProcess exited with code 1\nOutput:\nx").tur("a", "r1", u(1)).complete("a");
    const r = await run([{ thread: t }]);
    const th = threadOf(r, A);
    expect(agg(r).files.get("read\0docs/a.md")?.count).toBe(1);
    expect(agg(r).files.get("read\0docs/extra.md")?.count).toBe(1);
    expect(r.state.stats?.counts.failedCalls).toBe(1);
    expect(th.failedCalls.count).toBe(1);
    expect(th.layers).toEqual({ call: { tool_calls: 1, failed_calls: 1 }, item: { tool_calls: 1, failed_calls: 1 } });
  });
  it("counts an item failure once when the direct call's output does not look failed", async () => {
    const t = mk().started("a").context("a").user("a", "x").reason("a").call("a", "c1", "exec_command", { cmd: "x" })
      .item("a", { type: "CommandExecution", id: "c1", command: ["sh", "-c", "x"], parsed_cmd: [], status: "failed", exit_code: 1 })
      .output("a", "c1", "Output:\nfine").tur("a", "r1", u(1)).complete("a");
    const r = await run([{ thread: t }]);
    expect(r.state.stats?.counts.failedCalls).toBe(1);
    expect(threadOf(r, A).failedCalls.count).toBe(1);
  });
});

describe("artifacts (FR-TRNS-0080, 0082)", () => {
  it("lists an apply_patch Update File header as an edit with method patch, and a FileChange item with method format, each with its layer (0080.AC2)", async () => {
    const patch = "*** Begin Patch\n*** Update File: src/a.ts\n@@\n-a\n+b\n*** End Patch";
    const t = mk().started("a").context("a").user("a", "x").reason("a").custom("a", "c1", "apply_patch", patch).output("a", "c1", "Success", true)
      .item("a", { type: "FileChange", id: "i1", changes: { "src/a.ts": { type: "update" }, "src/b.ts": { type: "add" }, "src/c.ts": { type: "delete" } }, status: "completed" })
      .tur("a", "r1", u(1)).complete("a");
    const files = [...agg(await run([{ thread: t }])).files.values()].map((f) => [f.op, f.path, [...f.methods].join()]);
    expect(files).toEqual(expect.arrayContaining([["edit", "src/a.ts", "patch,format"], ["create", "src/b.ts", "format"], ["delete", "src/c.ts", "format"]]));
  });
  it("lists a cat of SKILL.md as a loaded skill with method shell-heuristic (0082.AC1), and reads of an item by parsed_cmd", async () => {
    const t = mk().started("a").context("a").user("a", "x").reason("a").call("a", "c1", "exec_command", { cmd: "cat skills/x/SKILL.md" }).output("a", "c1", "Process exited with code 0\nOutput:\nbody")
      .item("a", { type: "CommandExecution", id: "i1", command: ["/bin/sh", "-lc", "sed -n 1,5p docs/A.md"], parsed_cmd: [{ type: "read", name: "A.md", path: "docs/A.md" }], status: "completed", exit_code: 0 })
      .tur("a", "r1", u(1)).complete("a");
    const a = agg(await run([{ thread: t }]));
    expect([...a.skillsLoaded.values()]).toEqual([expect.objectContaining({ name: "x", methods: ["shell-heuristic"] })]);
    expect(a.files.get("read\0docs/A.md")).toMatchObject({ count: 1 }); // the item gives parsed_cmd only; its command is not shell-parsed again
    expect([...(a.files.get("read\0docs/A.md")?.methods ?? [])]).toEqual(["format"]);
  });
  it("records web searches of both layers and does not shell-parse code-mode exec", async () => {
    const t = mk().started("a").context("a").user("a", "x").reason("a").custom("a", "c1", "exec", "cat /etc/passwd > out.txt").output("a", "c1", [], true)
      .raw("response_item", { type: "web_search_call", status: "completed", action: { type: "search", query: "q one" } })
      .item("a", { type: "WebSearch", id: "i1", query: "q two", action: { type: "other" } }).tur("a", "r1", u(1)).complete("a");
    const a = agg(await run([{ thread: t }]));
    expect([...a.web.values()].map((w) => w.value).sort()).toEqual(["q one", "q two"]);
    expect(a.files.size).toBe(0);
  });
  it("reads world_state AGENTS and skills once, when they change", async () => {
    const st = { agents_md: { directory: "/w", text: "rules here" }, skills: { entries: [{ name: "s1" }, { name: "s2" }] } };
    const t = mk().started("a").worldState(st).worldState(st).context("a").user("a", "x").complete("a");
    const a = agg(await run([{ thread: t }]));
    expect([...a.rules.keys()]).toEqual(["/w/AGENTS.md"]);
    expect(a.rules.get("/w/AGENTS.md")?.count).toBe(1);
    expect(a.skillsAvailable).toEqual({ names: new Set(["s1", "s2"]), listings: 1 });
  });
});

describe("unknown types and capabilities (FR-TRNS-0037, 0070)", () => {
  it("warns once per unlisted top-level type with the count (0037.AC1)", async () => {
    const t = mk().started("a").raw("brand_new", {}).raw("brand_new", {}).complete("a");
    const w = (await run([{ thread: t }])).warnings.filter((x) => x.code === "unknown_type");
    expect(w).toEqual([expect.objectContaining({ count: 2, first_ref: "main:2" })]);
  });
  it("warns once per unlisted item type with count 5 (0037.AC2)", async () => {
    const t = mk().started("a");
    for (let i = 0; i < 5; i++) t.item("a", { type: "Gizmo", id: `g${i}` });
    const w = (await run([{ thread: t }])).warnings.filter((x) => x.code === "unknown_type");
    expect(w).toHaveLength(1);
    expect(w[0]?.count).toBe(5);
  });
  it("lists hooks as not recorded, and the metrics the format records", () => {
    expect(codexTable.capabilities.hooks).toBe("not_recorded");
    expect(codexTable.capabilities.hook_context).toBe("not_recorded");
    expect(codexTable.capabilities.tokens).toBe("recorded");
    expect(codexTable.capabilities.fork_mode).toBe("recorded");
  });
});

describe("read positions (FR-TRNS-0092.AC5)", () => {
  it("gives the record without ordinal on line 1 a physical key that orders before ordinal 0", async () => {
    const t = new CodexThread(A, { ordinals: false }).meta();
    t.lines.push({ ...(t.lines[0] as object), ordinal: 0, type: "turn_context", payload: { model: "m" } });
    const { store } = await (async () => {
      const { writeCodexStore } = await import("../../../fixtures/transcript/codex.js");
      return { store: writeCodexStore([{ thread: t }]) };
    })();
    const f = { index: 0, path: store.paths[0] as string, bytes: 1, thread: A, kind: "main" as const };
    const got = [];
    for await (const e of codexDialect.read(f, { add() {}, list: () => [] })) got.push([e.pos, e.phys]);
    store.cleanup();
    expect(got).toEqual([["f1l1", [0, 1, 0]], ["0", [0, 2, 0]]]);
  });
  it("runs facts over a record without a type safely", () => {
    const t = new CodexThread(A).meta().raw("event_msg", { type: "mystery" });
    expect(factsOfThread(t).per.every((p) => p.length > 0)).toBe(true);
  });
});

describe("Codex prompts and file lines (FR-TRNS-0066, 0042)", () => {
  const A = idOf(1);
  it("every UserMessage item has role prompt (a mid-turn one stays an injected input too); task_started starts the turn", () => {
    const t = new CodexThread(A).meta().started("a").context("a").user("a", "go").user("a", "also this").complete("a");
    const roles = factsOfThread(t).per.flat().filter((x) => x.role === "prompt" || x.turn !== undefined).map((x) => [x.role, x.turn ? Object.keys(x.turn)[0] : undefined]);
    expect(roles).toEqual([["metadata", "start"], ["prompt", undefined], ["prompt", "injected"], ["metadata", "end"]]);
  });

  it("dig entries and lookup matches name file and line when the position is a record ordinal", async () => {
    const store = writeCodexStore([{ thread: new CodexThread(A).meta().started("a").context("a").user("a", "find the needle").complete("a") }]);
    cleanups.push(store.cleanup);
    const lk = await call<LookupResult>({ subcommand: "lookup", agent: "codex", path: store.paths[0], query: ".", regex: true, role: "prompt" });
    expect(lk.matches.length).toBe(1);
    expect(lk.matches[0]!.file_line).toMatch(/\.jsonl:L\d+$/);
    const d = await call<DigResult>({ subcommand: "dig", agent: "codex", path: store.paths[0], area: lk.matches[0]!.ref });
    expect(d.entries[0]!.file_line).toBe(lk.matches[0]!.file_line);
  });
});

describe("foreign token_usage_record (FR-TRNS-0068)", () => {
  it("a record whose thread_id is another thread is copied history: not counted as a model call of this thread", async () => {
    const t = new CodexThread(idOf(1)).meta().started("a").context("a").user("a", "x").reason("a")
      .tur("a", "r1", new CodexThread(idOf(1)).usage(100, 0, 5))
      .tur("a", "r2", new CodexThread(idOf(1)).usage(900, 0, 5), { thread_id: idOf(7) })
      .complete("a");
    const r = await codexRunner()([{ thread: t }]);
    const th = threadOf(r, idOf(1));
    expect(th.modelCalls).toBe(1);
    expect(th.tokens[0]).toMatchObject({ input: 100, output: 5 });
    expect(r.state.copiedRecords).toBeGreaterThan(0);
  });
});
