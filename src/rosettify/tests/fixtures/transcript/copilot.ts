/**
 * Synthetic Copilot sessions for the copilot dialect tests: a CLI `events.jsonl` builder and a VS Code `chatSessions`
 * builder (mutation log or snapshot). Content is invented (NFR-TRNS-0003); ids come from `syntheticId`.
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { syntheticId } from "./ids.js";

type R = Record<string, unknown>;
export const COPILOT_BASE_MS = Date.parse("2026-01-01T00:00:00.000Z");
export const cid = (n: number): string => syntheticId(0x800 + n);
export const tmpDir = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "copilot-fixture-"));

export interface Tmp { dir: string; cleanup(): void }
export function tmp(): Tmp {
  const dir = tmpDir();
  return { dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

/** Builds the records of one CLI session file; `sec` is the clock in seconds from COPILOT_BASE_MS. */
export class CliLog {
  readonly lines: Array<R | string> = [];
  sec = 0;
  private n = 0;
  constructor(readonly sid: string = cid(1)) {}

  tick(s = 1): this { this.sec += s; return this; }
  private iso(): string { return new Date(COPILOT_BASE_MS + this.sec * 1000).toISOString(); }
  raw(type: string, data: R, over: R & { agent?: string } = {}): this {
    const { agent, ...rest } = over;
    return this.add({
      type, data, id: syntheticId(0xa000 + this.n++), timestamp: this.iso(), parentId: null, ...(agent !== undefined ? { agentId: agent } : {}), ...rest,
    });
  }
  add(r: R | string): this { this.lines.push(r); return this; }

  start(extra: R = {}): this {
    return this.raw("session.start", {
      sessionId: this.sid, version: 1, producer: "copilot-agent", copilotVersion: "1.0.1", startTime: this.iso(),
      context: { cwd: "/work/proj", gitRoot: "/work/proj", branch: "main", repository: "org/proj" }, ...extra,
    });
  }
  resume(): this { return this.raw("session.resume", { eventCount: 3, context: { cwd: "/work/proj" } }); }
  model(newModel: string): this { return this.raw("session.model_change", { newModel }); }
  system(): this { return this.raw("system.message", { role: "system", content: "system prompt words" }); }
  user(content: string): this { return this.raw("user.message", { content, transformedContent: content, interactionId: cid(90 + this.n) }); }
  turnStart(turn: string): this { return this.raw("assistant.turn_start", { turnId: turn }); }
  turnEnd(turn: string, agent?: string): this { return this.raw("assistant.turn_end", { turnId: turn }, agent ? { agent } : {}); }
  /** An assistant message; `tools` are its tool requests. */
  msg(id: string, o: { model?: string; content?: string; out?: number; tools?: string[]; agent?: string } = {}): this {
    return this.raw("assistant.message", {
      messageId: id, model: o.model ?? "model-a", content: o.content ?? "", ...(o.out !== undefined ? { outputTokens: o.out } : {}),
      toolRequests: (o.tools ?? []).map((t) => ({ toolCallId: t, name: "x", type: "function", arguments: {} })),
    }, o.agent ? { agent: o.agent } : {});
  }
  toolStart(id: string, name: string, args: R, o: { agent?: string; shell?: R; mcp?: [string, string] } = {}): this {
    return this.raw("tool.execution_start", {
      toolCallId: id, toolName: name, arguments: args, ...(o.shell ? { shellToolInfo: o.shell } : {}),
      ...(o.mcp ? { mcpServerName: o.mcp[0], mcpToolName: o.mcp[1] } : {}),
    }, o.agent ? { agent: o.agent } : {});
  }
  toolEnd(id: string, o: { ok?: boolean; content?: string; error?: string; agent?: string } = {}): this {
    return this.raw("tool.execution_complete", {
      toolCallId: id, success: o.ok !== false, ...(o.ok !== false ? { result: { content: o.content ?? "ok", detailedContent: o.content ?? "ok" } } : { error: { code: "E", message: o.error ?? "failed" } }),
    }, o.agent ? { agent: o.agent } : {});
  }
  subStarted(id: string, name: string): this { return this.raw("subagent.started", { toolCallId: id, agentName: name }, { agent: id }); }
  subDone(id: string, name: string): this { return this.raw("subagent.completed", { toolCallId: id, agentName: name }, { agent: id }); }
  hook(id: string, type: string, o: { ok?: boolean; output?: unknown; agent?: string; gap?: number } = {}): this {
    this.raw("hook.start", { hookInvocationId: id, hookType: type, input: {} }, o.agent ? { agent: o.agent } : {});
    this.tick(o.gap ?? 0.1);
    return this.raw("hook.end", { hookInvocationId: id, hookType: type, success: o.ok !== false, ...(o.output !== undefined ? { output: o.output } : {}) }, o.agent ? { agent: o.agent } : {});
  }
  abort(reason = "user_initiated"): this { return this.raw("abort", { reason }); }
  permission(kind: string): this { return this.raw("permission.completed", { requestId: "r", toolCallId: "t", result: { kind } }); }
  compaction(pre: number, post: number): this {
    this.raw("session.compaction_start", {});
    return this.raw("session.compaction_complete", { success: true, preCompactionTokens: pre, postCompactionTokens: post });
  }
  shutdown(o: { input: number; cache_read?: number; cache_write?: number; output: number; models?: string[]; current?: number; api?: number }): this {
    const tc = (n: number): R => ({ tokenCount: n });
    return this.raw("session.shutdown", {
      shutdownType: "routine", totalApiDurationMs: o.api ?? 1000, currentModel: (o.models ?? ["model-a"])[0],
      tokenDetails: { input: tc(o.input), cache_read: tc(o.cache_read ?? 0), cache_write: tc(o.cache_write ?? 0), output: tc(o.output) },
      modelMetrics: Object.fromEntries((o.models ?? ["model-a"]).map((m) => [m, { requests: { count: 1 }, usage: {} }])), currentTokens: o.current ?? 100,
    });
  }

