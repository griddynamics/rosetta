/**
 * Time breakdown (FR-TRNS-0077): per thread and turn, wall time split into model, tool,
 * wait_subagents, wait_user and unexplained. Time is cut into slices between consecutive timed
 * entries in file order; each slice goes to ONE kind with the priority model > tool >
 * wait_subagents > wait_user, so overlaps count once. active = wall - wait_user. Only counters are
 * kept (no per-call list): open calls per kind, whether a model call is pending, and the slices
 * since the last input while that is undecided. Recorded durations are kept beside the derived
 * ones; gaps get what follows them.
 */
import type { AgentTable } from "../../dialects/types.js";
import type { TimeBreakdown } from "../../output-types.js";
import type { GapAnalysis, ThreadAnalysis } from "../analysis-types.js";
import type { FactCtx, TurnOf } from "./context.js";

export type { TimeBreakdown };

const MODEL = 0, TOOL = 1, WAIT_SUB = 2, WAIT_USER = 3, NONE = 4;
const KINDS = 4;

const sec = (ms: number): number => Math.round(ms / 100) / 10;

/** Length of the union of [start, end] pairs (flat), in ms. */
export function unionLength(flat: readonly number[]): number {
  const pairs: Array<[number, number]> = [];
  for (let i = 0; i < flat.length; i += 2) pairs.push([flat[i] as number, flat[i + 1] as number]);
  pairs.sort((a, b) => a[0] - b[0]);
  let sum = 0;
  let curS = 0;
  let curE = -Infinity;
  for (const [s, e] of pairs) {
    if (s > curE) {
      if (curE > curS) sum += curE - curS;
      curS = s;
      curE = e;
    } else if (e > curE) curE = e;
  }
  if (curE > curS) sum += curE - curS;
  return sum;
}

interface Slice { seg: number; kind: number; start: number; end: number }
/** A slice that ended at a candidate turn start: its kind depends on whether the candidate became a turn. */
interface Cand { seg: number; base: number; start: number; end: number; notification: boolean }

interface ThreadTime {
  wm?: number;
  /** True when the entry at the watermark is in the area: a slice counts only when both its ends are. */
  wmIn: boolean;
  prevSeg: number;
  /** Open calls per kind (index = kind). */
  open: number[];
  pending: boolean;
  /** Slices since the last input, while it is not known whether a model call ends them. */
  prov: Slice[];
  bySeg: Map<number, number[]>;
  cands: Cand[];
  /**
   * Slices since the wait anchor: the last record that is not a session lifecycle record, or (Codex) the previous turn's own
   * end record. A prompt makes them wait_user; the next ordinary record commits them as they are; at the thread's end the ones
   * after the last ordinary record are the idle time after the last turn (wait_user).
   */
  held: Slice[];
  /** A turn end record (Codex task_complete, turn_aborted) was seen since the last turn start: everything up to the next prompt is held. */
  afterEnd: boolean;
  /** Time of the last record that is not a session lifecycle record. */
  lastWork?: number;
  /** wait_user ranges, merged when contiguous; flat start, end, seg. */
  waitUser: number[];
  min?: number;
  max?: number;
  segMin: Map<number, number>;
  segMax: Map<number, number>;
  rec: Map<number, Record<string, number>>;
  recTotal: Record<string, number>;
  awaiting: GapAnalysis[];
  bound: Map<string, GapAnalysis[]>;
  roleOpen?: GapAnalysis;
}

export class TimeCollector {
  private readonly threads = new Map<string, ThreadTime>();
  /** wait_user ranges of every thread, flat start/end pairs (session wait_user is their union). */
  private readonly waitUser: number[] = [];

  constructor(private readonly enabled: boolean, private readonly table: AgentTable) {}

  private of(thread: string): ThreadTime {
    let t = this.threads.get(thread);
    if (!t) {
      this.threads.set(thread, (t = {
        wmIn: false, prevSeg: 0, open: new Array<number>(KINDS).fill(0), pending: false, prov: [], bySeg: new Map(), cands: [], held: [], afterEnd: false,
        waitUser: [], segMin: new Map(), segMax: new Map(), rec: new Map(), recTotal: {}, awaiting: [], bound: new Map(),
      }));
    }
    return t;
  }

