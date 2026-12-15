/** Per-thread dialect state of the claude store (kept in `ThreadState.priv`), and the fact scaffolding shared by its record readers. */
import type { AgentTable, EntryFacts, RawEntry, ThreadState } from "./types.js";
import type { Rec } from "./claude-content.js";
import { str } from "./claude-content.js";

/** Records of one `message.id`: usage comes from the LAST one (FR-TRNS-0068). */
export interface Group { id: string; model: string | undefined; usage: Rec; pos: string }

export interface ClaudePriv {
  group?: Group;
  /** Skill calls whose body has not arrived yet: tool_use id to name and call position. */
  skills: Map<string, { name: string; pos: string }>;
  /** TaskCreate calls waiting for the id in their result: tool_use id to subject. */
  creates: Map<string, string>;
  /** Ids of spawn calls (Agent, Task) not yet answered: a result with no `toolUseResult.agentId` is linked by its `agentId:` line (FR-TRNS-0126). */
  spawns: Set<string>;
  /** Hook runs by `toolUseID` + hook name: seen via `hook_success`, or a `hook_additional_context` still waiting for its run (FR-TRNS-0083). */
  hooks: Map<string, true | { pos: string; event: string; name?: string }>;
  session: { cwd?: string; version?: string; effort?: string };
  /** Last timestamped record (user, assistant, attachment, system) and whether a turn is open: closes the turn at the next prompt (FR-TRNS-0069). */
  last?: { iso: string; pos: string };
  open?: true;
  /** Position of the previous record, and the last position known to be copied history (FR-TRNS-0051): facts of the dialect never point at or before it. */
  prevPos?: number;
  copiedUntil?: number;
}

/** The engine flags a copied record after the fact; the dialect sees it at its next call. */
export function noteCopy(st: ThreadState, p: ClaudePriv): void {
  if (st.flags["copied"] === true && p.prevPos !== undefined) p.copiedUntil = p.prevPos;
}

export const isCopied = (p: ClaudePriv, pos: string): boolean => p.copiedUntil !== undefined && Number(pos) <= p.copiedUntil;

/** A turn ends at the last timestamped record before the next prompt (or the end of the thread). */
export function endFact(last: { iso: string; pos: string }, type: string): EntryFacts {
  return newFact(type, [], { role: "metadata", pos: last.pos, time: { iso: last.iso }, turn: { end: {} } });
}

export function privOf(st: ThreadState): ClaudePriv {
  if (!st.priv) st.priv = { skills: new Map(), creates: new Map(), spawns: new Set(), hooks: new Map(), session: {} } satisfies ClaudePriv;
  return st.priv as ClaudePriv;
}

/** Records that carry a timestamp the timing rules use (FR-TRNS-0069); bookkeeping records are left out. */
const TIMED = new Set(["user", "assistant", "attachment", "system"]);

export interface Ctx {
  e: RawEntry;
  r: Rec;
  st: ThreadState;
  p: ClaudePriv;
  table: AgentTable;
  /** Facts of the record, in order. */
  out: EntryFacts[];
  type: string;
  sidechain: boolean;
}

export function newFact(type: string, disc: Array<[string, string]>, extra: Partial<EntryFacts> = {}): EntryFacts {
  return { type, discriminators: disc, ...extra };
}

/** Discriminators of a record: type, subtype, attachment type, content block types (FR-TRNS-0036). */
export function recordDisc(r: Rec, type: string): Array<[string, string]> {
  const d: Array<[string, string]> = [["type", type]];
  const sub = str(r["subtype"]);
  if (type === "system" && sub !== undefined) d.push(["subtype", sub]);
  const a = r["attachment"];
  const at = typeof a === "object" && a !== null ? str((a as Rec)["type"]) : undefined;
  if (type === "attachment" && at !== undefined) d.push(["attachment.type", at]);
  const m = r["message"];
  const content = typeof m === "object" && m !== null ? (m as Rec)["content"] : undefined;
  if (Array.isArray(content)) {
    const seen = new Set<string>();
    for (const b of content) {
      const bt = typeof b === "object" && b !== null ? str((b as Rec)["type"]) : undefined;
      if (bt !== undefined && !seen.has(bt)) { seen.add(bt); d.push(["message.content[].type", bt]); }
    }
  }
  return d;
}

/**
 * Sets discriminators, time, copy key and session values on a record's facts, once the facts exist. The
 * FIRST fact is the record's own: the engine splits time at the first timed fact of a record, so it must
 * be the one that carries the record's meaning (prompt, result, response).
 */
export function finish(c: Ctx): EntryFacts[] {
  const { r, out, type } = c;
  if (out.length === 0) out.push(newFact(type, [], { role: "metadata" }));
  (out[0] as EntryFacts).discriminators = recordDisc(r, type);
  const ts = TIMED.has(type) ? str(r["timestamp"]) : undefined;
  if (ts !== undefined) for (const f of out) if (f.pos === undefined) f.time = { iso: ts };
  const starts = out.some((f) => f.turn && "start" in f.turn);
  const late: EntryFacts[] = [];
  if (starts) {
    if (c.p.open && c.p.last && !isCopied(c.p, c.p.last.pos)) late.push(endFact(c.p.last, type));
    c.p.open = true;
  }
  if (ts !== undefined) c.p.last = { iso: ts, pos: c.e.pos };
  c.p.prevPos = Number(c.e.pos);
  out.push(...late);
  const first = out[0] as EntryFacts;
  const uuid = str(r["uuid"]);
  if (c.sidechain && uuid !== undefined) first.copyKey = uuid;
  const s = sessionChange(c);
  if (s) first.session = s;
  return out;
}

function sessionChange(c: Ctx): EntryFacts["session"] | undefined {
  const { r, p } = c;
  const next: NonNullable<EntryFacts["session"]> = {};
  for (const [k, v] of [["cwd", str(r["cwd"])], ["version", str(r["version"])], ["effort", c.type === "assistant" ? str(r["effort"]) : undefined]] as const) {
    if (v !== undefined && p.session[k] !== v) { p.session[k] = v; next[k] = v; }
  }
  return Object.keys(next).length > 0 ? next : undefined;
}
