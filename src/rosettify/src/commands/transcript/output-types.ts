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

// --- stats ---

/** One table of `stats`; `more` = options of the call that continues after the shown rows. */
export interface StatsTableShown { total: number; cols: string[]; rows: Array<Array<string | number | boolean | null>>; more?: string }

/** Result of `lookup --what` (FR-TRNS-0139). `by`, `sums` and `by_thread` cover every match, shown or not. */
export interface LookupListResult {
  total: number;
  by: Record<string, number>;
  sums: Record<string, number>;
  by_thread?: Array<{ thread: string; count: number } & Record<string, unknown>>;
  cols: string[];
  rows: Array<Array<string | number | boolean | null>>;
  next_offset?: number;
  warnings: Warning[];
}

/** Result of `stats` with `format` text: the same rows as lines (FR-TRNS-0138). The CLI prints `text` as it is. */
export interface StatsText { format: "text"; text: string }

/** Result of `stats` (FR-TRNS-0130): three objects, then one table per category (absent when it has no row; `empty` names it). */
export interface StatsResult {
  /** Given, like `next` and the not_recorded warnings, when the call selects no sections. */
  how_to_read?: string;
  session?: Record<string, unknown>;
  totals?: Record<string, unknown>;
  time?: Record<string, unknown>;
  empty?: string[];
  /** Calls over several sessions: the folder all paths share. */
  folder?: string;
  /** Calls that go deeper, ready to fill in. */
  next?: string[];
  warnings: Warning[];
  [table: string]: unknown;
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
  /** Main thread: waiting for the user. */
  wait_user_s?: number;
  /** Subagent thread: waiting for its parent (a follow-up message), in place of `wait_user_s` (FR-TRNS-0118). */
  wait_parent_s?: number;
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
/** One thread's token total (FR-TRNS-0101). */
export interface ThreadTotal { thread: string; total: number; share: number; peak_context?: number }

/** All-thread token total split into main and subagents, and the largest threads (FR-TRNS-0101). */
export interface TokenSplit {
  total: number;
  main_total: number;
  main_share: number;
  subagents_total: number;
  subagents_share: number;
  largest: ThreadTotal;
  /** Up to 3 subagent threads with the most tokens, most first. */
  top_subagents: ThreadTotal[];
}

/** Counts of one file scope (FR-TRNS-0102): events and distinct paths read and written, distinct paths deleted, the most read file. */
export interface FileScopeCounts {
  reads: number;
  distinct_read: number;
  written: number;
  distinct_written: number;
  deleted: number;
  most_read?: { count: number; files_at_max: number; paths: string[] };
  /** native: distinct files read natively by more than one thread. */
  cross_thread_reads?: number;
  /** native, session with subagents: distinct files written by subagent threads (native and patch scopes), and how many of them the main thread wrote too. */
  subagents_distinct_written?: number;
  subagents_written_also_by_main?: number;
  /** shell: operations and distinct paths per source group (`cat|head|tail`, `sed -n`, `nl|less|more|bat|tac`, `>`, `tee`, `sed -i`; `>>|tee -a` appends are listed here only, not in written). */
  by_source?: Record<string, { ops: number; distinct: number }>;
}

/** File counts by scope; a scope with no file operation is absent, `native` is always given. */
export interface FileScopes {
  /** Every scope is given, zeros included. */
  native: FileScopeCounts; format: FileScopeCounts; patch: FileScopeCounts; shell: FileScopeCounts;
  /** Distinct files written by any scope (the files `rewritten_files` counts over). */
  distinct_written_any: number;
}

/** A main-thread phase: `phase` = prompt number from 1 (0 = before the first prompt), `ref` = that prompt. */
export interface PhaseRow { phase: number; ref: string; tokens: number; share: number }

export interface Phases { total: number; largest: PhaseRow; rows: PhaseRow[] }

export interface TranscriptStats {
  threads: number;
  turns: number;
  prompts: number;
  injected: number;
  model_calls?: number;
  tool_calls: number;
  /** Call-layer tool calls with an empty input (FR-TRNS-0112). */
  empty_input_calls: number;
  failed_calls?: number;
  failed_turns?: number;
  /** Files per scope (FR-TRNS-0102): native-only, format, patch and shell-heuristic counts; `all_methods` mixes every method. */
  file_scopes?: FileScopes;
  /** All-method file totals (native, format, patch and every shell source mixed): never a count of the agent's own file tools, which is `file_scopes.native`. */
  all_methods: { file_reads: number; file_writes: number; file_edits: number; file_deletes: number; distinct_files: number };
  /** Distinct regex-heuristic candidates (FR-TRNS-0080); separate from every exact count. */
  candidates?: number;
  web_requests: number;
  mcp_calls: number;
  skills_loaded: number;
  hook_runs?: number;
  subagents: number;
  tokens?: TokenClasses;
  /** Token total split into main and subagents, largest threads (FR-TRNS-0101); absent when tokens are not recorded. */
  token_split?: TokenSplit;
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
  /** Failure fields left out because the format does not record them (in full), each with its reason: answer "not recorded", never 0 or none (FR-TRNS-0109). */
  not_recorded?: Record<string, string>;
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
  /** How the format links a subagent to its parent (folder nesting, a parent id key), given even with no subagent. */
  subagent_link?: string;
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
  /** Header of a VS Code mutation log (FR-TRNS-0113): kind 0 values and the log lines by kind; `log` lists (line, kind, path head) up to 50 lines. */
  header?: SessionHeader;
}

export interface SessionHeader {
  version?: number;
  initial_location?: string;
  creation_date?: string;
  log_lines?: number;
  log_kinds?: Record<string, number>;
  log?: Array<{ line: number; kind: number; path?: Array<string | number> }>;
  log_omitted?: number;
  canceled_requests?: number;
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
  cache_write?: number;
  /** Context of the first call (FR-TRNS-0068 context per call). */
  context?: number;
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

export interface TimeSteps { longest?: { ms: number; from: string; to: string }; backward: number }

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
  /** Turns of the thread; absent where the format records no subagent turns (a not_recorded warning names it). */
  turns?: number;
  /** User records that carry no tool result (prompts and injected inputs; Claude only, FR-TRNS-0111). */
  user_records?: number;
  /** Creation time the format records for the thread (Codex `session_meta.payload.timestamp`; can precede `start`, the first record time). */
  created?: string;
  /** Longest step between consecutive timed entries in file order (exact ms, first on ties) and the count of steps back in time (FR-TRNS-0069). */
  steps?: TimeSteps;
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
  /** Assistant text messages per turn of this thread: the most in one turn and the mean over turns with the metric (whole-thread rows only). */
  assistant_texts?: { max: number; max_ref: string; mean: number; turns: number };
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
/** A regex-heuristic guess (FR-TRNS-0080): a path-like token, URL or search query found in a string field, counted once per entry. Never merged into the exact lists above. */
export interface CandidateAgg extends AggBase {
  kind: "file" | "url" | "query";
  value: string;
  source: "input" | "output";
  method: "regex-heuristic";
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
  candidates?: number;
  /** Skill names after the ones `skills_available.names` shows. */
  "skills_available.names"?: number;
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
  /** Regex-heuristic candidates (FR-TRNS-0080); present only when any were found. */
  candidates?: CandidateAgg[];
  /** Candidates past the per-scope tracking cap. */
  candidates_untracked?: number;
  /** Files per `<scope>:<group>` list (FR-TRNS-0102), e.g. `native:read`, `shell:written`; scopes native, format, patch, shell. */
  file_scopes?: Record<string, ScopedFileAgg[]>;
  omitted_items?: OmittedItems;
}

/** A file of one scope and group (FR-TRNS-0102): `ops` the operations of a written file, `threads` how many threads read it (session, over 1). */
export interface ScopedFileAgg { path: string; count: number; ops?: string[]; threads?: number; refs?: string[]; omitted?: number }

export interface AggregatesSection {
  /** Page mode: the call's `offset`; every list shows at most top_n items from it (FR-TRNS-0100). */
  offset?: number;
  session: Aggregates;
  threads?: Record<string, Aggregates>;
}

export interface Compaction {
  ref: string;
  pre?: number;
  post?: number;
  /** Context window number the format gives the compaction (Codex `window_number`). */
  window?: number;
}

export interface CutCall {
  subcommand: string;
  area?: string;
  /** Comma-separated sections the call narrows to. */
  sections?: string;
  /** A smaller `top_n` than the current call's (the call is narrower by its lists). */
  top_n?: number;
  /** Items skipped at the start of each top_n list: the call shows the items after the ones already shown. */
  offset?: number;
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
  /** The largest tool result between the two calls in file order: output characters and ref (FR-TRNS-0076). */
  largest_result?: { chars: number; ref: string };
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
  /** Calls of the loop per tool. */
  tools: Record<string, number>;
  timeouts_ms: number[];
  timed_out?: number;
  /** First and last call of the loop; never cut. */
  first_ref: string;
  last_ref: string;
  refs?: string;
}
export interface FailureSignature {
  signature: string;
  /** First 8 hex characters of the SHA-1 of `signature` (FR-TRNS-0079): a stable id to compare signatures across runs. */
  hash: string;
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
  /** The list after the thread's last plan call in the area: items kept (dropped ones left out) and how many of them are completed. */
  items_at_end: number;
  completed_at_end: number;
  /** Plan calls in the area and the last one. */
  updates: number;
  last_ref?: string;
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
  /** Native instruction loads of the thread, all kinds: the per-thread load count. */
  loads_total: number;
  /** Always present, whatever the budget: loads per kind. */
  load_counts: Record<string, number>;
  /** Shell-heuristic reads of instruction files: not loads, counted apart. */
  shell_reads?: number;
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
  /** Page mode: the call's `offset`; every list of measures shows at most top_n items from it (FR-TRNS-0100). */
  offset?: number;
  /** Main-thread phases by tokens (FR-TRNS-0101); absent when tokens are not recorded or the area leaves out the main thread. */
  phases?: Phases;
  output_by_class?: ClassOutput[];
  /** Tool-output characters per tool, then per class (FR-TRNS-0075); absent with output_by_class. */
  output_by_tool?: Record<string, Record<string, number>>;
  /** Codex item layer (CommandExecution aggregated_output, FileChange stdout and stderr, McpToolCall result text), apart from the call layer above; absent when no item result recorded output (FR-TRNS-0113). */
  output_item_layer?: { chars: number; opaque: number; results: number; by_class: Record<string, number>; by_tool: Record<string, Record<string, number>> };
  context_jumps?: ContextJump[];
  repeated_calls: RepeatedCall[];
  /** When no call repeats: the highest count (1) and the first call, labelled below the threshold of 2. */
  repeat_max?: { count: 1; below_threshold: true; tool: string; thread: string; first_ref: string };
  failure_runs?: FailureRun[];
  rewritten_files: RewrittenFile[];
  polling: PollingRun[];
  /** Calls in polling loops of every thread, per tool and per thread alias (never cut by top_n); absent when there are none (FR-TRNS-0078 d). */
  polling_by_tool?: Record<string, number>;
  polling_by_thread?: Record<string, number>;
  /** Call failures by signature; absent where the format records no per-call failure (named in `not_recorded`). */
  failure_signatures?: FailureSignature[];
  /** Failure fields left out because the format does not record them (in full), each with its reason: answer "not recorded", never 0 or none (FR-TRNS-0109). */
  not_recorded?: Record<string, string>;
  /** A format that records call failures for some tool kinds only: those kinds, their calls in the area and how many failed. */
  failures_recorded_for?: { tool_kinds: string[]; calls: number; failed: number };
  /** Turn-level errors (codex, cursor turn ends) by signature (tool `turn`); absent when none. */
  turn_failure_signatures?: FailureSignature[];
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
  /** Per-call cache-read share over every model call of the threads in scope: calls with a share and their mean (FR-TRNS-0089). */
  cache_share?: { calls: number; mean: number };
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
  /** `<file name>:L<1-based line>` when the position is not the file line (codex ordinal, VS Code request index). */
  file_line?: string;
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
  /** Set when the entry alone is over the budget: page `n` of `of`; `record` then maps leaf paths (`record.…`, `persisted_output.…`) to values, a long string as slices whose key names the character range (FR-TRNS-0091). */
  part?: { n: number; of: number };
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
  /** With `next`: the `part` that continues the entry `next` starts at, when that entry alone is over the budget (FR-TRNS-0091). */
  next_part?: number;
  warnings: Warning[];
}

// --- lookup -----------------------------------------------------------------------------------------

export interface LookupMatch {
  ref: string;
  type: string;
  path: string;
  snippet: string;
  /** `<file name>:L<1-based line>` when the position is not the file line (codex ordinal). */
  file_line?: string;
}

export type ProbeVerdict = "pass" | "fail" | "not_recorded";

/** Order evidence of an ordering probe: the two first occurrences compared, or one pair per thread (FR-TRNS-0098). */
export interface ProbeOrder {
  scope: "session" | "thread";
  self_ref?: string;
  other_ref?: string;
  per_thread?: Array<{ thread: string; self_ref: string; other_ref: string; holds: boolean }>;
  /** Pairs not listed (failing pairs are listed first); absent when all are listed. */
  per_thread_more?: number;
}

export interface ProbeRow {
  id: string;
  verdict: ProbeVerdict;
  /** The probe passed, but its own area holds no entry: nothing was checked (FR-TRNS-0136). */
  not_exercised?: true;
  count: number;
  first_ref?: string;
  last_ref?: string;
  /** The first threads with a match; `threads_more` counts the rest. */
  threads: string[];
  threads_more?: number;
  order?: ProbeOrder;
  reason?: string;
}

export interface ProbeSummary {
  pass: number;
  fail: number;
  not_recorded: number;
  /** Passed probes that checked nothing; present when there is one (FR-TRNS-0136). */
  not_exercised?: number;
}

export interface LookupResult {
  total: number;
  matches: LookupMatch[];
  /** Refs of the matches past the snippet room of the output ceiling (FR-TRNS-0100), in order. */
  more_refs?: string[];
  /** Matches within max_matches shown neither with a snippet nor as a ref; `next_offset` reaches them. */
  unshown?: number;
  /** The `offset` of the call that continues with the first match not shown (FR-TRNS-0100); absent when every match was shown. */
  next_offset?: number;
  missing?: string[];
  /** One row per probe, a page of them from `probes_offset` (FR-TRNS-0098, 0100). */
  probes?: ProbeRow[];
  /** Verdict totals over every probe, not only the page shown. */
  probe_summary?: ProbeSummary;
  /** Probes of the whole call. */
  probe_total?: number;
  /** The `probes_offset` of the call that continues with the first probe row not shown; absent when every row was shown. Always past the call's own `probes_offset`. */
  probes_next_offset?: number;
  warnings: Warning[];
}

/** Every named type that has a schemas dict entry. Checked against the dict by a test. */
export const OUTPUT_TYPE_NAMES = [
  "StatsResult", "StatsTableShown", "StatsText", "ExtractResult", "TranscriptStats", "FileScopes", "FileScopeCounts", "ScopedFileAgg", "TokenSplit", "ThreadTotal", "Phases", "PhaseRow", "FacetItem", "TimeBreakdown", "SubtreeTotals", "OutputChars", "LastText", "TranscriptSession", "PathClassesApplied", "FileRead", "Switches", "SqliteValues", "WorkspaceMeta", "SessionHeader",
  "ThreadRow", "TokenUsage", "AdvisorUsage", "TokenClasses", "PeakContext", "FirstCall", "FailedCount", "FailedByMethod",
  "LayerCount", "Layers", "TurnRow", "CallItem", "CollapsedRun", "CallsPerModelCall", "TurnRange", "Gap",
  "AggregatesSection", "Aggregates", "FileAgg", "ToolAgg", "SkillAgg", "SkillAvailable", "RuleAgg",
  "HookAgg", "WebAgg", "CandidateAgg", "McpAgg", "SpawnAgg", "OmittedItems", "Compaction", "Diagnostics", "ClassOutput", "ContextJump", "RepeatedCall", "FailureRun", "RewrittenFile", "PollingRun", "FailureSignature", "Intervention", "SpawnRow", "CrossThreadRead", "Ledger", "LedgerEvent", "InstructionTimeline", "InstructionLoad", "InstructionDup", "OutcomeFile", "Outcome", "CacheDrop", "CutEntry", "CutCall", "EventRefSummary",
  "Warning", "Artifact", "DigResult", "DigEntry", "Omission", "LookupListResult", "LookupResult", "LookupMatch", "ProbeRow", "ProbeOrder", "ProbeSummary",
  "Descriptor", "DescriptorBody", "TruncatedString", "TruncatedBody", "MoreMarker", "MoreBody",
] as const;
