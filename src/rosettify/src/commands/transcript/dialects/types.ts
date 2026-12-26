/**
 * Dialect contract (DRAFT; proven on real data by the Claude and Codex dialects, then frozen).
 * One processor per agent store; all agent knowledge is either in a dialect or in its table.
 */
import type { ContextText } from "./context-text.js";
import type { DescriptorKind } from "../output-types.js";
import type {
  AgentName, Artifact, DialectId, Params, PhysKey, Role, SessionFile, SessionFiles, ToolKind, Warnings,
} from "../types.js";

export type Metric =
  | "tokens" | "model" | "model_calls" | "per_call_input" | "per_call_context" | "timestamps" | "tool_durations"
  | "hooks" | "per_call_failures" | "tool_results" | "context_pct" | "spawn_depth" | "finished" | "request_shape"
  | "persisted_output" | "session_name" | "summary" | "client" | "workspace_folder"
  | "tool_output_chars" | "context_jumps" | "time_breakdown" | "cache_reuse" | "interrupt" | "rejected_call"
  | "mid_turn_message" | "permission_denial" | "hook_block" | "hook_context" | "agent_definition" | "fork_mode"
  | "assistant_text" | "messages" | "api_errors" | "turn_status" | "compactions";

/** Role of a call for polling and wait analysis (FR-TRNS-0052); assigned by the engine from `AgentTable.callRoles`. */
export type CallRole = "wait" | "sleep" | "status" | "ask_user" | "plan";

export type SwitchName =
  | "include_sqlite" | "include_subagent_meta" | "include_tool_results" | "include_workspace_meta";

export type Level = "overview" | "truncated" | "full";

export interface AgentTable {
  discriminators: Array<{ path: string; when?: { path: string; value: string } }>;
  knownTypes: Record<string, Record<string, Role>>;
  toolAliases: Record<string, string>;
  toolKinds: Record<string, ToolKind>;
  toolInputKeys: Record<ToolKind, string[]>;
  exclude: Record<Level, string[]>;
  opaquePaths: string[];
  injectedKinds: Record<string, string>;
  /** Store of an agent that keeps more than one (copilot); reported as `session.store`. */
  store?: "cli" | "vscode";
  /** Tool kinds whose calls record failures, when only some do (VS Code: `mcp`); absent = every call (FR-TRNS-0073). */
  failureKinds?: ToolKind[];
  capabilities: Record<Metric, "recorded" | "not_recorded" | { switch: SwitchName }>;
  /** Normalized tool (or `shell:<verb>`) to call role (FR-TRNS-0052). */
  callRoles: Record<string, CallRole>;
  /** How the format links a subagent to its parent, shown as `session.subagent_link` even with no subagent (FR-TRNS-0110). */
  subagentLink?: string;
  /** Subagent threads carry no turn boundary (copilot CLI: no turn event names an agent): their rows have no `turns` (FR-TRNS-0109). */
  subagentTurnsNotRecorded?: true;
  /** Partial losses of a metric that is otherwise recorded, reported not recorded under `metric` (FR-TRNS-0023). */
  partialNotRecorded?: Array<{ metric: string; reason: string }>;
  /** Field paths searched by lookup even when excluded (FR-TRNS-0096). */
  instructionPaths: string[];
  /** Record types that only repeat another entry (Claude `queue-operation`, `api-request-blob`): lookup leaves them out of the searchable set, so totals count distinct events (FR-TRNS-0096). A `kind` filter naming one of them still reaches them. */
  echoTypes?: string[];
  /** Injected kinds that end a wait_subagents gap (FR-TRNS-0077). */
  notificationKinds: string[];
  /**
   * Session lifecycle records (FR-TRNS-0077): matched against the record type, its discriminator values and `hook:<event>`;
   * a value ending in `.` is a prefix. A wait before a prompt starts at the last record that is not one of them; so does the idle after the last turn.
   */
  lifecycle?: string[];
  /** Tools whose `format` file artifacts count in the native file scope (Codex `CommandExecution` parsed_cmd, `FileChange`; FR-TRNS-0102). */
  nativeFormatTools?: readonly string[];
  /** The wait before a prompt starts at the previous turn's own end record (Codex task_complete, turn_aborted), not at the last record (FR-TRNS-0077). */
  waitFromTurnEnd?: true;
}

export interface RawEntry {
  file: number;
  line: number;
  offset: number;
  pos: string;
  phys: PhysKey;
  record: unknown;
  thread?: string;
}

export interface ThreadState {
  nativeId: string;
  /** `hasOrigin` (FR-TRNS-0066, set by the dialect); `copied`: the engine sets it after each record, true when that record was copied history (FR-TRNS-0051). */
  flags: Record<string, boolean>;
  priv: unknown;
}

export interface SessionState {
  threads: Map<string, ThreadState>;
  priv: unknown;
}

