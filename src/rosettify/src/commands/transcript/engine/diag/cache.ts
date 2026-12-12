/**
 * Cache reuse (FR-TRNS-0089): per-call share = cache_read / (input + cache_read + cache_write),
 * thread mean, and the top_n calls whose cache_read fell below the previous call of the thread
 * (cause: compaction or model change between them, when one occurred).
 */
import type { ThreadAnalysis } from "../analysis-types.js";
import type { FactCtx } from "./context.js";
import { PosLog } from "./positions-log.js";

/** Share of the call's input served from cache; undefined when cache data is missing or the total is zero. */
export function cacheShare(k: { input?: number; cache_read?: number; cache_write?: number }): number | undefined {
  if (k.cache_read === undefined) return undefined;
  const total = (k.input ?? 0) + k.cache_read + (k.cache_write ?? 0);
  return total > 0 ? k.cache_read / total : undefined;
}

export interface CacheDrop {
  thread: string;
  pos: string;
  prevPos: string;
  drop: number;
  cause?: "model_change" | "compaction";
}

export interface CacheState {
  /** Largest drop first, at most `top_n`. */
  drops: CacheDrop[];
  /** Calls whose cache_read fell. */
  total: number;
  /** Calls with a share and the mean of their shares, over every thread in the area (FR-TRNS-0089). */
  calls: number;
  meanShare?: number;
}

interface ThreadCache {
  prev?: { cacheRead: number; pos: string; model: string };
  model: string;
  sum: number;
  n: number;
  compactions: PosLog;
}

export class CacheCollector {
  private readonly threads = new Map<string, ThreadCache>();
  private readonly drops: CacheDrop[] = [];
  private total = 0;
  private shareSum = 0;
  private shareN = 0;

  constructor(private readonly enabled: boolean, private readonly topN: number) {}

  private of(thread: string): ThreadCache {
    let t = this.threads.get(thread);
    if (!t) this.threads.set(thread, (t = { model: "unknown", sum: 0, n: 0, compactions: new PosLog() }));
    return t;
  }

  fact(c: FactCtx): void {
    if (!this.enabled) return;
    const f = c.f;
    const t = this.of(c.thread);
    const pos = f.pos ?? c.pos;
    if (f.session?.model !== undefined) t.model = f.session.model;
    if (f.compaction) t.compactions.push(pos);
    const tk = f.tokens;
    if (!tk || !c.counted) return;
    // a call of several requests (advisor): reuse follows the caller's last request, not the sum
    const k = tk.request ? { ...tk, ...tk.request } : tk;
    if (k.model !== undefined) t.model = k.model;
    const share = cacheShare(k);
    if (share === undefined || k.cache_read === undefined) return;
    const prev = t.prev;
    t.prev = { cacheRead: k.cache_read, pos, model: t.model };
    if (c.inArea) {
      t.sum += share;
      t.n += 1;
      this.shareSum += share;
      this.shareN += 1;
    }
    if (!prev || !c.inArea || k.cache_read >= prev.cacheRead) return;
    this.total += 1;
    const drop: CacheDrop = { thread: c.thread, pos, prevPos: prev.pos, drop: prev.cacheRead - k.cache_read };
    if (prev.model !== t.model) drop.cause = "model_change";
    else if (t.compactions.between(prev.pos, pos)) drop.cause = "compaction";
    this.keep(drop);
  }

  private keep(d: CacheDrop): void {
    const last = this.drops[this.drops.length - 1];
    if (this.drops.length >= this.topN && last && d.drop <= last.drop) return;
    let i = this.drops.length;
    while (i > 0 && (this.drops[i - 1] as CacheDrop).drop < d.drop) i -= 1;
    this.drops.splice(i, 0, d);
    if (this.drops.length > this.topN) this.drops.pop();
  }

  endThread(t: ThreadAnalysis): void {
    const w = this.threads.get(t.nativeId);
    this.threads.delete(t.nativeId);
    if (this.enabled && w && w.n > 0) t.cacheReadShare = Math.round((w.sum / w.n) * 10000) / 10000;
  }

  result(): CacheState | undefined {
    if (!this.enabled) return undefined;
    return {
      drops: this.drops, total: this.total, calls: this.shareN,
      ...(this.shareN > 0 ? { meanShare: Math.round((this.shareSum / this.shareN) * 10000) / 10000 } : {}),
    };
  }
}
