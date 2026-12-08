/**
 * The `diagnostics` section of the extract result (FR-TRNS-0075-0079, 0084-0089): shapes the collector
 * state, aliases the refs, and applies the cut slots the budget decides (timelines step 2, spawn rows
 * step 4, refs step 6, compactions step 8, list length step 9). Pure. A list the format cannot produce is absent (0070).
 */
import type {
  CacheDrop, ClassOutput, Compaction, ContextJump, CrossThreadRead, Diagnostics, FailureRun, FailureSignature,
  InstructionDup, InstructionTimeline, Intervention, Ledger, OutcomeFile, PollingRun, RepeatedCall, RewrittenFile, SpawnRow,
} from "../output-types.js";
import type { Ref } from "../types.js";
import type { AnalyzerState } from "./analysis-types.js";
import type { InArea } from "./area-filter.js";
import type { DiagnosticsState } from "./diag/index.js";

/** What the budget cut leaves: true = detail kept. */
export interface DiagDetail {
  timelines: boolean;
  spawnRows: boolean;
  refs: boolean;
  compactions: boolean;
  /** Step 9: the lists of measures keep their first `limit` items, `omitted_items` counts the rest; event lists (interventions, failure runs, signatures, polling) are never shortened. */
  limit?: number;
}

/** Thread aliases kept per item once the refs are cut. */
const THREADS_KEPT = 5;

export const FULL_DIAG: DiagDetail = { timelines: true, spawnRows: true, refs: true, compactions: true };

export interface DiagCtx {
  alias: (nativeId: string) => string;
  inArea: InArea;
}

const range = (alias: string, first: string, last: string): string => (first === last ? `${alias}:${first}` : `${alias}:${first}-${last}`);

/** Compactions inside the area, per thread. */
export function compactionsOf(state: AnalyzerState, inArea: InArea): Record<string, Compaction[]> {
  const out: Record<string, Compaction[]> = {};
  for (const t of state.threads) {
    const c = t.compactions.filter((x) => inArea(t.alias, x.pos)).map((x): Compaction => ({
      ref: `${t.alias}:${x.pos}`, ...(x.pre !== undefined ? { pre: x.pre } : {}), ...(x.post !== undefined ? { post: x.post } : {}),
    }));
    if (c.length > 0) out[t.alias] = c;
  }
  return out;
}

