/**
 * Facts of the copilot CLI store (`events.jsonl`). One record, one `type`; subagent records carry a top-level `agentId`
 * and belong to that thread. FR-TRNS-0036, 0042, 0050, 0052, 0059, 0066, 0068, 0069, 0073, 0075, 0079, 0083, 0084.
 */
import { copilotCliTable } from "../tables/copilot.js";
import { type Rec, callArtifacts, firstLine, inputKeyOf, isRec, newFact, num, parseArgs, shellVerbOf, spawnOf, str, textShape, toolOf } from "./copilot-shared.js";
import { cpLen } from "../engine/measure.js";
import type { EntryFacts, RawEntry, ThreadState } from "./types.js";

/** Shutdown totals of one run segment: each shutdown covers its own segment, not the session so far. */
export interface Shut {
  input?: number; cache_read?: number; cache_write?: number; output?: number; models: string[]; context?: number;
}

export interface CliPriv {
  open?: true;
  aborted?: true;
  last?: { iso: string; pos: string };
  /** Tool call id to the model call (`messageId`) that requested it. */
  mcOf: Map<string, string>;
  skills: Map<string, { name: string; pos: string }>;
  hookAt: Map<string, { ms: number; type: string }>;
  shut: Shut[];
}

/** A raw entry with the hint `read` adds: the call this record completes spawned a subagent thread of this session. */
export interface CliEntry extends RawEntry { child?: boolean }

export function privOf(st: ThreadState): CliPriv {
  if (!st.priv) st.priv = { mcOf: new Map(), skills: new Map(), hookAt: new Map(), shut: [] } satisfies CliPriv;
  return st.priv as CliPriv;
}

/** Records that end a turn's activity: the turn's last one before the next prompt closes it (FR-TRNS-0069). */
const ACTIVE = new Set(["assistant.turn_start", "assistant.message", "assistant.turn_end", "tool.execution_start", "tool.execution_complete", "abort"]);

const endFact = (p: CliPriv, last: { iso: string; pos: string }): EntryFacts =>
  newFact("assistant.turn_end", {
    role: "metadata", pos: last.pos, time: { iso: last.iso }, turn: { end: p.aborted ? { status: "aborted" } : {} },
  });

function tokensOf(d: Rec): Shut {
  const td = isRec(d["tokenDetails"]) ? d["tokenDetails"] : {};
  const count = (k: string): number | undefined => (isRec(td[k]) ? num(td[k]["tokenCount"]) : undefined);
  const metrics = isRec(d["modelMetrics"]) ? Object.keys(d["modelMetrics"]) : [];
  const cur = str(d["currentModel"]);
  const input = count("input"), cache_read = count("cache_read"), cache_write = count("cache_write"), output = count("output");
  const context = num(d["currentTokens"]);
  return {
    models: [...new Set([...metrics, ...(cur !== undefined ? [cur] : [])])],
    ...(input !== undefined ? { input } : {}), ...(cache_read !== undefined ? { cache_read } : {}),
    ...(cache_write !== undefined ? { cache_write } : {}), ...(output !== undefined ? { output } : {}),
    ...(context !== undefined ? { context } : {}),
  };
}

function messageFacts(type: string, d: Rec, p: CliPriv, out: EntryFacts[]): void {
  const id = str(d["messageId"]);
  const model = str(d["model"]);
  const output = num(d["outputTokens"]);
  const f = newFact(type, { role: "model_call" });
  if (id !== undefined) {
    f.mc = id;
    if (output !== undefined) f.tokens = { key: id, ...(model !== undefined ? { model } : {}), output };
    for (const r of Array.isArray(d["toolRequests"]) ? d["toolRequests"] : []) {
      const cid = isRec(r) ? str(r["toolCallId"]) : undefined;
      if (cid !== undefined) p.mcOf.set(cid, id);
    }
  }
  out.push(f);
  const text = str(d["content"]);
  if (text !== undefined && text.trim() !== "") out.push(newFact(type, { role: "model_call", assistantText: textShape(text) }));
}

