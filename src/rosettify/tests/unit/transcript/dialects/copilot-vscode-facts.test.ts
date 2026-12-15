/** VS Code facts: requests, tokens, model calls, tool parts, failures, hooks, rules, diagnostics. FR-TRNS-0036, 0052, 0066, 0068, 0069, 0073, 0075, 0077, 0079, 0082-0087, 0096. */
import { afterEach, describe, expect, it } from "vitest";
import { copilotVscodeTable } from "../../../../src/commands/transcript/tables/copilot.js";
import { cid, tmp, vsLog, vsMd, vsPaths, vsRequest, vsThinking, vsTool, writeVsJsonl, type Tmp, type VsReq } from "../../../fixtures/transcript/copilot.js";
import { factsOf, flat, opened, run, threadOf } from "./copilot-helpers.js";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { transcriptToolDef } from "../../../../src/commands/transcript/index.js";
import type { ExtractResult } from "../../../../src/commands/transcript/output-types.js";

const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length > 0) cleanups.pop()!(); });
async function extract(input: Record<string, unknown>): Promise<ExtractResult> {
  const env = (await transcriptToolDef.run({ subcommand: "extract", ...input } as never)) as unknown as { ok: boolean; result: ExtractResult; error?: string };
  if (!env.ok) throw new Error(env.error);
  return env.result;
}

let t: Tmp;
afterEach(() => t?.cleanup());
const make = (): Tmp => (t = tmp());
const write = (reqs: VsReq[], n = 1): string => writeVsJsonl(vsPaths(t.dir), cid(n), vsLog(cid(n), reqs.map((r) => vsRequest(r))));
const factsFor = async (reqs: VsReq[]) => flat(await factsOf(await opened(write(reqs))));

describe("requests as turns, tokens and model calls (0066, 0068, 0069)", () => {
  it("a request is one turn: prompt at its timestamp, end with the request's elapsed time at completion", async () => {
    make();
    const r = await run(write([{ id: "a", ts: 0, elapsed: 4000 }, { id: "b", ts: 100, elapsed: 2000 }]));
    const main = threadOf(r, cid(1));
    expect(main.turns).toHaveLength(2);
    expect(main.turns.map((x) => x.durationS)).toEqual([4, 2]);
    expect(main.turns[0]?.prompt).toBeDefined();
    // wall = first prompt to last completion; the wait for the second prompt starts at the first completion
    expect(r.state.stats?.counts.waitUserS).toBe(96);
    expect(r.state.stats?.counts.wallS).toBe(102);
  });

  it("tokens: promptTokens is input and context, outputTokens is output; one model call per toolCallRounds element", async () => {
    make();
    const r = await run(write([
      { id: "a", ts: 0, prompt: 1000, out: 50, rounds: [[{ id: "t1", name: "read_file" }], [{ id: "t2", name: "read_file" }], []] },
      { id: "b", ts: 10, prompt: 3000, out: 70 },
    ]));
    const main = threadOf(r, cid(1));
    expect(main.modelCalls).toBe(4);
    expect(main.tokens).toEqual([{ model: "copilot/model-a", input: 4000, output: 120 }]);
    expect(main.peakContext).toMatchObject({ tokens: 3000, ref: "main:1" });
    expect(main.turns[0]?.modelCalls).toBe(3);
  });

  it("a request with no usage and no rounds has no model call and no tokens", async () => {
    make();
    const r = await run(write([{ id: "a", ts: 0 }]));
    const main = threadOf(r, cid(1));
    expect(main.modelCalls).toBe(0);
    expect(main.tokens).toEqual([]);
  });

  it("the model is modelId; for `auto` it is the resolved model; the extension version is the session version", async () => {
    make();
    const reqs = [vsRequest({ id: "a", ts: 0, model: "auto", prompt: 1, out: 1 })];
    (((reqs[0] as { result: { metadata: Record<string, unknown> } }).result).metadata)["resolvedModel"] = "real-model";
    const file = writeVsJsonl(vsPaths(t.dir), cid(2), vsLog(cid(2), reqs));
    const r = await run(file);
    expect(r.state.models).toEqual(["real-model"]);
    expect(r.state.versions).toEqual(["0.1.0"]);
  });

  it("errorDetails ends the turn failed with no error text (no turn signature, 0109); isCanceled ends it canceled and is an interrupt", async () => {
    make();
    const f = await factsFor([{ id: "a", ts: 0, error: true }, { id: "b", ts: 10, canceled: true }]);
    const ends = f.filter((x) => x.turn && "end" in x.turn).map((x) => (x.turn as { end: Record<string, unknown> }).end);
    expect(ends[0]).toMatchObject({ status: "failed" });
    expect(ends[0]).not.toHaveProperty("errorText");
    expect(ends[1]).toMatchObject({ status: "canceled" });
    expect(f.filter((x) => x.intervention).map((x) => x.intervention)).toEqual([{ kind: "interrupt", method: "format" }]);
    make();
    const r = await run(write([{ id: "a", ts: 0, error: true }, { id: "b", ts: 10, canceled: true }, { id: "c", ts: 20 }]));
    expect(threadOf(r, cid(1)).failedTurns).toBe(2);
    expect(threadOf(r, cid(1)).turns.map((x) => x.status)).toEqual(["failed", "canceled", undefined]);
  });
});

