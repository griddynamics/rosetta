/**
 * JSON schemas of the transcript command: the delegate inputSchema, per-subcommand input
 * schemas, and the flat dict of named output shapes. `$ref` is a string key into the dict
 * (same convention as the specs command). Descriptions come from help-content.ts.
 */
import { REQUEST_TABLES, STATS_TABLES } from "./engine/census/tables.js";
import { TRANSCRIPT_PARAMS, TRANSCRIPT_SUBCOMMANDS, type ParamRow, type TranscriptField } from "./params.js";
import { PARAM_DESCRIPTIONS } from "./help-content.js";
import { OUTPUT_TYPE_NAMES } from "./output-types.js";
import { probeOutputShapes, probeSchema } from "./probe-schemas.js";

type Schema = Record<string, unknown>;

function propertyFor(row: ParamRow): Schema {
  const description = PARAM_DESCRIPTIONS[row.field as TranscriptField];
  switch (row.type) {
    case "path-list":
    case "string-list":
      return { oneOf: [{ type: "string" }, { type: "array", items: { type: "string" } }], description };
    case "json-list":
      return {
        oneOf: [
          { type: "string" },
          {
            type: "array",
            items: {
              type: "object",
              properties: { pattern: { type: "string" }, class: { type: "string" }, instruction: { type: "boolean" } },
              required: ["pattern", "class"],
            },
          },
        ],
        description,
      };
    case "probe-list":
      return { oneOf: [{ type: "string" }, { type: "array", items: probeSchema }], description };
    case "integer":
      return { type: "integer", description };
    case "boolean":
      return { type: "boolean", description };
    default:
      return row.field === "subcommand"
        ? { type: "string", enum: [...TRANSCRIPT_SUBCOMMANDS], description }
        : { type: "string", description };
  }
}

const ROWS = TRANSCRIPT_PARAMS as readonly ParamRow[];

/** Delegate input schema. No `required` and no `agent` enum: those are checked by the delegate. */
export const transcriptInputSchema: Schema = {
  type: "object",
  properties: Object.fromEntries(ROWS.map((r) => [r.field, propertyFor(r)])),
};

const REQUIRED = { stats: ["agent", "path"], extract: ["agent", "path"], dig: ["agent", "path", "area"], lookup: ["agent", "path"] };

/**
 * Help-dict form of a property: no description (the help `inputs` list carries it once) and the repeated list shapes
 * by `$ref` to one shared entry each, so the four subcommand inputs do not repeat them (FR-HELP-0002 de-duplication).
 */
function helpProperty(row: ParamRow): Schema {
  switch (row.type) {
    case "path-list":
    case "string-list": return { $ref: "TranscriptStringList" };
    case "json-list": return { $ref: "TranscriptPathClasses" };
    case "probe-list": return { $ref: "TranscriptProbeList" };
    case "integer": return { type: "integer" };
    case "boolean": return { type: "boolean" };
    default: return row.field === "subcommand" ? { type: "string", enum: [...TRANSCRIPT_SUBCOMMANDS] } : { type: "string" };
  }
}

function subInput(sub: (typeof TRANSCRIPT_SUBCOMMANDS)[number]): Schema {
  return {
    type: "object",
    properties: Object.fromEntries(
      ROWS.filter((r) => r.field === "subcommand" || r.subcommands.includes(sub)).map((r) => [r.field, helpProperty(r)]),
    ),
    required: REQUIRED[sub],
  };
}

/** Shared parameter shapes of the four input types. */
const paramShapes: Record<string, Schema> = {
  TranscriptStringList: { oneOf: [{ type: "string" }, { type: "array", items: { type: "string" } }] },
  TranscriptPathClass: { type: "object", properties: { pattern: { type: "string" }, class: { type: "string" }, instruction: { type: "boolean" } }, required: ["pattern", "class"] },
  TranscriptPathClasses: { oneOf: [{ type: "string" }, { type: "array", items: { $ref: "TranscriptPathClass" } }] },
  TranscriptProbeList: { oneOf: [{ type: "string" }, { type: "array", items: { $ref: "TranscriptProbe" } }] },
};

