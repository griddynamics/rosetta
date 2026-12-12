/**
 * Records of the cursor store as facts: user records (prompts, wrappers, skills), assistant records (text, tool calls),
 * `turn_ended`. No ids, results, usage or timestamps keys exist: calls are never paired, tokens and model are omitted.
 * FR-TRNS-0036, 0050, 0052, 0059, 0066, 0069, 0070, 0073, 0079, 0080, 0082, 0084-0087.
 */
import { countWords } from "../engine/measure.js";
import {
  type Plan, type Rec, type ToolInfo, argsOf, callArtifacts, firstLine, inputKeyOf, isRec, leadingTag, shellVerbOf, skillBlock, stampOf,
  str, textShape, todoItems, toolOf, userQuery, userText, workInput, wrapperTags,
} from "./cursor-content.js";
import type { AgentTable, EntryFacts, ThreadState } from "./types.js";

/** Per-thread dialect state. */
export interface CursorPriv {
  /** Kind of the previous record (`user-prompt` for a prompt): two prompts in a row mean a queued prompt. */
  prev?: string;
  /** Plan item ids already seen, to tell a created item from an updated one when a merge call lists only some. */
  plan: Set<string>;
}

export function privOf(st: ThreadState): CursorPriv {
  if (!st.priv) st.priv = { plan: new Set() } satisfies CursorPriv;
  return st.priv as CursorPriv;
}

const num = (v: unknown): number | undefined => (typeof v === "number" ? v : undefined);

function fact(extra: Partial<EntryFacts>): EntryFacts {
  return { type: "", discriminators: [], ...extra };
}

/** Discriminators of a message record: `role`, then the distinct content part types (FR-TRNS-0036). */
function messageDisc(r: Rec, role: string): Array<[string, string]> {
  const d: Array<[string, string]> = [["role", role]];
  const m = r["message"];
  const content = isRec(m) ? m["content"] : undefined;
  const seen = new Set<string>();
  if (Array.isArray(content)) {
    for (const b of content) {
      const t = isRec(b) ? str(b["type"]) : undefined;
      if (t !== undefined && !seen.has(t)) { seen.add(t); d.push(["message.content[].type", t]); }
    }
  }
  return d;
}

/** One `turn_ended` record: the end of a turn with its status and error text (FR-TRNS-0073, 0079, 0084). */
export function turnEndedFacts(r: Rec): EntryFacts[] {
  const s = str(r["status"]);
  const status = s === "success" ? "ok" : s === "error" ? "failed" : s === "aborted" ? "aborted" : undefined;
  const error = str(r["error"]);
  const text = error !== undefined ? firstLine(error) : undefined;
  const f = fact({
    type: "turn_ended", discriminators: [["type", "turn_ended"]], role: "metadata",
    turn: { end: { ...(status !== undefined ? { status } : {}), ...(text !== undefined ? { errorText: text } : {}) } },
  });
  // text-heuristic: the harness writes "User aborted ..." for a user stop (FR-TRNS-0084)
  if (text !== undefined && /^User aborted/.test(text)) f.intervention = { kind: "interrupt", method: "text-heuristic" };
  return [f];
}

/** Injected wrapper facts of a prompt record (tags other than the timestamp and the query), then the skill load. */
function wrapperFacts(text: string, label: (tag: string) => string, skip: ReadonlySet<string>): EntryFacts[] {
  const out: EntryFacts[] = [];
  for (const tag of wrapperTags(text)) {
    if (!skip.has(tag)) out.push(fact({ role: "injected", turn: { injected: label(tag) } }));
  }
  const sk = skillBlock(text);
  if (sk) {
    if (sk.names.length === 0) {
      out.push(fact({ role: "metadata", skill: { state: "loaded" }, instruction: { kind: "skill", chars: sk.chars } }));
    }
    for (const name of sk.names) {
      out.push(fact({
        role: "metadata", skill: { name, state: "loaded" }, instruction: { kind: "skill", name, chars: Math.round(sk.chars / sk.names.length) },
      }));
    }
  }
  return out;
}