describe("tool parts (0073, 0075, 0079, 0080)", () => {
  const withParts = (parts: Record<string, unknown>[], rounds?: VsReq["rounds"]): VsReq => ({ id: "a", ts: 0, parts, ...(rounds ? { rounds } : {}) });

  it("the call joins its round by id (the round id carries a __vscode suffix): model call, arguments and artifacts", async () => {
    make();
    const f = await factsFor([withParts([vsTool("copilot_readFile", "abc")], [[{ id: "abc__vscode-12", name: "read_file", args: { filePath: "/work/p/a.ts" } }]])]);
    const call = f.find((x) => x.call);
    expect(call?.call).toMatchObject({ id: "abc", mc: "request_a:0", tool: { name: "copilot_readFile", kind: "read" } });
    expect(call?.artifacts).toEqual([{ kind: "file", value: "/work/p/a.ts", op: "read", method: "native", layer: "call" }]);
  });

  it("with unlike ids the join falls back to position among the main-thread parts, only when counts are equal and the tool names agree", async () => {
    make();
    const rounds = [[{ id: "x1", name: "read_file", args: { filePath: "/work/p/one.ts" } }], [{ id: "x2", name: "run_in_terminal", args: { command: "ls" } }]];
    const f = await factsFor([withParts([vsTool("copilot_readFile", "uuid-1"), vsTool("run_in_terminal", "uuid-2")], rounds)]);
    const calls = f.filter((x) => x.call);
    expect(calls[0]?.call?.mc).toBe("request_a:0");
    expect(calls[1]?.call).toMatchObject({ mc: "request_a:1", shellVerb: "ls" });
    const g = await factsFor([withParts([vsTool("copilot_readFile", "uuid-1")], [[{ id: "x1", name: "other_tool", args: { filePath: "/work/p/one.ts" } }]])]);
    expect(g.find((x) => x.call)?.call?.mc).toBeUndefined();
    expect(g.find((x) => x.artifacts)).toBeUndefined();
    const h = await factsFor([withParts([vsTool("copilot_readFile", "uuid-1")], [[{ id: "x1", name: "read_file" }, { id: "x2", name: "read_file" }]])]);
    expect(h.find((x) => x.call)?.call?.mc).toBeUndefined();
  });

  it("terminal parts take the command from toolSpecificData when no round was joined; mcp tools are mcp__server__tool", async () => {
    make();
    const f = await factsFor([withParts([
      vsTool("run_in_terminal", "t1", { data: { kind: "terminal", commandLine: { original: "cat /work/p/a.txt > b.txt" } } }),
      vsTool("mcp_rosetta_query_instructions", "t2", { source: { type: "mcp", serverLabel: "Rosetta" } }),
    ])]);
    const [shell, mcp] = f.filter((x) => x.call);
    expect(shell?.call?.shellVerb).toBe("cat");
    expect(shell?.artifacts?.some((a) => a.value === "/work/p/a.txt" && a.op === "read")).toBe(true);
    expect(mcp?.call?.tool).toMatchObject({ name: "mcp__rosetta__query_instructions", ns: "rosetta", kind: "mcp" });
  });

  it("a result is failed (format) when resultDetails.isError is true; errorText is its first line; output characters from the output list", async () => {
    make();
    const f = await factsFor([withParts([
      vsTool("mcp_a_b", "ok", { details: { input: "{}", output: [{ value: "abcde" }, { value: "fg" }], isError: false } }),
      vsTool("mcp_a_b", "bad", { details: { input: "{}", output: [{ value: "boom\nmore" }], isError: true } }),
      vsTool("run_in_terminal", "term", { data: { kind: "terminal", commandLine: { original: "ls" }, terminalCommandOutput: { text: "file1\nfile2" } } }),
      vsTool("copilot_readFile", "none"),
    ])]);
    const res = (id: string) => f.find((x) => x.result?.callId === id)?.result;
    expect(res("ok")).toMatchObject({ outputChars: "abcde\nfg".length, isError: false });
    expect(res("ok")?.failed).toBeUndefined();
    expect(res("bad")).toMatchObject({ failed: { method: "format" }, errorText: "boom", isError: true });
    expect(res("term")).toMatchObject({ outputChars: 11 });
    expect(res("none")?.outputChars).toBeUndefined();
    make();
    const r = await run(write([withParts([vsTool("mcp_a_b", "bad", { details: { output: [{ value: "x" }], isError: true } })])]));
    expect(threadOf(r, cid(1)).failedCalls).toEqual({ count: 1, by_method: { format: 1 } });
  });

  it("0084: a tool part without isConfirmed is a rejected_call (heuristic); an incomplete part has a call and no result", async () => {
    make();
    const f = await factsFor([withParts([vsTool("copilot_createFile", "r1", { confirmed: false, complete: false }), vsTool("copilot_readFile", "r2")])]);
    expect(f.filter((x) => x.intervention).map((x) => x.intervention)).toEqual([{ kind: "rejected_call", method: "heuristic" }]);
    expect(f.some((x) => x.result?.callId === "r1")).toBe(false);
    expect(f.some((x) => x.result?.callId === "r2")).toBe(true);
  });

  it("0050/0063: a subagent part is a spawn with its prompt words; the spawn result links the child only when the child exists", async () => {
    make();
    const sub = vsTool("runSubagent", "s1", { data: { kind: "subagent", agentName: "explore", prompt: "one two three", result: "done text" } });
    const child = vsTool("copilot_readFile", "c1", { sub: "s1" });
    const lone = vsTool("runSubagent", "s2", { data: { kind: "subagent", agentName: "x", prompt: "p" } });
    const f = flat(await factsOf(await opened(write([withParts([sub, child, lone])]))));
    const spawn = f.find((x) => x.call?.id === "s1");
    expect(spawn?.call?.spawn).toEqual({ args: {}, type: "explore", promptWords: 3 });
    expect(f.find((x) => x.result?.callId === "s1")?.result).toMatchObject({ spawnLink: "s1", outputChars: 9 });
    expect(f.find((x) => x.result?.callId === "s2")?.result?.spawnLink).toBeUndefined();
  });

  it("0052: manage_todo_list is a plan snapshot and has the plan role; vscode_askQuestions has ask_user", async () => {
    make();
    const todo = vsTool("manage_todo_list", "p1", { data: { kind: "todoList", todoList: [{ id: 1, title: "a", status: "completed" }, { id: 2, title: "b", status: "in-progress" }] } });
    const f = await factsFor([withParts([todo, vsTool("vscode_askQuestions", "q1")])]);
    expect(f.find((x) => x.plan)?.plan).toEqual({
      mode: "snapshot", items: [{ id: "1", text: "a", status: "completed" }, { id: "2", text: "b", status: "in-progress" }],
    });
    make();
    const r = await run(write([withParts([todo, vsTool("vscode_askQuestions", "q1")])]));
    expect(threadOf(r, cid(1)).turns[0]?.calls.map((c) => c.role)).toEqual(["plan", "ask_user"]);
    expect(copilotVscodeTable.callRoles).toEqual({ vscode_askQuestions: "ask_user", manage_todo_list: "plan", "shell:sleep": "sleep" });
  });
  it("a terminal `sleep` gets the sleep role (0052)", async () => {
    make();
    const sleepCall = vsTool("run_in_terminal", "t1", { data: { kind: "terminal", commandLine: { original: "sleep 30" } } });
    const r = await run(write([withParts([sleepCall])]));
    expect(threadOf(r, cid(1)).turns[0]?.calls.map((c) => c.role)).toEqual(["sleep"]);
  });
});

