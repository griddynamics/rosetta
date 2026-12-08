/**
 * Named result shapes of the transcript command (FR-HELP-0002: every nested shape is named and
 * has a schemas dict entry). Fields marked "draft" are not fixed by the requirements text.
 */
import type { Artifact, Warning } from "./types.js";

export type { Artifact, Warning };

// --- value markers -------------------------------------------------------------------------

export type DescriptorKind = "diff" | "base64" | "json" | "binary" | "text";

export interface DescriptorBody {
  kind: DescriptorKind;
  words: number;
  chars: number;
  lines: number;
  items?: number;
  ref: string;
}
export interface Descriptor {
  $descriptor: DescriptorBody;
}

export interface TruncatedBody {
  head: string;
  words_left: number;
  chars_left: number;
}
export interface TruncatedString {
  $truncated: TruncatedBody;
}

export interface MoreBody {
  items_left: number;
}
export interface MoreMarker {
  $more: MoreBody;
}

// --- extract ----------------------------------------------------------------------------------

export interface FileRead {
  path: string;
  bytes: number;
  lines: number;
}

export interface Switches {
  include_sqlite: boolean;
  include_subagent_meta: boolean;
  include_tool_results: boolean;
  include_workspace_meta: boolean;
}

export interface SqliteValues {
  model?: string;
  context_pct?: number;
  created?: string;
  updated?: string;
  tool_results?: number;
  tool_errors?: number;
}

/** Draft fields. */
export interface WorkspaceMeta {
  name?: string;
  summary?: string;
  client?: string;
  git_root?: string;
  workspace_folder?: string;
}

/** One facet value (FR-TRNS-0074); `other` folds the values beyond `top_n`, with `distinct`. */
export interface FacetItem {
  value: string;
  count: number;
  distinct?: number;
}

/** Time spent by kind, in seconds (FR-TRNS-0077); `recorded` holds format durations in ms. */
export interface TimeBreakdown {
  model_s: number;
  tool_s: number;
  wait_subagents_s: number;
  wait_user_s: number;
  unexplained_s: number;
  active_s: number;
  recorded?: Record<string, number>;
}

/** Thread and descendants (FR-TRNS-0085). */
export interface SubtreeTotals {
  /** Left out when no thread of the subtree recorded tokens (FR-TRNS-0070.AC2). */
  tokens?: TokenClasses;
  model_calls?: number;
  tool_calls: number;
  active_s?: number;
}

/** Tool output characters (FR-TRNS-0075). */
export interface OutputChars {
  chars: number;
  opaque: number;
  by_class: Record<string, number>;
  by_tool: FacetItem[];
}

export interface LastText {
  descriptor: Descriptor;
  ref: string;
}

/** Session totals (FR-TRNS-0074); a field the format does not record is omitted. */
export interface TranscriptStats {
  threads: number;
  turns: number;
  prompts: number;
  injected: number;
  model_calls?: number;
  tool_calls: number;
  failed_calls?: number;
  failed_turns?: number;
  file_reads: number;
  file_writes: number;
  file_edits: number;
  file_deletes: number;
  distinct_files: number;
  web_requests: number;
  mcp_calls: number;
  skills_loaded: number;
  hook_runs?: number;
  subagents: number;
  tokens?: TokenClasses;
  /** Advisor sub-call tokens of all threads in scope; absent when none were recorded. */
  advisor_tokens?: Omit<AdvisorUsage, "model">;
  wall_s?: number;
  active_s?: number;
  wait_user_s?: number;
  tool_output_chars?: number;
  repeated_calls?: number;
  failure_runs?: number;
  rewritten_files?: number;
  polling_calls?: number;
  interventions?: Record<string, number>;
  ledger_items?: number;
  ledger_completed?: number;
  ledger_open_at_end?: number;
  files_created?: number;
  files_modified?: number;
  files_deleted?: number;
}

export interface PathClassesApplied {
  table: "caller" | "default";
  /** Name of the shipped table; present when table is default. */
  name?: string;
  count: number;
}