function startFacts(type: string, d: Rec, pos: string, p: CliPriv, out: EntryFacts[]): void {
  const raw = str(d["toolName"]) ?? "unknown";
  const id = str(d["toolCallId"]);
  const t = toolOf(raw, copilotCliTable, { server: str(d["mcpServerName"]), tool: str(d["mcpToolName"]) });
  const args = parseArgs(d["arguments"]);
  const cmd = str(args["command"]);
  const verb = t.kind === "shell" && cmd !== undefined ? shellVerbOf(cmd) : undefined;
  const mc = id !== undefined ? p.mcOf.get(id) : undefined;
  const f = newFact(type, {
    role: "tool_call",
    call: {
      ...(id !== undefined ? { id } : {}), ...(mc !== undefined ? { mc } : {}),
      tool: { raw: t.raw, name: t.name, kind: t.kind, ...(t.ns !== undefined ? { ns: t.ns } : {}), layer: "call" },
      inputKey: inputKeyOf(args), ...(verb !== undefined ? { shellVerb: verb } : {}),
    },
  });
  const art = callArtifacts(t, args, copilotCliTable, isRec(d["shellToolInfo"]) ? d["shellToolInfo"] : undefined);
  if (art.length > 0) f.artifacts = art;
  if (t.kind === "spawn") (f.call as NonNullable<EntryFacts["call"]>).spawn = spawnOf(str(args["agent_type"]), str(args["prompt"]));
  if (t.kind === "skill" && id !== undefined && str(args["skill"]) !== undefined) p.skills.set(id, { name: args["skill"] as string, pos });
  out.push(f);
}

function completeFacts(e: CliEntry, type: string, d: Rec, p: CliPriv, out: EntryFacts[]): void {
  const id = str(d["toolCallId"]);
  const failed = d["success"] === false;
  const res = isRec(d["result"]) ? d["result"] : {};
  const chars = cpLen(str(res["content"]) ?? "");
  const err = isRec(d["error"]) ? str(d["error"]["message"]) : str(d["error"]);
  const text = failed && err !== undefined ? firstLine(err) : undefined;
  out.push(newFact(type, {
    role: "tool_result",
    result: {
      ...(id !== undefined ? { callId: id } : {}), ...(failed ? { failed: { method: "format" as const } } : {}),
      ...(e.child === true && !failed && id !== undefined ? { spawnLink: id } : {}), outputChars: chars,
      ...(text !== undefined ? { errorText: text } : {}), isError: failed,
    },
  }));
  const skill = id !== undefined ? p.skills.get(id) : undefined;
  if (skill !== undefined && id !== undefined) {
    p.skills.delete(id);
    out.push(newFact("tool.execution_start", {
      role: "metadata", pos: skill.pos, skill: { name: skill.name, state: "loaded" }, instruction: { kind: "skill", name: skill.name, chars },
    }));
  }
}

function hookFacts(type: string, d: Rec, ms: number | undefined, p: CliPriv, out: EntryFacts[]): void {
  const key = str(d["hookInvocationId"]);
  const event = str(d["hookType"]) ?? "unknown";
  if (type === "hook.start") {
    if (key !== undefined && ms !== undefined) p.hookAt.set(key, { ms, type: event });
    out.push(newFact(type, { role: "hook", hook: { event, ...(key !== undefined ? { key } : {}), phase: "start" } }));
    return;
  }
  const began = key !== undefined ? p.hookAt.get(key) : undefined;
  if (key !== undefined) p.hookAt.delete(key);
  const dur = began !== undefined && ms !== undefined && ms >= began.ms ? ms - began.ms : undefined;
  const ok = typeof d["success"] === "boolean" ? d["success"] : undefined;
  out.push(newFact(type, {
    role: "hook",
    hook: {
      event, ...(key !== undefined ? { key } : {}), ...(ok !== undefined ? { ok } : {}),
      ...(dur !== undefined ? { duration_ms: dur } : {}), phase: "end",
    },
  }));
  const o = d["output"];
  // only injected context counts (FR-TRNS-0087): a hook output object without additionalContext (a deny reason) is no context
  const text = isRec(o) ? str(o["additionalContext"]) : str(o);
  if (text !== undefined && text !== "") out.push(newFact(type, { role: "metadata", instruction: { kind: "hook_context", chars: cpLen(text) } }));
}

