/** User and assistant records of the claude store. FR-TRNS-0066, 0068, 0073, 0075, 0078, 0079, 0084. */
import { countWords, cpLen } from "../engine/measure.js";
import { type Ctx, type Group, isCopied, newFact } from "./claude-state.js";
import {
  type Rec, callArtifacts, firstLine, inputKeyOf, isRec, resultChars, shellVerbOf, skillNameFromBody, str, textOf, textShape,
  toolOf,
} from "./claude-content.js";
import type { EntryFacts } from "./types.js";

const num = (v: unknown): number | undefined => (typeof v === "number" ? v : undefined);

const sum = (a: number | undefined, b: number | undefined): number | undefined => (a === undefined && b === undefined ? undefined : (a ?? 0) + (b ?? 0));

/**
 * The iterations of one usage block: the caller's own requests (`message`) and the advisor sub-calls (`advisor_message`).
 * The top-level classes already sum the caller's requests only, so a call that made two requests (one each side of an advisor
 * call) shows twice its context there. Context and cache reuse follow the last request; advisor tokens are kept apart.
 */
function iterationsOf(u: Rec): { request?: NonNullable<NonNullable<EntryFacts["tokens"]>["request"]>; advisor?: NonNullable<NonNullable<EntryFacts["tokens"]>["advisor"]> } {
  const list = Array.isArray(u["iterations"]) ? u["iterations"].filter(isRec) : [];
  const own = list.filter((i) => i["type"] === "message");
  const adv = list.filter((i) => i["type"] === "advisor_message");
  const out: ReturnType<typeof iterationsOf> = {};
  const last = own[own.length - 1];
  if (last && own.length > 1) {
    const input = num(last["input_tokens"]);
    const read = num(last["cache_read_input_tokens"]);
    const write = num(last["cache_creation_input_tokens"]);
    out.request = { ...(input !== undefined ? { input } : {}), ...(read !== undefined ? { cache_read: read } : {}), ...(write !== undefined ? { cache_write: write } : {}) };
  }
  if (adv.length > 0) {
    const a: NonNullable<ReturnType<typeof iterationsOf>["advisor"]> = { calls: adv.length };
    const model = str(adv[0]?.["model"]);
    if (model !== undefined) a.model = model;
    for (const [k, f] of [["input", "input_tokens"], ["output", "output_tokens"], ["cache_read", "cache_read_input_tokens"], ["cache_write", "cache_creation_input_tokens"]] as const) {
      let v: number | undefined;
      for (const i of adv) v = sum(v, num(i[f]));
      if (v !== undefined) a[k] = v;
    }
    out.advisor = a;
  }
  return out;
}

/** Fact with the group's usage, positioned at the group's last record (peak context refs). */
export function groupFact(g: Group): EntryFacts {
  const u = g.usage;
  const input = num(u["input_tokens"]);
  const read = num(u["cache_read_input_tokens"]);
  const write = num(u["cache_creation_input_tokens"]);
  const output = num(u["output_tokens"]);
  const hour = isRec(u["cache_creation"]) ? num(u["cache_creation"]["ephemeral_1h_input_tokens"]) : undefined;
  const it = iterationsOf(u);
  const r = it.request;
  const context = (r ? r.input : input) ?? 0;
  const ctx = context + ((r ? r.cache_read : read) ?? 0) + ((r ? r.cache_write : write) ?? 0);
  return newFact("assistant", [], {
    role: "model_call", pos: g.pos,
    tokens: {
      key: g.id, ...(g.model !== undefined ? { model: g.model } : {}), ...(input !== undefined ? { input } : {}),
      ...(read !== undefined ? { cache_read: read } : {}), ...(write !== undefined ? { cache_write: write } : {}), ...(hour !== undefined ? { cache_write_1h: hour } : {}),
      ...(output !== undefined ? { output } : {}), context: ctx,
      ...(r ? { request: r } : {}), ...(it.advisor ? { advisor: it.advisor } : {}),
    },
  });
}

function planOf(name: string, input: Rec): EntryFacts["plan"] | undefined {
  if (name === "TodoWrite" && Array.isArray(input["todos"])) {
    const items = input["todos"].filter(isRec).map((t) => ({ text: str(t["content"]) ?? str(t["activeForm"]) ?? "", status: str(t["status"]) ?? "pending" }));
    return { mode: "snapshot", items };
  }
  const id = name === "TaskUpdate" ? (str(input["taskId"]) ?? (num(input["taskId"]) !== undefined ? String(input["taskId"]) : undefined)) : undefined;
  if (id !== undefined) return { mode: "event", op: "update", id, ...(str(input["status"]) !== undefined ? { status: input["status"] as string } : {}) };
  return undefined;
}

