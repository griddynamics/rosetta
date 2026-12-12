/** Copilot CLI facts on partial and odd records: what each field-less shape yields. FR-TRNS-0042, 0050, 0052, 0059, 0068, 0069, 0073, 0079, 0083, 0084. */
import { describe, expect, it } from "vitest";
import { copilotCliDialect } from "../../../../src/commands/transcript/dialects/copilot-cli.js";
import type { EntryFacts, ThreadState } from "../../../../src/commands/transcript/dialects/types.js";

const T0 = "2026-01-01T00:00:00.000Z";
const T1 = "2026-01-01T00:00:05.000Z";
let n = 0;
const entry = (record: unknown, child = false) => ({
  file: 0, line: ++n, offset: 0, pos: String(n), phys: [0, n, 0] as [number, number, number], record, ...(child ? { child: true } : {}),
});
const rec = (type: string, data?: unknown, timestamp?: string) => ({ type, ...(data !== undefined ? { data } : {}), ...(timestamp !== undefined ? { timestamp } : {}) });
const thread = (): ThreadState => ({ nativeId: "t", flags: {}, priv: undefined });
const facts = (st: ThreadState, r: unknown, child = false): EntryFacts[] => copilotCliDialect.facts(entry(r, child), st);
const one = (r: unknown): EntryFacts[] => facts(thread(), r);

describe("session and model records without their fields", () => {
  it("start without context or version adds no session facts; with cwd and version adds both", () => {
    expect(one(rec("session.start", {}))[0]?.session).toBeUndefined();
    expect(one(rec("session.start", { context: {}, copilotVersion: 5 }))[0]?.session).toBeUndefined();
    expect(one(rec("session.start", { context: { cwd: "/w" }, copilotVersion: "1.2" }))[0]?.session).toEqual({ cwd: "/w", version: "1.2" });
    expect(one(rec("session.start", { context: { cwd: "/w", repository: "org/proj", branch: "main" } }))[0]?.session).toEqual({ cwd: "/w", repository: "org/proj", branch: "main" });
    expect(one(rec("session.resume", { context: { cwd: "/w" }, copilotVersion: "1.2" }))[0]?.session).toEqual({ cwd: "/w" });
  });
  it("model change and subagent.configured set a model only when it is a string", () => {
    expect(one(rec("session.model_change", {}))[0]?.session).toBeUndefined();
    expect(one(rec("session.model_change", { newModel: "m" }))[0]?.session).toEqual({ model: "m" });
    expect(one(rec("subagent.configured", {}))[0]?.session).toBeUndefined();
    expect(one(rec("subagent.configured", { model: "m" }))[0]?.session).toEqual({ model: "m" });
  });
  it("subagent.started names the role only when the record does", () => {
    expect(one(rec("subagent.started", {}))[0]).toMatchObject({ role: "spawn" });
    expect(one(rec("subagent.started", {}))[0]?.session).toBeUndefined();
    expect(one(rec("subagent.started", { agentName: "explore" }))[0]?.session).toEqual({ role: "explore" });
  });
  it("a record without data or type is metadata of type unknown", () => {
    expect(one({})[0]).toMatchObject({ type: "unknown", role: "metadata" });
    expect(one({ type: "x", data: 3 })[0]).toMatchObject({ type: "x" });
  });
  it("system.message is injected; user.message without content has an empty prompt", () => {
    expect(one(rec("system.message", {}))[0]?.role).toBe("injected");
    expect(one(rec("user.message", {}))[0]?.turn).toEqual({ start: { prompt: "" } });
  });
});