export interface TranscriptSession {
  agent: string;
  session_id: string;
  store?: "cli" | "vscode";
  cwd?: string;
  /** Copilot CLI `session.start` context (FR-TRNS-0023). */
  repository?: string;
  branch?: string;
  /** The first `top_n` files; with more, `files_omitted` and `files_total` (all files) follow. */
  files: FileRead[];
  files_omitted?: number;
  files_total?: { count: number; bytes: number; lines: number };
  models?: string[];
  versions: string[];
  start?: string;
  end?: string;
  wall_s?: number;
  start_offset?: string;
  approx?: boolean;
  switches: Switches;
  /** The path_classes table applied: the caller's list, or the shipped default named here (FR-TRNS-0075). */
  path_classes?: PathClassesApplied;
  /** Session token sum the format itself records (copilot CLI: sum over `session.shutdown`), FR-TRNS-0068.AC3. */
  tokens?: TokenClasses;
  /** Context of the session as the format snapshots it (copilot CLI shutdown), FR-TRNS-0068. */
  context_snapshot?: number;
  sqlite?: SqliteValues;
  workspace?: WorkspaceMeta;
}

export interface TokenUsage {
  model: string;
  input?: number;
  cache_read?: number;
  cache_write?: number;
  output?: number;
  reasoning?: number;
}

/** Advisor sub-calls of a thread (Claude `usage.iterations` of type `advisor_message`): tokens the advisor model used, kept apart from the caller's classes and context. */
export interface AdvisorUsage {
  model?: string;
  /** Advisor sub-calls. */
  calls: number;
  input?: number;
  output?: number;
  cache_read?: number;
  cache_write?: number;
}

/** Token classes of one turn (draft; same classes as TokenUsage without the model). */
export interface TokenClasses {
  input?: number;
  cache_read?: number;
  cache_write?: number;
  output?: number;
  reasoning?: number;
}

export interface PeakContext {
  tokens: number;
  ref: string;
}

export interface FirstCall {
  input?: number;
  cache_read?: number;
}

export interface FailedByMethod {
  format?: number;
  "text-heuristic"?: number;
}

export interface FailedCount {
  count: number;
  by_method: FailedByMethod;
}

/** Draft fields (codex layers). */
export interface LayerCount {
  tool_calls: number;
  failed_calls?: number;
}

export interface Layers {
  call: LayerCount;
  item: LayerCount;
}

export interface ThreadRow {
  alias: string;
  id: string;
  role?: string;
  /** Claude subagent meta.json values; present under include_subagent_meta when the thread's meta was read (FR-TRNS-0022). */
  subagent_meta?: { description?: string; spawn_depth?: number; finished?: boolean; request_shape?: string; tool_use_id?: string };
  models?: string[];
  effort?: string;
  parent?: string;
  spawn_ref?: string;
  refs: string;
  turns: number;
  model_calls?: number;
  tokens?: TokenUsage[];
  /** Advisor sub-calls of the thread by advisor model; absent when none were recorded. */
  advisor_tokens?: AdvisorUsage[];
  peak_context?: PeakContext;
  first_call?: FirstCall;
  start?: string;
  end?: string;
  span_s?: number;
  tool_calls: number;
  failed_calls?: FailedCount;
  layers?: Layers;
  msgs_sent?: number;
  msgs_received?: number;
  failed_turns?: number;
  api_errors?: number;
  time?: TimeBreakdown;
  subtree?: SubtreeTotals;
  output_chars?: OutputChars;
  cache_read_share?: number;
  last_text?: LastText;
  /** Whether a hook-injected context load was recorded in this thread; present only when the format records hook context. */
  hook_context?: boolean;
}

export interface CallItem {
  tool: string;
  ref: string;
  failed?: boolean;
}

export interface CollapsedRun {
  tool: string;
  count: number;
  failed?: number;
  refs: string;
}

export interface CallsPerModelCall {
  max: number;
  mean: number;
}

export type TurnStatus = "ok" | "failed" | "aborted" | "canceled";

export interface TurnRow {
  refs: string;
  start?: string;
  duration_s?: number;
  origin?: string;
  status?: TurnStatus;
  prompt?: string | Descriptor | TruncatedString;
  injected?: Record<string, number>;
  model_calls?: number;
  tokens?: TokenClasses;
  calls_per_model_call?: CallsPerModelCall;
  spawned?: string[];
  assistant_texts?: number;
  last_text_ref?: string;
  time?: TimeBreakdown;
  output_chars?: OutputChars;
  calls: Array<CallItem | CollapsedRun>;
}

