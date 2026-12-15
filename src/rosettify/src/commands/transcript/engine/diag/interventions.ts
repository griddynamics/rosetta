/**
 * Human-intervention events (FR-TRNS-0084): interrupts, rejected calls, mid-turn messages (dialect
 * facts) and user questions (calls with role `ask_user`, answered when a non-error result exists).
 * Counts are complete; the event list keeps the first `top_n` events.
 */
import type { EntryFacts } from "../../dialects/types.js";
import type { ThreadAnalysis } from "../analysis-types.js";
import type { FactCtx, PairedCall, TurnOf } from "./context.js";

export type InterventionKind = "interrupt" | "rejected_call" | "user_question" | "mid_turn_message";
export interface Intervention {
  kind: InterventionKind;
  thread: string;
  /** Turn index in the thread; absent before the first turn. */
  turn?: number;
  pos: string;
  answered?: boolean;
  method: NonNullable<EntryFacts["intervention"]>["method"];
}

export interface InterventionsState {
  counts: Partial<Record<InterventionKind, number>>;
  /** Events in file order, at most `top_n`. */
  items: Intervention[];
  total: number;
}

export class InterventionCollector {
  private readonly counts: Partial<Record<InterventionKind, number>> = {};
  private readonly items: Intervention[] = [];
  private readonly segs = new Map<Intervention, number>();
  private readonly byCall = new WeakMap<PairedCall, Intervention>();
  private total = 0;

  constructor(private readonly topN: number) {}

  private add(kind: InterventionKind, c: FactCtx, method: Intervention["method"]): Intervention {
    this.counts[kind] = (this.counts[kind] ?? 0) + 1;
    this.total += 1;
    const it: Intervention = { kind, thread: c.thread, pos: c.f.pos ?? c.pos, method };
    if (this.items.length < this.topN) {
      this.items.push(it);
      this.segs.set(it, c.seg);
    }
    return it;
  }

  fact(c: FactCtx): void {
    if (!c.inArea) return;
    const iv = c.f.intervention;
    if (iv) this.add(iv.kind, c, iv.method);
    if (c.call?.role === "ask_user" && c.call.layer === "call") this.byCall.set(c.call, this.add("user_question", c, "format"));
    const r = c.f.result;
    if (r && c.paired) {
      const q = this.byCall.get(c.paired);
      if (q && r.isError !== true && !r.failed) q.answered = true;
      else if (q) q.answered = false;
    }
  }

  endThread(t: ThreadAnalysis, turnOf: TurnOf): void {
    for (const it of this.items) {
      if (it.thread !== t.nativeId) continue;
      const seg = this.segs.get(it);
      const turn = seg === undefined ? -1 : turnOf(seg);
      if (turn >= 0) it.turn = turn;
      if (it.kind === "user_question") it.answered ??= false;
      this.segs.delete(it);
    }
  }

  result(): InterventionsState {
    return { counts: this.counts, items: this.items, total: this.total };
  }
}