export interface EntryFacts {
  type: string;
  discriminators: Array<[path: string, value: string]>;
  role?: Role;
  thread?: string;
  /** Position the fact belongs to, for deferred facts (group usage, turn close); default: the entry's own. */
  pos?: string;
  /** Opens the model call with this key at this record (equals `tokens.key` of its usage fact): a call with no tool call still gets its place and cause when its usage arrives later. */
  mc?: string;
  call?: {
    id?: string;
    /** Key of the model call that issued the call (equals `tokens.key` of that call). */
    mc?: string;
    tool: { raw: string; name: string; ns?: string; kind: ToolKind; layer?: "call" | "item" };
    spawn?: { args: Record<string, unknown>; type?: string; model?: string; promptWords?: number; mode?: string };
    to?: string;
    /** Leading verb of a shell command (role lookup `shell:<verb>`, FR-TRNS-0052). */
    shellVerb?: string;
    /** Normalized input, whitespace collapsed; the engine keeps only a 64-bit hash (FR-TRNS-0078). */
    inputKey?: string;
    /** Timeout found in the input (FR-TRNS-0078). */
    timeoutMs?: number;
    /** Normalized tools a code-mode script call runs (Codex `exec` calling `tools.collaboration__*`), in source order: a call with no role of its own takes theirs (FR-TRNS-0052, 0114). */
    runs?: string[];
    /** An item-layer call that repeats the direct call with this id: both are listed, the operation counts once (FR-TRNS-0073, 0080). */
    dupOf?: string;
    /** An item-layer call whose files belong to the direct call with this id although the ids differ (Codex `CommandExecution` of an `exec` call): output characters of that call are classed by these files (FR-TRNS-0075). The operation is not deduplicated. */
    filesOf?: string;
  };
  result?: {
    callId?: string; failed?: { method: "format" | "text-heuristic" }; spawnLink?: string;
    /** Text the model received (FR-TRNS-0075). */
    outputChars?: number; opaqueChars?: number;
    /** First non-empty line of the error text, at most 500 characters, only when failed (FR-TRNS-0079). */
    errorText?: string;
    /** Failed item-layer operations this call ran (codex): the call counts as one failed call with its `errorText` (FR-TRNS-0079). */
    itemFailures?: number;
    /** The direct call that counts this item's failure (codex): the item adds no failed call of its own (FR-TRNS-0117). */
    countedBy?: string;
    /** Timeout return (FR-TRNS-0078). */
    timedOut?: true;
    /** Answered means a result that is not an error (FR-TRNS-0084). */
    isError?: boolean;
    /** Output the agent stored outside the transcript (claude `persistedOutputPath`); read only by the persisted-output switch (FR-TRNS-0022). */
    persisted?: { path: string; size?: number };
  };
  tokens?: {
    key: string; model?: string; input?: number; cache_read?: number; cache_write?: number;
    /** Part of `cache_write` kept for an hour (Claude `cache_creation.ephemeral_1h_input_tokens`), which providers price apart. */
    cache_write_1h?: number;
    output?: number; reasoning?: number; context?: number;
    /** The caller's own last request when the call made several (Claude `usage.iterations` of type `message`): the classes above sum all of them, context and cache reuse follow this one (FR-TRNS-0076, 0089). */
    request?: { input?: number; cache_read?: number; cache_write?: number };
    /** Advisor sub-calls of the call (Claude `usage.iterations` of type `advisor_message`): not in the classes above, not in the caller's context. */
    advisor?: { model?: string; calls: number; input?: number; output?: number; cache_read?: number; cache_write?: number };
  };
  apiError?: true;
  /** No time event of its own (a call a code-mode script made, and its child link): the script call's own record times it (FR-TRNS-0114). */
  timeless?: true;
  /** A user record that carries no tool result (Claude): counted per thread as `user_records` (FR-TRNS-0111). */
  userRecord?: true;
  time?: { iso: string; offset?: string; approx?: true };
  turn?:
    | { start: { prompt: unknown; origin?: string; key?: string; fallback?: true } }
    | { injected: string }
    | { end: { key?: string; status?: "ok" | "failed" | "aborted" | "canceled"; duration_ms?: number; errorText?: string } };
  /** `author`/`recipient`: agent paths of an inter-agent message record, when the format names both (Codex `agent_message`): the author sent it, the recipient received it (FR-TRNS-0061, 0085). */
  message?: { dir: "sent" | "received"; peer?: string; author?: string; recipient?: string };
  copyKey?: string;
  /** The dialect decided by a heuristic that this record is copied history; `owner` defaults to the thread's parent (FR-TRNS-0051). */
  /** `ownerless`: the owner record cannot be named (positions of the copy and its source differ), so the mark carries no owner ref. */
  copied?: { method: "heuristic"; owner?: string; ownerless?: true };
  intervention?: { kind: "interrupt" | "rejected_call" | "mid_turn_message"; method: "format" | "text-heuristic" | "heuristic" };
  block?: { kind: "permission_denial" | "hook_block"; unverified?: true };
  plan?:
    | { mode: "snapshot"; items: Array<{ id?: string; text: string; status: string }> }
    | { mode: "event"; op: "create" | "update"; id: string; text?: string; status?: string };
  instruction?: { kind: "skill" | "rule" | "agent_definition" | "hook_context"; name?: string; chars: number };
  assistantText?: { words: number; chars: number; lines: number; kind: DescriptorKind };
  durations?: Partial<Record<"thinking_ms" | "ttft_ms" | "turn_ms" | "api_total_ms" | "request_total_ms", number>>;
  artifacts?: Artifact[];
  hook?: { event: string; name?: string; /** Command the hook ran, when recorded. */ command?: string; ok?: boolean; duration_ms?: number; key?: string; phase?: "start" | "end" };
  skill?: { name?: string; state: "loaded" | "available"; names?: string[] };
  rule?: { path: string };
  /** `window`: the context window number the format gives the compaction (Codex `compacted.window_number`). */
  compaction?: { pre?: number; post?: number; window?: number };
  session?: { cwd?: string; repository?: string; branch?: string; model?: string; version?: string; effort?: string; role?: string; name?: string; agentPath?: string; /** Creation time the format records for the thread (Codex `session_meta.payload.timestamp`). */ created?: string };
}

