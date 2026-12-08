/**
 * The extract overview (FR-TRNS-0056, 0060-0063, 0067, 0070, 0072, 0074): rows built from the analyzer
 * state. Pure. A metric the format does not record is omitted from the rows (0070, the caller adds the
 * one warning); cost is never computed (0067). Thread rows and `session` cover the whole session, turn
 * rows, gaps, aggregates, stats and facets only the area (0072).
 */
import type { AgentTable, Metric } from "../dialects/types.js";
import type {
  AggregatesSection, Diagnostics, ExtractResult, FacetItem, FileRead, Gap, OutputChars, ThreadRow, TokenClasses, TranscriptSession,
  SessionHeader, SqliteValues, TranscriptStats, TurnRange, TurnRow, WorkspaceMeta,
} from "../output-types.js";
import type { AreaItem, DialectId, Params, ThreadMeta } from "../types.js";
import type { AnalyzerState, GapAnalysis, ThreadAnalysis, TurnAnalysis } from "./analysis-types.js";
import { areaFilter, type InArea } from "./area-filter.js";
import type { CharsBreakdown } from "./diag/output-chars.js";
import type { AggregateState } from "./aggregates.js";
import { type DiagDetail, FULL_DIAG, shapeDiagnostics } from "./diagnostics-shape.js";
import { aggregatesOf, refText, type AggCtx, type AggDetail } from "./overview-agg.js";
import { callItems } from "./overview-calls.js";
import { shapeFacets, shapeStats } from "./overview-stats.js";
import { failuresShown, whenRecorded } from "./recorded.js";
import { bindPromptRef } from "./prompt-bound.js";
import { facetItems, type StatsState } from "./stats.js";
import { DEFAULT_PATH_CLASS_TABLE } from "../tables/path-classes.js";
import { addClasses } from "./turns.js";
import { phasesOf, tokenSplit } from "./leaders.js";

export interface OverviewInput {
  state: AnalyzerState;
  files: FileRead[];
  params: Params;
  /** Table with the active switches applied (`effectiveTable`). */
  table: AgentTable;
  sessionId: string;
  dialectId: DialectId;
  /** Sidecar values from discovery (FR-TRNS-0021, 0022); omitted when not read. */
  sqlite?: SqliteValues;
  workspace?: WorkspaceMeta;
  header?: SessionHeader;
  area?: readonly AreaItem[];
}

/** SQLite value each sqlite-gated metric is read from (FR-TRNS-0021.AC2). */
const SQLITE_VALUE: Partial<Record<Metric, keyof SqliteValues>> = { model: "model", context_pct: "context_pct", tool_results: "tool_results" };

/**
 * The table with the capabilities of the active switches marked recorded. A metric gated by `include_sqlite`
 * counts as recorded only when the database gave its value (FR-TRNS-0021.AC2).
 */
export function effectiveTable(t: AgentTable, params: Params, sqlite?: SqliteValues): AgentTable {
  const capabilities = { ...t.capabilities };
  for (const [m, cap] of Object.entries(capabilities)) {
    if (typeof cap !== "object" || params[cap.switch] !== true) continue;
    if (cap.switch === "include_sqlite") {
      const key = SQLITE_VALUE[m as Metric];
      if (key === undefined || sqlite?.[key] === undefined) continue;
    }
    capabilities[m as Metric] = "recorded";
  }
  return { ...t, capabilities };
}

const range = (alias: string, first: string | undefined, last: string | undefined): string =>
  first === undefined ? alias : last === undefined || last === first ? `${alias}:${first}` : `${alias}:${first}-${last}`;

function outputChars(b: CharsBreakdown, topN: number): OutputChars {
  return { chars: b.chars, opaque: b.opaque, by_class: { ...b.byClass }, by_tool: facetItems(new Map(Object.entries(b.byTool)), topN) };
}

/** Subagent meta values as output fields; only the values the meta.json held. */
function subagentMeta(m: ThreadMeta): NonNullable<ThreadRow["subagent_meta"]> {
  return {
    ...(m.description !== undefined ? { description: m.description } : {}), ...(m.spawnDepth !== undefined ? { spawn_depth: m.spawnDepth } : {}),
    ...(m.finished !== undefined ? { finished: m.finished } : {}), ...(m.requestShape !== undefined ? { request_shape: m.requestShape } : {}),
    ...(m.toolUseId !== undefined ? { tool_use_id: m.toolUseId } : {}),
  };
}