export interface TurnRange {
  refs: string;
  turns: number;
  model_calls?: number;
  tokens?: TokenClasses;
  tool_calls: number;
  failed?: number;
}

export interface Gap {
  s: number;
  from: string;
  to: string;
  next_role?: string;
  next_reasoning_tokens?: number;
  next_thinking_ms?: number;
}

/** Common fields of every aggregate item. */
export interface AggBase {
  count: number;
  refs?: string[];
  omitted?: number;
}

export interface FileAgg extends AggBase {
  path: string;
  op: string;
  methods: string[];
  read_chars?: number;
  shared?: true;
}
export interface ToolAgg extends AggBase {
  tool: string;
  failed?: number;
  layer?: "call" | "item";
}
export interface SkillAgg extends AggBase {
  name: string;
  methods: string[];
}
/** Skill listings in a scope: how many, and the distinct names across them (session scope only; never repeated per listing). */
export interface SkillAvailable {
  names?: string[];
  listings: number;
}
export interface RuleAgg extends AggBase {
  path: string;
  methods: string[];
}
export interface HookAgg extends AggBase {
  event: string;
  name?: string;
  runs: number;
  failed?: number;
  duration_ms?: number;
}
export interface WebAgg extends AggBase {
  kind: "url" | "query";
  value: string;
}
export interface McpAgg extends AggBase {
  server: string;
  tool: string;
  failed?: number;
}
export interface SpawnAgg extends AggBase {
  alias?: string;
  type?: string;
  model?: string;
  args?: Record<string, unknown>;
}

/** Items beyond top_n, folded after the last cut step (draft). */
export interface OmittedItems {
  files?: number;
  tools?: number;
  skills_loaded?: number;
  rules?: number;
  hooks?: number;
  web?: number;
  mcp?: number;
  spawns?: number;
}

export interface Aggregates {
  files: FileAgg[];
  tools: ToolAgg[];
  skills_loaded: SkillAgg[];
  skills_available: SkillAvailable;
  rules: RuleAgg[];
  hooks?: HookAgg[];
  web: WebAgg[];
  mcp: McpAgg[];
  spawns: SpawnAgg[];
  omitted_items?: OmittedItems;
}

export interface AggregatesSection {
  session: Aggregates;
  threads?: Record<string, Aggregates>;
}

export interface Compaction {
  ref: string;
  pre?: number;
  post?: number;
}

export interface CutCall {
  subcommand: string;
  area?: string;
  /** Comma-separated sections the call narrows to. */
  sections?: string;
  /** A smaller `top_n` than the current call's (the call is narrower by its lists). */
  top_n?: number;
}

export interface CutEntry {
  removed: string;
  call: CutCall;
}

// --- diagnostics (FR-TRNS-0075-0079, 0084-0089) ----------------------------------------------------

/**
 * Items with refs: `refs` holds at most top_n of them, `omitted` the rest; cut step 6 removes both. `first_ref` and
 * `last_ref` are never cut (FR-TRNS-0084); the full list of a kind of event is reached with `lookup --role` (see help `event_refs`).
 */