  private add(t: ThreadTime, s: Slice): void {
    if (s.kind >= NONE || s.end <= s.start) return;
    let a = t.bySeg.get(s.seg);
    if (!a) t.bySeg.set(s.seg, (a = new Array<number>(KINDS).fill(0)));
    a[s.kind] = (a[s.kind] as number) + (s.end - s.start);
    if (s.kind === WAIT_USER) {
      const n = t.waitUser.length;
      if (n > 0 && t.waitUser[n - 1] === s.seg && t.waitUser[n - 2] === s.start) t.waitUser[n - 2] = s.end;
      else t.waitUser.push(s.start, s.end, s.seg);
    }
  }

  fact(c: FactCtx): void {
    if (!this.enabled) return;
    const t = this.of(c.thread);
    const f = c.f;
    if (f.tokens) this.fillBound(t, f.tokens.key, f.tokens.reasoning);
    if (f.durations && c.inArea) this.recorded(t, c.seg, f.durations);
    if (c.deferred) return;
    this.labelGaps(t, c);
    const ms = c.ms;
    if (f.timeless) return;
    if (ms === undefined) {
      this.opens(t, c);
      return;
    }
    if (c.inArea) {
      if (t.min === undefined || ms < t.min) t.min = ms;
      if (t.max === undefined || ms > t.max) t.max = ms;
      const lo = t.segMin.get(c.seg);
      if (lo === undefined || ms < lo) t.segMin.set(c.seg, ms);
      const hi = t.segMax.get(c.seg);
      if (hi === undefined || ms > hi) t.segMax.set(c.seg, ms);
    }
    const start = f.turn && "start" in f.turn ? f.turn.start : undefined;
    const label = f.turn && "injected" in f.turn ? f.turn.injected : undefined;
    const isInput = start !== undefined || label !== undefined || f.role === "injected" || f.result !== undefined;
    const isResponse = !f.result
      && (f.role === "model_call" || f.role === "tool_call" || f.tokens !== undefined || f.assistantText !== undefined || f.call !== undefined);
    const prompt = start !== undefined && !start.fallback;
    const life = this.isLifecycle(f);
    const turnEnd = this.table.waitFromTurnEnd === true && f.turn !== undefined && "end" in f.turn;
    // the wait before a prompt runs from the wait anchor to the prompt (FR-TRNS-0077.AC1); nothing counts before the first turn
    if (prompt && c.inArea) {
      for (const p of t.held) this.add(t, c.seg - 1 >= 1 ? { ...p, kind: WAIT_USER } : p);
      t.held = [];
    } else if (!life && (!t.afterEnd || (turnEnd && c.inArea))) this.release(t); // a later turn end moves the anchor to itself
    const hold = !prompt && ((t.afterEnd && !turnEnd) || life);
    const sliceStart = t.wm;
    const seg = t.prevSeg;
    const base = t.open[TOOL] ? TOOL : t.open[WAIT_SUB] ? WAIT_SUB : t.open[WAIT_USER] ? WAIT_USER : NONE;
    if (sliceStart !== undefined && ms > sliceStart && c.inArea && t.wmIn) {
      const s: Slice = { seg, kind: base, start: sliceStart, end: ms };
      if (hold) t.held.push(s);
      else if (start?.fallback) {
        t.cands.push({
          seg, base, start: sliceStart, end: ms,
          notification: c.gap !== undefined && start.origin !== undefined && this.table.notificationKinds.includes(start.origin),
        });
      } else {
        if (start) {
          // wait_user: from the wait anchor to this prompt, whatever was left open (nothing before the first turn)
          if (c.seg - 1 >= 1) s.kind = WAIT_USER;
        } else if (label !== undefined && c.gap && this.table.notificationKinds.includes(label) && base >= WAIT_SUB) {
          s.kind = WAIT_SUB;
        }
        if (isResponse && t.pending) {
          // the model ran from the last input to here: it outranks everything else in this stretch
          for (const p of t.prov) this.add(t, { ...p, kind: MODEL });
          this.add(t, { ...s, kind: MODEL });
          t.prov = [];
        } else if (isInput) {
          this.commitProv(t);
          this.add(t, s);
        } else if (t.pending) t.prov.push(s);
        else this.add(t, s);
      }
    }
    if (isResponse && t.pending) {
      for (const p of t.prov) this.add(t, { ...p, kind: MODEL });
      t.prov = [];
      t.pending = false;
    } else if (isInput) {
      this.commitProv(t);
      t.pending = true;
    }
    if (prompt) { t.open.fill(0); t.afterEnd = false; } // calls still open at a new turn were never answered
    if (turnEnd && c.inArea) {
      // the turn's own end record anchors the wait before the next prompt; calls still open now are never answered
      this.commitProv(t);
      t.pending = false;
      t.open.fill(0);
      t.afterEnd = true;
    }
    if (!life && c.inArea) t.lastWork = ms;
    this.opens(t, c);
    if (t.wm === undefined || ms > t.wm) { t.wm = ms; t.wmIn = c.inArea; }
    t.prevSeg = c.seg;
  }

