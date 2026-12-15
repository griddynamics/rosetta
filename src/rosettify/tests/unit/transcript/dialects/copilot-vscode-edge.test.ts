/** VS Code facts on partial and odd requests and parts. FR-TRNS-0036, 0042, 0050, 0052, 0066, 0068, 0069, 0073, 0075, 0079, 0082-0084. */
import { afterAll, describe, expect, it, afterEach } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { replay } from "../../../../src/commands/transcript/dialects/copilot-vscode-replay.js";
import { WarningSink } from "../../../../src/commands/transcript/engine/warnings.js";
import { reqInfo, vsFacts, type VsEntry } from "../../../../src/commands/transcript/dialects/copilot-vscode-facts.js";
import type { EntryFacts, ThreadState } from "../../../../src/commands/transcript/dialects/types.js";

const tmp = (): string => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-review-"));
  cleanups.push(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
};
const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length > 0) cleanups.pop()!(); });

type R = Record<string, unknown>;
const st = (): ThreadState => ({ nativeId: "t", flags: {}, priv: undefined });
const base = { file: 0, line: 1, offset: 0, pos: "0", phys: [0, 1, 0] as [number, number, number] };

const request = (req: R, state: ThreadState = st()): EntryFacts[] => vsFacts({ ...base, record: req, req: reqInfo(0, req) } as VsEntry, state);
const part = (req: R, j: number, p: R, over: Partial<VsEntry> = {}): EntryFacts[] =>
  vsFacts({ ...base, pos: `0.${j}`, part: j, record: p, req: reqInfo(0, { ...req, response: [...Array(j).fill({}), p] }), ...over } as VsEntry, st());
const tool = (p: R, req: R = {}, over: Partial<VsEntry> = {}): EntryFacts[] => part(req, 0, { kind: "toolInvocationSerialized", ...p }, over);

describe("reqInfo joins tool parts to the calls of the rounds", () => {
  const round = (calls: R[]) => ({ result: { metadata: { toolCallRounds: [{ toolCalls: calls }] } } });
  it("by call id, with or without the __vscode suffix; a request without rounds has none", () => {
    const req = { ...round([{ id: "c1__vscode-3", name: "run_in_terminal", arguments: '{"command":"ls"}' }]), response: [{ kind: "toolInvocationSerialized", toolCallId: "c1", toolId: "x" }] };
    const info = reqInfo(2, req);
    expect(info.rounds.get(0)).toEqual({ round: 0, args: { command: "ls" } });
    expect(info.id).toBe("request2");
    expect(info.calls).toBe(1);
    expect(reqInfo(0, { requestId: "r" }).calls).toBe(0);
  });
  it("by position among main-thread parts when counts match and the tools are the same name; not when they differ", () => {
    const calls = [{ name: "read_file", arguments: { filePath: "/a" } }];
    const same = reqInfo(0, { ...round(calls), response: [{ kind: "toolInvocationSerialized", toolId: "copilot_readFile" }] });
    expect(same.rounds.get(0)?.args).toEqual({ filePath: "/a" });
    const other = reqInfo(0, { ...round(calls), response: [{ kind: "toolInvocationSerialized", toolId: "copilot_writeFile" }] });
    expect(other.rounds.size).toBe(0);
    const fewer = reqInfo(0, { ...round(calls), response: [] });
    expect(fewer.rounds.size).toBe(0);
    const sub = reqInfo(0, { ...round(calls), response: [{ kind: "toolInvocationSerialized", toolId: "copilot_readFile", subAgentInvocationId: "s" }] });
    expect(sub.rounds.size).toBe(0);
  });
  it("per tool name in order when that tool has as many parts as calls, the other tools' counts aside; renamed tools join (0108)", () => {
    const calls = [{ name: "grep_search", arguments: { query: "a" } }, { name: "read_file", arguments: { filePath: "/x" } }, { name: "read_file", arguments: { filePath: "/y" } }, { name: "run_in_terminal", arguments: {} }];
    const info = reqInfo(0, { ...round(calls), response: [
      { kind: "toolInvocationSerialized", toolId: "copilot_readFile" }, { kind: "toolInvocationSerialized", toolId: "copilot_findTextInFiles" },
      { kind: "toolInvocationSerialized", toolId: "copilot_readFile" },
    ] });
    expect([0, 1, 2].map((j) => info.rounds.get(j)?.args)).toEqual([{ filePath: "/x" }, { query: "a" }, { filePath: "/y" }]);
  });
  it("an unjoined part with no raw input has no input key, so it is never an identical call (0108)", () => {
    const f = tool({ toolId: "copilot_readFile", toolCallId: "z" }).find((x) => x.call);
    expect(f?.call?.inputKey).toBeUndefined();
    expect(tool({ toolId: "copilot_readFile", toolCallId: "z", toolSpecificData: { rawInput: { p: 1 } } }).find((x) => x.call)?.call?.inputKey).toBeDefined();
  });
  it("ignores malformed rounds, calls and parts", () => {
    const info = reqInfo(0, { result: { metadata: { toolCallRounds: [5, { toolCalls: [7, { name: 3 }] }] } }, response: [5, { kind: "markdown" }] });
    expect(info.calls).toBe(2);
    expect(info.rounds.size).toBe(0);
  });
});

