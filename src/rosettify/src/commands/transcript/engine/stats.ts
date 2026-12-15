/**
 * Stats and facets counts (FR-TRNS-0074), from raw-derived facts, area-aware (0072).
 * This module holds the state and the rules; S6a shapes it into the extract output. Fields that
 * need a metric the format does not record are decided by `statsAvailability` (0070): omit, never 0.
 */
import { notRecordedMessage } from "../errors.js";
import type { AgentTable, EntryFacts, Metric } from "../dialects/types.js";
import type { AdvisorUsage, FileScopes, TokenClasses } from "../output-types.js";
import type { Warnings } from "../types.js";
import type { AggBucket } from "./aggregates.js";
import { FILE_COUNTED_OPS } from "./aggregates.js";
import type { ThreadAnalysis } from "./analysis-types.js";
import type { InArea } from "./area-filter.js";
import { CLASSES, addClasses } from "./turns.js";

export const DIMENSIONS = [
  "tool", "record_type", "role", "file_op", "method", "file_op_method", "model", "thread", "skill", "rule", "hook_event",
  "mcp_server", "web_host", "fetch_host", "shell_host", "injected_kind", "failed_tool", "permission_denial", "hook_block", "intervention_kind", "item_type",
] as const;
export type Dimension = (typeof DIMENSIONS)[number];

export interface FacetItem { value: string; count: number; distinct?: number }

export interface StatsCounts {
  threads: number; turns: number; prompts: number; injected: number; modelCalls: number; toolCalls: number;
  /** Call-layer tool calls whose input is empty (no key, empty string or null; FR-TRNS-0112). */
  emptyInputCalls: number;
  failedCalls: number; failedTurns: number; fileReads: number; fileWrites: number; fileEdits: number;
  fileDeletes: number; distinctFiles: number; webRequests: number; mcpCalls: number; skillsLoaded: number;
  hookRuns: number; subagents: number; tokens: TokenClasses; advisor?: Omit<AdvisorUsage, "model">; wallS?: number; activeS?: number; waitUserS?: number; toolOutputChars?: number;
  /** Diagnostics B (FR-TRNS-0078, 0084, 0086, 0088); set by the collectors after the build. */
  repeatedCalls?: number; failureRuns?: number; rewrittenFiles?: number; pollingCalls?: number;
  interventions?: Record<string, number>;
  /** Distinct regex-heuristic candidates (FR-TRNS-0080); never part of a file, web or tool count. */
  candidates?: number;
  ledgerItems?: number; ledgerCompleted?: number; ledgerOpenAtEnd?: number;
  filesCreated?: number; filesModified?: number; filesDeleted?: number;
  /** File counts per scope (FR-TRNS-0102); set by the collectors after the build. */
  fileScopes?: FileScopes;
  /** Call-layer tool calls per tool kind (to tell how many calls a format that records failures for some kinds only covers). */
  callsByKind?: Record<string, number>;
}

export interface StatsState {
  counts: StatsCounts;
  /** Full counts per dimension, value to count (native thread ids in `thread`); fold with `facetItems`. */
  facets: Record<Dimension, Map<string, number>>;
}

const bump = (m: Map<string, number>, k: string, n = 1): void => void m.set(k, (m.get(k) ?? 0) + n);

/** Normalized input keys of an empty input (FR-TRNS-0112). */
const EMPTY_INPUT = new Set(["{}", "", "null", '""']);

/** Facet list: count descending, ties by value; beyond `topN` folded into `other` with `distinct`. */
export function facetItems(counts: ReadonlyMap<string, number>, topN: number, label: (v: string) => string = (v) => v): FacetItem[] {
  const all = [...counts].map(([value, count]) => ({ value: label(value), count }))
    .sort((a, b) => b.count - a.count || (a.value < b.value ? -1 : a.value > b.value ? 1 : 0));
  if (all.length <= topN) return all;
  const rest = all.slice(topN);
  return [...all.slice(0, topN), { value: "other", count: rest.reduce((n, x) => n + x.count, 0), distinct: rest.length }];
}