  /** Commits held slices as they are (an ordinary record followed them); a pending model call may still claim them. */
  private release(t: ThreadTime): void {
    for (const p of t.held) {
      if (t.pending) t.prov.push(p);
      else this.add(t, p);
    }
    t.held = [];
  }

  /** A session lifecycle record (FR-TRNS-0077): type, a discriminator value or `hook:<event>` in the table's list (`x.` = prefix). */
  private isLifecycle(f: FactCtx["f"]): boolean {
    const list = this.table.lifecycle;
    if (!list || list.length === 0) return false;
    const names = [f.type, ...f.discriminators.map(([, v]) => v), ...(f.hook ? [`hook:${f.hook.event}`] : [])];
    return list.some((l) => (l.endsWith(".") ? names.some((n) => n.startsWith(l)) : names.includes(l)));
  }

  private commitProv(t: ThreadTime): void {
    for (const p of t.prov) this.add(t, p);
    t.prov = [];
  }

  private kindOf(role: string | undefined): number {
    return role === "wait" ? WAIT_SUB : role === "ask_user" ? WAIT_USER : TOOL;
  }

  /** Open and close calls (a closed call stops running at its result). */
  private opens(t: ThreadTime, c: FactCtx): void {
    if (c.call) t.open[this.kindOf(c.call.role)] = (t.open[this.kindOf(c.call.role)] as number) + 1;
    if (c.f.result && c.paired) {
      const k = this.kindOf(c.paired.role);
      t.open[k] = Math.max(0, (t.open[k] as number) - 1);
    }
  }

  private recorded(t: ThreadTime, seg: number, d: NonNullable<FactCtx["f"]["durations"]>): void {
    let s = t.rec.get(seg);
    for (const [k, v] of Object.entries(d)) {
      if (v === undefined) continue;
      if (!s) t.rec.set(seg, (s = {}));
      s[k] = (s[k] ?? 0) + v;
      t.recTotal[k] = (t.recTotal[k] ?? 0) + v;
    }
  }

  /** Marks what follows each gap: the next entry's role, the next model call's reasoning and thinking time. */
  private labelGaps(t: ThreadTime, c: FactCtx): void {
    const f = c.f;
    if (c.gap) {
      if (f.role !== undefined) c.gap.nextRole = f.role;
      else t.roleOpen = c.gap;
      t.awaiting.push(c.gap);
    } else if (t.roleOpen) {
      if (f.time) t.roleOpen = undefined;
      else if (f.role !== undefined) {
        t.roleOpen.nextRole = f.role;
        t.roleOpen = undefined;
      }
    }
    if (t.awaiting.length === 0) return;
    const thinking = f.durations?.thinking_ms;
    if (thinking !== undefined) for (const g of t.awaiting) g.nextThinkingMs ??= thinking;
    if (f.tokens === undefined && f.call === undefined) return;
    const key = f.tokens?.key ?? f.call?.mc;
    const reasoning = f.tokens?.reasoning;
    if (reasoning !== undefined) for (const g of t.awaiting) g.nextReasoningTokens ??= reasoning;
    if (key !== undefined) t.bound.set(key, [...(t.bound.get(key) ?? []), ...t.awaiting]);
    t.awaiting = [];
  }

  private fillBound(t: ThreadTime, key: string, reasoning: number | undefined): void {
    const gaps = t.bound.get(key);
    if (gaps && reasoning !== undefined) for (const g of gaps) g.nextReasoningTokens ??= reasoning;
  }