describe("text, hooks, instructions (0059, 0082, 0083, 0086, 0087)", () => {
  it("markdown parts carry the assistant text shape; thinking parts are model_call without text", async () => {
    make();
    const f = await factsFor([{ id: "a", ts: 0, parts: [vsMd("three little words\nsecond line"), vsThinking("hmm")] }]);
    expect(f.find((x) => x.assistantText)?.assistantText).toMatchObject({ words: 5, lines: 2 });
    expect(f.filter((x) => x.assistantText)).toHaveLength(1);
  });

  it("hook parts are hook runs of their hookType; systemMessage is a hook_context load", async () => {
    make();
    const f = await factsFor([{ id: "a", ts: 0, parts: [{ kind: "hook", hookType: "PostToolUse", systemMessage: "ten chars!" }, { kind: "hook", hookType: "Stop", stopReason: "x" }] }]);
    expect(f.filter((x) => x.hook).map((x) => x.hook?.event)).toEqual(["PostToolUse", "Stop"]);
    expect(f.find((x) => x.instruction)?.instruction).toEqual({ kind: "hook_context", chars: 10 });
    make();
    const r = await run(write([{ id: "a", ts: 0, parts: [{ kind: "hook", hookType: "PostToolUse" }] }]));
    expect(r.state.stats?.counts.hookRuns).toBe(1);
  });

  it("prompt files are rules (path from the file URI); custom instruction text is a rule load with its characters", async () => {
    make();
    const vars = [
      { kind: "promptFile", id: "file:///work/p/.github/copilot-instructions.md", name: "prompt:copilot-instructions.md", value: { path: "/work/p/.github/copilot-instructions.md" } },
      { kind: "promptText", id: "vscode.customizations", name: "custom", value: "five!" },
      { kind: "file", id: "f", name: "a.ts", value: { path: "/work/p/a.ts" } },
    ];
    const f = await factsFor([{ id: "a", ts: 0, vars }]);
    expect(f.filter((x) => x.rule).map((x) => x.rule)).toEqual([{ path: "/work/p/.github/copilot-instructions.md" }]);
    expect(f.filter((x) => x.instruction).map((x) => [x.instruction?.kind, x.instruction?.chars])).toEqual([["rule", 0], ["rule", 5]]);
    make();
    const r = await run(write([{ id: "a", ts: 0, vars }]));
    expect([...(r.state.aggregates?.session.rules.keys() ?? [])]).toEqual(expect.arrayContaining([expect.stringContaining("copilot-instructions.md")]));
  });
});

