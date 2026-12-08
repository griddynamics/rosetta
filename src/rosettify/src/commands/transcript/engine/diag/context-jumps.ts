/**
 * Largest per-call context increases (FR-TRNS-0076): per thread against the previous call, never
 * across a compaction; cause = the last tool result or injected input between the two calls,
 * a heuristic. The analyzer keeps the cause with the model call, so group usage placed at thread
 * end finds it too.
 */
import type { Ref } from "../../types.js";
import type { ThreadAnalysis } from "../analysis-types.js";
import type { FactCtx } from "./context.js";
import { PosLog } from "./positions-log.js";

export interface ContextJump {
  thread: string;
  /** The call that grew. */
  pos: string;
  increase: number;
  /** The previous call of the thread (the one it grew from). */
  prevPos: string;
  cause?: Ref;
  method: "heuristic";
}

export interface ContextJumpsState {
  /** Largest first, at most `top_n`. */
  items: ContextJump[];
  /** Calls with a positive increase. */
  total: number;
}

interface ThreadJumps {
  prev?: { context: number; pos: string };
  compactions: PosLog;
}

export class ContextJumpsCollector {
  private readonly threads = new Map<string, ThreadJumps>();
  private readonly items: ContextJump[] = [];
  private total = 0;

  constructor(private readonly enabled: boolean, private readonly topN: number) {}

  private of(thread: string): ThreadJumps {
    let t = this.threads.get(thread);
    if (!t) this.threads.set(thread, (t = { compactions: new PosLog() }));
    return t;
  }

  fact(c: FactCtx): void {
    if (!this.enabled) return;
    const f = c.f;
    const t = this.of(c.thread);
    const pos = f.pos ?? c.pos;
    if (f.compaction) t.compactions.push(pos);
    if (!f.tokens || !c.counted || f.tokens.context === undefined) return;
    const context = f.tokens.context;
    const prev = t.prev;
    t.prev = { context, pos };
    if (!prev || !c.inArea || context <= prev.context) return;
    if (t.compactions.between(prev.pos, pos)) return;
    this.total += 1;
    const jump: ContextJump = { thread: c.thread, pos, increase: context - prev.context, prevPos: prev.pos, method: "heuristic" };
    if (c.cause !== undefined) jump.cause = { thread: c.thread, pos: c.cause };
    this.keep(jump);
  }

  private keep(j: ContextJump): void {
    const last = this.items[this.items.length - 1];
    if (this.items.length >= this.topN && last && j.increase <= last.increase) return;
    let i = this.items.length;
    while (i > 0 && (this.items[i - 1] as ContextJump).increase < j.increase) i -= 1;
    this.items.splice(i, 0, j);
    if (this.items.length > this.topN) this.items.pop();
  }

  endThread(t: ThreadAnalysis): void {
    this.threads.delete(t.nativeId);
  }

  result(): ContextJumpsState | undefined {
    return this.enabled ? { items: this.items, total: this.total } : undefined;
  }
}
