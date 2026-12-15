/** `response_item` records of the codex store: messages, tool calls and outputs. FR-TRNS-0036, 0052, 0061, 0063, 0073, 0075, 0078-0082, 0085-0088. */
import { collapseSpace, countWords, cpLen } from "../engine/measure.js";
import { patchArtifacts, mergeArtifacts, withRoles } from "../heuristics/artifacts.js";
import { shellArtifacts } from "../heuristics/shell.js";
import type { Artifact } from "../types.js";
import { collabCalls, outputTimedOut } from "../heuristics/code-mode.js";
import { type Ctx, newFact, openCall } from "./codex-state.js";
import {
  type Rec, contentText, errorLine, inputKeyOf, isRec, num, outText, shellVerbOf, str, tagOf, textFailed, textShape, toolOf,
} from "./codex-content.js";
import type { EntryFacts } from "./types.js";

const at = (list: Artifact[]): Artifact[] => list.map((a) => ({ ...a, layer: "call" as const }));

/** `skills_instructions` lists skills as `- name: description` lines. */
const skillNamesOf = (text: string): string[] => [...text.matchAll(/^- ([^:\n]+): /gm)].map((m) => (m[1] as string).trim());

function messageFacts(c: Ctx): void {
  const role = str(c.p["role"]);
  const text = contentText(c.p["content"]);
  if (role === "assistant") {
    const f = newFact(c.type, { role: "model_call", mc: openCall(c) });
    if (text.trim() !== "") f.assistantText = textShape(text);
    c.out.push(f);
    return;
  }
  const tag = tagOf(text);
  if (role === "user" && tag === undefined) {
    c.out.push(newFact(c.type, { role: "metadata" })); // the human prompt: taken from its UserMessage item
    return;
  }
  const label = c.table.injectedKinds[tag ?? "developer"] ?? tag ?? "developer";
  c.out.push(newFact(c.type, { role: "injected", turn: { injected: label } }));
  const name = tag === "skill" ? (/<name>([^<]+)<\/name>/.exec(text)?.[1]?.trim()) : undefined;
  if (tag === "skill" && name !== undefined) {
    c.out.push(newFact(c.type, { role: "metadata", skill: { name, state: "loaded" }, instruction: { kind: "skill", name, chars: cpLen(text) } }));
  } else if (tag === "multi_agent_role") {
    c.out.push(newFact(c.type, { role: "metadata", instruction: { kind: "agent_definition", name: tag, chars: cpLen(text) } }));
  } else if (tag === "skills_instructions") {
    const names = skillNamesOf(text);
    if (names.length > 0) c.out.push(newFact(c.type, { role: "metadata", skill: { state: "available", names } }));
  }
}

function planOf(args: Rec): EntryFacts["plan"] | undefined {
  if (!Array.isArray(args["plan"])) return undefined;
  const items = args["plan"].filter(isRec).map((x) => ({ text: str(x["step"]) ?? "", status: str(x["status"]) ?? "pending" }));
  return { mode: "snapshot", items };
}

function spawnOf(args: Rec): NonNullable<NonNullable<EntryFacts["call"]>["spawn"]> {
  const keep: Record<string, unknown> = {};
  for (const k of ["fork_context", "fork_turns", "agent_type", "task_name", "model", "reasoning_effort"]) if (args[k] !== undefined) keep[k] = args[k];
  const type = str(args["agent_type"]);
  const model = str(args["model"]);
  const mode = args["fork_turns"] !== undefined ? String(args["fork_turns"]) : args["fork_context"] === true ? "fork_context" : undefined;
  return { args: keep, ...(type !== undefined ? { type } : {}), ...(model !== undefined ? { model } : {}), promptWords: countWords(str(args["message"]) ?? ""), ...(mode !== undefined ? { mode } : {}) };
}

function callArtifacts(kind: string, name: string, args: Rec, rawInput: string | undefined): Artifact[] {
  const out: Artifact[] = [];
  if (kind === "shell") {
    const cmd = str(args["cmd"]) ?? str(args["command"]);
    if (cmd !== undefined) out.push(...shellArtifacts(cmd));
  } else if (name === "apply_patch" && rawInput !== undefined) out.push(...patchArtifacts(rawInput));
  else if (kind === "read" && str(args["path"]) !== undefined) out.push({ kind: "file", value: args["path"] as string, op: "read", method: "native" });
  else if (kind === "mcp") out.push({ kind: "mcp", value: name, method: "native" });
  else if (kind === "spawn" && str(args["agent_type"]) !== undefined) out.push({ kind: "subagent", value: args["agent_type"] as string, method: "native" });
  return out.length > 0 ? withRoles(mergeArtifacts(at(out))) : out;
}

function parseArgs(raw: unknown): Rec {
  if (typeof raw !== "string") return {};
  try {
    const v: unknown = JSON.parse(raw);
    return isRec(v) ? v : {};
  } catch { return {}; }
}