// --- output shapes -----------------------------------------------------------------------------

const str: Schema = { type: "string" };
const num: Schema = { type: "number" };
const bool: Schema = { type: "boolean" };
const ref = (name: string): Schema => ({ $ref: name });
const arr = (items: Schema): Schema => ({ type: "array", items });
const rec = (values: Schema): Schema => ({ type: "object", additionalProperties: values });
const obj = (properties: Record<string, Schema>, required: string[] = []): Schema => ({
  type: "object",
  properties,
  ...(required.length > 0 ? { required } : {}),
});
const enumOf = (...values: string[]): Schema => ({ type: "string", enum: values });

const tokenFields = { input: num, cache_read: num, cache_write: num, output: num, reasoning: num };
const refsBase = { first_ref: str, last_ref: str, refs: arr(str), omitted: num };
const aggBase = { count: num, refs: arr(str), omitted: num };

const aggregateItems = {
  files: arr(ref("FileAgg")),
  tools: arr(ref("ToolAgg")),
  skills_loaded: arr(ref("SkillAgg")),
  skills_available: ref("SkillAvailable"),
  rules: arr(ref("RuleAgg")),
  hooks: arr(ref("HookAgg")),
  web: arr(ref("WebAgg")),
  mcp: arr(ref("McpAgg")),
  spawns: arr(ref("SpawnAgg")),
  candidates: arr(ref("CandidateAgg")),
};