describe("assistant messages", () => {
  it("without a message id there is no model call key and no tokens; blank text adds no text fact", () => {
    const f = one(rec("assistant.message", { outputTokens: 5, content: "   " }));
    expect(f).toHaveLength(1);
    expect(f[0]?.mc).toBeUndefined();
    expect(f[0]?.tokens).toBeUndefined();
  });
  it("an id without output tokens keeps the key and no tokens; a model is carried when present; text adds a fact", () => {
    const a = one(rec("assistant.message", { messageId: "m1" }));
    expect(a[0]?.mc).toBe("m1");
    expect(a[0]?.tokens).toBeUndefined();
    const b = one(rec("assistant.message", { messageId: "m2", outputTokens: 3, content: "hi", toolRequests: [{ toolCallId: "c" }, 5, {}] }));
    expect(b[0]?.tokens).toEqual({ key: "m2", output: 3 });
    expect(b).toHaveLength(2);
    const c = one(rec("assistant.message", { messageId: "m3", outputTokens: 3, model: "mm", toolRequests: "none" }));
    expect(c[0]?.tokens).toEqual({ key: "m3", model: "mm", output: 3 });
  });
  it("a tool call takes the model call of the message that requested it", () => {
    const st = thread();
    facts(st, rec("assistant.message", { messageId: "m1", toolRequests: [{ toolCallId: "c1" }] }));
    const f = facts(st, rec("tool.execution_start", { toolCallId: "c1", toolName: "bash", arguments: { command: "ls -l" } }));
    expect(f[0]?.call).toMatchObject({ id: "c1", mc: "m1", shellVerb: "ls" });
  });
});

describe("tool starts and completes", () => {
  it("a start without name, id or arguments is an unknown call with no id", () => {
    const f = one(rec("tool.execution_start", {}));
    expect(f[0]?.call?.id).toBeUndefined();
    expect(f[0]?.call?.tool.raw).toBe("unknown");
    expect(f[0]?.artifacts).toBeUndefined();
  });
  it("arguments as a JSON string are parsed; a non-record or invalid string is empty", () => {
    const f = one(rec("tool.execution_start", { toolCallId: "c", toolName: "bash", arguments: '{"command":"cat a.txt"}' }));
    expect(f[0]?.call?.shellVerb).toBe("cat");
    expect(one(rec("tool.execution_start", { toolName: "bash", arguments: "{oops" }))[0]?.call?.shellVerb).toBeUndefined();
    expect(one(rec("tool.execution_start", { toolName: "bash", arguments: 7 }))[0]?.call?.shellVerb).toBeUndefined();
    expect(one(rec("tool.execution_start", { toolName: "bash", arguments: "[1]" }))[0]?.call?.shellVerb).toBeUndefined();
  });
  it("an MCP call names the server and tool", () => {
    const f = one(rec("tool.execution_start", { toolCallId: "c", toolName: "x", mcpServerName: "srv", mcpToolName: "tl", arguments: {} }));
    expect(f[0]?.call?.tool).toMatchObject({ name: "mcp__srv__tl", ns: "srv", kind: "mcp" });
  });
  it("a spawn call carries the type and prompt words; a skill call waits for its result", () => {
    const st = thread();
    const s = facts(st, rec("tool.execution_start", { toolCallId: "t1", toolName: "task", arguments: { agent_type: "explore", prompt: "a b c" } }));
    expect(s[0]?.call?.spawn).toMatchObject({ type: "explore", promptWords: 3 });
    const k = facts(st, rec("tool.execution_start", { toolCallId: "k1", toolName: "skill", arguments: { skill: "coding" } }));
    expect(k[0]?.call?.tool.kind).toBe("skill");
    const done = facts(st, rec("tool.execution_complete", { toolCallId: "k1", result: { content: "abcd" } }));
    expect(done).toHaveLength(2);
    expect(done[1]).toMatchObject({ skill: { name: "coding" }, instruction: { kind: "skill", chars: 4 } });
    expect(facts(st, rec("tool.execution_start", { toolCallId: "k2", toolName: "skill", arguments: {} })).length).toBe(1);
    expect(facts(st, rec("tool.execution_start", { toolName: "skill", arguments: { skill: "x" } })).length).toBe(1);
  });
  it("a complete without id, result or error text: zero chars, no error text; a failure takes the first line of the message or of a plain string", () => {
    const a = one(rec("tool.execution_complete", {}));
    expect(a[0]?.result).toMatchObject({ outputChars: 0, isError: false });
    expect(a[0]?.result?.callId).toBeUndefined();
    const b = one(rec("tool.execution_complete", { toolCallId: "c", success: false, error: { message: "bad\nmore" } }));
    expect(b[0]?.result).toMatchObject({ failed: { method: "format" }, errorText: "bad", isError: true });
    const c = one(rec("tool.execution_complete", { toolCallId: "c", success: false, error: "plain\nx" }));
    expect(c[0]?.result?.errorText).toBe("plain");
    const d = one(rec("tool.execution_complete", { toolCallId: "c", success: false }));
    expect(d[0]?.result?.errorText).toBeUndefined();
  });
  it("a complete flagged as the end of a spawn links to the child only when it succeeded and has an id", () => {
    expect(facts(thread(), rec("tool.execution_complete", { toolCallId: "t1" }), true)[0]?.result?.spawnLink).toBe("t1");
    expect(facts(thread(), rec("tool.execution_complete", { toolCallId: "t1", success: false }), true)[0]?.result?.spawnLink).toBeUndefined();
    expect(facts(thread(), rec("tool.execution_complete", {}), true)[0]?.result?.spawnLink).toBeUndefined();
  });
});

