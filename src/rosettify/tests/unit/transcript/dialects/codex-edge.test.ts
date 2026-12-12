/** Codex dialect edges: item kinds, copied-history heuristics, discovery fallbacks, malformed shapes. FR-TRNS-0036, 0050, 0051, 0073, 0075, 0082, 0083. */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { confirmBoundary, headOf, orderFiles, sessionHeads } from "../../../../src/commands/transcript/dialects/codex-store.js";
import { outText, textFailed, toolOf, errorLine } from "../../../../src/commands/transcript/dialects/codex-content.js";
import { codexTable } from "../../../../src/commands/transcript/tables/codex.js";
import { CodexThread, idOf } from "../../../fixtures/transcript/codex.js";
import { codexRunner, factsOfThread, openCodex, threadOf } from "./codex-helpers.js";
import type { CopyMark } from "../../../../src/commands/transcript/engine/copies.js";

const run = codexRunner();
const A = idOf(1);
const u = (input: number, cached = 0, output = 0) => new CodexThread("x").usage(input, cached, output);
const base = (o = {}) => new CodexThread(A, o).meta().started("a").context("a").user("a", "go");

describe("item and message kinds", () => {
  it("reads MCP, image, extension web search, hook prompt and system items", async () => {
    const t = base().reason("a")
      .item("a", { type: "McpToolCall", id: "m1", server: "srv", tool: "t", status: "completed" })
      .item("a", { type: "McpToolCall", id: "m2", server: "srv", tool: "t", status: "completed", error: { message: "x" } })
      .item("a", { type: "ImageView", id: "v1", path: "file:///w/shot.png" }).item("a", { type: "ImageView", id: "v2" })
      .item("a", { type: "Extension", id: "e1", kind: "web.search", query: "q", action: { url: "https://example.com/p" } }).item("a", { type: "Extension", id: "e2", kind: "image_gen.generation" })
      .item("a", { type: "HookPrompt", id: "h1", fragments: [] }).item("a", { type: "SubAgentActivity", id: "s1", kind: "interacted" }).item("a", { type: "Plan", id: "p1", text: "x" })
      .item("a", { type: "FileChange", id: "f1", changes: { "a.txt": { type: "update", move_path: "b.txt" } }, status: "completed" })
      .item("a", { type: "CommandExecution", id: "c1", command: ["sh", "-c", "echo hi > o.txt"], parsed_cmd: [{ type: "search", path: "src" }, { type: "list_files", path: "." }, { type: "unknown" }], status: "completed", exit_code: 0 })
      .tur("a", "r1", u(1)).complete("a");
    const r = await run([{ thread: t }]);
    const a = r.state.aggregates!.session;
    expect(a.mcp.get("srv\0mcp__srv__t")).toMatchObject({ count: 2, failed: 1 });
    expect([...a.files.keys()]).toEqual(expect.arrayContaining(["read\0/w/shot.png", "move\0a.txt", "create\0b.txt", "search\0src", "list\0."]));
    expect([...a.web.keys()]).toEqual(expect.arrayContaining(["query\0q", "url\0https://example.com/p"]));
    expect([...a.hooks.values()]).toEqual([expect.objectContaining({ event: "HookPrompt", runs: 1 })]);
  });
  it("reads skills_instructions as available skills, a failed task_complete as a failed turn, and tolerates odd shapes", async () => {
    const t = base().tagged("developer", "a", "skills_instructions", "\n- alpha: first\n- beta: second\n").reason("a")
      .raw("response_item", { type: "message", role: "assistant", content: [] })
      .raw("response_item", { type: "tool_search_call", call_id: "ts1", arguments: {} }).raw("response_item", { type: "tool_search_output", call_id: "ts1", tools: [] })
      .raw("response_item", { type: "function_call_output", output: [{ type: "input_image", image_url: "data:x" }, { type: "input_text", text: "hi" }] })
      .raw("response_item", { type: "function_call", name: "exec_command", arguments: "{not json", call_id: "bad" })
      .raw("response_item", { type: "agent_message" }).raw("response_item", { type: "compaction" }).raw("event_msg", { type: "user_message" })
      .add("[]").add({ timestamp: "2026-01-01T00:00:00.000Z", type: "world_state", payload: "x" })
      .tur("a", "r1", u(1)).complete("a", { error: { message: "boom\nmore" } });
    const r = await run([{ thread: t }]);
    expect(r.state.aggregates!.session.skillsAvailable).toEqual({ names: new Set(["alpha", "beta"]), listings: 1 });
    const th = threadOf(r, A);
    expect(th.turns[0]?.status).toBe("failed");
    expect(th.toolCalls).toBe(2);
  });
  it("starts a turn from a UserMessage when no task_started precedes it", () => {
    const t = new CodexThread(A).meta().item("t", { type: "UserMessage", id: "u1", content: [{ type: "text", text: "hey" }] }).item("t", { type: "UserMessage", id: "u2", content: [] });
    const { per } = factsOfThread(t);
    expect(per[1]?.[0]?.turn).toEqual({ start: { prompt: "hey" } });
    expect(per[2]?.[0]?.turn).toEqual({ injected: "mid_turn_user" });
  });
});

