/**
 * The counting collectors the analyzer registers (aggregates, stats, facets). One place decides
 * what is counted: facts of records that are not copies (FR-TRNS-0051) and are in the area
 * (FR-TRNS-0072). Analysis of turns and threads still sees everything in scope (FR-TRNS-0039).
 */
import type { AgentTable, EntryFacts } from "../dialects/types.js";
import type { Params } from "../types.js";
import type { ThreadAnalysis } from "./analysis-types.js";
import { Aggregator, type AggregateState } from "./aggregates.js";
import { Diagnostics, type DiagnosticsState } from "./diag/index.js";
import type { InArea } from "./area-filter.js";
import { StatsCollector, type StatsState } from "./stats.js";

export class Collectors {
  private readonly agg: Aggregator;
  private readonly stats = new StatsCollector();

  /** Diagnostics A; the analyzer feeds it with the segment and gap of each fact. */
  readonly diag: Diagnostics;

  constructor(
    topN: number, private readonly inArea: InArea, private readonly alias: (nativeId: string) => string,
    table: AgentTable, params: Pick<Params, "top_n" | "path_classes"> & Partial<Pick<Params, "path_classes_table">>,
  ) {
    this.agg = new Aggregator(topN);
    this.diag = new Diagnostics(table, params, inArea, alias);
  }

  /** One record that is not a copy: `entryThread` owns it; each fact may name another thread. */
  entry(entryThread: string, entryPos: string, facts: readonly EntryFacts[]): void {
    if (this.inArea(this.alias(entryThread), entryPos)) this.stats.record(entryThread, facts.filter((f) => f.pos === undefined || f.pos === entryPos));
    for (const f of facts) this.fact(f.thread ?? entryThread, f.pos ?? entryPos, f);
  }

  /** A deferred fact (end of thread). */
  fact(thread: string, pos: string, f: EntryFacts): void {
    this.stats.track(thread, f);
    if (!this.inArea(this.alias(thread), pos)) return;
    this.agg.fact(thread, pos, f);
    this.stats.fact(thread, f);
  }

  endThread(t: ThreadAnalysis): void {
    this.stats.endThread(t, t.alias, this.inArea);
  }

  result(): { aggregates: AggregateState; stats: StatsState; diag: DiagnosticsState } {
    const aggregates = this.agg.state();
    const stats = this.stats.build(aggregates.session);
    const diag = this.diag.result();
    const c = stats.counts;
    if (diag.waitUserS !== undefined) {
      c.waitUserS = diag.waitUserS;
      if (c.wallS !== undefined) c.activeS = Math.round(Math.max(0, c.wallS - diag.waitUserS) * 10) / 10;
    }
    const { repetition: r, interventions: iv, ledger: l, outcome: o } = diag;
    if (r) {
      c.repeatedCalls = r.repeated.total; c.failureRuns = r.failureRuns.total;
      c.rewrittenFiles = r.rewritten.total; c.pollingCalls = r.polling.calls;
    }
    if (iv && iv.total > 0) {
      c.interventions = { ...iv.counts } as Record<string, number>;
      // intervention facts are already in the facet; user questions come from call roles
      const q = iv.counts.user_question;
      if (q) stats.facets.intervention_kind.set("user_question", q);
    }
    if (l) { c.ledgerItems = l.items; c.ledgerCompleted = l.completed; c.ledgerOpenAtEnd = l.openAtEnd; }
    if (o) { c.filesCreated = o.created; c.filesModified = o.modified; c.filesDeleted = o.deleted; }
    return { aggregates, stats, diag };
  }
}