export function shapeDiagnostics(d: DiagnosticsState | undefined, state: AnalyzerState, c: DiagCtx, detail: DiagDetail): Diagnostics {
  const ref = (r: Ref): string => `${c.alias(r.thread)}:${r.pos}`;
  /** `refs` of an item that lists several: top_n kept, the rest counted; both go at step 6. */
  const refs = (list: readonly Ref[], count: number, last?: Ref): { first_ref?: string; last_ref?: string; refs?: string[]; omitted?: number } => ({
    // first and last ref are never cut (FR-TRNS-0084)
    ...(list.length > 0 ? { first_ref: ref(list[0] as Ref), last_ref: ref(last ?? (list[list.length - 1] as Ref)) } : {}),
    ...(detail.refs ? { refs: list.map(ref), omitted: count - list.length } : {}),
  });
  /** Thread aliases of an item: with the refs cut (step 6) at most THREADS_KEPT, the rest counted in `threads_omitted`. */
  const threadsOf = (list: readonly string[]): { threads: string[]; threads_omitted?: number } =>
    detail.refs || list.length <= THREADS_KEPT ? { threads: list.map(c.alias) } : { threads: list.slice(0, THREADS_KEPT).map(c.alias), threads_omitted: list.length - THREADS_KEPT };
  const omitted: Record<string, number> = {};
  const left = (name: string, total: number, kept: number): void => {
    if (total > kept) omitted[name] = total - kept;
  };
  const out = {} as Diagnostics;
  const oc = d?.outputChars;
  if (oc) {
    out.output_by_class = oc.classes.map((k): ClassOutput => ({
      class: k.class, chars: k.chars, first_ref: ref(k.first), last_ref: ref(k.last), ...(detail.refs ? { refs: k.top.map((t) => ref(t.ref)), omitted: k.results - k.top.length } : {}),
    }));
  }
  const cj = d?.contextJumps;
  if (cj) {
    out.context_jumps = cj.items.map((j): ContextJump => ({
      ref: `${c.alias(j.thread)}:${j.pos}`, increase: j.increase, prev_ref: `${c.alias(j.thread)}:${j.prevPos}`,
      ...(j.cause ? { cause_ref: ref(j.cause) } : {}), method: j.method,
    }));
    left("context_jumps", cj.total, cj.items.length);
  }
  const rep = d?.repetition;
  out.repeated_calls = (rep?.repeated.items ?? []).map((r): RepeatedCall => ({
    tool: r.tool, thread: c.alias(r.thread), count: r.count, ...refs(r.refs, r.count, r.last),
  }));
  // a format that records no per-call failures has no failure runs to list: omitted, not an empty list (FR-TRNS-0070, 0073)
  const failuresRecorded = d?.notRecorded.includes("per_call_failures") !== true;
  if (failuresRecorded && d?.failuresPartial !== true) {
    out.failure_runs = (rep?.failureRuns.items ?? []).map((r): FailureRun => ({
      thread: c.alias(r.thread), length: r.length, tools: r.tools,
      first_ref: `${c.alias(r.thread)}:${r.first}`, last_ref: `${c.alias(r.thread)}:${r.last}`,
      ...(detail.refs ? { refs: range(c.alias(r.thread), r.first, r.last) } : {}),
    }));
  }
  out.rewritten_files = (rep?.rewritten.items ?? []).map((r): RewrittenFile => ({
    path: r.path, count: r.count, ...refs(r.refs, r.count, r.last),
  }));
  out.polling = (rep?.polling.items ?? []).map((r): PollingRun => ({
    thread: c.alias(r.thread), count: r.count, roles: r.roles, timeouts_ms: r.timeoutsMs,
    ...(r.timedOut !== undefined ? { timed_out: r.timedOut } : {}),
    first_ref: `${c.alias(r.thread)}:${r.first}`, last_ref: `${c.alias(r.thread)}:${r.last}`,
    ...(detail.refs ? { refs: range(c.alias(r.thread), r.first, r.last) } : {}),
  }));
  if (rep) {
    left("repeated_calls", rep.repeated.total, rep.repeated.items.length);
    if (failuresRecorded && d?.failuresPartial !== true) left("failure_runs", rep.failureRuns.total, rep.failureRuns.items.length);
    left("rewritten_files", rep.rewritten.total, rep.rewritten.items.length);
    left("polling", rep.polling.total, rep.polling.items.length);
  }
  // signatures also come from turn-level errors (FR-TRNS-0079), so they stay when per-call failures are unrecorded or partial
  const sg = d?.signatures;
  // an empty list means "recorded, none": left out when per-call failures are unrecorded or partial and no turn-level error was found (FR-TRNS-0070)
  if ((sg?.items.length ?? 0) > 0 || (failuresRecorded && d?.failuresPartial !== true)) {
    out.failure_signatures = (sg?.items ?? []).map((s): FailureSignature => ({
      signature: s.signature, count: s.count, first_ref: ref(s.firstRef), last_ref: ref(s.lastRef), ...threadsOf(s.threads),
    }));
  }
  if (sg) left("failure_signatures", sg.distinct, sg.items.length);
  const iv = d?.interventions;
  if (iv && (iv.items.length > 0 || ["interrupt", "rejected_call", "mid_turn_message"].some((m) => !(d?.notRecorded as string[]).includes(m)))) {
    out.interventions = iv.items.map((i): Intervention => ({
      kind: i.kind, thread: c.alias(i.thread), ...(i.turn !== undefined ? { turn: i.turn } : {}), ref: `${c.alias(i.thread)}:${i.pos}`,
      ...(i.answered !== undefined ? { answered: i.answered } : {}), method: i.method,
    }));
    left("interventions", iv.total, iv.items.length);
  }
  const dl = d?.delegation;
  if (detail.spawnRows && dl) {
    out.spawn_rows = dl.spawnRows.map((s): SpawnRow => ({
      ref: `${c.alias(s.parent)}:${s.pos}`,
      child: s.child === undefined ? null : c.alias(s.child), ...(s.promptWords !== undefined ? { prompt_words: s.promptWords } : {}),
      ...(s.mode !== undefined ? { mode: s.mode } : {}), ...(s.firstCall ? { first_call: s.firstCall } : {}),
      rereads: { count: s.rereads.count, ...(s.rereads.refs.length > 0 ? { first_ref: ref(s.rereads.refs[0] as Ref) } : {}), ...(detail.refs ? { refs: s.rereads.refs.map(ref) } : {}) },
      ...(s.parentTokensBefore ? { parent_tokens_before: s.parentTokensBefore } : {}),
    }));
  }
  out.cross_thread_reads = (dl?.crossThreadReads.items ?? []).map((r): CrossThreadRead => ({
    path: r.path, ...threadsOf(r.threads), reads: r.reads, ...refs(r.refs, r.reads, r.last),
  }));
  if (dl) left("cross_thread_reads", dl.crossThreadReads.total, dl.crossThreadReads.items.length);
  out.ledger = {};
  for (const [id, l] of d?.ledger?.threads ?? []) {
    const row: Ledger = { created: l.created, completed: l.completed, open_at_end: l.openAtEnd };
    if (detail.timelines) row.timeline = l.timeline.map((e) => ({ item: e.item, status: e.status, ref: ref(e.ref) }));
    else row.events = l.events;
    out.ledger[c.alias(id)] = row;
  }
  out.instructions = {};
  let dupTotal = 0;
  let dupKept = 0;
  for (const [id, t] of d?.instructions?.threads ?? []) {
    // one shape whatever the budget: `load_counts` and `duplicates` are always there; `loads` (the timeline) and `omitted_loads` add detail when it is listed
    const row: InstructionTimeline = {
      load_counts: t.kindCounts,
      duplicates: t.duplicates.map((x): InstructionDup => ({ kind: x.kind, name: x.name, count: x.count, ...refs(x.refs, x.count, x.last) })),
    };
    if (detail.timelines) {
      row.loads = t.loads.map((l) => ({
        kind: l.kind, ...(l.name !== undefined ? { name: l.name } : {}), ...(l.turn !== undefined ? { turn: l.turn } : {}),
        ref: ref(l.ref), chars: l.chars,
      }));
      if (t.omitted > 0) row.omitted_loads = t.omitted;
    }
    out.instructions[c.alias(id)] = row;
    dupTotal += t.duplicatesTotal ?? t.duplicates.length;
    dupKept += t.duplicates.length;
  }
  left("instruction_duplicates", dupTotal, dupKept);
  if (d?.instructions?.noHookContext) {
    out.no_hook_context = d.instructions.noHookContext.map(c.alias);
    left("no_hook_context", d.instructions.noHookTotal ?? out.no_hook_context.length, out.no_hook_context.length);
  }
  if (d?.eventRefs) {
    out.event_refs = Object.fromEntries(Object.entries(d.eventRefs).map(([k, e]) => [k, {
      count: e.count, ...(e.first ? { first_ref: ref(e.first) } : {}), ...(e.last ? { last_ref: ref(e.last) } : {}),
    }]));
  }
  const oc2 = d?.outcome;
  out.outcome = {
    files: (oc2?.files ?? []).map((f): OutcomeFile => ({
      path: f.path, state: f.state, methods: f.methods, ...(detail.refs ? { ref: ref(f.ref) } : {}),
    })),
    omitted: oc2?.omitted ?? 0,
  };
  const ch = d?.cache;
  if (ch) {
    out.cache_drops = ch.drops.map((x): CacheDrop => ({
      ref: `${c.alias(x.thread)}:${x.pos}`, prev_ref: `${c.alias(x.thread)}:${x.prevPos}`,
      drop: x.drop, ...(x.cause ? { cause: x.cause } : {}),
    }));
    left("cache_drops", ch.total, ch.drops.length);
  }
  if (detail.limit !== undefined) {
    for (const k of ["output_by_class", "context_jumps", "repeated_calls", "rewritten_files", "cross_thread_reads", "cache_drops", "spawn_rows"] as const) {
      const l = out[k] as unknown[] | undefined;
      if (l && l.length > detail.limit) {
        omitted[k] = (omitted[k] ?? 0) + l.length - detail.limit;
        (out as unknown as Record<string, unknown[]>)[k] = l.slice(0, detail.limit);
      }
    }
  }
  if (Object.keys(omitted).length > 0) out.omitted_items = omitted;
  const comp = compactionsOf(state, c.inArea);
  // a format with no compaction records has no compactions to list: absent, not an empty map (FR-TRNS-0070)
  if (d?.notRecorded.includes("compactions") !== true) {
    if (detail.compactions) out.compactions = comp;
    else out.compaction_counts = Object.fromEntries(Object.entries(comp).map(([a, l]) => [a, l.length]));
  }
  return out;
}
