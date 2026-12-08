/**
 * Task ledger (FR-TRNS-0086): plan facts replayed per thread. Snapshot tools (whole list per call) are
 * diffed call to call; event tools replay per event. Only the current item map of a thread is kept.
 * Replay covers the whole thread; counts and the timeline cover facts in the area.
 * `created` counts items first seen; `completed` counts moves into a completed status (an item first
 * seen as completed counts); `open_at_end` = items still in the list that are neither completed nor
 * dropped (deleted, cancelled).
 */
import type { EntryFacts } from "../../dialects/types.js";
import type { Ref } from "../../types.js";
import type { ThreadAnalysis } from "../analysis-types.js";
import type { FactCtx } from "./context.js";

export interface LedgerEvent { item: string; status: string; ref: Ref }
export interface Ledger { created: number; completed: number; openAtEnd: number; events: number; timeline: LedgerEvent[] }
export interface LedgerState {
  /** Native thread id to ledger; a thread with no plan fact has none. */
  threads: Map<string, Ledger>;
  items: number; completed: number; openAtEnd: number;
}

const DONE = new Set(["completed", "complete", "done"]);
const DROPPED = new Set(["deleted", "cancelled", "canceled"]);
const MAX_ITEMS = 5000;
const KEY_CHARS = 120;

interface Work { items: Map<string, string>; ledger: Ledger }

export class LedgerCollector {
  private readonly work = new Map<string, Work>();
  private readonly done = new Map<string, Ledger>();

  constructor(private readonly topN: number) {}

  fact(c: FactCtx): void {
    const p = c.f.plan;
    if (!p) return;
    let w = this.work.get(c.thread);
    if (!w) this.work.set(c.thread, (w = { items: new Map(), ledger: { created: 0, completed: 0, openAtEnd: 0, events: 0, timeline: [] } }));
    const ref: Ref = { thread: c.thread, pos: c.f.pos ?? c.pos };
    if (p.mode === "snapshot") this.snapshot(w, p.items, ref, c.inArea);
    else this.event(w, p, ref, c.inArea);
  }

  private note(w: Work, item: string, prev: string | undefined, status: string, ref: Ref, count: boolean): void {
    if (!count) return;
    const l = w.ledger;
    if (prev === undefined) l.created += 1;
    if (DONE.has(status) && !(prev !== undefined && DONE.has(prev))) l.completed += 1;
    if (prev !== status) {
      l.events += 1;
      if (l.timeline.length < this.topN) l.timeline.push({ item, status, ref });
    }
  }

  private snapshot(w: Work, list: Array<{ id?: string; text: string; status: string }>, ref: Ref, count: boolean): void {
    const next = new Map<string, string>();
    for (const it of list) {
      if (next.size >= MAX_ITEMS) break;
      const key = (it.id ?? it.text).slice(0, KEY_CHARS);
      const status = it.status.toLowerCase();
      this.note(w, key, w.items.get(key), status, ref, count);
      next.set(key, status);
    }
    w.items = next;
  }

  private event(w: Work, p: Extract<NonNullable<EntryFacts["plan"]>, { mode: "event" }>, ref: Ref, count: boolean): void {
    const key = p.id.slice(0, KEY_CHARS);
    const prev = w.items.get(key);
    const status = (p.status ?? prev ?? "pending").toLowerCase();
    if (prev === undefined && w.items.size >= MAX_ITEMS) return;
    this.note(w, key, prev, status, ref, count);
    w.items.set(key, status);
  }

  endThread(t: ThreadAnalysis): void {
    const w = this.work.get(t.nativeId);
    if (!w) return;
    this.work.delete(t.nativeId);
    let open = 0;
    for (const s of w.items.values()) if (!DONE.has(s) && !DROPPED.has(s)) open += 1;
    w.ledger.openAtEnd = open;
    // a thread whose plan facts all lie outside the area has no ledger there
    if (w.ledger.created > 0 || w.ledger.events > 0) this.done.set(t.nativeId, w.ledger);
  }

  result(): LedgerState {
    let items = 0, completed = 0, openAtEnd = 0;
    for (const l of this.done.values()) { items += l.created; completed += l.completed; openAtEnd += l.openAtEnd; }
    return { threads: this.done, items, completed, openAtEnd };
  }
}