  /** Writes `<root>/session-state/<sid>/events.jsonl` (and `workspace.yaml` when given); returns the events path. */
  write(root: string, yaml?: string): string {
    const dir = path.join(root, "session-state", this.sid);
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, "events.jsonl");
    fs.writeFileSync(file, this.lines.map((l) => (typeof l === "string" ? l : JSON.stringify(l))).join("\n") + "\n");
    if (yaml !== undefined) fs.writeFileSync(path.join(dir, "workspace.yaml"), yaml);
    return file;
  }
}

/**
 * A CLI session shaped like the oracle session: 8 prompts, one subagent with 2 model calls and 1 tool call, one failed
 * `view`, one abort, 3 shutdown segments, a compaction and hooks (invented content and numbers).
 */
export function oracleShapedCli(sid: string = cid(1)): CliLog {
  const L = new CliLog(sid).start().tick().model("model-a").tick();
  const task = "call-task";
  L.system().user("first request").tick(0.1).hook("h1", "sessionStart").turnStart("0").tick();
  L.msg("m1", { content: "plan", out: 100, tools: ["c1", task] }).tick();
  L.toolStart("c1", "bash", { command: "ls src", description: "list" }, { shell: { possiblePaths: [], hasWriteFileRedirection: false } }).tick();
  L.toolStart(task, "task", { agent_type: "explore", name: "x", description: "d", prompt: "one two three four five" }).tick();
  L.subStarted(task, "explore").tick();
  L.msg("s1", { model: "model-b", out: 10, tools: ["c2"], agent: task }).tick();
  L.toolStart("c2", "glob", { pattern: "*.ts", paths: ["/work/proj/src"] }, { agent: task }).tick();
  L.toolEnd("c2", { content: "a.ts", agent: task }).tick();
  L.msg("s2", { model: "model-b", out: 20, content: "found", agent: task }).tick();
  L.subDone(task, "explore").tick();
  L.toolEnd("c1", { content: "listing" }).tick();
  L.toolEnd(task, { content: "subagent result" }).tick();
  L.msg("m2", { out: 200, tools: ["c3"] }).tick();
  L.toolStart("c3", "view", { path: "/work/proj/missing.txt" }).tick();
  L.toolEnd("c3", { ok: false, error: "file not found\nsecond line" }).tick();
  L.msg("m3", { out: 300, content: "done one" }).tick();
  L.turnEnd("0").tick();
  L.shutdown({ input: 10, cache_read: 100, cache_write: 20, output: 400, models: ["model-a", "model-b"], current: 500, api: 2000 }).tick(60).resume().tick();
  for (let i = 2; i <= 5; i++) {
    L.tick(100).system().user(`request ${i}`).turnStart(String(i)).tick(0.5).msg(`m${i + 2}`, { out: 50, content: `answer ${i}` }).tick().turnEnd(String(i)).tick();
  }
  L.compaction(3000, 2000).tick();
  L.system().user("request six").turnStart("6").tick().abort().tick();
  L.shutdown({ input: 5, cache_read: 50, output: 60, current: 700 }).tick(10).resume().tick();
  L.system().user("request seven").turnStart("7").tick().msg("m9", { out: 70, content: "seven", tools: ["c4"] }).tick();
  L.toolStart("c4", "skill", { skill: "coding" }).tick().toolEnd("c4", { content: "skill body words" }).tick().turnEnd("7").tick();
  L.system().user("request eight").turnStart("8").tick().msg("m10", { out: 80, content: "eight" }).tick().turnEnd("8").tick();
  L.shutdown({ input: 7, cache_read: 70, output: 90, current: 900 });
  return L;
}