/** Metric each stats field and facet dimension needs; absent = always recorded (derived from calls and artifacts). */
const STAT_METRIC: Record<string, Metric> = {
  tokens: "tokens", model_calls: "model_calls", wall_s: "timestamps", hook_runs: "hooks", failed_calls: "per_call_failures", failure_runs: "per_call_failures",
  tool_output_chars: "tool_output_chars", failed_turns: "turn_status",
};
const FACET_METRIC: Partial<Record<Dimension, Metric>> = {
  model: "model", hook_event: "hooks", failed_tool: "per_call_failures", permission_denial: "permission_denial",
  hook_block: "hook_block",
};

const recorded = (t: AgentTable, m: Metric | undefined): boolean => m === undefined || t.capabilities[m] === "recorded";

/** Which stats fields and facet dimensions the format records (0070). Switch-backed metrics count as not recorded until the switch is on; callers pass the table after applying switches. */
export function statsAvailability(t: AgentTable): { stats: (field: string) => boolean; facet: (d: Dimension) => boolean } {
  return { stats: (f) => recorded(t, STAT_METRIC[f]), facet: (d) => recorded(t, FACET_METRIC[d]) };
}

/** Output fields a not-recorded metric leaves out, named in its warning so an answer says "not recorded", never 0 or none (FR-TRNS-0109). */
const NOT_RECORDED_FIELDS: Partial<Record<Metric, string>> = {
  per_call_failures: "failure_signatures, failure_runs and failed counts are not recorded (absent); turn-level errors, if any, are in turn_failure_signatures",
  hook_context: "hook_context, no_hook_context and hook_context loads are not recorded (absent)",
};

/**
 * One `not_recorded` warning per metric the table does not mark recorded (0070). `active` are the
 * switches the call turned on; `aliases` the threads the metric applies to; `only` limits the metrics
 * the caller actually omits from its rows. `on` gives, per switch the call turned on but that supplied no value,
 * the reason to report instead of "needs <switch>".
 */
export function reportNotRecorded(
  t: AgentTable, w: Warnings, aliases: readonly string[], active: ReadonlySet<string> = new Set(),
  only?: readonly Metric[], on: ReadonlyMap<string, string> = new Map(),
): void {
  for (const [metric, cap] of Object.entries(t.capabilities)) {
    if (cap === "recorded" || (only && !only.includes(metric as Metric))) continue;
    if (typeof cap === "object" && active.has(cap.switch)) continue;
    const reason = typeof cap === "object" ? (on.get(cap.switch) ?? `needs ${cap.switch}`) : "the format does not record it";
    const fields = NOT_RECORDED_FIELDS[metric as Metric];
    w.add({ code: "not_recorded", message: notRecordedMessage(metric, fields ? `${reason}; ${fields}` : reason), key: metric, ...everyThread(aliases) });
  }
  for (const n of t.partialNotRecorded ?? []) w.add({ code: "not_recorded", message: notRecordedMessage(n.metric, n.reason), key: n.metric, ...everyThread(aliases) });
  if (t.failureKinds && t.capabilities.per_call_failures === "recorded" && (!only || only.includes("per_call_failures"))) {
    const reason = `the format records call failures only for ${t.failureKinds.join(", ")} tool parts; failed counts cover those, other tools show no failed count`;
    w.add({ code: "not_recorded", message: notRecordedMessage("per_call_failures(partial)", reason), key: "per_call_failures:partial", ...everyThread(aliases) });
  }
}

/** Threads fields of a warning that applies to every thread: the aliases up to `ALL_THREADS_LISTED`, else `all_threads: true`. */
export const ALL_THREADS_LISTED = 5;
export function everyThread(aliases: readonly string[]): { threads?: string[]; all_threads?: true } {
  return aliases.length <= ALL_THREADS_LISTED ? { threads: [...aliases] } : { all_threads: true };
}

export class StatsCollector {
  private readonly c: StatsCounts = {
    threads: 0, turns: 0, prompts: 0, injected: 0, modelCalls: 0, toolCalls: 0, emptyInputCalls: 0, failedCalls: 0, failedTurns: 0,
    fileReads: 0, fileWrites: 0, fileEdits: 0, fileDeletes: 0, distinctFiles: 0, webRequests: 0, mcpCalls: 0,
    skillsLoaded: 0, hookRuns: 0, subagents: 0, tokens: {},
  };
  private readonly f = Object.fromEntries(DIMENSIONS.map((d) => [d, new Map<string, number>()])) as Record<Dimension, Map<string, number>>;
  private readonly seen = new Set<string>();
  private readonly mcKeys = new Map<string, { seen: Set<string>; tokenized: Set<string> }>();
  private readonly curModel = new Map<string, string>();
  private readonly openTool = new Map<string, string>();
  /** Records with role prompt in scope (a Codex UserMessage in the middle of a turn included). */
  private promptRecords = 0;
  private minMs?: number;
  private maxMs?: number;

