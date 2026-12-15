/** Copilot discovery on odd stores: both dialects' scans of subagents and threads. FR-TRNS-0017, 0042, 0050. */
import { afterEach, describe, expect, it } from "vitest";
import * as path from "node:path";
import { copilotCliDialect, baseName } from "../../../../src/commands/transcript/dialects/copilot-cli.js";
import { copilotVscodeDialect } from "../../../../src/commands/transcript/dialects/copilot-vscode.js";
import { WarningSink } from "../../../../src/commands/transcript/engine/warnings.js";
import { resolveParams } from "../../../../src/commands/transcript/params.js";
import { CliLog, cid, tmp, vsLog, vsMd, vsPaths, vsRequest, vsTool, writeVsJsonl, type Tmp } from "../../../fixtures/transcript/copilot.js";

let t: Tmp;
afterEach(() => t?.cleanup());
const params = (agent = "copilot", file = "/x") => resolveParams({ subcommand: "extract", agent, path: file }, "extract");

describe("copilot CLI scan", () => {
  it("skips invalid and non-record lines, names a subagent by its first record, and takes the role from subagent.started", async () => {
    t = tmp();
    const L = new CliLog(cid(70)).start().user("x");
    L.add("{not json").add("[1,2]").add("5");
    L.raw("tool.execution_start", { toolCallId: "task1", toolName: "task", arguments: {} });
    L.raw("subagent.started", { toolCallId: "task1", agentName: "explore" }, { agent: "task1" });
    L.raw("subagent.started", { toolCallId: "other" }, { agent: "other" });
    L.raw("assistant.message", { messageId: "m", content: "" }, { agent: "late" });
    const file = L.write(t.dir);
    const d = await copilotCliDialect.discover(file, params("copilot", file), new WarningSink());
    const by = new Map(d.threads.map((x) => [x.nativeId, x]));
    expect(by.get("task1")).toMatchObject({ role: "explore", parent: cid(70) });
    expect(by.get("other")?.role).toBeUndefined();
    expect(by.get("other")?.parent).toBeUndefined();
    expect(by.get("late")?.start).toBeDefined();
    expect(d.threads[0]?.nativeId).toBe(cid(70));
  });

  it("a task call made inside a subagent makes that subagent the parent; a first line that is no session.start has no session id of its own", async () => {
    t = tmp();
    const L = new CliLog(cid(71)).start().user("x");
    L.raw("tool.execution_start", { toolCallId: "t2", toolName: "task", arguments: {} }, { agent: "outer" });
    L.raw("subagent.started", { toolCallId: "t2", agentName: "inner" }, { agent: "t2" });
    L.add("not json");
    const file = L.write(t.dir);
    const d = await copilotCliDialect.discover(file, params("copilot", file), new WarningSink());
    expect(d.threads.find((x) => x.nativeId === "t2")?.parent).toBe("outer");
    expect(copilotCliDialect.sessionId({ type: "other" }, path.join("/a", "folder-id", "events.jsonl"))).toBe("folder-id");
    expect(copilotCliDialect.sessionId(undefined, path.join("/a", "folder-id", "events.jsonl"))).toBe("folder-id");
  });

  it("classify: partition files and a partition.created head are an unsupported store; only events.jsonl with session.start matches", () => {
    expect(copilotCliDialect.classify({ type: "session.start" }, "/s/partition-3.jsonl")).toBe("unsupported_store");
    expect(copilotCliDialect.classify({ type: "partition.created" }, "/s/x.jsonl")).toBe("unsupported_store");
    expect(copilotCliDialect.classify({ type: "session.start" }, "/s/other.jsonl")).toBe("unsupported_store");
    expect(copilotCliDialect.classify({ type: "session.start" }, "C:\\s\\events.jsonl")).toBe("match");
    expect(copilotCliDialect.classify(undefined, "/s/events.jsonl")).toBeNull();
    expect(copilotCliDialect.classify({ type: "user.message" }, "/s/events.jsonl")).toBeNull();
    expect(baseName("C:\\a\\b\\events.jsonl")).toBe("events.jsonl");
    expect(baseName("")).toBe("");
  });

  it("read yields a record that is no object untouched and flags a spawn result only for a known child", async () => {
    t = tmp();
    const L = new CliLog(cid(72)).start();
    L.raw("tool.execution_complete", { toolCallId: "kid", success: true, result: { content: "x" } });
    L.raw("tool.execution_complete", { toolCallId: "plain", success: true, result: { content: "x" } });
    L.add("7");
    const file = L.write(t.dir);
    const f = { index: 0, path: file, bytes: 1, thread: cid(72), kind: "main" as const, dialect: { children: ["kid"] } };
    const out: Array<{ child?: boolean; record: unknown }> = [];
    for await (const e of copilotCliDialect.read(f as never, new WarningSink())) out.push(e as never);
    expect(out.map((e) => e.child === true)).toEqual([false, true, false, false]);
    const noHint = { ...f, dialect: undefined };
    const out2: Array<{ child?: boolean }> = [];
    for await (const e of copilotCliDialect.read(noHint as never, new WarningSink())) out2.push(e as never);
    expect(out2.every((e) => e.child !== true)).toBe(true);
  });
});