/** The JSONL models of a thread; for the main thread of a cursor session with none, the SQLite model (FR-TRNS-0021). */
function threadModels(t: ThreadAnalysis, o: OverviewInput): string[] {
  const jsonl = [...t.models];
  return jsonl.length === 0 && t.parent === undefined && o.sqlite?.model !== undefined ? [o.sqlite.model] : jsonl;
}

function threadRow(t: ThreadAnalysis, o: OverviewInput, alias: (id: string) => string, whole: boolean, hookContext: ReadonlyMap<string, boolean>): ThreadRow {
  const rec = (m: Metric): boolean => o.table.capabilities[m] === "recorded";
  const last = t.lastText;
  return {
    alias: t.alias, id: t.nativeId, ...(t.role !== undefined ? { role: t.role } : {}),
    ...(t.meta ? { subagent_meta: subagentMeta(t.meta) } : {}),
    ...(rec("model") ? { models: threadModels(t, o) } : {}), ...(t.effort !== undefined ? { effort: t.effort } : {}),
    ...(t.parent !== undefined ? { parent: alias(t.parent) } : {}),
    ...(t.spawnRef ? { spawn_ref: refText(alias, t.spawnRef) } : {}), refs: range(t.alias, t.firstPos, t.lastPos),
    // a format whose turn events name no subagent records no subagent turns: absent, never 0 (FR-TRNS-0109)
    ...(t.parent !== undefined && o.table.subagentTurnsNotRecorded ? {} : { turns: t.turns.length }),
    ...(t.userRecords !== undefined ? { user_records: t.userRecords } : {}),
    ...(rec("model_calls") ? { model_calls: t.modelCalls } : {}), ...(rec("tokens") ? { tokens: t.tokens } : {}),
    ...(t.advisor ? { advisor_tokens: t.advisor } : {}),
    ...(rec("per_call_context") && t.peakContext ? { peak_context: { tokens: t.peakContext.tokens, ref: t.peakContext.ref } } : {}),
    ...(rec("per_call_input") && t.firstCall ? { first_call: t.firstCall } : {}),
    ...(rec("timestamps") ? {
      ...(t.created !== undefined ? { created: t.created } : {}),
      ...(t.start !== undefined ? { start: t.start } : {}), ...(t.end !== undefined ? { end: t.end } : {}),
      ...(t.spanS !== undefined ? { span_s: t.spanS } : {}), ...(t.steps ? { steps: t.steps } : {}),
    } : {}),
    tool_calls: t.toolCalls, ...(failuresShown(o.table, t.failedCalls.count) ? { failed_calls: t.failedCalls } : {}),
    ...(t.layers ? { layers: t.layers } : {}),
    ...(hookContext.has(t.nativeId) ? { hook_context: hookContext.get(t.nativeId) as boolean } : {}),
    ...(rec("messages") ? { msgs_sent: t.msgsSent, msgs_received: t.msgsReceived } : {}),
    ...(rec("turn_status") ? { failed_turns: t.failedTurns } : {}), ...(rec("api_errors") ? { api_errors: t.apiErrors } : {}),
    // diagnostics collected inside the area only: left out when an area narrows the call, so a row never mixes scopes
    ...(whole && t.time ? { time: t.time } : {}),
    ...(t.subtree ? { subtree: { ...(Object.keys(t.subtree.tokens).length > 0 ? { tokens: t.subtree.tokens } : {}), ...(rec("model_calls") ? { model_calls: t.subtree.modelCalls } : {}), tool_calls: t.subtree.toolCalls,
      ...(whole && t.subtree.activeS !== undefined ? { active_s: t.subtree.activeS } : {}) } } : {}),
    ...(whole && t.outputChars ? { output_chars: outputChars(t.outputChars, o.params.top_n) } : {}),
    ...(whole && t.cacheReadShare !== undefined ? { cache_read_share: t.cacheReadShare } : {}),
    ...(whole ? assistantTextStats(t) : {}),
    ...(whole && last ? { last_text: {
      descriptor: { $descriptor: { kind: last.kind, words: last.words, chars: last.chars, lines: last.lines, ref: `${t.alias}:${last.pos}` } },
      ref: `${t.alias}:${last.pos}`,
    } } : {}),
  };
}

