/**
 * Turn assignment at thread end (FR-TRNS-0066, AN section 3.3). Pure.
 * Events carry `seg`: the number of candidate turn starts seen before them. Which candidates are
 * real turn starts is known only at thread end, so every event is placed then.
 */
import type { TokenClasses, TurnStatus } from "../output-types.js";
import { comparePos } from "./positions.js";
import type { CallAnalysis, TurnAnalysis } from "./analysis-types.js";

export interface StartRec {
  seg: number;
  pos: string;
  prompt: unknown;
  origin?: string;
  key?: string;
  fallback: boolean;
  time?: string;
  ms?: number;
}
export interface EndRec {
  seg: number;
  key?: string;
  status?: TurnStatus;
  durationMs?: number;
  ms?: number;
}
export interface InjRec { seg: number; label: string }
export interface SpawnRec { seg: number; child: string; /** Prompt records seen before it in the thread (0 = before the first). */ phase?: number }
export interface CallRec extends CallAnalysis { seg: number; mc?: string; phase?: number }
export interface McRec {
  seg: number;
  /** Prompt records seen before the call's first record in the thread (0 = before the first; FR-TRNS-0101). */
  phase?: number;
  tokens: TokenClasses;
  /** Tool calls that named this model call. */
  calls: number;
  /** True once a tokens fact was folded in. */
  tokenized?: true;
  /** Position of the last tool result or injected input before the call's first record (FR-TRNS-0076 cause). */
  cause?: string;
}

export interface ThreadEvents {
  starts: StartRec[];
  ends: EndRec[];
  injs: InjRec[];
  spawns: SpawnRec[];
  calls: CallRec[];
  mcs: Map<string, McRec>;
  /** Last entry position seen per segment (index = seg). */
  lastPosBySeg: string[];
  /** First entry position seen per segment (index = seg). */
  firstPosBySeg: string[];
}

export const CLASSES = ["input", "cache_read", "cache_write", "output", "reasoning"] as const;

export function addClasses(into: TokenClasses, from: TokenClasses): void {
  for (const c of CLASSES) if (from[c] !== undefined) into[c] = (into[c] ?? 0) + (from[c] as number);
}

/** Index of the last active start with `seg <= s`, or -1. */
function indexer(active: readonly number[]): (s: number) => number {
  return (s) => {
    let lo = 0;
    let hi = active.length - 1;
    let ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if ((active[mid] as number) <= s) {
        ans = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return ans;
  };
}

/** Maps a candidate-turn segment to the index of the turn it belongs to (-1 before the first turn). */
export function turnIndexer(ev: ThreadEvents, hasOrigin: boolean): (seg: number) => number {
  return indexer(ev.starts.filter((s) => !(hasOrigin && s.fallback)).map((s) => s.seg));
}

/**
 * Builds the turns of one thread. With `hasOrigin` (some record of the thread recorded an origin)
 * only non-fallback starts begin turns and fallback candidates count as injected input; without it
 * every candidate begins a turn.
 */
export function buildTurns(ev: ThreadEvents, hasOrigin: boolean): TurnAnalysis[] {
  const active = ev.starts.filter((s) => !(hasOrigin && s.fallback));
  const demoted = hasOrigin ? ev.starts.filter((s) => s.fallback) : [];
  const idx = indexer(active.map((s) => s.seg));
  const lastSeg = ev.lastPosBySeg.length - 1;
  const turns: TurnAnalysis[] = active.map((s, i) => {
    const endSeg = i + 1 < active.length ? (active[i + 1] as StartRec).seg - 1 : lastSeg;
    return {
      firstPos: s.pos,
      lastPos: ev.lastPosBySeg[Math.max(endSeg, s.seg)] ?? s.pos,
      ...(s.time !== undefined ? { start: s.time } : {}),
      ...(s.origin !== undefined ? { origin: s.origin } : {}),
      ...(s.prompt !== undefined ? { prompt: s.prompt } : {}),
      injected: {},
      modelCalls: 0,
      tokens: {},
      spawned: [],
      calls: [],
    };
  });
  if (turns.length === 0) return turns;

  const byKey = new Map<string, number>();
  active.forEach((s, i) => s.key !== undefined && byKey.set(s.key, i));
  for (const e of ev.ends) {
    const i = e.key !== undefined ? (byKey.get(e.key) ?? -1) : idx(e.seg);
    const t = turns[i];
    if (!t) continue;
    if (e.status !== undefined) t.status = e.status;
    const st = active[i] as StartRec;
    const ms = e.durationMs ?? (e.ms !== undefined && st.ms !== undefined ? e.ms - st.ms : undefined);
    if (ms !== undefined && ms >= 0) t.durationS = Math.round(ms / 100) / 10;
  }
  for (const s of demoted) bump(turns[idx(s.seg)], s.origin ?? "untagged");
  for (const j of ev.injs) bump(turns[idx(j.seg)], j.label);
  for (const sp of ev.spawns) turns[idx(sp.seg)]?.spawned.push(sp.child);
  for (const c of ev.calls) {
    const { seg: _s, mc: _m, phase: _p, ...call } = c;
    turns[idx(c.seg)]?.calls.push(call);
  }
  const perTurn = new Map<number, number[]>();
  for (const m of ev.mcs.values()) {
    const i = idx(m.seg);
    const t = turns[i];
    if (!t) continue;
    t.modelCalls += 1;
    addClasses(t.tokens, m.tokens);
    (perTurn.get(i) ?? perTurn.set(i, []).get(i)!).push(m.calls);
  }
  for (const [i, counts] of perTurn) {
    const total = counts.reduce((a, b) => a + b, 0);
    if (total > 0) {
      (turns[i] as TurnAnalysis).callsPerModelCall = {
        max: Math.max(...counts),
        mean: Math.round((total / counts.length) * 100) / 100,
      };
    }
  }
  return turns;
}

function bump(t: TurnAnalysis | undefined, label: string): void {
  if (t) t.injected[label] = (t.injected[label] ?? 0) + 1;
}

/** Segment a deferred fact belongs to: the last one that began at or before its position. */
export function segAt(ev: ThreadEvents, current: number, pos: string): number {
  for (let s = current; s >= 0; s--) {
    const first = ev.firstPosBySeg[s];
    const c = first === undefined ? null : comparePos(first, pos);
    if (c === null) return current;
    if (c <= 0) return s;
  }
  return 0;
}