describe("request entries", () => {
  it("an empty request is a prompt and a turn end with no model call, time or session", () => {
    const f = request({});
    expect(f.map((x) => x.role)).toEqual(["prompt", "metadata"]);
    expect(f[0]?.turn).toEqual({ start: { prompt: "", key: "request0" } });
    expect(f[1]?.turn).toEqual({ end: { key: "request0" } });
    expect(f.every((x) => x.time === undefined)).toBe(true);
  });
  it("model: modelId, or the resolved model for auto or none; reported once per thread, with the extension version", () => {
    const state = st();
    const a = request({ modelId: "m", agent: { extensionVersion: "1" } }, state);
    expect(a[0]?.session).toEqual({ model: "m", version: "1" });
    expect(request({ modelId: "m", agent: { extensionVersion: "1" } }, state)[0]?.session).toBeUndefined();
    expect(request({ modelId: "auto", result: { metadata: { resolvedModel: "r" } } })[0]?.session).toEqual({ model: "r" });
    expect(request({ result: { metadata: { resolvedModel: "r" } } })[0]?.session).toEqual({ model: "r" });
    expect(request({ modelId: "auto" })[0]?.session).toEqual({ model: "auto" });
  });
  it("tokens come from metadata, usage or the request itself, on the first model call only; calls are the rounds", () => {
    const a = request({ modelId: "m", result: { metadata: { promptTokens: 10, outputTokens: 4, toolCallRounds: [{}, {}] } } });
    const calls = a.filter((x) => x.role === "model_call");
    expect(calls).toHaveLength(2);
    expect(calls[0]?.tokens).toEqual({ key: "request0:0", model: "m", input: 10, context: 10, output: 4 });
    expect(calls[1]?.tokens).toBeUndefined();
    const b = request({ result: { usage: { promptTokens: 7, completionTokens: 2 } } }).find((x) => x.tokens);
    expect(b?.tokens).toEqual({ key: "request0:0", input: 7, context: 7, output: 2 });
    const c = request({ promptTokens: 3, completionTokens: 1 }).find((x) => x.tokens);
    expect(c?.tokens).toMatchObject({ input: 3, output: 1 });
    const d = request({ result: { metadata: { outputTokens: 5 } } }).find((x) => x.tokens);
    expect(d?.tokens).toEqual({ key: "request0:0", output: 5 });
  });
  it("timings: either one gives a durations fact with only that key", () => {
    expect(request({ result: { timings: { totalElapsed: 9 } } }).find((x) => x.durations)?.durations).toEqual({ request_total_ms: 9 });
    expect(request({ result: { timings: { firstProgress: 2 } } }).find((x) => x.durations)?.durations).toEqual({ ttft_ms: 2 });
  });
  it("cancel, error details and times: canceled interrupts; an error fails the turn with the first message line", () => {
    const c = request({ isCanceled: true });
    expect(c[0]?.intervention).toEqual({ kind: "interrupt", method: "format" });
    expect(c.at(-1)?.turn).toEqual({ end: { key: "request0", status: "canceled" } });
    const e = request({ result: { errorDetails: { message: "boom\nx" } } });
    expect(e.at(-1)?.turn).toEqual({ end: { key: "request0", status: "failed" } });
    const e2 = request({ errorDetails: { code: 1 } });
    expect(e2.at(-1)?.turn).toEqual({ end: { key: "request0", status: "failed" } });
  });
  it("time: response at completedAt, else start + elapsed, else the start; a completion before the start is ignored", () => {
    const at = (f: EntryFacts[]): string[] => f.map((x) => x.time?.iso ?? "");
    const a = request({ timestamp: 1000, modelState: { completedAt: 3000 }, result: { timings: { totalElapsed: 500 } } });
    expect(at(a)[0]).toBe("1970-01-01T00:00:01.000Z");
    expect(at(a).at(-1)).toBe("1970-01-01T00:00:03.000Z");
    expect(at(request({ timestamp: 1000, result: { timings: { totalElapsed: 500 } } })).at(-1)).toBe("1970-01-01T00:00:01.500Z");
    expect(at(request({ timestamp: 1000 })).at(-1)).toBe("1970-01-01T00:00:01.000Z");
    expect(at(request({ timestamp: 1000, modelState: { completedAt: 10 } })).at(-1)).toBe("1970-01-01T00:00:01.000Z");
  });
  it("rules: prompt files by path, value path or id; prompt text with its name; others ignored", () => {
    const f = request({ variableData: { variables: [
      5, { kind: "promptFile", value: { path: "/r/a.md" } }, { kind: "promptFile", id: "file:///r/b.md" }, { kind: "promptFile" },
      { kind: "promptText", value: "abcd", name: "n" }, { kind: "promptText", value: "xy" }, { kind: "promptText" }, { kind: "other" },
    ] } });
    const rules = f.filter((x) => x.instruction);
    expect(rules.map((x) => x.instruction?.name)).toEqual(["/r/a.md", "/r/b.md", "n", "custom instructions"]);
    expect(rules.map((x) => x.instruction?.chars)).toEqual([0, 0, 4, 2]);
    expect(request({ variableData: { variables: "no" } }).filter((x) => x.instruction)).toEqual([]);
  });
});