describe("skill.invoked, hooks, permissions, shutdown, compaction", () => {
  it("skill.invoked without a name has no skill fact; with a pending call it takes the call's place once", () => {
    expect(one(rec("skill.invoked", {}))[0]?.skill).toBeUndefined();
    const st = thread();
    const call = facts(st, rec("tool.execution_start", { toolCallId: "k", toolName: "skill", arguments: { skill: "s1" } }));
    expect(call).toHaveLength(1);
    const f = facts(st, rec("skill.invoked", { name: "s1", content: "xyz" }));
    expect(f[0]).toMatchObject({ skill: { name: "s1" }, instruction: { chars: 3 }, pos: "" + (n - 1) });
    expect(facts(st, rec("tool.execution_complete", { toolCallId: "k" }))).toHaveLength(1);
  });
  it("hook start without ids or time carries no key; hook end computes a duration only for a known start with ordered times", () => {
    const st = thread();
    expect(facts(st, rec("hook.start", {}))[0]?.hook).toEqual({ event: "unknown", phase: "start" });
    facts(st, rec("hook.start", { hookInvocationId: "h", hookType: "pre" }, T0));
    const end = facts(st, rec("hook.end", { hookInvocationId: "h", success: true }, T1));
    expect(end[0]?.hook).toMatchObject({ event: "unknown", key: "h", ok: true, duration_ms: 5000 });
    facts(st, rec("hook.start", { hookInvocationId: "g" }, T1));
    expect(facts(st, rec("hook.end", { hookInvocationId: "g" }, T0))[0]?.hook?.duration_ms).toBeUndefined();
    expect(facts(st, rec("hook.end", { hookInvocationId: "zz" }, T0))[0]?.hook?.duration_ms).toBeUndefined();
    expect(facts(st, rec("hook.end", {}))[0]?.hook).toEqual({ event: "unknown", phase: "end" });
  });
  it("hook output becomes hook context: additionalContext or a string; an object without additionalContext (a deny reason) is none", () => {
    const ctx = (output: unknown): EntryFacts | undefined => facts(thread(), rec("hook.end", { hookInvocationId: "h", output })).find((f) => f.instruction);
    expect(ctx({ additionalContext: "abcd" })?.instruction).toEqual({ kind: "hook_context", chars: 4 });
    expect(ctx({ permissionDecision: "deny", permissionDecisionReason: "no" })).toBeUndefined();
    expect(ctx({})).toBeUndefined();
    expect(ctx("text")?.instruction?.chars).toBe(4);
    expect(ctx("")).toBeUndefined();
    expect(ctx(undefined)).toBeUndefined();
  });
  it("a permission result is a denial only when its kind starts with denied", () => {
    expect(one(rec("permission.completed", { result: { kind: "denied-by-rules" } }))[0]?.block).toMatchObject({ kind: "permission_denial" });
    expect(one(rec("permission.completed", { result: { kind: "approved" } }))[0]?.block).toBeUndefined();
    expect(one(rec("permission.completed", {}))[0]?.block).toBeUndefined();
  });
  it("shutdown without details, without api time, with partial token details", () => {
    const st = thread();
    const a = facts(st, rec("session.shutdown", {}));
    expect(a[0]?.durations).toBeUndefined();
    const b = facts(st, rec("session.shutdown", { totalApiDurationMs: 9, tokenDetails: { input: { tokenCount: 3 }, output: 5, cache_read: {} }, modelMetrics: { x: {} }, currentModel: "y", currentTokens: 40 }));
    expect(b[0]?.durations).toEqual({ api_total_ms: 9 });
    const end = copilotCliDialect.endSession?.({ threads: new Map([["t", st]]) } as never);
    expect(end?.tokens).toEqual({ input: 3 });
    expect(end?.models?.sort()).toEqual(["x", "y"]);
    expect(end?.context_snapshot).toBe(40);
  });
  it("0068: the context snapshot is the last shutdown's currentTokens, not the maximum", () => {
    const st = thread();
    facts(st, rec("session.shutdown", { currentTokens: 800 }));
    facts(st, rec("session.shutdown", { currentTokens: 300 }));
    const end = copilotCliDialect.endSession?.({ threads: new Map([["t", st]]) } as never);
    expect(end?.context_snapshot).toBe(300);
  });
  it("endSession of threads without shutdowns gives no tokens", () => {
    const end = copilotCliDialect.endSession?.({ threads: new Map([["t", thread()]]) } as never);
    expect(end?.tokens).toBeUndefined();
    expect(end?.context_snapshot).toBeUndefined();
  });
  it("compaction keeps the sizes it has", () => {
    expect(one(rec("session.compaction_complete", {}))[0]?.compaction).toEqual({});
    expect(one(rec("session.compaction_complete", { preCompactionTokens: 5, postCompactionTokens: 2 }))[0]?.compaction).toEqual({ pre: 5, post: 2 });
  });
});