const outputShapes: Record<(typeof OUTPUT_TYPE_NAMES)[number], Schema> = {
  StatsResult: obj(
    {
      how_to_read: str, session: { type: "object" }, totals: { type: "object" }, time: { type: "object" },
      folder: str, sessions: ref("StatsTableShown"),
      ...Object.fromEntries([...STATS_TABLES, ...REQUEST_TABLES].map((n) => [n, ref("StatsTableShown")])), empty: arr(str), next: arr(str), warnings: arr(ref("Warning")),
    },
    ["warnings"],
  ),
  StatsTableShown: obj({ total: num, cols: arr(str), rows: arr(arr({})), more: str }, ["total", "cols", "rows"]),
  StatsText: obj({ format: str, text: str }, ["format", "text"]),
  ExtractResult: obj(
    {
      session: ref("TranscriptSession"),
      stats: ref("TranscriptStats"),
      facets: rec(arr(ref("FacetItem"))),
      threads: arr(ref("ThreadRow")),
      turns: rec(arr(ref("TurnRow"))),
      turn_ranges: rec(arr(ref("TurnRange"))),
      gaps: rec(arr(ref("Gap"))),
      gap_counts: rec(num),
      aggregates: ref("AggregatesSection"),
      diagnostics: ref("Diagnostics"),
      warnings: arr(ref("Warning")),
      cut: arr(ref("CutEntry")),
      overflowed: bool,
    },
    ["warnings"],
  ),
  TranscriptStats: obj(
    {
      threads: num, turns: num, prompts: num, injected: num, model_calls: num, tool_calls: num, empty_input_calls: num, failed_calls: num,
      failed_turns: num, file_scopes: ref("FileScopes"), all_methods: obj({ file_reads: num, file_writes: num, file_edits: num, file_deletes: num, distinct_files: num }, ["file_reads", "file_writes", "file_edits", "file_deletes", "distinct_files"]), candidates: num,
      web_requests: num, mcp_calls: num, skills_loaded: num, hook_runs: num, subagents: num, tokens: ref("TokenClasses"), token_split: ref("TokenSplit"), advisor_tokens: ref("AdvisorUsage"),
      wall_s: num, active_s: num, wait_user_s: num, tool_output_chars: num, repeated_calls: num, failure_runs: num,
      rewritten_files: num, polling_calls: num, interventions: rec(num), ledger_items: num, ledger_completed: num,
      ledger_open_at_end: num, files_created: num, files_modified: num, files_deleted: num, not_recorded: rec(str),
    },
    ["threads", "turns", "prompts", "injected", "tool_calls", "empty_input_calls", "all_methods", "web_requests", "mcp_calls", "skills_loaded", "subagents"],
  ),
  FacetItem: obj({ value: str, count: num, distinct: num }, ["value", "count"]),
  FileScopeCounts: obj(
    {
      reads: num, distinct_read: num, written: num, distinct_written: num, deleted: num,
      most_read: obj({ count: num, files_at_max: num, paths: arr(str) }, ["count", "files_at_max", "paths"]),
      cross_thread_reads: num, subagents_distinct_written: num, subagents_written_also_by_main: num,
      by_source: rec(obj({ ops: num, distinct: num }, ["ops", "distinct"])),
    },
    ["reads", "distinct_read", "written", "distinct_written", "deleted"],
  ),
  FileScopes: obj({ native: ref("FileScopeCounts"), format: ref("FileScopeCounts"), patch: ref("FileScopeCounts"), shell: ref("FileScopeCounts"), distinct_written_any: num }, ["native", "format", "patch", "shell", "distinct_written_any"]),
  TimeBreakdown: obj(
    { model_s: num, tool_s: num, wait_subagents_s: num, wait_user_s: num, wait_parent_s: num, unexplained_s: num, active_s: num, recorded: rec(num) },
    ["model_s", "tool_s", "wait_subagents_s", "unexplained_s", "active_s"],
  ),
  SubtreeTotals: obj({ tokens: ref("TokenClasses"), model_calls: num, tool_calls: num, active_s: num }, ["tool_calls"]),
  OutputChars: obj({ chars: num, opaque: num, by_class: rec(num), by_tool: arr(ref("FacetItem")) }, ["chars", "opaque", "by_class", "by_tool"]),
  LastText: obj({ descriptor: ref("Descriptor"), ref: str }, ["descriptor", "ref"]),
  TranscriptSession: obj(
    {
      agent: str, session_id: str, store: enumOf("cli", "vscode"), cwd: str, repository: str, branch: str, subagent_link: str, files: arr(ref("FileRead")), files_omitted: num, files_total: obj({ count: num, bytes: num, lines: num }, ["count", "bytes", "lines"]),
      models: arr(str), versions: arr(str), start: str, end: str, wall_s: num, start_offset: str, approx: bool,
      switches: ref("Switches"), path_classes: ref("PathClassesApplied"), tokens: ref("TokenClasses"), context_snapshot: num, sqlite: ref("SqliteValues"), workspace: ref("WorkspaceMeta"), header: ref("SessionHeader"),
    },
    ["agent", "session_id", "files", "versions", "switches"],
  ),
  PathClassesApplied: obj({ table: enumOf("caller", "default"), name: str, count: num }, ["table", "count"]),
  FileRead: obj({ path: str, bytes: num, lines: num }, ["path", "bytes", "lines"]),
  Switches: obj(
    { include_sqlite: bool, include_subagent_meta: bool, include_tool_results: bool, include_workspace_meta: bool },
    ["include_sqlite", "include_subagent_meta", "include_tool_results", "include_workspace_meta"],
  ),
  SqliteValues: obj({ model: str, context_pct: num, created: str, updated: str, tool_results: num, tool_errors: num }),
  WorkspaceMeta: obj({ name: str, summary: str, client: str, git_root: str, workspace_folder: str }),
  SessionHeader: obj({
    version: num, initial_location: str, creation_date: str, log_lines: num, log_kinds: rec(num),
    log: arr(obj({ line: num, kind: num, path: arr({ type: ["string", "number"] }) }, ["line", "kind"])), log_omitted: num, canceled_requests: num,
  }),
  ThreadRow: obj(
    {
      alias: str, id: str, role: str, subagent_meta: obj({ description: str, spawn_depth: num, finished: bool, request_shape: str, tool_use_id: str }), models: arr(str), effort: str, parent: str, spawn_ref: str,
      refs: str, turns: num, user_records: num, model_calls: num, tokens: arr(ref("TokenUsage")), advisor_tokens: arr(ref("AdvisorUsage")), peak_context: ref("PeakContext"),
      first_call: ref("FirstCall"), created: str, start: str, end: str, span_s: num, steps: obj({ longest: obj({ ms: num, from: str, to: str }, ["ms", "from", "to"]), backward: num }, ["backward"]), tool_calls: num, failed_calls: ref("FailedCount"),
      layers: ref("Layers"), msgs_sent: num, msgs_received: num, failed_turns: num, api_errors: num,
      time: ref("TimeBreakdown"), subtree: ref("SubtreeTotals"), output_chars: ref("OutputChars"), assistant_texts: obj({ max: num, max_ref: str, mean: num, turns: num }, ["max", "max_ref", "mean", "turns"]), cache_read_share: num,
      last_text: ref("LastText"), hook_context: bool,
    },
    ["alias", "id", "refs", "tool_calls"],
  ),
  TokenUsage: obj({ model: str, ...tokenFields }, ["model"]),
  TokenClasses: obj(tokenFields),
  AdvisorUsage: obj({ model: str, calls: num, input: num, output: num, cache_read: num, cache_write: num }, ["calls"]),
  PeakContext: obj({ tokens: num, ref: str }, ["tokens", "ref"]),
  FirstCall: obj({ input: num, cache_read: num, cache_write: num, context: num }),
  FailedCount: obj({ count: num, by_method: ref("FailedByMethod") }, ["count", "by_method"]),
  FailedByMethod: obj({ format: num, "text-heuristic": num }),
  LayerCount: obj({ tool_calls: num, failed_calls: num }, ["tool_calls"]),
  Layers: obj({ call: ref("LayerCount"), item: ref("LayerCount") }, ["call", "item"]),
  TurnRow: obj(
    {
      refs: str, start: str, duration_s: num, origin: str, status: enumOf("ok", "failed", "aborted", "canceled"),
      prompt: { oneOf: [str, ref("Descriptor"), ref("TruncatedString")] }, injected: rec(num), model_calls: num,
      tokens: ref("TokenClasses"), calls_per_model_call: ref("CallsPerModelCall"), spawned: arr(str),
      assistant_texts: num, last_text_ref: str, time: ref("TimeBreakdown"), output_chars: ref("OutputChars"),
      calls: arr({ oneOf: [ref("CallItem"), ref("CollapsedRun")] }),
    },
    ["refs", "calls"],
  ),
  CallItem: obj({ tool: str, ref: str, failed: bool }, ["tool", "ref"]),
  CollapsedRun: obj({ tool: str, count: num, failed: num, refs: str }, ["tool", "count", "refs"]),
  CallsPerModelCall: obj({ max: num, mean: num }, ["max", "mean"]),
  TurnRange: obj(
    { refs: str, turns: num, model_calls: num, tokens: ref("TokenClasses"), tool_calls: num, failed: num },
    ["refs", "turns", "tool_calls"],
  ),
  Gap: obj({ s: num, from: str, to: str, next_role: str, next_reasoning_tokens: num, next_thinking_ms: num }, ["s", "from", "to"]),
  AggregatesSection: obj({ offset: num, session: ref("Aggregates"), threads: rec(ref("Aggregates")) }, ["session"]),
  Aggregates: obj({ ...aggregateItems, candidates_untracked: num, file_scopes: rec(arr(ref("ScopedFileAgg"))), omitted_items: ref("OmittedItems") }, Object.keys(aggregateItems).filter((k) => k !== "hooks" && k !== "candidates")),
  ScopedFileAgg: obj({ path: str, ops: arr(str), threads: num, ...aggBase }, ["path", "count"]),
  FileAgg: obj({ path: str, op: str, methods: arr(str), read_chars: num, shared: bool, ...aggBase }, ["path", "op", "methods", "count"]),
  ToolAgg: obj({ tool: str, failed: num, layer: enumOf("call", "item"), ...aggBase }, ["tool", "count"]),
  SkillAgg: obj({ name: str, methods: arr(str), ...aggBase }, ["name", "methods", "count"]),
  SkillAvailable: obj({ names: arr(str), listings: num }, ["listings"]),
  RuleAgg: obj({ path: str, methods: arr(str), ...aggBase }, ["path", "methods", "count"]),
  HookAgg: obj({ event: str, name: str, runs: num, failed: num, duration_ms: num, ...aggBase }, ["event", "runs", "count"]),
  CandidateAgg: obj({ kind: enumOf("file", "url", "query"), value: str, source: enumOf("input", "output"), method: enumOf("regex-heuristic"), ...aggBase }, ["kind", "value", "source", "method", "count"]),
  WebAgg: obj({ kind: enumOf("url", "query"), value: str, ...aggBase }, ["kind", "value", "count"]),
  McpAgg: obj({ server: str, tool: str, failed: num, ...aggBase }, ["server", "tool", "count"]),
  SpawnAgg: obj({ alias: str, type: str, model: str, args: { type: "object" }, ...aggBase }, ["count"]),
  OmittedItems: obj({ ...Object.fromEntries(Object.keys(aggregateItems).map((k) => [k, num])), "skills_available.names": num }),
  Compaction: obj({ ref: str, pre: num, post: num, window: num }, ["ref"]),
  CutEntry: obj({ removed: str, call: ref("CutCall") }, ["removed", "call"]),
  CutCall: obj({ subcommand: str, area: str, sections: str, top_n: num, offset: num }, ["subcommand"]),
  ThreadTotal: obj({ thread: str, total: num, share: num, peak_context: num }, ["thread", "total", "share"]),
  TokenSplit: obj(
    { total: num, main_total: num, main_share: num, subagents_total: num, subagents_share: num, largest: ref("ThreadTotal"), top_subagents: arr(ref("ThreadTotal")) },
    ["total", "main_total", "main_share", "subagents_total", "subagents_share", "largest", "top_subagents"],
  ),
  PhaseRow: obj({ phase: num, ref: str, tokens: num, share: num }, ["phase", "ref", "tokens", "share"]),
  Phases: obj({ total: num, largest: ref("PhaseRow"), rows: arr(ref("PhaseRow")) }, ["total", "largest", "rows"]),
  Diagnostics: obj(
    { offset: num,
      phases: ref("Phases"), output_by_tool: rec(rec(num)), output_item_layer: obj({ chars: num, opaque: num, results: num, by_class: rec(num), by_tool: rec(rec(num)) }, ["chars", "opaque", "results", "by_class", "by_tool"]), output_by_class: arr(ref("ClassOutput")), context_jumps: arr(ref("ContextJump")), repeated_calls: arr(ref("RepeatedCall")),
      repeat_max: obj({ count: num, below_threshold: bool, tool: str, thread: str, first_ref: str }, ["count", "below_threshold", "tool", "thread", "first_ref"]),
      failure_runs: arr(ref("FailureRun")), rewritten_files: arr(ref("RewrittenFile")), polling: arr(ref("PollingRun")), polling_by_tool: rec(num), polling_by_thread: rec(num),
      failure_signatures: arr(ref("FailureSignature")), not_recorded: rec(str), failures_recorded_for: obj({ tool_kinds: arr(str), calls: num, failed: num }, ["tool_kinds", "calls", "failed"]), turn_failure_signatures: arr(ref("FailureSignature")), interventions: arr(ref("Intervention")), spawn_rows: arr(ref("SpawnRow")),
      cross_thread_reads: arr(ref("CrossThreadRead")), ledger: rec(ref("Ledger")), instructions: rec(ref("InstructionTimeline")),
      no_hook_context: arr(str), event_refs: rec(ref("EventRefSummary")), outcome: ref("Outcome"), cache_drops: arr(ref("CacheDrop")), cache_share: obj({ calls: num, mean: num }, ["calls", "mean"]), omitted_items: rec(num),
      compactions: rec(arr(ref("Compaction"))), compaction_counts: rec(num),
    },
    ["repeated_calls", "rewritten_files", "polling", "cross_thread_reads", "ledger", "instructions", "outcome"],
  ),
  EventRefSummary: obj({ count: num, first_ref: str, last_ref: str }, ["count"]),
  ClassOutput: obj({ class: str, chars: num, ...refsBase }, ["class", "chars"]),
  ContextJump: obj({ ref: str, increase: num, prev_ref: str, cause_ref: str, largest_result: obj({ chars: num, ref: str }, ["chars", "ref"]), method: enumOf("heuristic") }, ["ref", "increase", "prev_ref", "method"]),
  RepeatedCall: obj({ tool: str, thread: str, count: num, ...refsBase }, ["tool", "thread", "count"]),
  FailureRun: obj({ thread: str, length: num, tools: arr(str), first_ref: str, last_ref: str, refs: str }, ["thread", "length", "tools", "first_ref", "last_ref"]),
  RewrittenFile: obj({ path: str, count: num, ...refsBase }, ["path", "count"]),
  PollingRun: obj({ thread: str, count: num, roles: arr(str), tools: rec(num), timeouts_ms: arr(num), timed_out: num, first_ref: str, last_ref: str, refs: str }, ["thread", "count", "roles", "tools", "timeouts_ms", "first_ref", "last_ref"]),
  FailureSignature: obj({ signature: str, hash: str, count: num, first_ref: str, last_ref: str, threads: arr(str), threads_omitted: num }, ["signature", "hash", "count", "first_ref", "last_ref", "threads"]),
  Intervention: obj({ kind: str, thread: str, turn: num, ref: str, answered: bool, method: str }, ["kind", "thread", "ref", "method"]),
  SpawnRow: obj(
    { ref: str, child: { type: ["string", "null"] }, prompt_words: num, mode: str, first_call: ref("FirstCall"), rereads: obj({ count: num, first_ref: str, refs: arr(str) }, ["count"]), parent_tokens_before: arr(ref("TokenUsage")) },
    ["ref", "child", "rereads"],
  ),
  CrossThreadRead: obj({ path: str, threads: arr(str), threads_omitted: num, reads: num, ...refsBase }, ["path", "threads", "reads"]),
  Ledger: obj(
    { created: num, completed: num, open_at_end: num, items_at_end: num, completed_at_end: num, updates: num, last_ref: str, timeline: arr(ref("LedgerEvent")), events: num },
    ["created", "completed", "open_at_end", "items_at_end", "completed_at_end", "updates"],
  ),
  LedgerEvent: obj({ item: str, status: str, ref: str }, ["item", "status", "ref"]),
  InstructionTimeline: obj(
    { loads_total: num, loads: arr(ref("InstructionLoad")), load_counts: rec(num), shell_reads: num, omitted_loads: num, duplicates: arr(ref("InstructionDup")) },
    ["loads_total", "load_counts", "duplicates"],
  ),
  InstructionLoad: obj({ kind: str, name: str, turn: num, ref: str, chars: num }, ["kind", "ref", "chars"]),
  InstructionDup: obj({ kind: str, name: str, count: num, ...refsBase }, ["kind", "name", "count"]),
  OutcomeFile: obj({ path: str, state: enumOf("created", "modified", "deleted"), methods: arr(str), ref: str }, ["path", "state", "methods"]),
  Outcome: obj({ files: arr(ref("OutcomeFile")), omitted: num }, ["files", "omitted"]),
  CacheDrop: obj({ ref: str, prev_ref: str, drop: num, cause: enumOf("model_change", "compaction") }, ["ref", "prev_ref", "drop"]),
  Warning: obj({ code: str, message: str, first_ref: str, count: num, threads: arr(str), all_threads: bool }, ["code", "message"]),
  Artifact: obj(
    {
      kind: enumOf("file", "url", "query", "skill", "rule", "mcp", "subagent", "git"), value: str,
      op: enumOf("read", "write", "append", "edit", "delete", "list", "search", "copy", "move", "create"),
      method: enumOf("native", "patch", "format", "shell-heuristic"), layer: enumOf("call", "item"), shared: bool, via: str,
    },
    ["kind", "value", "method"],
  ),
  DigResult: obj(
    { entries: arr(ref("DigEntry")), omitted: arr(ref("Omission")), missing: arr(str), next: str, next_part: num, warnings: arr(ref("Warning")) },
    ["entries", "omitted", "missing", "warnings"],
  ),
  // dig `record` is an open object: the raw record at the requested level.
  DigEntry: obj(
    { ref: str, type: str, file_line: str, role: str, pair: str, tool: str, artifacts: arr(ref("Artifact")), copied: str, copied_unowned: bool, copied_heuristic: bool,
      persisted_output: obj({ path: str, read: bool, text: {} }, ["path", "read"]), part: obj({ n: num, of: num }, ["n", "of"]), record: { type: "object" },
    },
    ["ref", "type", "record"],
  ),
  Omission: obj({ type: str, path: str, count: num }, ["type", "path", "count"]),
  LookupListResult: obj({ total: num, by: rec(num), sums: rec(num), by_thread: arr({ type: "object" }), cols: arr(str), rows: arr(arr({})), next_offset: num, warnings: arr(ref("Warning")) }, ["total", "by", "sums", "cols", "rows", "warnings"]),
  LookupResult: obj(
    {
      total: num, matches: arr(ref("LookupMatch")), more_refs: arr(str), unshown: num, next_offset: num, missing: arr(str), probes: arr(ref("ProbeRow")), probe_summary: ref("ProbeSummary"), probe_total: num, probes_next_offset: num,
      warnings: arr(ref("Warning")),
    },
    ["total", "matches", "warnings"],
  ),
  LookupMatch: obj({ ref: str, type: str, path: str, snippet: str, file_line: str }, ["ref", "type", "path", "snippet"]),
  ...probeOutputShapes,
  Descriptor: obj({ $descriptor: ref("DescriptorBody") }, ["$descriptor"]),
  DescriptorBody: obj(
    { kind: enumOf("diff", "base64", "json", "binary", "text"), words: num, chars: num, lines: num, items: num, ref: str },
    ["kind", "words", "chars", "lines", "ref"],
  ),
  TruncatedString: obj({ $truncated: ref("TruncatedBody") }, ["$truncated"]),
  TruncatedBody: obj({ head: str, words_left: num, chars_left: num }, ["head", "words_left", "chars_left"]),
  MoreMarker: obj({ $more: ref("MoreBody") }, ["$more"]),
  MoreBody: obj({ items_left: num }, ["items_left"]),
};

/** Flat dict keyed by exported type name: per-subcommand inputs plus every named output shape. */
export const transcriptSchemasDict: Record<string, unknown> = {
  TranscriptStatsInput: subInput("stats"),
  TranscriptExtractInput: subInput("extract"),
  TranscriptDigInput: subInput("dig"),
  TranscriptLookupInput: subInput("lookup"),
  TranscriptProbe: probeSchema,
  ...paramShapes,
  ...outputShapes,
};

export const transcriptOutputSchema: Schema = {
  type: "object",
  properties: {
    ok: { type: "boolean" },
    result: {},
    error: { type: "string" },
    include_help: { type: "boolean" },
  },
};
