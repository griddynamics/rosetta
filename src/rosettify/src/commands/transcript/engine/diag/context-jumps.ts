/**
 * Largest per-call context increases (FR-TRNS-0076): per thread against the previous call, never
 * across a compaction; cause = the last tool result or injected input between the two calls,
 * a heuristic. The analyzer keeps the cause with the model call, so group usage placed at thread
 * end finds it too.
 */
import type { Ref } from "../../types.js";
import type { ThreadAnalysis } from "../analysis-types.js";
import type { FactCtx } from "./context.js";
import { comparePos } from "../positions.js";
import { PosLog } from "./positions-log.js";

export interface ContextJump {
  thread: string;
  /** The call that grew. */
  pos: string;
  increase: number;
  /** The previous call of the thread (the one it grew from). */
  prevPos: string;
  cause?: Ref;
  /** The largest tool result between the two calls in file order (output characters, position); absent when none lies between. */
  largest?: { chars: number; pos: string };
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
  /** Since the last counted call, in file order: the last tool result or injected input. */
  win: { cause?: string };
  /** Tool results (position, output characters) not before the last counted call, in file order. */
  results: Array<{ pos: string; chars: number }>;
}

/** The largest result strictly between two positions (first on ties), or undefined. */
function largestBetween(results: ReadonlyArray<{ pos: string; chars: number }>, from: string, to: string): { chars: number; pos: string } | undefined {
  let best: { chars: number; pos: string } | undefined;
  for (const r of results) {
    if ((comparePos(r.pos, from) ?? 0) <= 0 || (comparePos(r.pos, to) ?? 0) >= 0) continue;
    if (!best || r.chars > best.chars) best = { chars: r.chars, pos: r.pos };
  }
  return best;
}

export class ContextJumpsCollector {
  private readonly threads = new Map<string, ThreadJumps>();
  private readonly items: ContextJump[] = [];
  private total = 0;

  constructor(private readonly enabled: boolean, private readonly topN: number) {}

  private of(thread: string): ThreadJumps {
    let t = this.threads.get(thread);
    if (!t) this.threads.set(thread, (t = { compactions: new PosLog(), win: {}, results: [] }));
    return t;
  }

  fact(c: FactCtx): void {
    if (!this.enabled) return;
    const f = c.f;
    const t = this.of(c.thread);
    const pos = f.pos ?? c.pos;
    if (f.compaction) t.compactions.push(pos);
    if (!c.deferred && f.result) t.results.push({ pos, chars: f.result.outputChars ?? 0 });
    if (!c.deferred && (f.result || f.role === "injected" || (f.turn !== undefined && "injected" in f.turn))) t.win.cause = pos;
    else if (!c.deferred && f.turn !== undefined && "start" in f.turn) t.win.cause = undefined; // the prompt is the input: older ones are no cause
    if (!f.tokens || !c.counted) return;
    // what lay between this call and the one before (file order); a deferred usage keeps the cause found when its call opened
    const win = t.win;
    if (!c.deferred) t.win = {};
    if (f.tokens.context === undefined) return;
    const context = f.tokens.context;
    const prev = t.prev;
    t.prev = { context, pos };
    // a later window starts at this call: results not after it are no longer needed (usage facts arrive in file order)
    const trim = (): void => { t.results = t.results.filter((r) => (comparePos(r.pos, pos) ?? 1) > 0); };
    if (!prev || !c.inArea || context <= prev.context || t.compactions.between(prev.pos, pos)) {
      trim();
      return;
    }
    this.total += 1;
    const jump: ContextJump = { thread: c.thread, pos, increase: context - prev.context, prevPos: prev.pos, method: "heuristic" };
    const cause = c.deferred ? c.cause : win.cause;
    if (cause !== undefined) jump.cause = { thread: c.thread, pos: cause };
    const largest = largestBetween(t.results, prev.pos, pos);
    if (largest) jump.largest = largest;
    trim();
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
