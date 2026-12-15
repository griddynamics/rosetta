/** Per-thread dialect state of the codex store (`ThreadState.priv`) and the fact scaffolding shared by its record readers. */
import type { AgentTable, EntryFacts, RawEntry, ThreadState } from "./types.js";
import { type Rec, isRec, str } from "./codex-content.js";

/** A raw entry with the hints `read` adds: the turn's prompt text and the confirmed end of copied history. */
export interface CodexEntry extends RawEntry {
  prompt?: string;
  boundary?: number;
}

export interface CodexPriv {
  /** An open turn (task_started seen, no end yet) and whether its prompt was already taken. */
  turnOpen: boolean;
  prompted: boolean;
  model?: string;
  session: { cwd?: string; version?: string; effort?: string };
  /** Usage comes from `token_usage_record` once one was seen (FR-TRNS-0068). */
  tur: boolean;
  lastTotal?: string;
  seenResp: Set<string>;
  /** Key of the model call whose records are being read; its usage arrives later. */
  pending?: string;
  /** Calls waiting for their output: call id to tool name and kind. */
  calls: Map<string, { name: string; kind: string; runs?: string[] }>;
  /** Spawns made inside code-mode `exec` scripts and not yet linked to their child, oldest first (FR-TRNS-0114). */
  codeSpawns: Array<{ id: string; path?: string }>;
  /** Shell-like direct calls (`exec`, `exec_command`) not yet answered, oldest first: an item with another id is matched to the oldest (kept until its output). */
  execQueue: string[];
  /** `apply_patch` calls not yet answered, oldest first: a FileChange item with another id repeats the oldest (kept until its output). */
  patchQueue: string[];
  /** Failed CommandExecution items per direct call that ran them: the call's output text is their error text (FR-TRNS-0079). */
  itemFails: Map<string, number>;
  /** Error line of the first failed item per direct call (FR-TRNS-0079). */
  itemErr: Map<string, string>;
  /** The direct call the last item was matched to, until its output: a later item of the same call has no queue entry left. */
  itemOwner?: string;
  /** Child thread ids announced by `SubAgentActivity` items, by spawn call id. */
  spawns: Map<string, string>;
  /** Last world_state values emitted, to emit changes only. */
  agentsMd?: string;
  skillNames?: string;
  /** First record seen / copied-history heuristics of a fork child. */
  metaSeen: boolean;
  fork: boolean;
  /** A child that is not a fork (guardian): its turn ids are its own, so its records claim no copy key. */
  noKey: boolean;
  startOrdinal?: number;
  ts0?: string;
  burst: boolean;
}

export function privOf(st: ThreadState): CodexPriv {
  if (!st.priv) {
    st.priv = {
      turnOpen: false, prompted: false, session: {}, tur: false, seenResp: new Set(), calls: new Map(), execQueue: [], patchQueue: [], itemFails: new Map(), itemErr: new Map(), spawns: new Map(), codeSpawns: [],
      metaSeen: false, fork: false, noKey: false, burst: false,
    } satisfies CodexPriv;
  }
  return st.priv as CodexPriv;
}

export interface Ctx {
  e: CodexEntry;
  r: Rec;
  p: Rec;
  st: ThreadState;
  priv: CodexPriv;
  table: AgentTable;
  out: EntryFacts[];
  type: string;
  /** Own position of the entry (ordinal or `f<k>l<n>`). */
  ordinal?: number;
}

export function newFact(type: string, extra: Partial<EntryFacts> = {}): EntryFacts {
  return { type, discriminators: [], ...extra };
}

/** `type`, `payload.type` and `payload.item.type` of a record (FR-TRNS-0036). */
export function recordDisc(r: Rec): Array<[string, string]> {
  const d: Array<[string, string]> = [];
  const t = str(r["type"]);
  if (t !== undefined) d.push(["type", t]);
  const p = isRec(r["payload"]) ? r["payload"] : undefined;
  const pt = str(p?.["type"]);
  if (pt !== undefined) d.push(["payload.type", pt]);
  const item = isRec(p?.["item"]) ? p["item"] : undefined;
  const it = str(item?.["type"]);
  if (pt === "item_completed" && it !== undefined) d.push(["payload.item.type", it]);
  return d;
}

/** The turn id a record carries: its own field, or the passthrough metadata of a response item. */
export function turnIdOf(p: Rec): string | undefined {
  const own = str(p["turn_id"]);
  if (own !== undefined) return own;
  const pass = isRec(p["internal_chat_message_metadata_passthrough"]) ? p["internal_chat_message_metadata_passthrough"] : undefined;
  return str(pass?.["turn_id"]);
}

/** Key of the model call being read: opened by the first record of a response, closed by its usage. */
export function openCall(c: Ctx): string {
  c.priv.pending ??= `m${c.e.pos}`;
  return c.priv.pending;
}

/**
 * Sets discriminators, time, copy key or heuristic copy mark, and session values, once the facts exist.
 * The FIRST fact is the record's own: the engine splits time at the first timed fact of a record.
 */
export function finish(c: Ctx): EntryFacts[] {
  const { r, out, priv } = c;
  if (out.length === 0) out.push(newFact(c.type, { role: "metadata" }));
  const first = out[0] as EntryFacts;
  first.discriminators = recordDisc(r);
  const ts = str(r["timestamp"]);
  if (ts !== undefined) for (const f of out) if (f.pos === undefined) f.time = { iso: ts };
  const turn = turnIdOf(c.p);
  if (turn !== undefined && !priv.noKey) first.copyKey = turn;
  if (c.e.line > 1) priv.burst = priv.burst && ts === priv.ts0;
  if (turn === undefined && priv.fork && c.e.line > 1) {
    const ord = c.ordinal;
    const inBoundary = c.e.boundary !== undefined && ord !== undefined && ord < c.e.boundary;
    if (inBoundary || (c.e.boundary === undefined && priv.burst)) first.copied = { method: "heuristic", ownerless: true };
  }
  return out;
}
