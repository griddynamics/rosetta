/**
 * Core transcript types. DRAFT contract: proven on real data by the Claude and Codex dialects,
 * frozen afterwards. FR-TRNS-0002, 0012, 0040, 0042, 0080, 0092.
 */

import type { SessionHeader, SqliteValues, WorkspaceMeta } from "./output-types.js";

export const AGENTS = ["claude", "codex", "copilot", "cursor"] as const;
export type AgentName = (typeof AGENTS)[number];

export type DialectId = "claude" | "codex" | "copilot-cli" | "copilot-vscode" | "cursor";

export type TranscriptSubcommand = "stats" | "extract" | "dig" | "lookup";

/** Address of an entry. Output form is `<alias>:<pos>`. */
export interface Ref {
  thread: string;
  pos: string;
}

/** `[fileIdx, line, part]`; part is -1 for request-level entries. */
export type PhysKey = [number, number, number];

export interface AreaItem {
  alias: string;
  from?: string;
  to?: string;
  fromKey?: PhysKey;
  toKey?: PhysKey;
}

export type Role =
  | "prompt"
  | "injected"
  | "model_call"
  | "tool_call"
  | "tool_result"
  | "message"
  | "hook"
  | "compaction"
  | "spawn"
  | "metadata";

export type ToolKind =
  | "read"
  | "write"
  | "edit"
  | "search"
  | "list"
  | "shell"
  | "fetch"
  | "websearch"
  | "skill"
  | "spawn"
  | "message"
  | "mcp"
  | "plan"
  | "other";

export interface Artifact {
  kind: "file" | "url" | "query" | "skill" | "rule" | "mcp" | "subagent" | "git";
  value: string;
  op?: "read" | "write" | "append" | "edit" | "delete" | "list" | "search" | "copy" | "move" | "create";
  method: "native" | "patch" | "format" | "shell-heuristic";
  layer?: "call" | "item";
  shared?: true;
  /** Times the same read is listed in one call (Codex `parsed_cmd` lists one entry per command); absent = 1 (FR-TRNS-0102). */
  n?: number;
  /** shell-heuristic files: the source, the verb (`cat`, `sed`, `wc`, `python`, ...), `sed -i`, `tee -a` or a redirect (`>`, `>>`, `<`) (FR-TRNS-0081). */
  via?: string;
}

export type WarningCode =
  | "unknown_type"
  | "malformed_line"
  | "not_recorded"
  | "unlinked_thread"
  | "twin_session_file"
  | "stale_refs"
  | "sidecar_unreadable"
  | "sqlite_unavailable"
  | "anomaly"
  | "budget_exceeded"
  | "budget_clamped"
  | "copied_history";

export interface Warning {
  code: WarningCode;
  message: string;
  first_ref?: string;
  count?: number;
  threads?: string[];
  /** The warning applies to every thread of the session; `threads` is then left out when there are many (more than ALL_THREADS_LISTED). */
  all_threads?: true;
}

export interface WarningInput extends Warning {
  /** Dedupe discriminator (path/value, kind or file). Defaults to the message. */
  key?: string;
}

export interface Warnings {
  add(w: WarningInput): void;
  list(): Warning[];
}

/** One `path_classes` item: glob over artifact paths, first match wins (FR-TRNS-0075, 0087). */
export interface PathClass {
  pattern: string;
  class: string;
  instruction?: boolean;
}

/** One caller-supplied probe (FR-TRNS-0097); the command ships none. */
export interface TranscriptProbe {
  id: string;
  pattern: string;
  regex?: boolean;
  tool?: string;
  role?: string;
  area?: string | string[];
  kind?: string;
  min?: number;
  max?: number;
  before?: string;
  after?: string;
  order_scope?: "session" | "thread";
}

