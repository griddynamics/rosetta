/**
 * The `diagnostics` section of the extract result (FR-TRNS-0075-0079, 0084-0089): shapes the collector
 * state, aliases the refs, and applies the cut slots the budget decides (timelines step 2, spawn rows
 * step 4, refs step 6, compactions step 8, list length step 9). Pure. A list the format cannot produce is absent (0070).
 */
import { createHash } from "node:crypto";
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
  /** Page mode (FR-TRNS-0100): items skipped at the start of each list of measures; `limit`, else `window`, counts from there. */
  offset?: number;
  window?: number;
  /** The whole lists, without the call's page (to tell whether items follow the page). */
  whole?: boolean;
}

/** Thread aliases kept per item once the refs are cut. */
const THREADS_KEPT = 5;

/** The lists of measures: step 9 shortens them and `offset` pages them; event lists are never shortened. */
export const MEASURE_LISTS = ["output_by_class", "context_jumps", "repeated_calls", "rewritten_files", "cross_thread_reads", "cache_drops", "spawn_rows"] as const;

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
      ...(x.window !== undefined ? { window: x.window } : {}),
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
    out.output_by_tool = oc.byToolClass;
    if (oc.item) out.output_item_layer = { chars: oc.item.chars, opaque: oc.item.opaque, results: oc.item.results, by_class: oc.item.byClass, by_tool: oc.item.byToolClass };
  }
  const cj = d?.contextJumps;
  if (cj) {
    out.context_jumps = cj.items.map((j): ContextJump => ({
      ref: `${c.alias(j.thread)}:${j.pos}`, increase: j.increase, prev_ref: `${c.alias(j.thread)}:${j.prevPos}`,
      ...(j.cause ? { cause_ref: ref(j.cause) } : {}),
      ...(j.largest ? { largest_result: { chars: j.largest.chars, ref: `${c.alias(j.thread)}:${j.largest.pos}` } } : {}), method: j.method,
    }));
    left("context_jumps", cj.total, cj.items.length);
  }
  const rep = d?.repetition;
  out.repeated_calls = (rep?.repeated.items ?? []).map((r): RepeatedCall => ({
    tool: r.tool, thread: c.alias(r.thread), count: r.count, ...refs(r.refs, r.count, r.last),
  }));
  // no call repeats: the highest count is 1, its first call named and labelled below the repeat threshold of 2 (FR-TRNS-0108)
  if (out.repeated_calls.length === 0 && rep?.firstCall) {
    out.repeat_max = { count: 1, below_threshold: true, tool: rep.firstCall.tool, thread: c.alias(rep.firstCall.thread), first_ref: `${c.alias(rep.firstCall.thread)}:${rep.firstCall.pos}` };
  }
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
    thread: c.alias(r.thread), count: r.count, roles: r.roles, tools: r.tools, timeouts_ms: r.timeoutsMs,
    ...(r.timedOut !== undefined ? { timed_out: r.timedOut } : {}),
    first_ref: `${c.alias(r.thread)}:${r.first}`, last_ref: `${c.alias(r.thread)}:${r.last}`,
    ...(detail.refs ? { refs: range(c.alias(r.thread), r.first, r.last) } : {}),
  }));
  if (rep) {
    left("repeated_calls", rep.repeated.total, rep.repeated.items.length);
    if (failuresRecorded && d?.failuresPartial !== true) left("failure_runs", rep.failureRuns.total, rep.failureRuns.items.length);
    left("rewritten_files", rep.rewritten.total, rep.rewritten.items.length);
    left("polling", rep.polling.total, rep.polling.items.length);
    // totals of every loop, whatever top_n keeps of the list (FR-TRNS-0078 d)
    if (rep.polling.calls > 0 && rep.polling.byTool && rep.polling.byThread) {
      out.polling_by_tool = rep.polling.byTool;
      out.polling_by_thread = Object.fromEntries(Object.entries(rep.polling.byThread).map(([id, n]) => [c.alias(id), n]));
    }
  }
  const sg = d?.signatures;
  const sigRow = (s: NonNullable<typeof sg>["items"][number]): FailureSignature => ({
    signature: s.signature, hash: createHash("sha1").update(s.signature).digest("hex").slice(0, 8), count: s.count, first_ref: ref(s.firstRef), last_ref: ref(s.lastRef), ...threadsOf(s.threads),
  });
  // call failures only: absent where the format records no per-call failure (a not_recorded warning names it), and
  // where it records them for some tools only and none was found; an empty list means "recorded, none" (FR-TRNS-0070, 0109)
  // a partial format (failures of some tool kinds only) lists them when such a call is in the area: an empty list is "none of those calls failed"
  const partialCovered = d?.failuresPartial === true && (d.failureCover?.calls ?? 0) > 0;
  if (failuresRecorded && ((sg?.items.length ?? 0) > 0 || d?.failuresPartial !== true || partialCovered)) out.failure_signatures = (sg?.items ?? []).map(sigRow);
  // the diagnostics fields only (stats names failed_calls itself)
  if (d?.failureGaps) out.not_recorded = Object.fromEntries(Object.entries(d.failureGaps).filter(([k]) => k !== "failed_calls" && k !== "facets.failed_tool"));
  if (d?.failureCover) out.failures_recorded_for = { tool_kinds: d.failureCover.kinds, calls: d.failureCover.calls, failed: d.failureCover.failed };
  if (sg) left("failure_signatures", sg.distinct - sg.turnDistinct, sg.items.length);
  // turn-level errors (codex, cursor turn ends) are no call failures: their own list, present only when one was found (FR-TRNS-0109)
  if (sg && sg.turnItems.length > 0) {
    out.turn_failure_signatures = sg.turnItems.map(sigRow);
    left("turn_failure_signatures", sg.turnDistinct, sg.turnItems.length);
  }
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
    const row: Ledger = {
      created: l.created, completed: l.completed, open_at_end: l.openAtEnd, items_at_end: l.itemsAtEnd, completed_at_end: l.completedAtEnd,
      updates: l.updates, ...(l.last ? { last_ref: ref(l.last) } : {}),
    };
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
      loads_total: t.total,
      load_counts: t.kindCounts,
      ...(t.shellReads > 0 ? { shell_reads: t.shellReads } : {}),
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
    // a failed_call count of 0 where no covered call ran is no "none failed": left out, named in not_recorded
    const gapFailed = d.failureGaps?.["event_refs.failed_call"] !== undefined;
    out.event_refs = Object.fromEntries(Object.entries(d.eventRefs).filter(([k]) => !(gapFailed && k === "failed_call")).map(([k, e]) => [k, {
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
    if (ch.meanShare !== undefined) out.cache_share = { calls: ch.calls, mean: ch.meanShare };
  }
  const off = detail.offset ?? 0;
  const lim = detail.limit ?? detail.window;
  if (lim !== undefined || off > 0) {
    for (const k of MEASURE_LISTS) {
      const l = out[k] as unknown[] | undefined;
      if (!l) continue;
      const end = lim === undefined ? l.length : Math.min(l.length, off + lim);
      const after = l.length - Math.max(end, Math.min(off, l.length));
      if (after > 0) omitted[k] = (omitted[k] ?? 0) + after;
      (out as unknown as Record<string, unknown[]>)[k] = l.slice(off, end);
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