/** Assistant texts per turn of a thread (turns where the format recorded the metric); absent when none did. */
function assistantTextStats(t: ThreadAnalysis): { assistant_texts?: { max: number; max_ref: string; mean: number; turns: number } } {
  const with_ = t.turns.filter((u) => u.assistantTexts !== undefined);
  if (with_.length === 0) return {};
  const counts = with_.map((u) => u.assistantTexts as number);
  const sum = counts.reduce((a, n) => a + n, 0);
  const max = Math.max(...counts);
  // the first turn with the most texts, by its first entry (the prompt)
  const top = with_[counts.indexOf(max)] as TurnAnalysis;
  return { assistant_texts: { max, max_ref: `${t.alias}:${top.firstPos}`, mean: Math.round((sum / counts.length) * 100) / 100, turns: counts.length } };
}

function turnRow(t: ThreadAnalysis, u: TurnAnalysis, o: OverviewInput, alias: (id: string) => string): TurnRow {
  const rec = (m: Metric): boolean => o.table.capabilities[m] === "recorded";
  // stored already rendered at overview level (prompt-bound.ts): only the refs are bound here
  const prompt = u.prompt === undefined ? undefined : bindPromptRef(u.prompt, `${t.alias}:${u.firstPos}`);
  return {
    refs: range(t.alias, u.firstPos, u.lastPos), ...(u.start !== undefined ? { start: u.start } : {}),
    ...(u.durationS !== undefined ? { duration_s: u.durationS } : {}), ...(u.origin !== undefined ? { origin: u.origin } : {}),
    ...(u.status !== undefined ? { status: u.status } : {}), ...(prompt !== undefined ? { prompt: prompt as TurnRow["prompt"] } : {}),
    ...(Object.keys(u.injected).length > 0 ? { injected: u.injected } : {}),
    ...(rec("model_calls") ? { model_calls: u.modelCalls } : {}), ...(rec("tokens") ? { tokens: u.tokens } : {}),
    ...(u.callsPerModelCall ? { calls_per_model_call: u.callsPerModelCall } : {}),
    ...(u.spawned.length > 0 ? { spawned: u.spawned.map(alias) } : {}),
    ...(u.assistantTexts !== undefined ? { assistant_texts: u.assistantTexts } : {}),
    ...(u.lastTextPos !== undefined ? { last_text_ref: `${t.alias}:${u.lastTextPos}` } : {}),
    ...(u.time ? { time: u.time } : {}), ...(u.outputChars ? { output_chars: outputChars(u.outputChars, o.params.top_n) } : {}),
    calls: callItems(t.alias, u.calls, o.params.collapse_min, rec("per_call_failures")),
  };
}

function gapOf(t: ThreadAnalysis, g: GapAnalysis): Gap {
  return {
    s: g.s, from: `${t.alias}:${g.from}`, to: `${t.alias}:${g.to}`, ...(g.nextRole !== undefined ? { next_role: g.nextRole } : {}),
    ...(g.nextReasoningTokens !== undefined ? { next_reasoning_tokens: g.nextReasoningTokens } : {}),
    ...(g.nextThinkingMs !== undefined ? { next_thinking_ms: g.nextThinkingMs } : {}),
  };
}

/** The session token sum a dialect read from the format's own totals (FR-TRNS-0068.AC3); undefined when it gave none. */
function sessionTokens(s: AnalyzerState): TokenClasses | undefined {
  const t = s.session?.tokens;
  if (!t) return undefined;
  const out: TokenClasses = {};
  for (const cl of ["input", "cache_read", "cache_write", "output", "reasoning"] as const) if (t[cl] !== undefined) out[cl] = t[cl] as number;
  return Object.keys(out).length > 0 ? out : undefined;
}

