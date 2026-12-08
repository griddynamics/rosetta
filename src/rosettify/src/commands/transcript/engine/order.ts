/** Processing order of threads (FR-TRNS-0051): main, then (start, native id); parents first. Pure. */
import type { ThreadInfo } from "../types.js";

function startMs(t: ThreadInfo): number | undefined {
  if (t.start === undefined) return undefined;
  const n = Date.parse(t.start);
  return Number.isNaN(n) ? undefined : n;
}

function byStartThenId(a: ThreadInfo, b: ThreadInfo): number {
  const sa = startMs(a);
  const sb = startMs(b);
  if (sa !== undefined && sb !== undefined && sa !== sb) return sa < sb ? -1 : 1;
  if ((sa === undefined) !== (sb === undefined)) return sa === undefined ? 1 : -1;
  return a.nativeId < b.nativeId ? -1 : a.nativeId > b.nativeId ? 1 : 0;
}

/**
 * `main` first; the rest by (start, native id), except that a thread whose parent is in the list
 * is placed after that parent (ancestors before descendants). A cycle falls back to the sorted order.
 */
export function processingOrder(threads: readonly ThreadInfo[], mainId: string | undefined): ThreadInfo[] {
  const rest = threads.filter((t) => t.nativeId !== mainId).sort(byStartThenId);
  const ids = new Set(threads.map((t) => t.nativeId));
  const out: ThreadInfo[] = [];
  const main = threads.find((t) => t.nativeId === mainId);
  if (main) out.push(main);
  const placed = new Set(out.map((t) => t.nativeId));
  let pending = rest;
  while (pending.length > 0) {
    const ready = pending.filter((t) => t.parent === undefined || !ids.has(t.parent) || placed.has(t.parent));
    const take = ready.length > 0 ? ready[0] : pending[0];
    out.push(take as ThreadInfo);
    placed.add((take as ThreadInfo).nativeId);
    pending = pending.filter((t) => t !== take);
  }
  return out;
}
