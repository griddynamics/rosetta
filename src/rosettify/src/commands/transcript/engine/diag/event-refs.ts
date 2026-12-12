/**
 * First and last ref of the events an analyst opens first: interrupts, rejected calls, mid-turn messages, failed
 * calls, skill loads and spawn calls (FR-TRNS-0084). Counts and refs come from every fact in the area, so they stay
 * whole when `top_n` cuts an item list. A kind the format does not record is absent; a recorded kind with no event
 * is `{count: 0}` (FR-TRNS-0070). Refs follow processing order (main thread first).
 */
import type { Ref } from "../../types.js";
import { FailedOps } from "../failed-op.js";
import type { FactCtx } from "./context.js";

export const EVENT_KINDS = ["interrupt", "rejected_call", "mid_turn_message", "failed_call", "skill_load", "spawn"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export interface EventRef { count: number; first?: Ref; last?: Ref }
export type EventRefsState = Partial<Record<EventKind, EventRef>>;

export class EventRefsCollector {
  private readonly ev = new Map<EventKind, EventRef>();
  private readonly failed = new FailedOps();

  /** `recorded`: the kinds the table records. */
  constructor(private readonly recorded: ReadonlySet<EventKind>) {
    for (const k of recorded) this.ev.set(k, { count: 0 });
  }

  private hit(kind: EventKind, c: FactCtx): void {
    const e = this.ev.get(kind);
    if (!e) return;
    const ref: Ref = { thread: c.thread, pos: c.f.pos ?? c.pos };
    e.count += 1;
    e.first ??= ref;
    e.last = ref;
  }

  fact(c: FactCtx): void {
    if (!c.inArea) return;
    const iv = c.f.intervention;
    if (iv) this.hit(iv.kind, c);
    const r = c.f.result;
    if (this.failed.fresh(c.thread, c.f)) this.hit("failed_call", c);
    if (c.f.skill?.state === "loaded") this.hit("skill_load", c);
    if (c.f.call?.spawn) this.hit("spawn", c);
  }

  result(): EventRefsState {
    return Object.fromEntries(this.ev) as EventRefsState;
  }
}