function callFact(c: Ctx, b: Rec, mc: string | undefined): EntryFacts {
  const raw = str(b["name"]) ?? "unknown";
  const input = isRec(b["input"]) ? b["input"] : {};
  const id = str(b["id"]);
  const t = toolOf(raw, c.table);
  const verb = t.kind === "shell" && str(input["command"]) !== undefined ? shellVerbOf(input["command"] as string) : undefined;
  const timeout = num(input["timeout_ms"]) ?? num(input["timeout"]);
  const f = newFact("assistant", [], {
    role: "tool_call",
    call: {
      ...(id !== undefined ? { id } : {}), ...(mc !== undefined ? { mc } : {}),
      tool: { raw: t.raw, name: t.name, kind: t.kind, ...(t.ns !== undefined ? { ns: t.ns } : {}), layer: "call" },
      inputKey: inputKeyOf(input), ...(verb !== undefined ? { shellVerb: verb } : {}), ...(timeout !== undefined ? { timeoutMs: timeout } : {}),
    },
  });
  const call = f.call as NonNullable<EntryFacts["call"]>;
  if (t.kind === "skill") {
    if (id !== undefined && str(input["skill"]) !== undefined) c.p.skills.set(id, { name: input["skill"] as string, pos: c.e.pos });
  } else {
    const art = callArtifacts(t, input, c.table);
    if (art.length > 0) f.artifacts = art;
  }
  if (t.kind === "spawn") {
    if (id !== undefined) c.p.spawns.add(id);
    const type = str(input["subagent_type"]);
    const model = str(input["model"]);
    const args: Record<string, unknown> = {};
    for (const k of ["subagent_type", "run_in_background", "model"]) if (input[k] !== undefined) args[k] = input[k];
    call.spawn = {
      args, ...(type !== undefined ? { type } : {}), ...(model !== undefined ? { model } : {}),
      promptWords: countWords(str(input["prompt"]) ?? ""), ...(type === "fork" ? { mode: "fork" } : {}),
    };
  }
  if (t.kind === "message") {
    const to = str(input["to"]);
    if (to !== undefined) { call.to = to; f.message = { dir: "sent", peer: to }; }
  }
  const plan = planOf(t.name, input);
  if (plan) f.plan = plan;
  if (t.name === "TaskCreate" && id !== undefined && str(input["subject"]) !== undefined) c.p.creates.set(id, input["subject"] as string);
  return f;
}

export function assistantFacts(c: Ctx): void {
  const msg = isRec(c.r["message"]) ? c.r["message"] : {};
  const content = Array.isArray(msg["content"]) ? msg["content"].filter(isRec) : [];
  const primary = newFact("assistant", [], { role: "model_call" });
  const think = num(c.r["thinkingDurationMs"]);
  if (think !== undefined) primary.durations = { thinking_ms: think };
  c.out.push(primary);
  const model = str(msg["model"]);
  if (model === "<synthetic>") {
    primary.apiError = true;
    return;
  }
  const id = str(msg["id"]) ?? `pos${c.e.pos}`;
  const usage = isRec(msg["usage"]) ? msg["usage"] : undefined;
  const late: EntryFacts[] = [];
  if (usage) {
    const g = c.p.group;
    if (g && g.id !== id && !isCopied(c.p, g.pos)) late.push(groupFact(g));
    c.p.group = { id, model, usage, pos: c.e.pos };
    primary.mc = id;
  }
  for (const b of content) {
    if (b["type"] === "tool_use") c.out.push(callFact(c, b, usage ? id : undefined));
    else if (b["type"] === "server_tool_use" && str(b["name"]) !== undefined && c.table.toolKinds[str(b["name"]) as string] !== undefined) {
      // a server tool the table declares (advisor): a call, answered by a result block of the same record
      // its input (often empty) is its identical-call key like any tool's (FR-TRNS-0078: tool plus canonical JSON input)
      c.out.push(callFact(c, b, usage ? id : undefined));
    } else if (b["type"] === "advisor_tool_result") {
      const callId = str(b["tool_use_id"]);
      const n = isRec(b["content"]) ? (str(b["content"]["encrypted_content"]) ?? "").length : resultChars(b["content"]).chars;
      c.out.push(newFact("assistant", [], {
        role: "tool_result",
        result: { ...(callId !== undefined ? { callId } : {}), ...(n > 0 ? { opaqueChars: n } : {}), isError: false },
      }));
    }
    else if (b["type"] === "text" && str(b["text"]) !== undefined && (b["text"] as string).trim() !== "") {
      c.out.push(newFact("assistant", [], { role: "model_call", assistantText: textShape(b["text"] as string) }));
    }
  }
  c.out.push(...late);
}