describe("response parts", () => {
  it("markdown: text shape for non-blank text; thinking is a model call; unknown kinds are metadata", () => {
    expect(part({}, 0, { kind: "markdown", value: "hello there" })[0]?.assistantText).toBeDefined();
    expect(part({}, 0, { value: "  " })[0]?.assistantText).toBeUndefined();
    expect(part({}, 0, { kind: "markdown" })[0]?.role).toBe("model_call");
    expect(part({}, 0, { kind: "thinking" })[0]?.role).toBe("model_call");
    expect(part({}, 0, { kind: "inlineReference" })[0]).toMatchObject({ role: "metadata", type: "inlineReference" });
  });
  it("hook parts: the event, and a system message as hook context", () => {
    const h = part({}, 0, { kind: "hook", hookType: "Stop", systemMessage: "abc" });
    expect(h[0]?.hook).toEqual({ event: "Stop" });
    expect(h[1]?.instruction).toEqual({ kind: "hook_context", chars: 3 });
    const bare = part({}, 0, { kind: "hook" });
    expect(bare[0]?.hook).toEqual({ event: "unknown" });
    expect(bare).toHaveLength(1);
    expect(part({}, 0, { kind: "hook", systemMessage: "" })).toHaveLength(1);
  });
  it("an entry without request info is unknown metadata", () => {
    expect(vsFacts({ ...base, record: {} } as VsEntry, st())[0]).toMatchObject({ type: "unknown", role: "metadata" });
    expect(vsFacts({ ...base, record: 3, req: reqInfo(0, {}) } as VsEntry, st())[0]).toMatchObject({ type: "unknown" });
  });
});