// ---- VS Code ---------------------------------------------------------------------------------

export interface VsReq {
  id: string;
  ts: number;
  text?: string;
  model?: string;
  prompt?: number;
  out?: number;
  rounds?: Array<Array<{ id: string; name: string; args?: R }>>;
  parts?: R[];
  elapsed?: number;
  canceled?: boolean;
  error?: boolean;
  vars?: R[];
  completedAt?: number;
}

export const vsMd = (value: string): R => ({ value, supportThemeIcons: false });
export const vsThinking = (value: string): R => ({ kind: "thinking", value, id: "t" });
export function vsTool(toolId: string, callId: string, o: { confirmed?: boolean; complete?: boolean; details?: R; data?: R; sub?: string; source?: R } = {}): R {
  return {
    kind: "toolInvocationSerialized", toolId, toolCallId: callId, isComplete: o.complete !== false,
    ...(o.confirmed !== false ? { isConfirmed: { type: 1 } } : {}), ...(o.details ? { resultDetails: o.details } : {}),
    ...(o.data ? { toolSpecificData: o.data } : {}), ...(o.sub ? { subAgentInvocationId: o.sub } : {}), ...(o.source ? { source: o.source } : {}),
  };
}

export function vsRequest(r: VsReq): R {
  const total = r.elapsed ?? 1000;
  return {
    requestId: `request_${r.id}`, timestamp: COPILOT_BASE_MS + r.ts * 1000, message: { text: r.text ?? `prompt ${r.id}`, parts: [] },
    agent: { id: "github.copilot.editsAgent", extensionVersion: "0.1.0" }, modelId: r.model ?? "copilot/model-a",
    ...(r.canceled ? { isCanceled: true } : {}),
    modelState: { value: 1, completedAt: r.completedAt ?? COPILOT_BASE_MS + r.ts * 1000 + total },
    variableData: { variables: r.vars ?? [] }, response: r.parts ?? [],
    result: {
      timings: { firstProgress: 100, totalElapsed: total },
      ...(r.error ? { errorDetails: { message: "request failed\nmore", responseIsIncomplete: true } } : {}),
      metadata: {
        ...(r.prompt !== undefined ? { promptTokens: r.prompt } : {}), ...(r.out !== undefined ? { outputTokens: r.out } : {}),
        toolCallRounds: (r.rounds ?? []).map((calls, i) => ({
          id: `round${i}`, response: "", toolCalls: calls.map((c) => ({ id: c.id, name: c.name, arguments: JSON.stringify(c.args ?? {}) })),
        })),
      },
    },
  };
}

type Mut = { kind: 0; v: R } | { kind: 1; k: Array<string | number>; v: unknown } | { kind: 2; k: Array<string | number>; v: unknown[]; i?: number };

/** The records of a mutation log; `snapshotOf` replays them the way the dialect should. */
export function vsLog(sid: string, requests: R[] = []): Mut[] {
  return [{ kind: 0, v: { version: 3, creationDate: COPILOT_BASE_MS, sessionId: sid, initialLocation: "panel", requests } }];
}

export const sessionObject = (sid: string, requests: R[]): R => ({ version: 3, creationDate: COPILOT_BASE_MS, sessionId: sid, requests });

export interface VsPaths { root: string; hash: string; chatDir: string }
export function vsPaths(root: string, hash = "00000000000040008000000000000a01"): VsPaths {
  return { root, hash, chatDir: path.join(root, "workspaceStorage", hash, "chatSessions") };
}

export function writeVsJsonl(p: VsPaths, sid: string, log: ReadonlyArray<Mut | string | R>, workspaceFolder?: string): string {
  fs.mkdirSync(p.chatDir, { recursive: true });
  const file = path.join(p.chatDir, `${sid}.jsonl`);
  fs.writeFileSync(file, log.map((l) => (typeof l === "string" ? l : JSON.stringify(l))).join("\n") + "\n");
  if (workspaceFolder !== undefined) fs.writeFileSync(path.join(path.dirname(p.chatDir), "workspace.json"), JSON.stringify({ folder: workspaceFolder }));
  return file;
}

export function writeVsJson(p: VsPaths, sid: string, state: R, pretty = false): string {
  fs.mkdirSync(p.chatDir, { recursive: true });
  const file = path.join(p.chatDir, `${sid}.json`);
  fs.writeFileSync(file, JSON.stringify(state, null, pretty ? 2 : undefined));
  return file;
}