export interface RefsBase {
  first_ref?: string;
  last_ref?: string;
  refs?: string[];
  omitted?: number;
}
export interface ClassOutput extends RefsBase {
  class: string;
  chars: number;
}
export interface ContextJump {
  ref: string;
  increase: number;
  /** The previous call of the thread; never cut. */
  prev_ref: string;
  cause_ref?: string;
  method: "heuristic";
}
export interface RepeatedCall extends RefsBase {
  tool: string;
  thread: string;
  count: number;
}
export interface FailureRun {
  thread: string;
  length: number;
  tools: string[];
  /** First and last failed result of the run; never cut. */
  first_ref: string;
  last_ref: string;
  refs?: string;
}
export interface RewrittenFile extends RefsBase {
  path: string;
  count: number;
}
export interface PollingRun {
  thread: string;
  count: number;
  roles: string[];
  timeouts_ms: number[];
  timed_out?: number;
  /** First and last call of the loop; never cut. */
  first_ref: string;
  last_ref: string;
  refs?: string;
}
export interface FailureSignature {
  signature: string;
  count: number;
  first_ref: string;
  last_ref: string;
  /** With the refs cut (budget step 6): the first few aliases; `threads_omitted` counts the rest. */
  threads: string[];
  threads_omitted?: number;
}
export interface Intervention {
  kind: string;
  thread: string;
  turn?: number;
  ref: string;
  answered?: boolean;
  method: string;
}
export interface SpawnRow {
  /** The spawn call; never cut. */
  ref: string;
  /** Alias of the linked child thread; null for a spawn call whose child was not linked. */
  child: string | null;
  prompt_words?: number;
  mode?: string;
  first_call?: FirstCall;
  rereads: { count: number; first_ref?: string; refs?: string[] };
  /** Parent cumulative tokens per model up to and including the model call that issued the spawn (FR-TRNS-0085); the segment after the last spawn is the parent total minus the last row's value. */
  parent_tokens_before?: TokenUsage[];
}
export interface CrossThreadRead extends RefsBase {
  path: string;
  threads: string[];
  threads_omitted?: number;
  reads: number;
}
export interface LedgerEvent {
  item: string;
  status: string;
  ref: string;
}
/** `timeline` goes at cut step 2 and leaves `events`. */
export interface Ledger {
  created: number;
  completed: number;
  open_at_end: number;
  timeline?: LedgerEvent[];
  events?: number;
}
export interface InstructionLoad {
  kind: string;
  name?: string;
  turn?: number;
  ref: string;
  chars: number;
}
export interface InstructionDup extends RefsBase {
  kind: string;
  name: string;
  count: number;
}
/** `loads` goes at cut step 2 and leaves `load_counts` (loads per kind). `omitted_loads`: loads beyond the timeline cap. */
export interface InstructionTimeline {
  /** Always present, whatever the budget: loads per kind. */
  load_counts: Record<string, number>;
  /** The timeline; goes at cut step 2 (the cut entry names the call that lists it). */
  loads?: InstructionLoad[];
  /** Loads beyond the per-thread timeline cap, present with `loads`. */
  omitted_loads?: number;
  duplicates: InstructionDup[];
}
export interface OutcomeFile {
  path: string;
  state: "created" | "modified" | "deleted";
  methods: string[];
  ref?: string;
}
export interface Outcome {
  files: OutcomeFile[];
  omitted: number;
}
export interface CacheDrop {
  ref: string;
  /** The previous call of the thread; never cut. */
  prev_ref: string;
  drop: number;
  cause?: "model_change" | "compaction";
}

/** Every list is the first top_n items; `omitted_items` names how many items each list left out. A list the format cannot produce is absent (one not_recorded warning). */
export interface EventRefSummary {
  count: number;
  first_ref?: string;
  last_ref?: string;
}

export interface Diagnostics {
  output_by_class?: ClassOutput[];
  context_jumps?: ContextJump[];
  repeated_calls: RepeatedCall[];
  failure_runs?: FailureRun[];
  rewritten_files: RewrittenFile[];
  polling: PollingRun[];
  failure_signatures: FailureSignature[];
  interventions?: Intervention[];
  /** Cut step 4 removes it. */
  spawn_rows?: SpawnRow[];
  cross_thread_reads: CrossThreadRead[];
  ledger: Record<string, Ledger>;
  instructions: Record<string, InstructionTimeline>;
  /** Threads where no hook-injected context (hook_context load) was recorded; present only when the format records hook context. Thread rows carry `hook_context`. */
  no_hook_context?: string[];
  /** Per event kind: events counted in the area, first and last ref (processing order). Never cut by top_n; a kind the format does not record is absent. */
  event_refs?: Record<string, EventRefSummary>;
  outcome: Outcome;
  cache_drops?: CacheDrop[];
  omitted_items?: Record<string, number>;
  compactions?: Record<string, Compaction[]>;
  /** Cut step 8 replaces `compactions` by these counts. */
  compaction_counts?: Record<string, number>;
}

/**
 * Every section is optional: `sections` (FR-TRNS-0056) returns only the named ones plus `warnings`.
 * `turn_ranges` goes with `turns`, `gap_counts` with `gaps`,
 * `overflowed` with `cut`.
 */