export function cliFacts(e: CliEntry, st: ThreadState): EntryFacts[] {
  const r = e.record;
  if (!isRec(r)) return [];
  const type = str(r["type"]) ?? "unknown";
  const d = isRec(r["data"]) ? r["data"] : {};
  const p = privOf(st);
  const iso = str(r["timestamp"]);
  const ms = iso !== undefined ? Date.parse(iso) : NaN;
  const out: EntryFacts[] = [];
  const late: EntryFacts[] = [];
  switch (type) {
    case "session.start":
    case "session.resume": {
      const c = isRec(d["context"]) ? d["context"] : {};
      const s: NonNullable<EntryFacts["session"]> = {};
      if (str(c["cwd"]) !== undefined) s.cwd = c["cwd"] as string;
      if (str(c["repository"]) !== undefined) s.repository = c["repository"] as string;
      if (str(c["branch"]) !== undefined) s.branch = c["branch"] as string;
      if (type === "session.start" && str(d["copilotVersion"]) !== undefined) s.version = d["copilotVersion"] as string;
      out.push(newFact(type, { role: "metadata", ...(Object.keys(s).length > 0 ? { session: s } : {}) }));
      break;
    }
    case "session.model_change":
      out.push(newFact(type, { role: "metadata", ...(str(d["newModel"]) !== undefined ? { session: { model: d["newModel"] as string } } : {}) }));
      break;
    case "system.message": out.push(newFact(type, { role: "injected", turn: { injected: copilotCliTable.injectedKinds["system"] ?? "system" } })); break;
    case "user.message": {
      out.push(newFact(type, { role: "prompt", turn: { start: { prompt: str(d["content"]) ?? "" } } }));
      if (p.open && p.last) late.push(endFact(p, p.last));
      p.open = true;
      delete p.aborted;
      break;
    }
    case "assistant.message": messageFacts(type, d, p, out); break;
    case "tool.execution_start": startFacts(type, d, e.pos, p, out); break;
    case "tool.execution_complete": completeFacts(e, type, d, p, out); break;
    case "subagent.configured": {
      const model = str(d["model"]);
      out.push(newFact(type, { role: "metadata", ...(model !== undefined ? { session: { model } } : {}) }));
      break;
    }
    case "skill.invoked": {
      const name = str(d["name"]);
      const chars = cpLen(str(d["content"]) ?? "");
      // the same load as a `skill` call still waiting for its result: one load, at the call
      const call = name !== undefined ? [...p.skills].find(([, v]) => v.name === name) : undefined;
      if (call) p.skills.delete(call[0]);
      out.push(newFact(type, {
        role: "metadata",
        ...(name !== undefined ? { skill: { name, state: "loaded" as const }, instruction: { kind: "skill" as const, name, chars } } : {}),
        ...(call ? { pos: call[1].pos } : {}),
      }));
      break;
    }
    case "subagent.started": {
      const role = str(d["agentName"]);
      out.push(newFact(type, { role: "spawn", ...(role !== undefined ? { session: { role } } : {}) }));
      break;
    }
    case "hook.start":
    case "hook.end": hookFacts(type, d, ms, p, out); break;
    case "permission.completed": {
      const kind = isRec(d["result"]) ? str(d["result"]["kind"]) : undefined;
      out.push(newFact(type, { role: "metadata", ...(kind !== undefined && /^denied/.test(kind) ? { block: { kind: "permission_denial" as const, unverified: true as const } } : {}) }));
      break;
    }
    case "abort":
      p.aborted = true;
      // only an abort the user started is a human intervention (FR-TRNS-0084); any abort still ends the turn as aborted
      out.push(newFact(type, { role: "metadata", ...(d["reason"] === "user_initiated" ? { intervention: { kind: "interrupt" as const, method: "format" as const } } : {}) }));
      break;
    case "session.shutdown": {
      const s = tokensOf(d);
      p.shut.push(s);
      const api = num(d["totalApiDurationMs"]);
      out.push(newFact(type, { role: "metadata", ...(api !== undefined ? { durations: { api_total_ms: api } } : {}) }));
      break;
    }
    case "session.compaction_complete": {
      const pre = num(d["preCompactionTokens"]), post = num(d["postCompactionTokens"]);
      out.push(newFact(type, { role: "compaction", compaction: { ...(pre !== undefined ? { pre } : {}), ...(post !== undefined ? { post } : {}) } }));
      break;
    }
    default: out.push(newFact(type, { role: "metadata" }));
  }
  const first = out[0] as EntryFacts;
  first.discriminators = [["type", type]];
  // `system.message` is written when the user submits: the wait for the human ends at the prompt, so it carries no time of its own
  if (iso !== undefined && type !== "system.message") for (const f of out) if (f.pos === undefined) f.time = { iso };
  if (iso !== undefined && ACTIVE.has(type)) p.last = { iso, pos: e.pos };
  out.push(...late);
  return out;
}

/** Deferred facts at the end of a thread: the open turn's end, skill calls that never got a result. */
export function cliEnd(st: ThreadState): EntryFacts[] {
  const p = privOf(st);
  const out: EntryFacts[] = [];
  if (p.open && p.last) out.push(endFact(p, p.last));
  for (const s of p.skills.values()) {
    out.push(newFact("tool.execution_start", { role: "metadata", pos: s.pos, skill: { name: s.name, state: "loaded" }, instruction: { kind: "skill", name: s.name, chars: 0 } }));
  }
  p.skills.clear();
  delete p.open;
  return out;
}
