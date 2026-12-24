/**
 * Probe evaluation on the lookup pass (FR-TRNS-0097, 0098). Each probe is a matcher over the strings lookup searches
 * (engine/search.ts decides which; they are collected once per entry). An entry counts once per probe; a copied entry
 * counts under its owner ref. State per probe: count, first and last ref, threads, first occurrence per thread, and the
 * earliest timed occurrence. Verdicts: `not_recorded` from the agent table, then count bounds, then order. Pure apart from
 * its own state.
 */
import type { AgentTable, EntryFacts, Metric, RawEntry } from "../dialects/types.js";
import type { ProbeOrder, ProbeRow, ProbeSummary, ProbeVerdict } from "../output-types.js";
import type { AreaItem, TranscriptProbe } from "../types.js";
import { isCallRole, isEventRole } from "../probes.js";
import { AreaMatcher } from "./area-match.js";
import { areaFilter, type InArea } from "./area-filter.js";
import { parseArea } from "./area.js";
import type { CopyMark } from "./copies.js";
import { acceptsEntry, type EntryInfo } from "./entry-filter.js";
import type { AnalyzerView } from "./run.js";
import { callFieldOf, callFiltered, compileQuery, type StringVisit } from "./search.js";

interface Occ {
  ref: string;
  thread: string;
  seq: number;
  ms?: number;
}

interface State {
  /** An entry lay in the probe's own area. */
  reached?: true;
  probe: TranscriptProbe;
  re: RegExp;
  matcher?: AreaMatcher;
  inArea?: InArea;
  count: number;
  first?: Occ;
  last?: string;
  threads: Set<string>;
  perThread: Map<string, Occ>;
  earliest?: Occ;
}

/** Threads (and per-thread order pairs) listed in a row; the rest is a count, so a row stays small with many threads (FR-TRNS-0100). */
export const ROW_THREADS_LISTED = 5;

export interface ProbeEntry {
  e: RawEntry;
  facts: readonly EntryFacts[];
  owner: string;
  copy?: CopyMark | undefined;
  info: EntryInfo;
  v: AnalyzerView;
  /** The record type is an echo of another entry: only a probe whose own `kind` names it sees it (FR-TRNS-0096). */
  echo?: boolean;
}

export interface ProbeScope {
  /** An `area` was given to the call; probes without their own area are then inside it. */
  hasArea: boolean;
  inArea: InArea;
}

const msOf = (e: RawEntry, facts: readonly EntryFacts[]): number | undefined => {
  const t = facts.find((f) => f.time && f.time.approx !== true && (f.pos === undefined || f.pos === e.pos))?.time;
  const ms = t ? Date.parse(t.iso) : NaN;
  return Number.isNaN(ms) ? undefined : ms;
};

/** Whether the table says the agent records what the probe's filters need; else the reason. */
export function notRecordedReason(p: TranscriptProbe, table: AgentTable): string | undefined {
  if (p.role !== undefined) {
    const produced = isEventRole(p.role)
      ? (p.role === "skill_load" || p.role === "spawn_call" || p.role === "file_write" || table.capabilities[p.role === "failed_call" ? "per_call_failures" : (p.role as Metric)] === "recorded")
      : isCallRole(p.role)
      ? Object.values(table.callRoles).includes(p.role as never)
      : Object.values(table.knownTypes).some((m) => Object.values(m).includes(p.role as never));
    if (!produced) return `role ${p.role} is not recorded for this agent`;
  }
  if (p.tool !== undefined && p.role === "tool_result" && table.capabilities.tool_results === "not_recorded") {
    return "tool results are not recorded for this agent, so a result cannot be matched to a tool";
  }
  return undefined;
}

export class ProbeSink {
  private readonly states: State[];
  private readonly byId = new Map<string, State>();
  private seq = 0;

  constructor(
    probes: readonly TranscriptProbe[], private readonly table: AgentTable, private readonly strings: <R>(record: unknown, visit: StringVisit<R>) => R | undefined,
    private readonly scope: ProbeScope,
  ) {
    this.states = probes.map((probe) => {
      const s: State = { probe, re: compileQuery(probe.pattern, probe.regex === true), count: 0, threads: new Set(), perThread: new Map() };
      if (probe.area !== undefined) {
        const items = parseArea(probe.area) as AreaItem[];
        s.matcher = new AreaMatcher(items);
        s.inArea = areaFilter(items);
      }
      this.byId.set(probe.id, s);
      return s;
    });
  }