describe("copied history of a fork child without a confirmed boundary", () => {
  it("marks the burst written at the child's creation time as copied, without an owner", async () => {
    const root = new CodexThread(A).meta().started("p1").context("p1").user("p1", "go").reason("p1").tur("p1", "rp", u(500)).complete("p1");
    const kid = new CodexThread(idOf(2), { parent: A, forkedFrom: A, sessionId: A, startOrdinal: 999 });
    kid.meta().raw("event_msg", { type: "token_count", info: { total_token_usage: { total_tokens: 9 }, last_token_usage: u(9) } }).worldState({});
    kid.tick(5).started("c1").context("c1").reason("c1").tur("c1", "rc", u(40)).complete("c1");
    const marks: Array<CopyMark | undefined> = [];
    const r = await run([{ thread: root }, { thread: kid }], { sinks: [{ onEntry: (_e, f, _v, c) => void (f.type === "world_state" && marks.push(c)) }] });
    expect(marks).toEqual([{ method: "heuristic" }]);
    expect(threadOf(r, idOf(2)).copied).toBe(2);
    expect(threadOf(r, idOf(2)).modelCalls).toBe(1);
  });
});

describe("early stop", () => {
  it("closes the file reading when a sink stops the run", async () => {
    const t = base().reason("a").call("a", "c1", "exec_command", { cmd: "ls" }).output("a", "c1", "ok").tur("a", "r1", u(1)).complete("a");
    const r = await run([{ thread: t }], { sinks: [{ onEntry: (_e, f) => (f.call ? "stop" : undefined) }] });
    expect(r.stopped).toBe(true);
  });
});