describe("copilot VS Code scan", () => {
  it("a subagent part names its thread; the spawning part gives the role and the owner; parts without ids or times are tolerated", async () => {
    t = tmp();
    const spawn = vsTool("runSubagent", "call-1", { data: { kind: "subagent", agentName: "explore", prompt: "a b" } });
    const inner = { ...vsTool("copilot_readFile", "call-2"), subAgentInvocationId: "call-1" };
    const orphan = { ...vsTool("copilot_readFile", "call-9"), subAgentInvocationId: "gone" };
    const file = writeVsJsonl(vsPaths(t.dir), cid(73), vsLog(cid(73), [
      vsRequest({ id: "a", ts: 1000, parts: [vsMd("hello"), spawn, inner, orphan] }),
      { ...vsRequest({ id: "b", ts: 0, parts: [vsMd("no ids")] }), timestamp: undefined },
    ]));
    const d = await copilotVscodeDialect.discover(file, params("copilot", file), new WarningSink());
    const by = new Map(d.threads.map((x) => [x.nativeId, x]));
    expect(by.get("call-1")).toMatchObject({ role: "explore", parent: cid(73) });
    expect(by.get("call-1")?.start).toBe("2026-01-01T00:16:40.000Z");
    expect(by.get("gone")?.parent).toBeUndefined();
  });

  it("the main thread id is the session id, else the file stem; an empty log still discovers", async () => {
    t = tmp();
    const file = writeVsJsonl(vsPaths(t.dir), "no-session-id", [{ kind: 0, v: { requests: [] } }]);
    const d = await copilotVscodeDialect.discover(file, params("copilot", file), new WarningSink());
    expect(d.threads[0]?.nativeId).toBe("no-session-id");
    expect(copilotVscodeDialect.sessionId({ v: { sessionId: "s1" } }, "/x/a.jsonl")).toBe("s1");
    expect(copilotVscodeDialect.sessionId({ sessionId: "s2" }, "/x/a.json")).toBe("s2");
    expect(copilotVscodeDialect.sessionId(undefined, "C:\\x\\stem.jsonl")).toBe("stem");
  });

  it("requests that are no record, a response that is no list, and a log with no head give no parts and no error", async () => {
    t = tmp();
    const file = writeVsJsonl(vsPaths(t.dir), cid(75), [{ kind: 0, v: { sessionId: cid(75), requests: [5, { requestId: "x", response: "none" }] } }]);
    const d = await copilotVscodeDialect.discover(file, params("copilot", file), new WarningSink());
    const out: Array<{ pos: string }> = [];
    for await (const e of copilotVscodeDialect.read(d.files[0] as never, new WarningSink())) out.push(e as never);
    expect(out.map((e) => e.pos)).toEqual(["1"]);
    const empty = writeVsJsonl(vsPaths(t.dir, "00000000000040008000000000000a02"), cid(76), ["not json"]);
    const d2 = await copilotVscodeDialect.discover(empty, params("copilot", empty), new WarningSink());
    expect(d2.threads).toHaveLength(1);
    const none: unknown[] = [];
    for await (const e of copilotVscodeDialect.read(d2.files[0] as never, new WarningSink())) none.push(e);
    expect(none).toEqual([]);
  });

  it("read yields the request entry without its response and each part with its owner thread", async () => {
    t = tmp();
    const spawn = vsTool("runSubagent", "call-1", { data: { kind: "subagent", agentName: "explore" } });
    const inner = { ...vsTool("copilot_readFile", "call-2"), subAgentInvocationId: "call-1" };
    const file = writeVsJsonl(vsPaths(t.dir), cid(74), vsLog(cid(74), [vsRequest({ id: "a", ts: 1000, parts: [spawn, inner] })]));
    const d = await copilotVscodeDialect.discover(file, params("copilot", file), new WarningSink());
    const out: Array<{ pos: string; thread?: string; child?: boolean; record: Record<string, unknown> }> = [];
    for await (const e of copilotVscodeDialect.read(d.files[0] as never, new WarningSink())) out.push(e as never);
    expect(out.map((e) => e.pos)).toEqual(["0", "0.0", "0.1"]);
    expect(out[0]?.record["response"]).toBeUndefined();
    expect(out[1]).toMatchObject({ thread: cid(74), child: true });
    expect(out[2]?.thread).toBe("call-1");
    const bare: Array<{ child?: boolean }> = [];
    for await (const e of copilotVscodeDialect.read({ ...d.files[0], dialect: undefined } as never, new WarningSink())) bare.push(e as never);
    expect(bare.every((e) => e.child !== true)).toBe(true);
  });
});