function sessionOf(o: OverviewInput): TranscriptSession {
  const { state: s, params: p, table } = o;
  const rec = (m: Metric): boolean => table.capabilities[m] === "recorded";
  const store = table.store;
  return {
    agent: p.agent, session_id: o.sessionId, ...(store ? { store } : {}), ...(s.cwd !== undefined ? { cwd: s.cwd } : {}),
    ...(s.repository !== undefined ? { repository: s.repository } : {}), ...(s.branch !== undefined ? { branch: s.branch } : {}),
    ...(table.subagentLink !== undefined ? { subagent_link: table.subagentLink } : {}),
    files: o.files.slice(0, p.top_n),
    ...(o.files.length > p.top_n ? { files_omitted: o.files.length - p.top_n, files_total: { count: o.files.length, bytes: o.files.reduce((n, f) => n + f.bytes, 0), lines: o.files.reduce((n, f) => n + f.lines, 0) } } : {}),
    ...(rec("model") ? { models: s.models.length === 0 && o.sqlite?.model !== undefined ? [o.sqlite.model] : s.models } : {}), versions: s.versions,
    ...(rec("timestamps") ? {
      ...(s.start !== undefined ? { start: s.start } : {}), ...(s.end !== undefined ? { end: s.end } : {}),
      ...(s.wallS !== undefined ? { wall_s: s.wallS } : {}),
    } : {}),
    ...(s.startOffset !== undefined ? { start_offset: s.startOffset } : {}), ...(s.approx ? { approx: true } : {}),
    ...(rec("tokens") && sessionTokens(s) ? { tokens: sessionTokens(s) } : {}),
    ...(rec("tokens") && s.session?.context_snapshot !== undefined ? { context_snapshot: s.session.context_snapshot } : {}),
    ...(o.sqlite ? { sqlite: o.sqlite } : {}), ...(o.workspace ? { workspace: o.workspace } : {}), ...(o.header ? { header: o.header } : {}),
    ...(p.path_classes_table ? { path_classes: { table: p.path_classes_table, ...(p.path_classes_table === "default" ? { name: DEFAULT_PATH_CLASS_TABLE } : {}), count: p.path_classes.length } } : {}),
    switches: {
      include_sqlite: p.include_sqlite, include_subagent_meta: p.include_subagent_meta,
      include_tool_results: p.include_tool_results, include_workspace_meta: p.include_workspace_meta,
    },
  };
}

/** Even chunks of consecutive turns: at most `topN` ranges (D8), summed counts and tokens. */
function turnRanges(t: ThreadAnalysis, rows: readonly TurnAnalysis[], topN: number, table: AgentTable): TurnRange[] {
  const size = Math.max(1, Math.ceil(rows.length / Math.max(1, topN)));
  const out: TurnRange[] = [];
  for (let i = 0; i < rows.length; i += size) {
    const chunk = rows.slice(i, i + size);
    const tokens: TokenClasses = {};
    let modelCalls = 0;
    let toolCalls = 0;
    let failed = 0;
    for (const u of chunk) {
      addClasses(tokens, u.tokens);
      modelCalls += u.modelCalls;
      for (const c of u.calls) {
        if (c.layer !== "item") toolCalls += 1;
        if (c.failed && !c.opDup) failed += 1;
      }
    }
    out.push({
      refs: range(t.alias, (chunk[0] as TurnAnalysis).firstPos, (chunk[chunk.length - 1] as TurnAnalysis).lastPos), turns: chunk.length,
      ...(Object.keys(tokens).length > 0 ? { tokens } : {}), ...(modelCalls > 0 ? { model_calls: modelCalls } : {}), tool_calls: toolCalls, ...(failuresShown(table, failed) ? { failed } : {}),
    });
  }
  return out;
}

/** Sections of the extract result, one piece at a time, so the budget can build only what it keeps (FR-TRNS-0065, 0071). */
export class OverviewBuilder {
  private readonly inArea: InArea;
  private readonly byId: Map<string, string>;
  /** Aliases whose thread row holds the area-scoped diagnostics: no area, or the area names the whole thread. */
  private readonly wholeThreads: (alias: string) => boolean;
  private readonly ctx: AggCtx;
  readonly alias = (id: string): string => this.byId.get(id) ?? id;

  constructor(readonly o: OverviewInput) {
    this.inArea = areaFilter(o.area);
    this.byId = new Map(o.state.threads.map((t) => [t.nativeId, t.alias]));
    const area = o.area ?? [];
    this.wholeThreads = (a) => area.length === 0 || area.some((it) => it.alias === a && it.from === undefined);
    this.ctx = { alias: this.alias, table: o.table, params: o.params, hooksRecorded: o.table.capabilities.hooks === "recorded" };
    if (!o.state.aggregates || !o.state.stats) throw new Error("the overview needs the full profile");
  }

  session(): TranscriptSession { return sessionOf(this.o); }
  stats(): TranscriptStats {
    // computed from the records only; the format's own session totals stay in `session.tokens` (FR-TRNS-0068.AC3)
    const split = tokenSplit(this.o.state.threads.filter((t) => this.wholeThreads(t.alias)), this.alias);
    return { ...shapeStats(this.o.state.stats as StatsState, this.o.table), ...(split ? { token_split: split } : {}) };
  }
  facets(): Record<string, FacetItem[]> { return shapeFacets(this.o.state.stats as StatsState, this.o.table, this.o.params.top_n, this.alias); }