describe("store helpers", () => {
  it("builds heads, joins sessions and orders files", () => {
    expect(headOf("f", 1, { type: "user" })).toBeUndefined();
    expect(headOf("f", 1, { type: "session_meta", payload: {} })).toBeUndefined();
    const meta = (id: string, extra: Record<string, unknown>, rec: Record<string, unknown> = {}) => ({ type: "session_meta", ...rec, payload: { id, timestamp: "2026-01-01T00:00:00Z", ...extra } });
    const main = headOf("m", 1, meta("a", {}))!;
    const child = headOf("c", 1, meta("b", { source: { subagent: { thread_spawn: { parent_thread_id: "a", agent_role: "r" } } } }))!;
    const grand = headOf("g", 1, meta("d", { parent_thread_id: "b", session_id: "other" }))!;
    const stray = headOf("s", 1, meta("e", { session_id: "other2" }))!;
    expect(child).toMatchObject({ parent: "a", role: "r" });
    expect(sessionHeads(main, [stray, grand, child]).map((h) => h.path).sort()).toEqual(["c", "g", "m"]);
    const x = headOf("x", 1, meta("a", {}, { ordinal: 5 }))!;
    const y = headOf("y", 1, meta("a", { history_base: { end_ordinal_exclusive: 2 } }))!;
    expect(orderFiles([x, y]).map((h) => h.path)).toEqual(["y", "x"]);
    const p = headOf("p", 1, { type: "session_meta", timestamp: "2026-02-01T00:00:00Z", payload: { id: "a" } })!;
    const q = headOf("q", 1, { type: "session_meta", timestamp: "2026-01-01T00:00:00Z", payload: { id: "a" } })!;
    expect(orderFiles([p, q]).map((h) => h.path)).toEqual(["q", "p"]);
  });
  it("confirms a boundary only when the record at the start ordinal follows one below it", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-codex-b-"));
    const w = (name: string, lines: unknown[]): string => {
      const f = path.join(dir, name);
      fs.writeFileSync(f, lines.map((l) => (typeof l === "string" ? l : JSON.stringify(l))).join("\n") + "\n");
      return f;
    };
    try {
      const ords = (n: number) => Array.from({ length: n }, (_v, i) => ({ ordinal: i, type: "x", payload: {} }));
      expect(await confirmBoundary(w("a", ords(6)), 3)).toBe(3);
      expect(await confirmBoundary(w("b", ords(3)), 3)).toBeUndefined();
      expect(await confirmBoundary(w("c", [...ords(2), { type: "x" }, { type: "x" }]), 3)).toBeUndefined();
      expect(await confirmBoundary(w("d", [...ords(2), "{bad", "{}"]), 3)).toBeUndefined();
      expect(await confirmBoundary(w("e", ords(6)), 0)).toBeUndefined();
      expect(await confirmBoundary(w("f", ords(6)), 99999)).toBeUndefined();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
  it("opens a session whose main file lies outside the scanned codex_root", async () => {
    const main = base().reason("a").tur("a", "r1", u(1)).complete("a");
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-codex-e-"));
    const { opened, store } = await openCodex([{ thread: main }], { codex_root: empty });
    store.cleanup();
    fs.rmSync(empty, { recursive: true, force: true });
    expect("discovered" in opened && opened.discovered.threads.map((t) => t.nativeId)).toEqual([A]);
  });
});

describe("content helpers", () => {
  it("normalizes tool names, output text, failures and error lines", () => {
    expect(toolOf("go", "mcp__Srv__", codexTable)).toMatchObject({ name: "mcp__Srv__go", ns: "Srv", kind: "mcp" });
    expect(toolOf("mcp__S__go", undefined, codexTable)).toMatchObject({ ns: "S" });
    expect(toolOf("wait_agent", "collaboration", codexTable)).toMatchObject({ name: "wait_agent", ns: "collaboration", kind: "other" });
    expect(toolOf("zzz", "", codexTable)).toEqual({ raw: "zzz", name: "zzz", kind: "other" });
    // chars = the parts in code points, no separator counted; an astral character counts once (FR-TRNS-0075)
    expect(outText([{ text: "a" }, { text: "b" }, { image_url: "data:abc" }, 5])).toEqual({ text: "a\nb", chars: 2, opaque: 8 });
    expect(outText("x\u{1F600}y").chars).toBe(3);
    expect(outText(5)).toEqual({ text: "", chars: 0, opaque: 0 });
    expect(textFailed("Script failed\nOutput:\nx")).toBe(true);
    expect(textFailed("Process exited with code 0\nOutput:\nProcess exited with code 9")).toBe(false);
    expect(textFailed("Process exited with code 3")).toBe(true);
    // the first non-empty line, also when it is a caption (FR-TRNS-0079)
    expect(errorLine("Script failed\nOutput:\nScript error:\nboom\nx")).toBe("Script failed");
    expect(errorLine("\n  \nScript completed\nOutput:\nx")).toBe("Script completed");
    expect(errorLine("only one")).toBe("only one");
  });
});