describe("tool parts", () => {
  it("a bare part is an unknown call, unconfirmed and so a rejected call; confirmed is not", () => {
    const f = tool({});
    expect(f[0]?.call?.tool.raw).toBe("unknown");
    expect(f[0]?.intervention).toEqual({ kind: "rejected_call", method: "heuristic" });
    expect(f).toHaveLength(1);
    expect(tool({ isConfirmed: true })[0]?.intervention).toBeUndefined();
    expect(tool({ isConfirmed: false })[0]?.intervention).toBeDefined();
  });
  it("shell calls take the command from the round arguments, else the command line the part shows", () => {
    const req = { result: { metadata: { toolCallRounds: [{ toolCalls: [{ id: "c", name: "run_in_terminal", arguments: { command: "git status" } }] }] } } };
    const a = tool({ toolId: "run_in_terminal", toolCallId: "c", isConfirmed: true }, req);
    expect(a[0]?.call).toMatchObject({ id: "c", mc: "request0:0", shellVerb: "git" });
    const b = tool({ toolId: "run_in_terminal", isConfirmed: true, toolSpecificData: { kind: "terminal", commandLine: { original: "cat x.txt" } } });
    expect(b[0]?.call?.shellVerb).toBe("cat");
    const c = tool({ toolId: "run_in_terminal", isConfirmed: true, toolSpecificData: { rawInput: { x: 1 } } });
    expect(c[0]?.call?.inputKey).toBeDefined();
  });
  it("a subagent part spawns with the agent name and prompt; a todo list is a plan snapshot", () => {
    const s = tool({ toolId: "unmapped_sub", isConfirmed: true, toolSpecificData: { kind: "subagent", agentName: "explore", prompt: "a b" } });
    expect(s[0]?.call?.tool.name).toBeDefined();
    expect(s[0]?.call?.spawn).toMatchObject({ type: "explore", promptWords: 2 });
    const p = tool({ isConfirmed: true, toolSpecificData: { kind: "todoList", todoList: [{ id: 1, title: "t", status: "done" }] } });
    expect(p[0]?.plan).toEqual({ mode: "snapshot", items: [{ id: "1", text: "t", status: "done" }] });
    const req = { result: { metadata: { toolCallRounds: [{ toolCalls: [{ id: "c", name: "manage_todo_list", arguments: { todoList: [{ title: "x" }] } }] }] } } };
    const q = tool({ toolId: "manage_todo_list", toolCallId: "c", isConfirmed: true }, req);
    expect(q[0]?.plan).toMatchObject({ mode: "snapshot", items: [{ text: "x" }] });
  });
  it("a completed part yields a result: output text, terminal text, subagent result; failure takes the first line", () => {
    const ok = tool({ isConfirmed: true, isComplete: true, toolCallId: "c", resultDetails: { output: [{ value: "ab" }, { text: "cd" }, "ef", 5, {}] } });
    expect(ok[1]?.result).toMatchObject({ callId: "c", outputChars: 2 + 1 + 2 + 1 + 2 + 1, isError: false });
    const term = tool({ isConfirmed: true, isComplete: true, toolSpecificData: { terminalCommandOutput: { text: "xyz" } } });
    expect(term[1]?.result?.outputChars).toBe(3);
    const sub = tool({ isConfirmed: true, isComplete: true, toolSpecificData: { kind: "subagent", result: "done!" } });
    expect(sub[1]?.result?.outputChars).toBe(5);
    const bad = tool({ isConfirmed: true, isComplete: true, resultDetails: { isError: true, output: [{ value: "err line\nmore" }] } });
    expect(bad[1]?.result).toMatchObject({ failed: { method: "format" }, errorText: "err line", isError: true });
    const none = tool({ isConfirmed: true, isComplete: true });
    expect(none[1]?.result?.outputChars).toBeUndefined();
    const failedNoText = tool({ isConfirmed: true, isComplete: true, resultDetails: { isError: true } });
    expect(failedNoText[1]?.result?.errorText).toBeUndefined();
  });
  it("a part that spawned a thread links its result to the call id", () => {
    const f = tool({ isConfirmed: true, isComplete: true, toolCallId: "c" }, {}, { child: true });
    expect(f[1]?.result?.spawnLink).toBe("c");
    expect(tool({ isConfirmed: true, isComplete: true }, {}, { child: true })[1]?.result?.spawnLink).toBeUndefined();
  });
  it("the part's tool-specific kind is a discriminator", () => {
    expect(tool({ toolSpecificData: { kind: "terminal" } })[0]?.discriminators).toEqual([["kind", "toolInvocationSerialized"], ["toolSpecificData.kind", "terminal"]]);
  });
});