describe("table (0023, 0070, 0076, 0089) and unknown types", () => {
  it("what the format cannot record is declared not recorded; request-level usage and timings are recorded", () => {
    const c = copilotVscodeTable.capabilities;
    for (const m of ["context_jumps", "cache_reuse", "messages", "tool_durations", "mid_turn_message", "permission_denial", "hook_block", "api_errors"] as const) {
      expect(c[m], m).toBe("not_recorded");
    }
    for (const m of ["tokens", "model", "model_calls", "per_call_input", "per_call_context", "timestamps", "hooks", "per_call_failures", "turn_status", "interrupt"] as const) {
      expect(c[m], m).toBe("recorded");
    }
    expect(copilotVscodeTable.instructionPaths).toEqual(["variableData.variables[].value", "systemMessage"]);
  });

  it("an unknown part kind warns once; every kind the dialect emits for the synthetic session is known", async () => {
    make();
    const parts = [vsMd("a"), vsThinking("t"), vsTool("copilot_readFile", "k", { data: { kind: "terminal" } }), { kind: "hook", hookType: "Stop" }, { kind: "mcpServersStarting" }, { kind: "brandNew" }, { kind: "brandNew" }];
    const r = await run(write([{ id: "a", ts: 0, parts }]));
    const unknown = r.warnings.filter((w) => w.code === "unknown_type");
    expect(unknown).toHaveLength(1);
    expect(unknown[0]?.message).toContain("brandNew");
    make();
    const clean = await run(write([{ id: "a", ts: 0, prompt: 1, out: 1, parts: parts.slice(0, 5) }]));
    expect(clean.warnings.filter((w) => w.code === "unknown_type")).toEqual([]);
  });

  it("a session object with no requests yields no entries and no error", async () => {
    make();
    const r = await run(write([]));
    expect(r.state.threads).toHaveLength(0);
  });
});

describe("VS Code session header (FR-TRNS-0113)", () => {
  it("session.header gives version, initialLocation, creationDate, the log by kind with path heads, and canceled requests", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vs-header-"));
    cleanups.push(() => fs.rmSync(root, { recursive: true, force: true }));
    const sid = cid(81);
    const log = [...vsLog(sid, [vsRequest({ id: "a", ts: 1 })]), { kind: 1, k: ["customTitle"], v: "t" }, { kind: 2, k: ["requests"], v: [vsRequest({ id: "b", ts: 5, canceled: true })] }];
    const file = writeVsJsonl(vsPaths(root), sid, log);
    const r = await extract({ agent: "copilot", path: file, sections: "session" });
    expect(r.session!.header).toEqual({
      version: 3, initial_location: "panel", creation_date: "2026-01-01T00:00:00.000Z", log_lines: 3, log_kinds: { "0": 1, "1": 1, "2": 1 },
      log: [{ line: 1, kind: 0 }, { line: 2, kind: 1, path: ["customTitle"] }, { line: 3, kind: 2, path: ["requests"] }], canceled_requests: 1,
    });
  });
});