describe("turn end and times", () => {
  it("a record without a timestamp carries no time and does not move the last-activity place", () => {
    const st = thread();
    expect(facts(st, rec("assistant.message", { messageId: "m" }))[0]?.time).toBeUndefined();
    facts(st, rec("user.message", { content: "a" }));
    const f = facts(st, rec("user.message", { content: "b" }));
    expect(f.filter((x) => x.turn && "end" in x.turn)).toHaveLength(0);
  });
  it("0084: only an abort with reason user_initiated is an interrupt; another abort still aborts the turn", () => {
    const st = thread();
    expect(one(rec("abort", { reason: "user_initiated" }))[0]?.intervention).toEqual({ kind: "interrupt", method: "format" });
    expect(one(rec("abort", { reason: "timeout" }))[0]?.intervention).toBeUndefined();
    expect(one(rec("abort", {}))[0]?.intervention).toBeUndefined();
    facts(st, rec("abort", { reason: "timeout" }, T1));
    expect(st.priv).toMatchObject({ aborted: true });
  });
  it("the next prompt closes the open turn at its last activity, aborted when an abort came", () => {
    const st = thread();
    facts(st, rec("user.message", { content: "a" }, T0));
    facts(st, rec("abort", {}, T1));
    const f = facts(st, rec("user.message", { content: "b" }, T1));
    expect(f.find((x) => x.turn && "end" in x.turn)?.turn).toEqual({ end: { status: "aborted" } });
  });
  it("endThread closes the open turn and loads skills that never got a result", () => {
    const st = thread();
    facts(st, rec("user.message", { content: "a" }, T0));
    facts(st, rec("tool.execution_start", { toolCallId: "k", toolName: "skill", arguments: { skill: "s" } }, T1));
    const end = copilotCliDialect.endThread(st);
    expect(end.some((x) => x.turn && "end" in x.turn)).toBe(true);
    expect(end.some((x) => x.skill?.name === "s")).toBe(true);
    expect(copilotCliDialect.endThread(thread())).toEqual([]);
  });
});
