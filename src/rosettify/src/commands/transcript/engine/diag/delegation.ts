/**
 * Delegation metrics (FR-TRNS-0085): spawn rows, subtree totals and cross-thread reads.
 * Read sets hold path -> first position and count per thread (no content). Re-reads are decided at the
 * end, when every thread is known: files the child read whose first read by the parent lies before the
 * spawn position. At most `MAX_ROWS` spawn rows are kept.
 */
import { scopeOf } from "../aggregates.js";
import type { FirstCall, TokenClasses, TokenUsage } from "../../output-types.js";
import type { Ref } from "../../types.js";
import type { ThreadAnalysis } from "../analysis-types.js";
import { comparePos } from "../positions.js";
import { CLASSES, addClasses } from "../turns.js";
import type { FactCtx, PairedCall } from "./context.js";
import { TopList } from "./top-list.js";

export interface SpawnRow {
  parent: string;
  /** The linked child thread; absent for a spawn call whose child was not linked (FR-TRNS-0085). */
  child?: string;
  /** Position of the spawn call in the parent. */
  pos: string;
  promptWords?: number;
  mode?: string;
  firstCall?: FirstCall;
  rereads: { count: number; refs: Ref[] };
  /** Parent cumulative tokens per model, up to and including the model call that issued the spawn (FR-TRNS-0085). */
  parentTokensBefore?: TokenUsage[];
}
export interface CrossThreadRead { path: string; threads: string[]; reads: number; refs: Ref[]; last: Ref }
export interface DelegationState {
  spawnRows: SpawnRow[];
  crossThreadReads: { total: number; items: CrossThreadRead[] };
}
export interface Subtree { tokens: TokenClasses; modelCalls: number; toolCalls: number; activeS?: number; threads: number }

export const MAX_ROWS = 2000;

interface Spawn {
  parent: string; child?: string; pos: string; promptWords?: number; mode?: string;
  /** Key of the issuing model call and the number of model calls counted when the spawn call was seen. */
  mc?: string; seen?: number;
}
interface McUsage { key: string; model: string; classes: TokenClasses }
/** `n` reads by every method (child re-reads); `nn` and `npos` the native-scope reads (cross-thread reads, FR-TRNS-0085, 0102). */
interface ReadRec { pos: string; n: number; nn: number; npos?: string }

export class DelegationCollector {
  private readonly reads = new Map<string, Map<string, ReadRec>>();
  private readonly spawns: Spawn[] = [];
  private readonly first = new Map<string, FirstCall>();
  /** Counted model calls of each thread in order (the whole thread, whatever the area). */
  private readonly usage = new Map<string, McUsage[]>();
  private readonly spawnArgs = new WeakMap<PairedCall, { promptWords?: number; mode?: string }>();
  /** The row of each spawn call, so the result that links the child fills the same row. */
  private readonly spawnOf = new WeakMap<PairedCall, Spawn>();

  constructor(private readonly topN: number, private readonly nativeTools?: readonly string[]) {}

  fact(c: FactCtx): void {
    if (c.counted && c.usage && c.f.tokens) {
      const l = this.usage.get(c.thread);
      const rec = { key: c.f.tokens.key, model: c.usage.model, classes: c.usage.classes };
      if (l) l.push(rec); else this.usage.set(c.thread, [rec]);
    }
    if (!c.inArea) return;
    const sp = c.f.call?.spawn;
    if (c.call && sp) {
      const args = {
        ...(sp.promptWords !== undefined ? { promptWords: sp.promptWords } : {}),
        ...(sp.mode !== undefined ? { mode: sp.mode } : {}),
      };
      this.spawnArgs.set(c.call, args);
      // one row per spawn call, linked or not (FR-TRNS-0085); the link, if any, arrives with a later result
      if (this.spawns.length < MAX_ROWS) {
        const mc = c.f.call?.mc;
        const row: Spawn = {
          parent: c.thread, pos: c.call.pos, ...args, ...(mc !== undefined ? { mc } : {}), seen: this.usage.get(c.thread)?.length ?? 0,
        };
        this.spawns.push(row);
        this.spawnOf.set(c.call, row);
      }
    }
    const link = c.f.result?.spawnLink;
    if (link !== undefined && c.paired) {
      const row = this.spawnOf.get(c.paired);
      if (row) row.child = link;
      else if (this.spawns.length < MAX_ROWS) {
        this.spawns.push({ parent: c.thread, child: link, pos: c.paired.pos, ...(this.spawnArgs.get(c.paired) ?? {}) });
      }
    }
    if (!c.f.artifacts) return;
    const seen = new Set<string>();
    for (const a of c.f.artifacts) {
      if (a.kind !== "file" || a.op !== "read" || seen.has(a.value)) continue;
      seen.add(a.value);
      let m = this.reads.get(c.thread);
      if (!m) this.reads.set(c.thread, (m = new Map()));
      const pos = c.f.pos ?? c.pos;
      let r = m.get(a.value);
      if (r) r.n += 1; else m.set(a.value, (r = { pos, n: 1, nn: 0 }));
      if (scopeOf(a, c.f.call?.tool.raw, this.nativeTools) === "native") {
        r.nn += a.n ?? 1;
        r.npos ??= pos;
      }
    }
  }

  endThread(t: ThreadAnalysis): void {
    if (t.firstCall) this.first.set(t.nativeId, t.firstCall);
  }