/** A user record: a prompt when it holds `<user_query>`, else a wrapper (injected) or, with no tag at all, a fallback prompt. */
export function userFacts(r: Rec, p: CursorPriv, table: AgentTable): EntryFacts[] {
  const text = userText(r);
  const label = (tag: string): string => table.injectedKinds[tag] ?? tag;
  const stamp = stampOf(text);
  const time: Partial<EntryFacts> = stamp ? { time: { iso: stamp.iso, offset: stamp.offset, approx: true } } : {};
  const query = userQuery(text);
  const queued = p.prev === "user-prompt";
  const out: EntryFacts[] = [];
  if (text.trim() === "") {
    out.push(fact({ role: "metadata" }));
  } else if (query !== undefined) {
    const f = fact({ role: "prompt", turn: { start: { prompt: query } }, ...time });
    if (queued) f.intervention = { kind: "mid_turn_message", method: "heuristic" };
    out.push(f, ...wrapperFacts(text, label, new Set(["timestamp", "user_query"])));
  } else if (leadingTag(text) !== undefined || wrapperTags(text).length > 0) {
    const tag = leadingTag(text) ?? (wrapperTags(text)[0] as string);
    out.push(fact({ role: "injected", turn: { injected: label(tag) }, ...time }));
    out.push(...wrapperFacts(text, label, new Set(["timestamp", tag])));
  } else {
    const f = fact({ role: "prompt", turn: { start: { prompt: text, fallback: true } }, ...time });
    if (queued) f.intervention = { kind: "mid_turn_message", method: "heuristic" };
    out.push(f);
  }
  (out[0] as EntryFacts).discriminators = messageDisc(r, "user");
  (out[0] as EntryFacts).type = "user";
  return out;
}

function planFacts(t: ToolInfo, work: Rec, p: CursorPriv): { plan?: Plan; extra: EntryFacts[] } {
  const items = todoItems(work);
  if (t.kind !== "plan" || items === undefined) return { extra: [] };
  // `merge` arrives as a boolean or as the string "true"/"false" (FR-TRNS-0086)
  if (work["merge"] !== true && work["merge"] !== "true") {
    p.plan.clear();
    for (const i of items) if (i.id !== undefined) p.plan.add(i.id);
    return { plan: { mode: "snapshot", items }, extra: [] };
  }
  // a merge call lists only the changed items: one create or update event per item, id-less items cannot be tracked
  const events: Plan[] = [];
  items.forEach((i, n) => {
    const id = i.id ?? `item-${p.plan.size + n}`;
    events.push({ mode: "event", op: p.plan.has(id) ? "update" : "create", id, text: i.text, status: i.status });
    p.plan.add(id);
  });
  const [first, ...rest] = events;
  return {
    ...(first ? { plan: first } : {}),
    extra: rest.map((plan) => fact({ role: "metadata", plan })),
  };
}

function callFacts(b: Rec, p: CursorPriv, table: AgentTable): EntryFacts[] {
  const raw = str(b["name"]) ?? "unknown";
  const input: unknown = b["input"];
  const t = toolOf(raw, input, table);
  const work = workInput(t, input);
  const cmd = t.kind === "shell" ? str(work["command"]) : undefined;
  const verb = cmd !== undefined ? shellVerbOf(cmd) : undefined;
  const timeout = num(work["block_until_ms"]) ?? num(work["timeout_ms"]);
  const f = fact({
    role: "tool_call",
    call: {
      tool: { raw: t.raw, name: t.name, kind: t.kind, layer: "call", ...(t.ns !== undefined ? { ns: t.ns } : {}) },
      inputKey: inputKeyOf(input ?? {}), ...(verb !== undefined ? { shellVerb: verb } : {}), ...(timeout !== undefined ? { timeoutMs: timeout } : {}),
    },
  });
  const call = f.call as NonNullable<EntryFacts["call"]>;
  const art = callArtifacts(t, input, work, table);
  if (art.length > 0) f.artifacts = art;
  if (t.kind === "spawn") {
    // a dynamic `Task` call carries its arguments as a (malformed) JSON string: when they do not parse, nothing is invented
    const parsed = t.name === "CallDynamicTool" ? argsOf(isRec(input) ? input["arguments"] : undefined) : work;
    const type = str(parsed?.["subagent_type"]);
    const model = str(parsed?.["model"]);
    const prompt = str(parsed?.["prompt"]);
    const args: Record<string, unknown> = {};
    for (const k of ["subagent_type", "run_in_background", "model", "resume"]) if (parsed?.[k] !== undefined) args[k] = parsed[k];
    call.spawn = { args, ...(type !== undefined ? { type } : {}), ...(model !== undefined ? { model } : {}), ...(prompt !== undefined ? { promptWords: countWords(prompt) } : {}) };
  }
  const pl = planFacts(t, work, p);
  if (pl.plan) f.plan = pl.plan;
  return [f, ...pl.extra];
}

/** An assistant record: its text parts (assistant text) and tool calls, in order. */
export function assistantFacts(r: Rec, p: CursorPriv, table: AgentTable): EntryFacts[] {
  const m = r["message"];
  const content = isRec(m) && Array.isArray(m["content"]) ? m["content"].filter(isRec) : [];
  const out: EntryFacts[] = [fact({ type: "assistant", role: "model_call", discriminators: messageDisc(r, "assistant") })];
  for (const b of content) {
    if (b["type"] === "tool_use") out.push(...callFacts(b, p, table));
    else if (b["type"] === "text" && str(b["text"]) !== undefined && (b["text"] as string).trim() !== "") {
      out.push(fact({ role: "model_call", assistantText: textShape(b["text"] as string) }));
    }
  }
  return out;
}