  /** Model state follows every thread record, in area or not. */
  track(thread: string, f: EntryFacts): void {
    if (f.session?.model !== undefined) this.curModel.set(thread, f.session.model);
    if (f.tokens?.model !== undefined) this.curModel.set(thread, f.tokens.model);
  }

  /** One record in scope: record type, role and thread counts. */
  record(thread: string, facts: readonly EntryFacts[]): void {
    this.seen.add(thread);
    bump(this.f.thread, thread);
    const types = new Set<string>();
    const roles = new Set<string>();
    let item: string | undefined;
    for (const x of facts) {
      types.add(x.type);
      if (x.role !== undefined) roles.add(x.role);
      // item-layer record type (Codex item_completed `payload.item.type`), once per record (FR-TRNS-0074)
      item ??= x.discriminators.find(([p]) => p.endsWith("item.type"))?.[1];
    }
    for (const t of types) bump(this.f.record_type, t);
    if (item !== undefined) bump(this.f.item_type, item);
    for (const r of roles) bump(this.f.role, r);
    if (roles.has("prompt")) this.promptRecords += 1;
  }

  /** Regex-heuristic candidates of one entry: shown under their own method value, apart from the exact methods. */
  candidates(list: readonly { kind: string }[]): void {
    bump(this.f.method, "regex-heuristic", list.length);
  }

  /** One fact in scope (not copied). */
  fact(thread: string, f: EntryFacts): void {
    if (f.time) {
      const n = Date.parse(f.time.iso);
      if (!Number.isNaN(n) && f.time.approx !== true) {
        if (this.minMs === undefined || n < this.minMs) this.minMs = n;
        if (this.maxMs === undefined || n > this.maxMs) this.maxMs = n;
      }
    }
    const mcKey = f.tokens?.key ?? f.call?.mc ?? f.mc;
    if (mcKey !== undefined) {
      const keys = this.mcKeys.get(thread) ?? this.mcKeys.set(thread, { seen: new Set(), tokenized: new Set() }).get(thread)!;
      // a call may name its model call before the usage arrives: count the call once, the tokens once
      if (!keys.seen.has(mcKey)) {
        keys.seen.add(mcKey);
        this.c.modelCalls += 1;
      }
      if (f.tokens && !keys.tokenized.has(mcKey)) {
        keys.tokenized.add(mcKey);
        bump(this.f.model, f.tokens.model ?? this.curModel.get(thread) ?? "unknown");
        const k: TokenClasses = {};
        for (const cl of CLASSES) if (f.tokens[cl] !== undefined) k[cl] = f.tokens[cl] as number;
        addClasses(this.c.tokens, k);
        const adv = f.tokens.advisor;
        if (adv) {
          const a = this.c.advisor ?? (this.c.advisor = { calls: 0 });
          a.calls += adv.calls;
          for (const cl of ["input", "output", "cache_read", "cache_write"] as const) if (adv[cl] !== undefined) a[cl] = (a[cl] ?? 0) + (adv[cl] as number);
        }
      }
    }
    if (f.artifacts) {
      const hosts = new Set<string>();
      for (const a of f.artifacts) {
        bump(this.f.method, a.method);
        // file artifacts per `<op>:<method>`, so native and heuristic counts are both visible (FR-TRNS-0063, 0080)
        if (a.kind === "file" && a.op !== undefined) bump(this.f.file_op_method, `${a.op}:${a.method}`, a.n ?? 1);
        // URL hosts apart by source (FR-TRNS-0102): fetch and search tools, and shell-heuristic URLs in commands; a host once per call
        if (a.kind === "url") {
          const shell = a.method === "shell-heuristic";
          const h = hostOf(a.value);
          if (!hosts.has(`${shell}\0${h}`)) bump(shell ? this.f.shell_host : this.f.fetch_host, h);
          hosts.add(`${shell}\0${h}`);
        }
      }
    }
    if (f.call && f.call.tool.layer !== "item" && f.call.id !== undefined) this.openTool.set(f.call.id, f.call.tool.name);
    if (f.call && f.call.tool.layer !== "item" && f.call.dupOf === undefined && EMPTY_INPUT.has(f.call.inputKey ?? "-")) this.c.emptyInputCalls += 1;
    const callId = f.result?.callId;
    const tool = callId !== undefined ? this.openTool.get(callId) : undefined;
    if (f.result?.failed && tool !== undefined) bump(this.f.failed_tool, tool);
    if (f.block) bump(this.f[f.block.kind], tool ?? f.call?.tool.name ?? "unknown");
    if (callId !== undefined) this.openTool.delete(callId);
    if (f.intervention) bump(this.f.intervention_kind, f.intervention.kind);
  }

