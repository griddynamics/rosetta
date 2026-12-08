/**
 * Facts of the VS Code copilot store. The replayed session is split into entries: one request-level entry (position
 * `<i>`, the request without its response) and one entry per response part (`<i>.<j>`). A part carrying
 * `subAgentInvocationId` belongs to the thread that id names. FR-TRNS-0036, 0042, 0050, 0052, 0066, 0068, 0069, 0073,
 * 0075, 0079, 0082-0084.
 */
import { copilotVscodeTable } from "../tables/copilot.js";
import { cpLen } from "../engine/measure.js";
import {
  type Rec, callArtifacts, firstLine, inputKeyOf, isRec, isoOfMs, newFact, num, parseArgs, planSnapshot, shellVerbOf, spawnOf, str,
  textShape, toolOf,
} from "./copilot-shared.js";
import type { EntryFacts, RawEntry, ThreadState } from "./types.js";

/** What a part needs from its request: the model call and arguments of each tool call, found by part index. */
export interface ReqInfo {
  index: number;
  id: string;
  /** Part index to the round that issued its tool call and the call's arguments. */
  rounds: Map<number, { round: number; args: Rec }>;
  /** Model calls of the request: its `toolCallRounds`, at least 1 when usage is recorded. */
  calls: number;
}

/** A raw entry with the hints `read` adds. `child`: this tool part spawned a subagent thread of this session. */
export interface VsEntry extends RawEntry { req?: ReqInfo; part?: number; child?: boolean }

const base = (id: string): string => id.replace(/__vscode-\d+$/, "");
/** Part tool ids whose round name is another word (`copilot_findTextInFiles` against `grep_search`), squashed. */
const ROUND_NAME: Record<string, string> = {
  findtextinfiles: "grepsearch", findfiles: "filesearch", listdirectory: "listdir", replacestring: "replacestringinfile",
  multireplacestring: "multireplacestringinfile", searchcodebase: "semanticsearch",
};
/** Tool names of the two sources differ in spelling (`copilot_readFile` against `read_file`): compare without prefix, case and separators. */
const squash = (n: string): string => {
  const s = n.replace(/^copilot_/, "").replace(/[^A-Za-z0-9]/g, "").toLowerCase();
  return ROUND_NAME[s] ?? s;
};

/**
 * Joins the tool parts of a request to the calls of its `toolCallRounds`: by call id (the round id may carry a
 * `__vscode-<n>` suffix), else, among the main-thread parts left over, per tool name in order when that tool has as many
 * parts as calls. Anything else stays unjoined (no arguments, no model call link).
 */
export function reqInfo(index: number, req: Rec): ReqInfo {
  const meta = isRec(req["result"]) && isRec(req["result"]["metadata"]) ? req["result"]["metadata"] : {};
  const list = Array.isArray(meta["toolCallRounds"]) ? meta["toolCallRounds"] : [];
  const calls: Array<{ id?: string; name: string; round: number; args: Rec; used?: true }> = [];
  list.forEach((rd, round) => {
    for (const tc of isRec(rd) && Array.isArray(rd["toolCalls"]) ? rd["toolCalls"] : []) {
      if (!isRec(tc)) continue;
      const id = str(tc["id"]);
      calls.push({ ...(id !== undefined ? { id: base(id) } : {}), name: str(tc["name"]) ?? "", round, args: parseArgs(tc["arguments"]) });
    }
  });
  const parts = (Array.isArray(req["response"]) ? req["response"] : []).map((p, j) => ({ p, j })).filter(({ p }) => isRec(p) && p["kind"] === "toolInvocationSerialized");
  const rounds = new Map<number, { round: number; args: Rec }>();
  const left: typeof parts = [];
  for (const x of parts) {
    const id = str((x.p as Rec)["toolCallId"]);
    const hit = id !== undefined ? calls.find((c) => c.id === id && c.used !== true) : undefined;
    if (hit) { hit.used = true; rounds.set(x.j, { round: hit.round, args: hit.args }); }
    else if ((x.p as Rec)["subAgentInvocationId"] === undefined) left.push(x);
  }
  const byName = <T>(list: T[], name: (x: T) => string): Map<string, T[]> => {
    const m = new Map<string, T[]>();
    for (const x of list) (m.get(name(x)) ?? m.set(name(x), []).get(name(x))!).push(x);
    return m;
  };
  const restBy = byName(calls.filter((c) => c.used !== true), (c) => squash(c.name));
  for (const [name, ps] of byName(left, (x) => squash(str((x.p as Rec)["toolId"]) ?? ""))) {
    const cs = restBy.get(name);
    if (cs?.length === ps.length) ps.forEach((x, k) => rounds.set(x.j, { round: cs[k]!.round, args: cs[k]!.args }));
  }
  return { index, id: str(req["requestId"]) ?? `request${index}`, rounds, calls: list.length };
}