/** Peer agent path of a spawn's `task_name` (`k` → `/root/k`). */
const peerOf = (task: string): string => (task.startsWith("/") ? task : `/root/${task}`);

/**
 * The collaboration calls a code-mode `exec` script makes: one item-layer call each, at the script's entry (FR-TRNS-0114).
 * A spawn stays open until the `SubAgentActivity` item that starts its child; every other call is closed at once.
 */
function collabFacts(c: Ctx, execId: string | undefined, input: string): { runs: string[]; timeoutMs?: number } {
  const calls = collabCalls(input);
  let first: number | undefined;
  calls.forEach((x, n) => {
    const t = toolOf(x.fn, "collaboration", c.table);
    const id = execId !== undefined ? `${execId}#${n + 1}` : undefined;
    const timeout = num(x.args["timeout_ms"]);
    first ??= timeout;
    const f = newFact(c.type, {
      role: "tool_call", timeless: true,
      call: {
        ...(id !== undefined ? { id } : {}), tool: { raw: `collaboration__${x.fn}`, name: t.name, kind: t.kind, ns: "collaboration", layer: "item" },
        inputKey: inputKeyOf(x.args), ...(timeout !== undefined ? { timeoutMs: timeout } : {}),
      },
    });
    const call = f.call as NonNullable<EntryFacts["call"]>;
    if (t.kind === "spawn") {
      call.spawn = spawnOf(x.args);
      const task = str(x.args["task_name"]);
      if (task !== undefined && str(x.args["message"]) !== undefined) f.message = { dir: "sent", peer: peerOf(task) };
      if (str(x.args["agent_type"]) !== undefined) f.artifacts = withRoles([{ kind: "subagent", value: x.args["agent_type"] as string, method: "native", layer: "item" }]);
      if (id !== undefined) c.priv.codeSpawns.push({ id, ...(task !== undefined ? { path: peerOf(task) } : {}) });
    } else {
      if (t.kind === "message") {
        const to = str(x.args["target"]) ?? str(x.args["id"]);
        if (to !== undefined) { call.to = to; f.message = { dir: "sent", peer: to }; }
      }
      f.result = { ...(id !== undefined ? { callId: id } : {}), isError: false };
    }
    c.out.push(f);
  });
  return { runs: calls.map((x) => toolOf(x.fn, "collaboration", c.table).name), ...(first !== undefined ? { timeoutMs: first } : {}) };
}

/** `function_call`, `custom_tool_call`: the call layer (FR-TRNS-0036, 0073). */
function callFacts(c: Ctx, custom: boolean, fallbackName = "unknown"): void {
  const raw = str(c.p["name"]) ?? fallbackName;
  const t = toolOf(raw, str(c.p["namespace"]), c.table);
  const rawInput = custom ? str(c.p["input"]) : undefined;
  const args = custom ? {} : parseArgs(c.p["arguments"]);
  const id = str(c.p["call_id"]);
  const cmd = str(args["cmd"]) ?? str(args["command"]);
  const verb = t.kind === "shell" && cmd !== undefined ? shellVerbOf(cmd) : undefined;
  const timeout = num(args["timeout_ms"]) ?? num(args["timeout"]);
  const f = newFact(c.type, {
    role: "tool_call",
    call: {
      ...(id !== undefined ? { id } : {}), mc: openCall(c),
      tool: { raw: t.raw, name: t.name, kind: t.kind, ...(t.ns !== undefined ? { ns: t.ns } : {}), layer: "call" },
      inputKey: custom ? collapseSpace(rawInput ?? "") : inputKeyOf(args),
      ...(verb !== undefined ? { shellVerb: verb } : {}), ...(timeout !== undefined ? { timeoutMs: timeout } : {}),
    },
  });
  const call = f.call as NonNullable<EntryFacts["call"]>;
  const art = callArtifacts(t.kind, t.name, args, rawInput);
  if (art.length > 0) f.artifacts = art;
  if (t.kind === "spawn") {
    call.spawn = spawnOf(args);
    const task = str(args["task_name"]);
    if (task !== undefined && str(args["message"]) !== undefined) f.message = { dir: "sent", peer: task.startsWith("/") ? task : `/root/${task}` };
  }
  if (t.kind === "message") {
    const to = str(args["target"]) ?? str(args["id"]);
    if (to !== undefined) { call.to = to; f.message = { dir: "sent", peer: to }; }
  }
  if (t.kind === "plan") {
    const plan = planOf(args);
    if (plan) f.plan = plan;
  }
  c.out.push(f);
  // the script's own timeout is the first one its calls give (FR-TRNS-0078)
  const code = t.name === "exec" && rawInput !== undefined ? collabFacts(c, id, rawInput) : { runs: [] };
  const runs = code.runs;
  if (runs.length > 0) call.runs = runs;
  if (call.timeoutMs === undefined && code.timeoutMs !== undefined) call.timeoutMs = code.timeoutMs;
  if (id !== undefined) {
    c.priv.calls.set(id, { name: t.name, kind: t.kind, ...(runs.length > 0 ? { runs } : {}) });
    if (t.kind === "shell" || t.name === "exec") c.priv.execQueue.push(id);
    if (t.name === "apply_patch") c.priv.patchQueue.push(id);
  }
}