  /** A finished thread: turn counts of its turns that start in the area. */
  endThread(t: ThreadAnalysis, alias: string, inArea: InArea): void {
    this.mcKeys.delete(t.nativeId);
    this.curModel.delete(t.nativeId);
    for (const turn of t.turns) {
      if (!inArea(alias, turn.firstPos)) continue;
      this.c.turns += 1;
      if (turn.prompt !== undefined) this.c.prompts += 1;
      if (turn.status === "failed" || turn.status === "aborted" || turn.status === "canceled") this.c.failedTurns += 1;
      for (const [kind, n] of Object.entries(turn.injected)) {
        this.c.injected += n;
        bump(this.f.injected_kind, kind, n);
      }
    }
  }

  /** Totals from the aggregates (same scope and area) plus the collector's own counts. */
  build(agg: AggBucket): StatsState {
    const c = { ...this.c, tokens: { ...this.c.tokens }, ...(this.c.advisor ? { advisor: { ...this.c.advisor } } : {}), threads: this.seen.size };
    // user prompts: every prompt record, at least one per turn a prompt started (FR-TRNS-0074)
    c.prompts = Math.max(c.prompts, this.promptRecords);
    const f = Object.fromEntries(DIMENSIONS.map((d) => [d, new Map(this.f[d])])) as Record<Dimension, Map<string, number>>;
    const files = new Set<string>();
    for (const it of agg.files.values()) {
      if (!FILE_COUNTED_OPS.has(it.op)) continue;
      files.add(it.path);
      if (it.op === "read") c.fileReads += it.count;
      else if (it.op === "edit") c.fileEdits += it.count;
      else if (it.op === "delete") c.fileDeletes += it.count;
      else c.fileWrites += it.count;
    }
    for (const it of agg.files.values()) {
      bump(f.file_op, it.op, it.count);
    }
    c.distinctFiles = files.size;
    for (const it of agg.tools.values()) {
      if (it.layer === "item") continue;
      c.toolCalls += it.count;
      bump(f.tool, it.tool, it.count);
      if (it.kind !== undefined) (c.callsByKind ??= {})[it.kind] = (c.callsByKind[it.kind] ?? 0) + it.count;
    }
    c.failedCalls = agg.failedOps;
    if (agg.candidates.size > 0) c.candidates = agg.candidates.size + agg.candidatesUntracked;
    for (const it of agg.web.values()) c.webRequests += it.count;
    for (const it of agg.web.values()) if (it.kind === "url") bump(f.web_host, hostOf(it.value), it.count);
    for (const it of agg.mcp.values()) { c.mcpCalls += it.count; bump(f.mcp_server, it.server, it.count); }
    for (const it of agg.skillsLoaded.values()) { c.skillsLoaded += it.count; bump(f.skill, it.name, it.count); }
    for (const it of agg.rules.values()) bump(f.rule, it.path, it.count);
    for (const it of agg.hooks.values()) { c.hookRuns += it.runs; bump(f.hook_event, it.event, it.runs); }
    c.subagents = agg.spawns.length;
    if (this.minMs !== undefined && this.maxMs !== undefined) c.wallS = Math.round((this.maxMs - this.minMs) / 100) / 10;
    if (agg.toolOutputChars !== undefined) c.toolOutputChars = agg.toolOutputChars;
    return { counts: c, facets: f };
  }
}

function hostOf(value: string): string {
  try {
    return new URL(value).hostname || value;
  } catch {
    return value;
  }
}