const TAG = /^\s*<([a-z][\w-]*)[ >]/;

function injectedLabel(c: Ctx, key: string): string {
  return c.table.injectedKinds[key] ?? key;
}

/** Output stored outside the transcript, kept as a pointer (FR-TRNS-0022). */
function persistedOf(tu: Rec | undefined): Pick<NonNullable<EntryFacts["result"]>, "persisted"> {
  const path = str(tu?.["persistedOutputPath"]);
  if (path === undefined) return {};
  return { persisted: { path, ...(num(tu?.["persistedOutputSize"]) !== undefined ? { size: tu?.["persistedOutputSize"] as number } : {}) } };
}

/** The child agent id a spawn result's text names. */
const AGENT_LINE = /(?:^|\n)agentId: ([A-Za-z0-9_-]+)/;

function resultFacts(c: Ctx, blocks: Rec[]): void {
  const tu = isRec(c.r["toolUseResult"]) ? c.r["toolUseResult"] : undefined;
  const deny = str(c.r["toolDenialKind"]);
  const pd = isRec(c.r["permissionDecision"]) ? c.r["permissionDecision"] : undefined;
  const rejected = pd?.["decision"] === "reject";
  let first = true;
  for (const b of blocks) {
    const id = str(b["tool_use_id"]);
    const failed = b["is_error"] === true;
    const { chars, opaque } = resultChars(b["content"]);
    const err = failed ? firstLine(textOf(b["content"])) : undefined;
    // a nested subagent's result records no toolUseResult: its text names the child on an `agentId:` line (FR-TRNS-0126)
    const spawned = id !== undefined && c.p.spawns.delete(id);
    const link = str(tu?.["agentId"]) ?? (spawned ? AGENT_LINE.exec(textOf(b["content"]))?.[1] : undefined);
    const f = newFact("user", [], {
      role: "tool_result",
      result: {
        ...(id !== undefined ? { callId: id } : {}), ...(failed ? { failed: { method: "format" as const } } : {}),
        ...(link !== undefined ? { spawnLink: link } : {}), outputChars: chars, ...(opaque > 0 ? { opaqueChars: opaque } : {}),
        ...(err !== undefined ? { errorText: err } : {}), ...(tu?.["timedOutAfterMs"] !== undefined ? { timedOut: true as const } : {}),
        isError: failed, ...persistedOf(tu),
      },
    });
    if (first) {
      first = false;
      const edits = isRec(tu?.["bashEditDiff"]) && Array.isArray(tu?.["bashEditDiff"]["changedFiles"]) ? (tu["bashEditDiff"]["changedFiles"] as unknown[]) : [];
      const paths = edits.map((x) => (typeof x === "string" ? x : isRec(x) ? str(x["path"]) : undefined)).filter((x): x is string => x !== undefined);
      if (paths.length > 0) f.artifacts = paths.map((value) => ({ kind: "file" as const, value, op: "edit" as const, method: "format" as const }));
      if (deny !== undefined || rejected) f.block = { kind: "permission_denial" };
      if (deny === "user-rejected" || (rejected && String(pd?.["source"] ?? "").startsWith("user"))) f.intervention = { kind: "rejected_call", method: "format" };
      if (c.r["interruptedMessageId"] !== undefined) f.intervention = { kind: "interrupt", method: "format" };
    }
    const subject = id !== undefined ? c.p.creates.get(id) : undefined;
    if (id !== undefined) c.p.creates.delete(id);
    const taskId = isRec(tu?.["task"]) ? (tu["task"]["id"] as unknown) : undefined;
    if (subject !== undefined && (typeof taskId === "string" || typeof taskId === "number")) {
      f.plan = { mode: "event", op: "create", id: String(taskId), text: subject };
    }
    c.out.push(f);
  }
}

const INTERRUPT_MARKER = /^\s*\[Request interrupted by user[^\]\n]*\]\s*$/;
const INTERRUPT_START = /^\s*\[Request interrupted by user[^\]\n]*\]/;