  /** Spawn rows with no linked child: their count and the first one. */
  unlinkedRows(): { count: number; first?: { parent: string; pos: string } } {
    const l = this.spawns.filter((s) => s.child === undefined);
    return { count: l.length, ...(l[0] ? { first: { parent: l[0].parent, pos: l[0].pos } } : {}) };
  }

  /** A child linked through its sidecar (Claude meta.json `toolUseId`, FR-TRNS-0050) fills the spawn row of that call when no result linked it. */
  linkChild(parent: string, pos: string, child: string): void {
    if (this.spawns.some((s) => s.child === child)) return;
    const row = this.spawns.find((s) => s.parent === parent && s.pos === pos && s.child === undefined);
    if (row) row.child = child;
  }

  result(): DelegationState {
    const rows: SpawnRow[] = this.spawns.map((s) => {
      const parent = this.reads.get(s.parent);
      const child = s.child === undefined ? undefined : this.reads.get(s.child);
      let count = 0;
      const refs: Ref[] = [];
      if (parent && child) {
        for (const [path, r] of child) {
          const p = parent.get(path);
          if (!p) continue;
          const cmp = comparePos(p.pos, s.pos);
          if (cmp !== null && cmp >= 0) continue;
          count += 1;
          if (refs.length < this.topN) refs.push({ thread: s.child as string, pos: r.pos });
        }
      }
      const fc = s.child === undefined ? undefined : this.first.get(s.child);
      const before = this.tokensBefore(s);
      const { mc: _mc, seen: _seen, ...row } = s;
      return { ...row, ...(fc ? { firstCall: fc } : {}), rereads: { count, refs }, ...(before.length > 0 ? { parentTokensBefore: before } : {}) };
    });
    return { spawnRows: rows, crossThreadReads: this.cross() };
  }

  /** Parent usage per model up to and including the issuing model call; the calls counted before the spawn when the call is not found. */
  private tokensBefore(s: Spawn): TokenUsage[] {
    const l = this.usage.get(s.parent) ?? [];
    const at = s.mc === undefined ? -1 : l.findIndex((u) => u.key === s.mc);
    const end = at >= 0 ? at + 1 : (s.seen ?? 0);
    const by = new Map<string, TokenClasses>();
    for (const u of l.slice(0, end)) {
      let t = by.get(u.model);
      if (!t) by.set(u.model, (t = {}));
      addClasses(t, u.classes);
    }
    return [...by].map(([model, c]) => ({ model, ...c }));
  }

  private cross(): { total: number; items: CrossThreadRead[] } {
    const byPath = new Map<string, Array<[string, ReadRec]>>();
    for (const [thread, m] of this.reads) {
      for (const [path, r] of m) {
        if (r.nn === 0) continue;
        const l = byPath.get(path);
        if (l) l.push([thread, r]); else byPath.set(path, [[thread, r]]);
      }
    }
    const top = new TopList<CrossThreadRead>(this.topN, (x) => x.threads.length * 1e9 + x.reads);
    for (const [path, l] of byPath) {
      if (l.length < 2) continue;
      top.push({
        path, threads: l.map(([t]) => t), reads: l.reduce((n, [, r]) => n + r.nn, 0),
        refs: l.slice(0, this.topN).map(([t, r]) => ({ thread: t, pos: r.npos ?? r.pos })),
        last: { thread: (l[l.length - 1] as [string, ReadRec])[0], pos: (l[l.length - 1] as [string, ReadRec])[1].npos ?? (l[l.length - 1] as [string, ReadRec])[1].pos },
      });
    }
    return { total: top.total, items: top.items };
  }
}

/**
 * Subtree totals per thread over the thread and all its descendants (FR-TRNS-0085). Parents must be
 * resolved. Keyed by native id; a cycle in the parent links is cut at the first repeat.
 */
export function subtreeTotals(threads: readonly ThreadAnalysis[]): Map<string, Subtree> {
  const kids = new Map<string, ThreadAnalysis[]>();
  for (const t of threads) {
    if (t.parent === undefined) continue;
    const l = kids.get(t.parent);
    if (l) l.push(t); else kids.set(t.parent, [t]);
  }
  const out = new Map<string, Subtree>();
  const walk = (t: ThreadAnalysis, path: Set<string>): Subtree => {
    const s: Subtree = { tokens: {}, modelCalls: t.modelCalls, toolCalls: t.toolCalls, threads: 1 };
    for (const u of t.tokens) {
      const k: TokenClasses = {};
      for (const cl of CLASSES) if (u[cl] !== undefined) k[cl] = u[cl] as number;
      addClasses(s.tokens, k);
    }
    if (t.time) s.activeS = t.time.active_s;
    path.add(t.nativeId);
    for (const k of kids.get(t.nativeId) ?? []) {
      if (path.has(k.nativeId)) continue;
      const c = out.get(k.nativeId) ?? walk(k, path);
      addClasses(s.tokens, c.tokens);
      s.modelCalls += c.modelCalls;
      s.toolCalls += c.toolCalls;
      s.threads += c.threads;
      if (c.activeS !== undefined) s.activeS = Math.round(((s.activeS ?? 0) + c.activeS) * 10) / 10;
    }
    path.delete(t.nativeId);
    out.set(t.nativeId, s);
    return s;
  };
  for (const t of threads) if (!out.has(t.nativeId)) walk(t, new Set());
  return out;
}