  /** Feeds one entry (already inside the call's own area). */
  record(x: ProbeEntry): void {
    const { e, facts, owner, copy, info, v, echo } = x;
    const seq = this.seq++;
    const alias = v.alias(owner);
    let texts: string[] | undefined;
    let callTexts: string[] | undefined;
    let ms: number | undefined;
    let timed = false;
    for (const s of this.states) {
      const p = s.probe;
      // every probe's own area sees every entry, so range state stays right
      if (s.matcher && s.matcher.firstMatch(alias, e.pos, e.phys) < 0) continue;
      s.reached = true;
      if (echo && p.kind !== info.type) continue;
      if (!acceptsEntry(info, p)) continue;
      let ref = `${alias}:${e.pos}`;
      let thread = alias;
      if (copy) {
        // a copy counts under its owner; with no area it is skipped, the owner entry matches itself
        const inArea = s.inArea ?? (this.scope.hasArea ? this.scope.inArea : undefined);
        if (!inArea) continue;
        if (copy.owner) {
          const ownerAlias = v.alias(copy.owner.thread);
          if (inArea(ownerAlias, copy.owner.pos)) continue;
          ref = `${ownerAlias}:${copy.owner.pos}`;
          thread = ownerAlias;
        }
      }
      if (!texts) {
        const found: string[] = [];
        const own: string[] = [];
        this.strings(e.record, (t, path) => {
          found.push(t);
          if (t !== "" && callFieldOf(path) !== undefined) own.push(t);
          return undefined;
        });
        texts = found;
        callTexts = own.length > 0 ? own : found;
      }
      // a probe on a tool or a call-tied role matches the call input and result output, as lookup does (FR-TRNS-0122)
      const pool = p.role === "file_write" ? (info.written ?? []) : callFiltered(p) ? (callTexts as string[]) : texts;
      if (!pool.some((t) => s.re.test(t))) continue;
      if (!timed) {
        ms = msOf(e, facts);
        timed = true;
      }
      const occ: Occ = { ref, thread, seq, ...(ms !== undefined ? { ms } : {}) };
      s.count += 1;
      s.first ??= occ;
      s.last = ref;
      s.threads.add(thread);
      if (!s.perThread.has(thread)) s.perThread.set(thread, occ);
      if (ms !== undefined && (!s.earliest || ms < (s.earliest.ms as number))) s.earliest = occ;
    }
  }

  rows(): { probes: ProbeRow[]; summary: ProbeSummary } {
    const summary: ProbeSummary = { pass: 0, fail: 0, not_recorded: 0 };
    const probes = this.states.map((s) => {
      const row = this.row(s);
      summary[row.verdict] += 1;
      if (row.not_exercised) summary.not_exercised = (summary.not_exercised ?? 0) + 1;
      return row;
    });
    return { probes, summary };
  }

  private row(s: State): ProbeRow {
    const p = s.probe;
    const row: ProbeRow = { id: p.id, verdict: "pass", count: s.count, threads: [...s.threads].slice(0, ROW_THREADS_LISTED) };
    if (s.threads.size > ROW_THREADS_LISTED) row.threads_more = s.threads.size - ROW_THREADS_LISTED;
    if (s.first) row.first_ref = s.first.ref;
    if (s.last !== undefined) row.last_ref = s.last;
    const missing = notRecordedReason(p, this.table);
    const order = this.order(s);
    if (order?.order) {
      row.order = order.order;
      const per = order.order.per_thread;
      if (per && per.length > ROW_THREADS_LISTED) {
        // the verdict above was decided on every pair; failing pairs are listed first
        const sorted = [...per.filter((x) => !x.holds), ...per.filter((x) => x.holds)];
        row.order = { ...order.order, per_thread: sorted.slice(0, ROW_THREADS_LISTED), per_thread_more: per.length - ROW_THREADS_LISTED };
      }
    }
    let verdict: ProbeVerdict = "pass";
    let reason: string | undefined;
    if (missing !== undefined) {
      verdict = "not_recorded";
      reason = missing;
    } else if (s.count < (p.min ?? (p.max === 0 ? 0 : 1)) || (p.max !== undefined && s.count > p.max)) {
      verdict = "fail";
    } else if (order) {
      verdict = order.verdict;
      reason = order.reason;
    }
    // "must not occur" says nothing about an area the session never reached (FR-TRNS-0136): the verdict stays, the row says so
    if (verdict === "pass" && p.area !== undefined && s.reached !== true) {
      row.not_exercised = true;
      reason = "nothing was checked: the session has no entry in the probe's area";
    }
    row.verdict = verdict;
    if (reason !== undefined) row.reason = reason;
    return row;
  }

  /** Ordering of a probe against its `before`/`after` probe; undefined without one or without an own match. */
  private order(s: State): { verdict: ProbeVerdict; order?: ProbeOrder; reason?: string } | undefined {
    const p = s.probe;
    const otherId = p.before ?? p.after;
    if (otherId === undefined) return undefined;
    const other = this.byId.get(otherId) as State;
    const scope = p.order_scope ?? "session";
    // the other probe has no match: fail, whatever this probe's own count (FR-TRNS-0098)
    if (other.count === 0 || !other.first) {
      return { verdict: "fail", order: { scope, ...(s.first ? { self_ref: s.first.ref } : {}) }, reason: `probe ${otherId} has no match` };
    }
    if (s.count === 0 || !s.first) return undefined;
    const wantBefore = p.before !== undefined;
    const holds = (selfLess: boolean): boolean => (wantBefore ? selfLess : !selfLess);
    if (scope === "thread") {
      const per = [...s.perThread].filter(([t]) => other.perThread.has(t)).map(([thread, a]) => {
        const b = other.perThread.get(thread) as Occ;
        return { thread, self_ref: a.ref, other_ref: b.ref, holds: holds(a.seq < b.seq) };
      });
      if (per.length === 0) return { verdict: "fail", order: { scope, per_thread: per }, reason: `no thread holds both ${p.id} and ${otherId}` };
      return { verdict: per.every((r) => r.holds) ? "pass" : "fail", order: { scope, per_thread: per } };
    }
    let a = s.first;
    let b = other.first;
    if (s.earliest && other.earliest) {
      a = s.earliest;
      b = other.earliest;
    } else if (a.thread !== b.thread) {
      return {
        verdict: "not_recorded", order: { scope, self_ref: a.ref, other_ref: b.ref },
        reason: "no time is recorded for these entries, so entries of different threads cannot be ordered",
      };
    }
    const selfLess = a.ms !== undefined && b.ms !== undefined && a.ms !== b.ms ? a.ms < b.ms : a.seq < b.seq;
    return { verdict: holds(selfLess) ? "pass" : "fail", order: { scope, self_ref: a.ref, other_ref: b.ref } };
  }
}