describe("replay of odd mutation logs and snapshots", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-replay-"));
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
  let k = 0;
  const log = (lines: Array<unknown>, ext = "jsonl"): string => {
    const f = path.join(dir, `l${k++}.${ext}`);
    fs.writeFileSync(f, lines.map((l) => (typeof l === "string" ? l : JSON.stringify(l))).join("\n") + "\n");
    return f;
  };
  const run = async (f: string) => {
    const w = new WarningSink();
    const r = await replay(f, w);
    return { r, codes: w.list().map((x) => x.code) };
  };

  it("applies set and push, and a push with an index cuts the array and warns stale_refs", async () => {
    const { r, codes } = await run(log([
      { kind: 0, v: { requests: [{ id: 1 }, { id: 2 }], x: {} } },
      { kind: 1, k: ["requests", 2], v: { id: 3 } },
      { kind: 1, k: ["x", "a"], v: 5 },
      { kind: 2, k: ["requests"], v: [{ id: 4 }], i: 1 },
    ]));
    expect((r.state?.["requests"] as Array<{ id: number }>).map((x) => x.id)).toEqual([1, 4]);
    expect(r.origins).toHaveLength(2);
    expect(codes).toContain("stale_refs");
  });
  it("a head that is no record, mutations before a head, bad paths, wrong containers and wrong kinds are anomalies; blank and invalid lines are skipped", async () => {
    const { r, codes } = await run(log([
      "", "not json", "[1]",
      { kind: 1, k: ["a"], v: 1 },
      { kind: 0, v: 5 },
      { kind: 0, v: { requests: "none", s: "str", list: [] } },
      { kind: 1, k: [], v: 1 },
      { kind: 1, k: [{}], v: 1 },
      { kind: 1, k: ["s", "x"], v: 1 },
      { kind: 1, k: ["s", 0], v: 1 },
      { kind: 2, k: ["list"], v: "no" },
      { kind: 2, k: ["nolist"], v: [1] },
      { kind: 2, k: ["list"], v: [1, 2] },
      { kind: 3, k: ["list"], v: [] },
    ]));
    expect(codes).toContain("malformed_line");
    expect(codes).toContain("anomaly");
    expect(r.state?.["list"]).toEqual([1, 2]);
  });
  it("a snapshot .json that is malformed warns; an empty one has no lines; a record without requests has none; a list is not a snapshot", async () => {
    expect((await run(log(["{oops"], "json"))).codes).toContain("malformed_line");
    const empty = path.join(dir, "empty.json");
    fs.writeFileSync(empty, "");
    expect((await run(empty)).r.lines).toBe(0);
    const noReq = await run(log([{ sessionId: "s" }], "json"));
    expect(noReq.r.origins).toEqual([]);
    expect((await run(log([[1]], "json"))).r.state).toBeUndefined();
    const withReq = await run(log([{ requests: [{}, {}] }], "json"));
    expect(withReq.r.origins).toHaveLength(2);
  });
});

describe("VS Code replay path keys (prototype pollution)", () => {
  it("skips a mutation whose path names __proto__, constructor or prototype, and counts it as an anomaly", async () => {
    const f = path.join(tmp(), "s.jsonl");
    const lines = [
      { kind: 0, v: { sessionId: "x", version: 3, requests: [] } },
      { kind: 1, k: ["__proto__", "polluted"], v: "yes" },
      { kind: 1, k: ["constructor", "prototype", "polluted2"], v: "yes" },
      { kind: 2, k: ["__proto__", "list"], v: [1] },
      { kind: 1, k: ["prototype"], v: 1 },
    ];
    fs.writeFileSync(f, lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
    const w = new WarningSink();
    const r = await replay(f, w);
    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
    expect(({} as Record<string, unknown>)["polluted2"]).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(r.state, "prototype")).toBe(false);
    const a = w.list().find((x) => x.code === "anomaly");
    expect(a?.count).toBe(4);
  });
});