/** The injected-input facts of a non-prompt user record (meta, peer, task notification, tagged strings). */
function injectedFacts(c: Ctx, label: string, text: string, textInterrupt = false): void {
  const f = newFact("user", [], { role: "injected", turn: { injected: injectedLabel(c, label) } });
  const o = isRec(c.r["origin"]) ? c.r["origin"] : undefined;
  if (o?.["kind"] === "peer") {
    f.role = "message";
    f.message = { dir: "received", ...(str(o["from"]) !== undefined ? { peer: o["from"] as string } : {}) };
  }
  if (c.r["interruptedMessageId"] !== undefined) f.intervention = { kind: "interrupt", method: "format" };
  else if (textInterrupt) f.intervention = { kind: "interrupt", method: "text-heuristic" };
  const toolId = str(c.r["sourceToolUseID"]);
  const body = c.r["isMeta"] === true && text.startsWith("Base directory for this skill");
  if (body) bodyFacts(c, f, toolId, text);
  else c.out.push(f);
}

/** A skill body: one load, with its characters, positioned at the Skill call when that call is known (FR-TRNS-0082, 0087). */
function bodyFacts(c: Ctx, f: EntryFacts, toolId: string | undefined, text: string): void {
  f.turn = { injected: injectedLabel(c, "skill") };
  c.out.push(f);
  const pending = toolId !== undefined ? c.p.skills.get(toolId) : undefined;
  const name = pending?.name ?? skillNameFromBody(text);
  if (toolId !== undefined) c.p.skills.delete(toolId);
  if (name === undefined) return;
  c.out.push(newFact("user", [], {
    role: "metadata", ...(pending ? { pos: pending.pos } : {}),
    skill: { name, state: "loaded" }, instruction: { kind: "skill", name, chars: cpLen(text) },
  }));
}

export function userFacts(c: Ctx): void {
  const n = c.out.length;
  userRecordFacts(c);
  const msg = isRec(c.r["message"]) ? c.r["message"] : {};
  const blocks = Array.isArray(msg["content"]) ? msg["content"].filter(isRec) : [];
  // a user record with no tool result is one user record of the thread (FR-TRNS-0111), whatever it injects
  if (!blocks.some((b) => b["type"] === "tool_result") && c.out.length > n) c.out[n]!.userRecord = true;
}

function userRecordFacts(c: Ctx): void {
  const msg = isRec(c.r["message"]) ? c.r["message"] : {};
  const content = msg["content"];
  const blocks = Array.isArray(content) ? content.filter(isRec) : [];
  const results = blocks.filter((b) => b["type"] === "tool_result");
  const text = textOf(content);
  const origin = isRec(c.r["origin"]) ? str(c.r["origin"]["kind"]) : undefined;
  if (origin !== undefined && !c.sidechain) c.st.flags["hasOrigin"] = true;
  if (results.length > 0) return resultFacts(c, results);
  const meta = c.r["isMeta"] === true;
  // the marker record Claude writes on a user interrupt; `interruptedMessageId` is on only some of them (FR-TRNS-0084)
  const markerOnly = INTERRUPT_MARKER.test(text);
  const interrupt = c.r["interruptedMessageId"] !== undefined || markerOnly;
  if (c.r["isCompactSummary"] === true) return injectedFacts(c, "compaction-summary", text);
  if (meta || interrupt || (origin !== undefined && origin !== "human" && !c.sidechain)) {
    return injectedFacts(c, interrupt ? "interrupt" : (origin ?? "meta"), text, markerOnly);
  }
  const tag = TAG.exec(text)?.[1];
  const start = (extra: Partial<NonNullable<Extract<EntryFacts["turn"], { start: unknown }>["start"]>>): void => {
    const f = newFact("user", [], { role: "prompt", turn: { start: { prompt: text, ...extra } } });
    const o = isRec(c.r["origin"]) ? c.r["origin"] : undefined;
    if (o?.["kind"] === "peer") f.message = { dir: "received", ...(str(o["from"]) !== undefined ? { peer: o["from"] as string } : {}) };
    // a prompt typed on top of the interrupt marker is still a prompt, and the interrupt is counted
    if (INTERRUPT_START.test(text)) f.intervention = { kind: "interrupt", method: "text-heuristic" };
    c.out.push(f);
  };
  if (c.sidechain) return start({});
  if (origin === "human") return start({ origin });
  // a headless prompt records no origin, only `turnOrigin: sdk`; a slash command opens with `<command-message>` (FR-TRNS-0115)
  if (origin === undefined && c.r["turnOrigin"] === "sdk") return start({ origin: "sdk" });
  if (tag === "command-message") return start({});
  if (tag !== undefined) return injectedFacts(c, tag, text);
  start({ fallback: true });
}
