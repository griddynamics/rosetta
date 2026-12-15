/**
 * Token leaders (FR-TRNS-0101): the all-thread token total split into main and subagents, the largest threads, and the
 * main-thread phases (one per prompt record: its own calls plus every subagent spawned in it, with descendants).
 * Pure; computed from the analyzed threads. Total = input + cache_read + cache_write + output (reasoning sits inside output).
 * Absent when no thread recorded tokens (FR-TRNS-0070).
 */
import type { Phases, TokenClasses, TokenSplit } from "../output-types.js";
import type { ThreadAnalysis } from "./analysis-types.js";

const share = (n: number, total: number): number => (total > 0 ? Math.round((n / total) * 10000) / 10000 : 0);

/** Sum of the token classes that add up (reasoning is a part of output); undefined when none is recorded. */
export function totalOf(t: TokenClasses | undefined): number | undefined {
  if (!t) return undefined;
  const parts = [t.input, t.cache_read, t.cache_write, t.output].filter((x): x is number => x !== undefined);
  return parts.length === 0 ? undefined : parts.reduce((a, n) => a + n, 0);
}

/** Total tokens of one thread over its models. */
export function threadTotal(t: ThreadAnalysis): number | undefined {
  const per = t.tokens.map((u) => totalOf(u)).filter((x): x is number => x !== undefined);
  return per.length === 0 ? undefined : per.reduce((a, n) => a + n, 0);
}

/** Main versus subagents and the largest threads, over `threads` (the threads in the call's area). */
export function tokenSplit(threads: readonly ThreadAnalysis[], alias: (id: string) => string, top = 3): TokenSplit | undefined {
  const rows = threads.flatMap((t) => {
    const n = threadTotal(t);
    return n === undefined ? [] : [{ t, n }];
  });
  if (rows.length === 0) return undefined;
  const total = rows.reduce((a, r) => a + r.n, 0);
  const main = rows.filter((r) => r.t.isMain).reduce((a, r) => a + r.n, 0);
  const ranked = [...rows].sort((a, b) => b.n - a.n);
  const row = (r: { t: ThreadAnalysis; n: number }): TokenSplit["largest"] => ({
    thread: alias(r.t.nativeId), total: r.n, share: share(r.n, total),
    ...(r.t.peakContext ? { peak_context: r.t.peakContext.tokens } : {}),
  });
  return {
    total, main_total: main, main_share: share(main, total), subagents_total: total - main, subagents_share: share(total - main, total),
    largest: row(ranked[0]!), top_subagents: ranked.filter((r) => !r.t.isMain).slice(0, top).map(row),
  };
}

/**
 * Phases of the main thread: one per prompt record (a prompt in the middle of a turn starts a phase), phase 0 before the
 * first prompt when it holds tokens. A phase's tokens are its own model calls plus every subagent spawned in it with its
 * descendants; a child of main with no spawning call falls in the phase of its creation time (else its first time).
 * Undefined when the main thread is not in `threads` or nothing recorded tokens.
 */
export function phasesOf(threads: readonly ThreadAnalysis[], alias: (id: string) => string): Phases | undefined {
  const main = threads.find((t) => t.isMain);
  const phases = main?.promptPhases;
  if (!main || !phases) return undefined;
  const byId = new Map(threads.map((t) => [t.nativeId, t]));
  const below = (id: string): number => {
    const t = byId.get(id);
    if (!t) return 0;
    return t.subtree ? (totalOf(t.subtree.tokens) ?? 0) : (threadTotal(t) ?? 0);
  };
  const spawned = new Set(phases.flatMap((p) => p.spawned));
  const extra = new Array<number>(phases.length).fill(0);
  for (const t of threads) {
    if (t.parent !== main.nativeId || spawned.has(t.nativeId)) continue;
    const at = Date.parse(t.created ?? t.start ?? "");
    if (Number.isNaN(at)) continue;
    let i = 0;
    while (i + 1 < phases.length && (phases[i + 1]!.ms ?? Infinity) <= at) i++;
    extra[i] = (extra[i] as number) + below(t.nativeId);
  }
  const total = threads.reduce((a, t) => a + (threadTotal(t) ?? 0), 0);
  if (total === 0) return undefined;
  const rows = phases.map((p, i) => ({
    phase: i, ref: p.ref ?? `${alias(main.nativeId)}:${main.firstPos ?? ""}`,
    tokens: (totalOf(p.tokens) ?? 0) + p.spawned.reduce((a, id) => a + below(id), 0) + (extra[i] as number),
  })).filter((r) => r.phase > 0 || r.tokens > 0).map((r) => ({ ...r, share: share(r.tokens, total) }));
  if (rows.length === 0) return undefined;
  const largest = rows.reduce((a, r) => (r.tokens > a.tokens ? r : a), rows[0]!);
  return { total, largest, rows };
}