interface VsPriv { session: { version?: string; model?: string } }
const privOf = (st: ThreadState): VsPriv => ((st.priv ??= { session: {} }) as VsPriv);

const mcKey = (info: ReqInfo, n: number): string => `${info.id}:${n}`;

function modelOf(req: Rec): string | undefined {
  const id = str(req["modelId"]);
  const meta = isRec(req["result"]) && isRec(req["result"]["metadata"]) ? req["result"]["metadata"] : {};
  const resolved = str(meta["resolvedModel"]);
  return id === "auto" || id === undefined ? (resolved ?? id) : id;
}

function ruleFacts(req: Rec, out: EntryFacts[]): void {
  const vars = isRec(req["variableData"]) && Array.isArray(req["variableData"]["variables"]) ? req["variableData"]["variables"] : [];
  for (const v of vars) {
    if (!isRec(v)) continue;
    if (v["kind"] === "promptFile") {
      const value = isRec(v["value"]) ? str(v["value"]["path"]) : undefined;
      const path = value ?? str(v["id"])?.replace(/^file:\/\//, "");
      if (path !== undefined) out.push(newFact("request", { role: "metadata", rule: { path }, instruction: { kind: "rule", name: path, chars: 0 } }));
    } else if (v["kind"] === "promptText" && str(v["value"]) !== undefined) {
      out.push(newFact("request", { role: "metadata", instruction: { kind: "rule", name: str(v["name"]) ?? "custom instructions", chars: cpLen(v["value"] as string) } }));
    }
  }
}

function requestFacts(r: Rec, info: ReqInfo, st: ThreadState): EntryFacts[] {
  const p = privOf(st);
  const res = isRec(r["result"]) ? r["result"] : {};
  const meta = isRec(res["metadata"]) ? res["metadata"] : {};
  const timings = isRec(res["timings"]) ? res["timings"] : {};
  const usage = isRec(res["usage"]) ? res["usage"] : {};
  const model = modelOf(r);
  const version = isRec(r["agent"]) ? str(r["agent"]["extensionVersion"]) : undefined;
  const s: NonNullable<EntryFacts["session"]> = {};
  if (model !== undefined && p.session.model !== model) { p.session.model = model; s.model = model; }
  if (version !== undefined && p.session.version !== version) { p.session.version = version; s.version = version; }
  const prompt = isRec(r["message"]) ? (str(r["message"]["text"]) ?? "") : "";
  const first = newFact("request", { role: "prompt", turn: { start: { prompt, key: info.id } }, ...(Object.keys(s).length > 0 ? { session: s } : {}) });
  const out: EntryFacts[] = [first];
  const ts = num(r["timestamp"]);
  const iso = ts !== undefined ? isoOfMs(ts) : undefined;
  const input = num(meta["promptTokens"]) ?? num(usage["promptTokens"]) ?? num(r["promptTokens"]);
  const output = num(meta["outputTokens"]) ?? num(usage["completionTokens"]) ?? num(r["completionTokens"]);
  const hasUsage = input !== undefined || output !== undefined;
  const calls = Math.max(info.calls, hasUsage ? 1 : 0);
  for (let n = 0; n < calls; n++) {
    const f = newFact("request", { role: "model_call", mc: mcKey(info, n) });
    if (n === 0 && hasUsage) {
      f.tokens = {
        key: mcKey(info, 0), ...(model !== undefined ? { model } : {}), ...(input !== undefined ? { input, context: input } : {}),
        ...(output !== undefined ? { output } : {}),
      };
    }
    out.push(f);
  }
  const total = num(timings["totalElapsed"]);
  const progress = num(timings["firstProgress"]);
  if (total !== undefined || progress !== undefined) {
    out.push(newFact("request", { role: "metadata", durations: { ...(total !== undefined ? { request_total_ms: total } : {}), ...(progress !== undefined ? { ttft_ms: progress } : {}) } }));
  }
  ruleFacts(r, out);
  const canceled = r["isCanceled"] === true;
  const err = isRec(res["errorDetails"]) ? res["errorDetails"] : isRec(r["errorDetails"]) ? r["errorDetails"] : undefined;
  if (canceled) first.intervention = { kind: "interrupt", method: "format" };
  // the error text of a failed request is no tool failure and gives no turn signature (FR-TRNS-0079 names codex and cursor turn ends only)
  out.push(newFact("request", {
    role: "metadata",
    turn: { end: { key: info.id, ...(canceled ? { status: "canceled" as const } : err !== undefined ? { status: "failed" as const } : {}), ...(total !== undefined ? { duration_ms: total } : {}) } },
  }));
  first.discriminators = [["kind", "request"]];
  if (iso !== undefined) {
    // the response is timed at its completion (`modelState.completedAt`, else start + elapsed), so the time between
    // the start and the completion is model time and the wait for the next prompt starts at the completion
    const done = isRec(r["modelState"]) ? num(r["modelState"]["completedAt"]) : undefined;
    const endMs = done ?? (ts !== undefined && total !== undefined ? ts + total : undefined);
    const endIso = endMs !== undefined && ts !== undefined && endMs >= ts ? isoOfMs(endMs) : iso;
    for (const f of out) f.time = { iso: f === first || f.role === "metadata" && f.rule !== undefined ? iso : endIso };
  }
  return out;
}

const textOf = (items: unknown): string =>
  (Array.isArray(items) ? items : []).flatMap((x) => (isRec(x) ? [str(x["value"]) ?? str(x["text"]) ?? ""] : typeof x === "string" ? [x] : [])).join("\n");

function toolFacts(e: VsEntry, part: Rec, info: ReqInfo, out: EntryFacts[]): void {
  const raw = str(part["toolId"]) ?? "unknown";
  const id = str(part["toolCallId"]);
  const tsd = isRec(part["toolSpecificData"]) ? part["toolSpecificData"] : {};
  const sub = tsd["kind"] === "subagent";
  const t = toolOf(sub && !copilotVscodeTable.toolKinds[raw] ? "runSubagent" : raw, copilotVscodeTable);
  const found = e.part !== undefined ? info.rounds.get(e.part) : undefined;
  const args: Rec = { ...(found?.args ?? {}) };
  const line = isRec(tsd["commandLine"]) ? str(tsd["commandLine"]["original"]) : undefined;
  if (str(args["command"]) === undefined && line !== undefined) args["command"] = line;
  const cmd = str(args["command"]);
  const verb = t.kind === "shell" && cmd !== undefined ? shellVerbOf(cmd) : undefined;
  const mc = found !== undefined ? mcKey(info, found.round) : undefined;
  const f = newFact("toolInvocationSerialized", {
    role: "tool_call",
    call: {
      ...(id !== undefined ? { id } : {}), ...(mc !== undefined ? { mc } : {}),
      tool: { raw, name: t.name, kind: t.kind, ...(t.ns !== undefined ? { ns: t.ns } : {}), layer: "call" },
      // an unjoined part with no raw input has no recorded input: no identity key, so it never counts as an identical call
      ...(Object.keys(args).length > 0 || tsd["rawInput"] !== undefined ? { inputKey: inputKeyOf(Object.keys(args).length > 0 ? args : tsd["rawInput"]) } : {}), ...(verb !== undefined ? { shellVerb: verb } : {}),
    },
  });
  const art = callArtifacts(t, args, copilotVscodeTable);
  if (art.length > 0) f.artifacts = art;
  if (sub) (f.call as NonNullable<EntryFacts["call"]>).spawn = spawnOf(str(tsd["agentName"]), str(tsd["prompt"]));
  if (tsd["kind"] === "todoList") f.plan = planSnapshot(tsd["todoList"]);
  else if (t.kind === "plan" && Array.isArray(args["todoList"])) f.plan = planSnapshot(args["todoList"]);
  if (part["isConfirmed"] === undefined || part["isConfirmed"] === false) f.intervention = { kind: "rejected_call", method: "heuristic" };
  out.push(f);
  if (part["isComplete"] !== true) return;
  const rd = isRec(part["resultDetails"]) ? part["resultDetails"] : undefined;
  const term = isRec(tsd["terminalCommandOutput"]) ? str(tsd["terminalCommandOutput"]["text"]) : undefined;
  const text = rd !== undefined && Array.isArray(rd["output"]) ? textOf(rd["output"]) : (term ?? (sub ? str(tsd["result"]) : undefined));
  const failed = rd?.["isError"] === true;
  const err = failed && text !== undefined ? firstLine(text) : undefined;
  out.push(newFact("toolInvocationSerialized", {
    role: "tool_result",
    result: {
      ...(id !== undefined ? { callId: id } : {}), ...(failed ? { failed: { method: "format" as const } } : {}),
      ...(e.child === true && id !== undefined ? { spawnLink: id } : {}), ...(text !== undefined ? { outputChars: cpLen(text) } : {}),
      ...(err !== undefined ? { errorText: err } : {}), isError: failed,
    },
  }));
}

function partFacts(e: VsEntry, r: Rec, info: ReqInfo): EntryFacts[] {
  const kind = str(r["kind"]) ?? "markdown";
  const out: EntryFacts[] = [];
  let disc: Array<[string, string]> = [["kind", kind]];
  switch (kind) {
    case "markdown": {
      const f = newFact(kind, { role: "model_call" });
      const v = str(r["value"]);
      if (v !== undefined && v.trim() !== "") f.assistantText = textShape(v);
      out.push(f);
      break;
    }
    case "thinking": out.push(newFact(kind, { role: "model_call" })); break;
    case "toolInvocationSerialized": {
      toolFacts(e, r, info, out);
      const sk = isRec(r["toolSpecificData"]) ? str(r["toolSpecificData"]["kind"]) : undefined;
      if (sk !== undefined) disc = [...disc, ["toolSpecificData.kind", sk]];
      break;
    }
    case "hook": {
      const event = str(r["hookType"]) ?? "unknown";
      out.push(newFact(kind, { role: "hook", hook: { event } }));
      const msg = str(r["systemMessage"]);
      if (msg !== undefined && msg !== "") out.push(newFact(kind, { role: "metadata", instruction: { kind: "hook_context", chars: cpLen(msg) } }));
      break;
    }
    default: out.push(newFact(kind, { role: "metadata" }));
  }
  (out[0] as EntryFacts).discriminators = disc;
  return out;
}

export function vsFacts(e: VsEntry, st: ThreadState): EntryFacts[] {
  const r = e.record;
  if (!isRec(r) || e.req === undefined) return [newFact("unknown", { role: "metadata" })];
  return e.part !== undefined ? partFacts(e, r, e.req) : requestFacts(r, e.req, st);
}