/** Resolved inputs with defaults applied. */
export interface Params {
  subcommand: TranscriptSubcommand;
  agent: AgentName;
  path: string;
  area?: string[];
  query?: string;
  level: string;
  codex_root?: string;
  large_words: number;
  large_chars: number;
  truncate_words: number;
  exclude_add: string[];
  exclude_remove: string[];
  budget_bytes: number;
  collapse_min: number;
  top_n: number;
  gap_seconds: number;
  /** Top-level result sections to return; absent = all (FR-TRNS-0056). */
  sections?: string[];
  /** stats: json, or lines of text (FR-TRNS-0138). */
  format?: string;
  path_classes: PathClass[];
  /** Which table `path_classes` is: the caller's list, or the shipped default (FR-TRNS-0075). */
  path_classes_table?: "caller" | "default";
  include_sqlite: boolean;
  sqlite_path?: string;
  include_subagent_meta: boolean;
  include_tool_results: boolean;
  include_workspace_meta: boolean;
  regex: boolean;
  kind?: string;
  /** lookup: normalized tool name filter (FR-TRNS-0096). */
  tool?: string;
  /** lookup: entry role or call role filter (FR-TRNS-0096). */
  role?: string;
  /** lookup: validated probes, set by the delegate checks (FR-TRNS-0097). */
  probes?: TranscriptProbe[];
  max_matches: number;
  /** lookup: kinds of things to list, each with an optional name (FR-TRNS-0139). */
  what?: string[];
  width: number;
  last?: number;
  since?: string;
  until?: string;
  /** stats: further sessions, `<agent>:<path>` or a path of the same agent (FR-TRNS-0140). */
  also?: string[];
  /** stats: context sizes at which prices change, ascending (FR-TRNS-0141). */
  context_steps?: string[];
  /** extract: given = page mode, each list shows top_n items from this one; lookup: matches skipped (FR-TRNS-0100). */
  offset?: number;
  /** lookup: probe rows skipped, to page a long probe list (FR-TRNS-0100). */
  probes_offset?: number;
  /** dig: 1-based page of an entry that alone is over the budget (FR-TRNS-0091). */
  part: number;
}

/** One transcript file of a session (draft shape). */
export interface SessionFile {
  index: number;
  path: string;
  bytes: number;
  /** Native id of the thread the file belongs to, when the dialect knows it. */
  thread?: string;
  kind: "main" | "subagent" | "continuation";
  /** Line count; set by the line reader once the whole file was read (FR-TRNS-0060). */
  lines?: number;
  /** Read hints the dialect sets in `discover` and reads in `read`; opaque to the engine, survives a shallow copy of the entry. */
  dialect?: unknown;
  /** Byte window of a read (dig passes, FR-TRNS-0091): read from `start` (a line start) to `end` (exclusive), numbering lines from `startLine`. Absent = the whole file. */
  window?: { start?: number; end?: number; startLine?: number };
}

export interface ThreadInfo {
  nativeId: string;
  parent?: string;
  files: number[];
  role?: string;
  /** ISO start time when the head records it; orders threads (FR-TRNS-0051). */
  start?: string;
  /** Sidecar values, present only when the thread's sidecar was read (FR-TRNS-0022). */
  meta?: ThreadMeta;
}

/** Claude `agent-*.meta.json` values. `model` is an alias and never replaces `message.model` (FR-TRNS-0068). */
export interface ThreadMeta {
  agentType?: string;
  description?: string;
  spawnDepth?: number;
  finished?: boolean;
  requestShape?: string;
  toolUseId?: string;
  model?: string;
}

/** Result of discovery (draft shape). `heads[i]` is the first record of file i. */
export interface SessionFiles {
  files: SessionFile[];
  threads: ThreadInfo[];
  heads: unknown[];
  /** Workspace sidecar values (copilot `workspace.yaml` / `workspace.json`), present only when `include_workspace_meta` read them (FR-TRNS-0022). */
  workspace?: WorkspaceMeta;
  /** SQLite values (cursor `state.vscdb`, FR-TRNS-0021), present only when `include_sqlite` read them. */
  sqlite?: SqliteValues;
  /** Format header values (VS Code mutation log, FR-TRNS-0113). */
  header?: SessionHeader;
}