function spawnLinkOf(c: Ctx, id: string | undefined, text: string): string | undefined {
  if (text.startsWith("{")) {
    try {
      const v: unknown = JSON.parse(text);
      if (isRec(v) && str(v["agent_id"]) !== undefined) return v["agent_id"] as string;
    } catch { /* not JSON */ }
  }
  return id !== undefined ? c.priv.spawns.get(id) : undefined;
}

/** `*_output`: the result of a call (call layer, FR-TRNS-0073, 0075, 0079). */
function outputFacts(c: Ctx): void {
  const id = str(c.p["call_id"]);
  const known = id !== undefined ? c.priv.calls.get(id) : undefined;
  if (id !== undefined) {
    c.priv.calls.delete(id);
    const q = c.priv.execQueue.indexOf(id);
    if (q >= 0) c.priv.execQueue.splice(q, 1);
    const pq = c.priv.patchQueue.indexOf(id);
    if (pq >= 0) c.priv.patchQueue.splice(pq, 1);
  }
  const { text, chars, opaque } = outText(c.p["output"]);
  const failed = textFailed(text);
  // a code-mode script that waits returns the wait's result after its caption line (FR-TRNS-0114)
  let timedOut = known?.runs !== undefined && outputTimedOut(text);
  if (text.startsWith("{")) {
    try {
      const v: unknown = JSON.parse(text);
      timedOut ||= isRec(v) && v["timed_out"] === true;
    } catch { /* not JSON */ }
  }
  // item failures of this call take its output as their error text; the call itself then counts as no further signature (FR-TRNS-0079)
  const itemFails = id !== undefined ? (c.priv.itemFails.get(id) ?? 0) : 0;
  const itemErr = id !== undefined ? c.priv.itemErr.get(id) : undefined;
  if (id !== undefined) { c.priv.itemFails.delete(id); c.priv.itemErr.delete(id); }
  if (id !== undefined && c.priv.itemOwner === id) c.priv.itemOwner = undefined;
  // a call that did not fail itself (`Script completed`) takes the error line of its first failed item
  const err = failed ? errorLine(text) : itemFails > 0 ? (itemErr ?? errorLine(text)) : undefined;
  const link = known?.kind === "spawn" ? spawnLinkOf(c, id, text) : undefined;
  c.out.push(newFact(c.type, {
    role: "tool_result",
    result: {
      ...(id !== undefined ? { callId: id } : {}), ...(failed ? { failed: { method: "text-heuristic" as const } } : {}),
      ...(link !== undefined ? { spawnLink: link } : {}), outputChars: chars, ...(opaque > 0 ? { opaqueChars: opaque } : {}),
      ...(err !== undefined ? { errorText: err } : {}), ...(itemFails > 0 ? { itemFailures: itemFails } : {}), ...(timedOut ? { timedOut: true as const } : {}), isError: failed,
    },
  }));
}

/** `web_search_call`: a call with no output record. */
function searchFacts(c: Ctx): void {
  const a = isRec(c.p["action"]) ? c.p["action"] : {};
  const art: Artifact[] = [];
  const q = str(a["query"]) ?? (Array.isArray(a["queries"]) ? str(a["queries"][0]) : undefined);
  if (q !== undefined) art.push({ kind: "query", value: q, method: "native" });
  if (str(a["url"]) !== undefined) art.push({ kind: "url", value: a["url"] as string, method: "native" });
  const f = newFact(c.type, {
    role: "tool_call", call: { mc: openCall(c), tool: { raw: "web_search", name: "web_search", kind: "websearch", layer: "call" } },
  });
  if (art.length > 0) f.artifacts = at(art);
  c.out.push(f);
}

function agentMessage(c: Ctx): void {
  const author = str(c.p["author"]);
  const recipient = str(c.p["recipient"]);
  c.out.push(newFact(c.type, {
    role: "message",
    message: { dir: "received", ...(author !== undefined ? { peer: author, author } : {}), ...(recipient !== undefined ? { recipient } : {}) },
  }));
}

export function responseItem(c: Ctx, kind: string): void {
  switch (kind) {
    case "message": return messageFacts(c);
    case "reasoning": c.out.push(newFact(c.type, { role: "model_call", mc: openCall(c) })); return;
    case "function_call": return callFacts(c, false);
    case "custom_tool_call": return callFacts(c, true);
    case "tool_search_call": return callFacts(c, false, "tool_search");
    case "function_call_output":
    case "custom_tool_call_output":
    case "tool_search_output": return outputFacts(c);
    case "web_search_call": return searchFacts(c);
    case "agent_message": return agentMessage(c);
    default: c.out.push(newFact(c.type, { role: "metadata" }));
  }
}