  /** Thread rows; `outputChars` false leaves out the per-thread output breakdown (cut step 4). */
  threads(outputChars: boolean): ThreadRow[] {
    // an area that names threads limits the rows to those threads (FR-TRNS-0072); no area: every thread
    const named = this.o.area && this.o.area.length > 0 ? new Set(this.o.area.map((a) => a.alias)) : undefined;
    const hookContext = this.o.state.diag?.instructions?.hookContext ?? new Map<string, boolean>();
    return this.o.state.threads.filter((t) => !named || named.has(t.alias)).map((t) => {
      const row = threadRow(t, this.o, this.alias, this.wholeThreads(t.alias), hookContext);
      if (!outputChars) delete row.output_chars;
      return row;
    });
  }

  /** Turn rows of the main thread and/or the subagents (area-aware); empty threads are left out. */
  turns(main: boolean, sub: boolean): Record<string, TurnRow[]> {
    const out: Record<string, TurnRow[]> = {};
    for (const t of this.o.state.threads) {
      if (t.isMain ? !main : !sub) continue;
      const rows = t.turns.filter((u) => this.inArea(t.alias, u.firstPos)).map((u) => turnRow(t, u, this.o, this.alias));
      if (rows.length > 0) out[t.alias] = rows;
    }
    return out;
  }

  /** The main thread's turns in the area collapsed to at most `top_n` ranges (cut step 5). */
  turnRanges(): Record<string, TurnRange[]> {
    const out: Record<string, TurnRange[]> = {};
    for (const t of this.o.state.threads) {
      if (!t.isMain) continue;
      const rows = t.turns.filter((u) => this.inArea(t.alias, u.firstPos));
      if (rows.length > 0) out[t.alias] = turnRanges(t, rows, this.o.params.top_n, this.o.table);
    }
    return out;
  }

  /** Aliases of the main thread (`main` true) or of the subagents that have turn rows in the area. */
  turnAliases(main: boolean): string[] {
    return this.o.state.threads.filter((t) => t.isMain === main && t.turns.some((u) => this.inArea(t.alias, u.firstPos))).map((t) => t.alias);
  }

  gaps(): Record<string, Gap[]> {
    const out: Record<string, Gap[]> = {};
    for (const t of this.o.state.threads) {
      const g = t.gaps.filter((x) => this.inArea(t.alias, x.from)).map((x) => gapOf(t, x));
      if (g.length > 0) out[t.alias] = g;
    }
    return out;
  }

  gapCounts(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const t of this.o.state.threads) {
      const n = t.gaps.filter((x) => this.inArea(t.alias, x.from)).length;
      if (n > 0) out[t.alias] = n;
    }
    return out;
  }

  aggregates(perThread: boolean, d: AggDetail): AggregatesSection {
    const agg = this.o.state.aggregates as AggregateState;
    const out: AggregatesSection = { ...(this.o.params.offset !== undefined ? { offset: this.o.params.offset } : {}), session: aggregatesOf(agg.session, this.ctx, d) };
    if (perThread) {
      out.threads = Object.fromEntries(this.o.state.threads.flatMap((t) => {
        const b = agg.threads.get(t.nativeId);
        return b ? [[t.alias, aggregatesOf(b, this.ctx, d)] as const] : [];
      }));
    }
    return out;
  }

  diagnostics(detail: DiagDetail): Diagnostics {
    const phases = phasesOf(this.o.state.threads.filter((t) => this.wholeThreads(t.alias)), this.alias);
    const offset = this.o.params.offset;
    // page mode (offset given): each list of measures shows at most top_n items from the offset on
    const page = offset !== undefined && detail.whole !== true ? { offset, window: this.o.params.top_n } : {};
    return {
      ...(offset !== undefined ? { offset } : {}), ...(phases ? { phases } : {}),
      ...shapeDiagnostics(this.o.state.diag, this.o.state, { alias: this.alias, inArea: this.inArea }, { ...detail, ...page }),
    };
  }
}

/** Every section of the extract result in full detail, before `sections` selection and the budget. `warnings` is set by the caller. */
export function buildOverview(o: OverviewInput): Required<Omit<ExtractResult, "turn_ranges" | "gap_counts">> {
  const b = new OverviewBuilder(o);
  return {
    session: b.session(), stats: b.stats(), facets: b.facets(), threads: b.threads(true), turns: b.turns(true, true), gaps: b.gaps(),
    aggregates: b.aggregates(true, { refs: true }), diagnostics: b.diagnostics(FULL_DIAG), warnings: [], cut: [], overflowed: false,
  };
}
