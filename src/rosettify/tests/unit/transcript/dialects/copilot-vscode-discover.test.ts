/** VS Code store: sniff, twin, replay, positions, inline subagent threads, workspace.json. FR-TRNS-0002, 0012, 0016, 0022, 0023, 0042, 0043, 0050. */
import { afterEach, describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { transcriptToolDef } from "../../../../src/commands/transcript/index.js";
import { copilotVscodeDialect, twinOfWith } from "../../../../src/commands/transcript/dialects/copilot-vscode.js";
import { replay } from "../../../../src/commands/transcript/dialects/copilot-vscode-replay.js";
import { copilotVscodeTable } from "../../../../src/commands/transcript/tables/copilot.js";
import { WarningSink } from "../../../../src/commands/transcript/engine/warnings.js";
import { TranscriptError } from "../../../../src/commands/transcript/errors.js";
import {
  cid, sessionObject, tmp, vsLog, vsMd, vsPaths, vsRequest, vsThinking, vsTool, writeVsJson, writeVsJsonl, type Tmp,
} from "../../../fixtures/transcript/copilot.js";
import { entriesOf, open, opened, run, threadOf } from "./copilot-helpers.js";

let t: Tmp;
afterEach(() => t?.cleanup());
const make = (): Tmp => (t = tmp());
const req = (id: string, ts: number, extra: Record<string, unknown> = {}) => vsRequest({ id, ts, ...extra });

describe("classify and twin (0002, 0012, 0016)", () => {
  it("0016: a .jsonl matches on line 1 kind 0; a .json on sessionId and version; a draft-only json does not", () => {
    expect(copilotVscodeDialect.classify({ kind: 0, v: {} }, "/x/a.jsonl")).toBe("match");
    expect(copilotVscodeDialect.classify({ kind: 1, v: {} }, "/x/a.jsonl")).toBeNull();
    expect(copilotVscodeDialect.classify({ sessionId: "s", version: 3 }, "/x/a.json")).toBe("match");
    expect(copilotVscodeDialect.classify({ inputText: "", mode: {} }, "/x/a.json")).toBeNull();
    expect(copilotVscodeDialect.classify({ sessionId: "s", version: 3 }, "/x/a.txt")).toBeNull();
    expect(copilotVscodeDialect.classify(undefined, "/x/missing.json")).toBeNull();
  });

  it("0016: a pretty-printed .json (no single-line head) is still recognised, and never throws", async () => {
    const T = make();
    const p = vsPaths(T.dir);
    const file = writeVsJson(p, cid(1), sessionObject(cid(1), [req("a", 0)]), true);
    expect(copilotVscodeDialect.classify(undefined, file)).toBe("match");
    const o = await opened(file);
    expect(o.resolved.dialect.id).toBe("copilot-vscode");
    expect(o.resolved.sessionId).toBe(cid(1));
    expect(o.session.files[0]?.thread).toBe(cid(1));
  });

  it("0012: the twin of a .json is the .jsonl beside it, with either separator style", () => {
    expect(twinOfWith(path, "/w/h/chatSessions/a.json")).toBe("/w/h/chatSessions/a.jsonl");
    expect(twinOfWith(path.win32, "C:\\w\\h\\chatSessions\\a.json")).toBe("C:\\w\\h\\chatSessions\\a.jsonl");
    expect(twinOfWith(path, "/w/a.jsonl")).toBeNull();
    expect(copilotVscodeDialect.twinOf?.("C:\\w\\h\\chatSessions\\a.json")).toBe("C:\\w\\h\\chatSessions\\a.jsonl");
    expect(copilotVscodeDialect.twinOf?.("/w/h/a.jsonl")).toBeNull();
  });

  it("0012.AC2: a .json with a .jsonl twin reads the .jsonl and warns once with the .json path", async () => {
    const T = make();
    const p = vsPaths(T.dir);
    const state = sessionObject(cid(2), [req("a", 0)]);
    const json = writeVsJson(p, cid(2), state);
    const jsonl = writeVsJsonl(p, cid(2), vsLog(cid(2), [req("a", 0)]));
    const o = await opened(json);
    expect(o.resolved.path).toBe(jsonl);
    expect(o.warnings.filter((w) => w.code === "twin_session_file")).toHaveLength(1);
    expect(o.warnings[0]?.message).toContain(json);
  });

  it("0002.AC3: a .json with no twin is the session transcript", async () => {
    const T = make();
    const p = vsPaths(T.dir);
    const json = writeVsJson(p, cid(3), sessionObject(cid(3), [req("a", 0, { parts: [vsMd("hi")] })]));
    const o = await opened(json);
    expect(o.resolved.path).toBe(json);
    expect(o.warnings).toEqual([]);
    const es = await entriesOf(o);
    expect(es.map((e) => e.pos)).toEqual(["0", "0.0"]);
  });

  it("0016: the CLI transcripts-style file is not a VS Code session (agent_mismatch/unsupported, not a crash)", async () => {
    const T = make();
    const f = path.join(T.dir, "x.jsonl");
    fs.writeFileSync(f, JSON.stringify({ kind: 5 }) + "\n");
    const r = await open(f);
    expect(r).toBeInstanceOf(TranscriptError);
    expect((r as TranscriptError).code).toBe("agent_mismatch");
  });
});

describe("replay (0043)", () => {
  const w = () => new WarningSink();

  it("kind 0 snapshot, kind 1 set at a path, kind 2 push", async () => {
    const T = make();
    const p = vsPaths(T.dir);
    const file = writeVsJsonl(p, cid(4), [
      ...vsLog(cid(4)),
      { kind: 1, k: ["customTitle"], v: "named" },
      { kind: 2, k: ["requests"], v: [req("a", 0), req("b", 5)] },
      { kind: 1, k: ["requests", 1, "isCanceled"], v: true },
      { kind: 2, k: ["requests", 1, "response"], v: [vsMd("x"), vsMd("y")] },
      { kind: 2, k: ["requests"], v: [req("c", 9)] },
    ]);
    const r = await replay(file, w());
    expect(r.state?.["customTitle"]).toBe("named");
    const reqs = r.state?.["requests"] as Array<Record<string, unknown>>;
    expect(reqs).toHaveLength(3);
    expect(reqs[1]?.["isCanceled"]).toBe(true);
    expect((reqs[1]?.["response"] as unknown[]).length).toBe(2);
    expect(r.origins.map((o) => o.line)).toEqual([3, 3, 6]);
    expect(r.lines).toBe(6);
  });

  it("0043.AC2: a kind 2 line with `i` cuts the array and adds one stale_refs warning, however many such lines", async () => {
    const T = make();
    const p = vsPaths(T.dir);
    const file = writeVsJsonl(p, cid(5), [
      ...vsLog(cid(5), [req("a", 0, { parts: [vsMd("1"), vsMd("2"), vsMd("3")] })]),
      { kind: 2, k: ["requests", 0, "response"], i: 1, v: [vsMd("2b")] },
      { kind: 2, k: ["requests", 0, "response"], i: 1, v: [vsMd("2c")] },
    ]);
    const sink = w();
    const r = await replay(file, sink);
    expect(((r.state?.["requests"] as Array<{ response: Array<{ value: string }> }>)[0] as { response: Array<{ value: string }> }).response.map((x) => x.value)).toEqual(["1", "2c"]);
    expect(sink.list().filter((x) => x.code === "stale_refs")).toHaveLength(1);
  });

  it("a truncating push on `requests` drops the cut requests and their origins", async () => {
    const T = make();
    const p = vsPaths(T.dir);
    const file = writeVsJsonl(p, cid(6), [...vsLog(cid(6), [req("a", 0), req("b", 1), req("c", 2)]), { kind: 2, k: ["requests"], i: 1, v: [req("d", 3)] }]);
    const r = await replay(file, w());
    const ids = (r.state?.["requests"] as Array<{ requestId: string }>).map((x) => x.requestId);
    expect(ids).toEqual(["request_a", "request_d"]);
    expect(r.origins.map((o) => o.line)).toEqual([1, 2]);
  });

  it("a bad line is skipped with one malformed_line; a mutation that does not fit is one anomaly; the rest is replayed", async () => {
    const T = make();
    const p = vsPaths(T.dir);
    const file = writeVsJsonl(p, cid(7), [
      ...vsLog(cid(7), [req("a", 0)]), "{broken", { kind: 1, k: ["nothing", "here", "x"], v: 1 }, { kind: 9, v: 1 }, { kind: 2, k: ["requests"], v: [req("b", 1)] },
    ]);
    const sink = w();
    const r = await replay(file, sink);
    expect((r.state?.["requests"] as unknown[]).length).toBe(2);
    expect(sink.list().filter((x) => x.code === "malformed_line")).toHaveLength(1);
    const an = sink.list().find((x) => x.code === "anomaly");
    expect(an).toMatchObject({ count: 2, first_ref: "3" });
  });

  it("the read honours a byte window: lines past `end` are not replayed, and the file's line count is set only for a whole read", async () => {
    const T = make();
    const p = vsPaths(T.dir);
    const first = JSON.stringify(vsLog(cid(8), [req("a", 0)])[0]) + "\n";
    const file = writeVsJsonl(p, cid(8), [...vsLog(cid(8), [req("a", 0)]), { kind: 2, k: ["requests"], v: [req("b", 1)] }]);
    const o = await opened(file);
    const f = o.session.files[0]!;
    const whole = [];
    for await (const e of copilotVscodeDialect.read(f, w())) whole.push(e.pos);
    expect(f.lines).toBe(2);
    expect(whole).toEqual(["0", "1"]);
    const cut = { ...f, window: { end: Buffer.byteLength(first) } };
    const part = [];
    for await (const e of copilotVscodeDialect.read(cut, w())) part.push(e.pos);
    expect(part).toEqual(["0"]);
  });
});

describe("positions and entries (0042)", () => {
  it("0042.AC3: the third request's tool part at index 5 is position 2.5; requests are `<i>`; phys follows pos order", async () => {
    const T = make();
    const p = vsPaths(T.dir);
    const parts = [vsMd("a"), vsThinking("t"), vsMd("b"), vsMd("c"), vsMd("d"), vsTool("run_in_terminal", "tc1", { data: { kind: "terminal", commandLine: { original: "ls" } } })];
    const file = writeVsJsonl(p, cid(9), vsLog(cid(9), [req("a", 0), req("b", 1), req("c", 2, { parts })]));
    const es = await entriesOf(await opened(file));
    const tool = es.find((e) => e.pos === "2.5");
    expect((tool?.record as { toolId: string }).toolId).toBe("run_in_terminal");
    expect(es.map((e) => e.pos).slice(0, 3)).toEqual(["0", "1", "2"]);
    expect(tool?.phys).toEqual([0, 2, 5]);
    expect(es.find((e) => e.pos === "2")?.phys).toEqual([0, 2, -1]);
    expect(es.find((e) => e.pos === "2")?.line).toBe(1);
    // the request-level record leaves its response to the part entries
    expect((es.find((e) => e.pos === "2")?.record as Record<string, unknown>)["response"]).toBeUndefined();
  });

  it("recordAt returns the request or part record of a position, undefined when it is gone", async () => {
    const T = make();
    const p = vsPaths(T.dir);
    const file = writeVsJsonl(p, cid(10), vsLog(cid(10), [req("a", 0, { parts: [vsMd("hello")] })]));
    const o = await opened(file);
    const f = o.session.files[0]!;
    const memo = new Map<string, unknown>();
    expect(await copilotVscodeDialect.recordAt?.(f, "0.0", memo)).toMatchObject({ value: "hello" });
    expect(await copilotVscodeDialect.recordAt?.(f, "0", memo)).toMatchObject({ requestId: "request_a" });
    expect(await copilotVscodeDialect.recordAt?.(f, "3.1", memo)).toBeUndefined();
  });

  it("recordAt replays the log once per memo: later positions come from the memo, not from the file (F4)", async () => {
    const T = make();
    const file = writeVsJsonl(vsPaths(T.dir), cid(11), vsLog(cid(11), [req("a", 0, { parts: [vsMd("one"), vsMd("two")] })]));
    const f = (await opened(file)).session.files[0]!;
    const memo = new Map<string, unknown>();
    expect(await copilotVscodeDialect.recordAt?.(f, "0.0", memo)).toMatchObject({ value: "one" });
    expect(memo.size).toBe(1);
    writeVsJsonl(vsPaths(T.dir), cid(11), vsLog(cid(11), [])); // the log is gone: a second replay would find nothing
    expect(await copilotVscodeDialect.recordAt?.(f, "0.1", memo)).toMatchObject({ value: "two" });
    expect(memo.size).toBe(1);
    expect(await copilotVscodeDialect.recordAt?.(f, "0.1", new Map())).toBeUndefined();
  });

  it("dig returns the replayed part, not the mutation-log line, for a VS Code position (0042, 0091)", async () => {
    const T = make();
    const p = vsPaths(T.dir);
    const file = writeVsJsonl(p, cid(12), vsLog(cid(12), [req("a", 0, { parts: [vsMd("hello part")] })]));
    const r = (await transcriptToolDef.run({ subcommand: "dig", agent: "copilot", path: file, area: "main:0.0", level: "full" } as never)) as unknown as
      { ok: boolean; result?: { entries: Array<{ ref: string; record: Record<string, unknown> }> } };
    expect(r.ok).toBe(true);
    expect(r.result?.entries.map((e) => e.ref)).toEqual(["main:0.0"]);
    expect(r.result?.entries[0]?.record["value"]).toBe("hello part");
    expect(r.result?.entries[0]?.record["kind"]).toBeUndefined();
  });

  it("FR-TRNS-0073: failures are recorded for MCP tool parts only: the MCP row has failed, other tools have no failed count, one partial warning", async () => {
    const T = make();
    const p = vsPaths(T.dir);
    const file = writeVsJsonl(p, cid(13), vsLog(cid(13), [req("a", 0, {
      parts: [vsTool("copilot_readFile", "c1"), vsTool("mcp_rosetta_query_instructions", "c2", { details: { isError: true, input: "x", output: [] } })],
    })]));
    const r = (await transcriptToolDef.run({ subcommand: "extract", agent: "copilot", path: file } as never)) as unknown as
      { ok: boolean; result: { aggregates: { session: { tools: Array<{ tool: string; failed?: number }>; mcp: Array<{ failed?: number }> } }; warnings: Array<{ message: string }> } };
    expect(r.ok).toBe(true);
    const tools = r.result.aggregates.session.tools;
    expect(tools.find((t) => t.tool === "copilot_readFile")?.failed).toBeUndefined();
    expect(tools.find((t) => t.tool.startsWith("mcp__"))?.failed).toBe(1);
    expect(r.result.aggregates.session.mcp[0]?.failed).toBe(1);
    expect(r.result.warnings.filter((w) => w.message.startsWith("per_call_failures(partial) is not recorded: the format records call failures only for mcp"))).toHaveLength(1);
  });

  it(".json snapshot and its replayed .jsonl give the same entries", async () => {
    const T = make();
    const p = vsPaths(T.dir);
    const reqs = [req("a", 0, { parts: [vsMd("x"), vsTool("copilot_readFile", "t1")] }), req("b", 4)];
    const json = writeVsJson(p, cid(11), sessionObject(cid(11), reqs));
    const T2 = tmp();
    try {
      const jsonl = writeVsJsonl(vsPaths(T2.dir), cid(11), vsLog(cid(11), reqs));
      const a = (await entriesOf(await opened(json))).map((e) => [e.pos, JSON.stringify(e.record)]);
      const b = (await entriesOf(await opened(jsonl))).map((e) => [e.pos, JSON.stringify(e.record)]);
      expect(a).toEqual(b);
    } finally { T2.cleanup(); }
  });
});

describe("inline subagent threads (0050.AC3)", () => {
  const session = (T: Tmp) => {
    const parts = [
      vsTool("runSubagent", "sub1", { data: { kind: "subagent", agentName: "explore", prompt: "find things now" } }),
      vsTool("copilot_readFile", "in1", { sub: "sub1" }),
      vsMd("child text"),
      vsTool("runSubagent", "sub2", { sub: "sub1", data: { kind: "subagent", agentName: "deeper", prompt: "p" } }),
      vsTool("copilot_listDirectory", "in2", { sub: "sub2" }),
      vsMd("main text"),
    ];
    // a markdown part has no subAgentInvocationId in the format; child text belongs to the main thread
    return writeVsJsonl(vsPaths(T.dir), cid(12), vsLog(cid(12), [req("a", 0, { parts })]));
  };

  it("a part with subAgentInvocationId belongs to the thread that id names; parents follow the spawning part", async () => {
    const T = make();
    const o = await opened(session(T));
    expect(o.session.threads.map((x) => [x.nativeId, x.parent, x.role])).toEqual([
      [cid(12), undefined, undefined], ["sub1", cid(12), "explore"], ["sub2", "sub1", "deeper"],
    ]);
    const es = await entriesOf(o);
    expect(es.filter((e) => e.thread === "sub1").map((e) => e.pos)).toEqual(["0.1", "0.3"]);
    expect(es.filter((e) => e.thread === "sub2").map((e) => e.pos)).toEqual(["0.4"]);
  });

  it("the engine gives each thread its own calls, links the spawn to the part, and unlinks a thread whose spawning part is missing", async () => {
    const T = make();
    const r = await run(session(T));
    expect(threadOf(r, "sub1")).toMatchObject({ parent: cid(12), toolCalls: 2, unlinked: false });
    expect(threadOf(r, "sub1").spawnRef).toEqual({ thread: cid(12), pos: "0.0" });
    expect(threadOf(r, "sub2").spawnRef).toEqual({ thread: "sub1", pos: "0.3" });
    expect(threadOf(r, cid(12)).toolCalls).toBe(1);
    const T2 = tmp();
    try {
      const lone = writeVsJsonl(vsPaths(T2.dir), cid(13), vsLog(cid(13), [req("a", 0, { parts: [vsTool("copilot_readFile", "x", { sub: "ghost" })] })]));
      const r2 = await run(lone);
      expect(threadOf(r2, "ghost")).toMatchObject({ parent: cid(13), unlinked: true });
      expect(r2.warnings.filter((x) => x.code === "unlinked_thread")).toHaveLength(1);
    } finally { T2.cleanup(); }
  });
});

describe("workspace.json sidecar (0022, 0023.AC3)", () => {
  it("0022: off by default; with the switch the workspace folder is read as written", async () => {
    const T = make();
    const p = vsPaths(T.dir);
    const file = writeVsJsonl(p, cid(14), vsLog(cid(14), [req("a", 0)]), "file:///work/proj");
    expect((await opened(file)).session.workspace).toBeUndefined();
    expect((await opened(file, { include_workspace_meta: true })).session.workspace).toEqual({ workspace_folder: "file:///work/proj" });
  });

  it("0022: a missing or invalid workspace.json is one sidecar_unreadable warning and the session is still read", async () => {
    const T = make();
    const p = vsPaths(T.dir);
    const file = writeVsJsonl(p, cid(15), vsLog(cid(15), [req("a", 0)]));
    const miss = await run(file, { include_workspace_meta: true });
    expect(miss.warnings.filter((w) => w.code === "sidecar_unreadable")).toHaveLength(1);
    fs.writeFileSync(path.join(path.dirname(p.chatDir), "workspace.json"), "{nope");
    const bad = await run(file, { include_workspace_meta: true });
    expect(bad.warnings.filter((w) => w.code === "sidecar_unreadable")).toHaveLength(1);
    expect(bad.state.threads).toHaveLength(1);
  });

  it("0023.AC3: without the switch the workspace folder is a switch-backed metric (not recorded)", () => {
    expect(copilotVscodeTable.capabilities.workspace_folder).toEqual({ switch: "include_workspace_meta" });
  });
});