  endThread(t: ThreadAnalysis, turnOf: TurnOf, hasOrigin: boolean): void {
    const w = this.threads.get(t.nativeId);
    this.threads.delete(t.nativeId);
    if (!this.enabled || !w) return;
    this.commitProv(w);
    // idle after the last record that is not a session lifecycle record is the user's wait (FR-TRNS-0077)
    for (const s of w.held) this.add(w, w.lastWork === undefined || s.start >= w.lastWork ? { ...s, kind: WAIT_USER } : s);
    w.held = [];
    // candidate starts that did not become turns are not user waits; a demoted notification is a subagent wait
    for (const k of w.cands) {
      let kind = k.base;
      if (!hasOrigin) { if (k.base >= WAIT_USER) kind = WAIT_USER; }
      else if (k.notification && k.base >= WAIT_SUB) kind = WAIT_SUB;
      this.add(w, { seg: k.seg, kind, start: k.start, end: k.end });
    }
    const wall = w.min !== undefined && w.max !== undefined ? w.max - w.min : undefined;
    if (wall === undefined && Object.keys(w.recTotal).length === 0) return;
    const n = t.turns.length;
    // per turn: ms by kind; time before the first turn counts in the thread only, and has no wait_user
    const perTurn = new Map<number, number[]>();
    const total = new Array<number>(KINDS).fill(0);
    for (const [seg, parts] of w.bySeg) {
      const i = turnOf(seg);
      for (let k = 0; k < KINDS; k++) {
        if (k === WAIT_USER && i < 0) continue;
        total[k] = (total[k] as number) + (parts[k] as number);
      }
      if (i < 0 || i >= n) continue;
      const acc = perTurn.get(i) ?? perTurn.set(i, new Array<number>(KINDS).fill(0)).get(i) as number[];
      for (let k = 0; k < KINDS; k++) acc[k] = (acc[k] as number) + (parts[k] as number);
    }
    // a subagent waits for its parent, not for the user: its waits are `wait_parent_s`, outside the session's wait_user (FR-TRNS-0118)
    if (t.isMain) {
      for (let i = 0; i < w.waitUser.length; i += 3) {
        if (turnOf(w.waitUser[i + 2] as number) >= 0) this.waitUser.push(w.waitUser[i] as number, w.waitUser[i + 1] as number);
      }
    }
    const waitKey = t.isMain ? "wait_user_s" : "wait_parent_s";
    const build = (parts: readonly number[], wallMs: number): TimeBreakdown => {
      const covered = parts.reduce((a, b) => a + b, 0);
      return {
        model_s: sec(parts[MODEL] as number), tool_s: sec(parts[TOOL] as number),
        wait_subagents_s: sec(parts[WAIT_SUB] as number), [waitKey]: sec(parts[WAIT_USER] as number),
        unexplained_s: sec(Math.max(0, wallMs - covered)), active_s: sec(Math.max(0, wallMs - (parts[WAIT_USER] as number))),
      };
    };
    t.time = build(total, wall ?? 0);
    if (Object.keys(w.recTotal).length > 0) t.time.recorded = w.recTotal;
    // turn windows: from the turn's first time to the next turn's first time (the last turn: its last time)
    const tMin = new Array<number | undefined>(n).fill(undefined);
    const tMax = new Array<number | undefined>(n).fill(undefined);
    for (const [seg, mn] of w.segMin) {
      const i = turnOf(seg);
      if (i < 0 || i >= n) continue;
      if (tMin[i] === undefined || mn < (tMin[i] as number)) tMin[i] = mn;
      const mx = w.segMax.get(seg) as number;
      if (tMax[i] === undefined || mx > (tMax[i] as number)) tMax[i] = mx;
    }
    const recPerTurn = new Map<number, Record<string, number>>();
    for (const [seg, r] of w.rec) {
      const i = turnOf(seg);
      if (i < 0 || i >= n) continue;
      const acc = recPerTurn.get(i) ?? recPerTurn.set(i, {}).get(i) as Record<string, number>;
      for (const [k, v] of Object.entries(r)) acc[k] = (acc[k] ?? 0) + v;
    }
    for (let i = 0; i < n; i++) {
      const lo = tMin[i];
      const hi = tMax[i];
      const rec = recPerTurn.get(i);
      const turn = t.turns[i] as ThreadAnalysis["turns"][number];
      if (lo === undefined || hi === undefined) {
        if (rec) turn.time = { ...build([0, 0, 0, 0], 0), recorded: rec };
        continue;
      }
      const next = tMin[i + 1];
      const end = next !== undefined ? Math.max(hi, next) : hi;
      const tb = build(perTurn.get(i) ?? [0, 0, 0, 0], end - lo);
      if (rec) tb.recorded = rec;
      turn.time = tb;
    }
  }

  /** Union of wait_user over every thread, in seconds. */
  waitUserS(): number | undefined {
    return this.enabled ? sec(unionLength(this.waitUser)) : undefined;
  }
}