export interface SessionFacts {
  tokens?: Omit<NonNullable<EntryFacts["tokens"]>, "key">;
  models?: string[];
  context_snapshot?: number;
}

export interface Dialect {
  id: DialectId;
  table: AgentTable;
  classify(first: unknown, file: string): "match" | "unsupported_store" | null;
  mainFileOf(path: string, first: unknown): { main?: string; parentThread?: string } | null;
  twinOf?(path: string): string | null;
  sessionId(first: unknown, path: string): string;
  discover(main: string, p: Params, w: Warnings): Promise<SessionFiles>;
  read(f: SessionFile, w: Warnings): AsyncIterable<RawEntry>;
  facts(e: RawEntry, st: ThreadState): EntryFacts[];
  endThread(st: ThreadState): EntryFacts[];
  endSession?(st: SessionState): SessionFacts;
  /** Text the record brings into the model's context (FR-TRNS-0130); absent = the format is not covered. */
  contextTexts?(record: unknown, facts: readonly EntryFacts[]): ContextText[];
  /**
   * Reads the output an entry's result points to when the agent stored it outside the transcript (FR-TRNS-0022).
   * `{read:false}` = a pointer outside the session's own folder: reported, never read. Throws when unreadable.
   */
  readPersisted?(session: SessionFiles, file: string): Promise<{ read: false; large?: { words: number; chars: number; lines: number } } | { read: true; text: string }>;
  /**
   * The record of an entry the dialect built itself (copilot-vscode replay): its place is not a line of the file, so
   * a second pass cannot parse it from `line`/`offset`. Undefined when the entry no longer exists.
   * `memo` belongs to the caller (one per dig call): the dialect keeps what it replayed there, so the log is replayed once per call.
   */
  recordAt?(f: SessionFile, pos: string, memo: Map<string, unknown>): Promise<unknown | undefined>;
}

/** The set of dialects a call runs over; injectable for tests. */
export interface DialectRegistry {
  all(): readonly Dialect[];
  /** Dialects that can hold a session of the agent (copilot has two stores). */
  forAgent(agent: AgentName): readonly Dialect[];
}

const METRICS: readonly Metric[] = [
  "tokens", "model", "model_calls", "per_call_input", "per_call_context", "timestamps", "tool_durations", "hooks",
  "per_call_failures", "tool_results", "context_pct", "spawn_depth", "finished", "request_shape", "persisted_output",
  "session_name", "summary", "client", "workspace_folder", "tool_output_chars", "context_jumps", "time_breakdown",
  "cache_reuse", "interrupt", "rejected_call", "mid_turn_message", "permission_denial", "hook_block", "hook_context",
  "agent_definition", "fork_mode", "assistant_text", "messages", "api_errors", "turn_status", "compactions",
];

/** A table with no rows: every metric not recorded. */
export function emptyTable(): AgentTable {
  return {
    discriminators: [],
    knownTypes: {},
    toolAliases: {},
    toolKinds: {},
    toolInputKeys: {
      read: [], write: [], edit: [], search: [], list: [], shell: [], fetch: [], websearch: [],
      skill: [], spawn: [], message: [], mcp: [], plan: [], other: [],
    },
    exclude: { overview: [], truncated: [], full: [] },
    opaquePaths: [],
    injectedKinds: {},
    callRoles: {},
    instructionPaths: [],
    notificationKinds: [],
    capabilities: Object.fromEntries(METRICS.map((m) => [m, "not_recorded"])) as AgentTable["capabilities"],
  };
}