export interface ExtractResult {
  session?: TranscriptSession;
  stats?: TranscriptStats;
  facets?: Record<string, FacetItem[]>;
  threads?: ThreadRow[];
  turns?: Record<string, TurnRow[]>;
  turn_ranges?: Record<string, TurnRange[]>;
  gaps?: Record<string, Gap[]>;
  gap_counts?: Record<string, number>;
  aggregates?: AggregatesSection;
  diagnostics?: Diagnostics;
  warnings: Warning[];
  cut?: CutEntry[];
  overflowed?: boolean;
}

// --- dig ------------------------------------------------------------------------------------------

export interface DigEntry {
  ref: string;
  type: string;
  role?: string;
  pair?: string;
  tool?: string;
  artifacts?: Artifact[];
  /** Owning ref of copied history (FR-TRNS-0051). */
  copied?: string;
  /** Copied history whose owner record cannot be named (the dialect's heuristic gave no owner ref). */
  copied_unowned?: true;
  /** The copy decision is a heuristic, not a record key (FR-TRNS-0051). */
  copied_heuristic?: true;
  /**
   * Persisted tool output (FR-TRNS-0022), present only with `include_tool_results`: `read` is false for a pointer
   * outside the session folder or an unreadable file; `text` follows the level rules.
   */
  persisted_output?: { path: string; read: boolean; text?: unknown };
  record: Record<string, unknown>;
}

export interface Omission {
  type: string;
  path: string;
  count: number;
}

export interface DigResult {
  entries: DigEntry[];
  omitted: Omission[];
  missing: string[];
  next?: string;
  warnings: Warning[];
}

// --- lookup -----------------------------------------------------------------------------------------

export interface LookupMatch {
  ref: string;
  type: string;
  path: string;
  snippet: string;
}

export type ProbeVerdict = "pass" | "fail" | "not_recorded";

/** Order evidence of an ordering probe: the two first occurrences compared, or one pair per thread (FR-TRNS-0098). */
export interface ProbeOrder {
  scope: "session" | "thread";
  self_ref?: string;
  other_ref?: string;
  per_thread?: Array<{ thread: string; self_ref: string; other_ref: string; holds: boolean }>;
}

export interface ProbeRow {
  id: string;
  verdict: ProbeVerdict;
  count: number;
  first_ref?: string;
  last_ref?: string;
  threads: string[];
  order?: ProbeOrder;
  reason?: string;
}

export interface ProbeSummary {
  pass: number;
  fail: number;
  not_recorded: number;
}

export interface LookupResult {
  total: number;
  matches: LookupMatch[];
  missing?: string[];
  /** One row per probe, never cut (FR-TRNS-0098). */
  probes?: ProbeRow[];
  probe_summary?: ProbeSummary;
  warnings: Warning[];
}

/** Every named type that has a schemas dict entry. Checked against the dict by a test. */
export const OUTPUT_TYPE_NAMES = [
  "ExtractResult", "TranscriptStats", "FacetItem", "TimeBreakdown", "SubtreeTotals", "OutputChars", "LastText", "TranscriptSession", "PathClassesApplied", "FileRead", "Switches", "SqliteValues", "WorkspaceMeta",
  "ThreadRow", "TokenUsage", "AdvisorUsage", "TokenClasses", "PeakContext", "FirstCall", "FailedCount", "FailedByMethod",
  "LayerCount", "Layers", "TurnRow", "CallItem", "CollapsedRun", "CallsPerModelCall", "TurnRange", "Gap",
  "AggregatesSection", "Aggregates", "FileAgg", "ToolAgg", "SkillAgg", "SkillAvailable", "RuleAgg",
  "HookAgg", "WebAgg", "McpAgg", "SpawnAgg", "OmittedItems", "Compaction", "Diagnostics", "ClassOutput", "ContextJump", "RepeatedCall", "FailureRun", "RewrittenFile", "PollingRun", "FailureSignature", "Intervention", "SpawnRow", "CrossThreadRead", "Ledger", "LedgerEvent", "InstructionTimeline", "InstructionLoad", "InstructionDup", "OutcomeFile", "Outcome", "CacheDrop", "CutEntry", "CutCall", "EventRefSummary",
  "Warning", "Artifact", "DigResult", "DigEntry", "Omission", "LookupResult", "LookupMatch", "ProbeRow", "ProbeOrder", "ProbeSummary",
  "Descriptor", "DescriptorBody", "TruncatedString", "TruncatedBody", "MoreMarker", "MoreBody",
] as const;
