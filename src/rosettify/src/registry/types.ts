// --- Run Envelope (FR-ARCH-0011) ---

export interface RunEnvelope<T = unknown> {
  ok: boolean;
  result: T | null;
  error: string | null;
  include_help: boolean;
}

// --- Enriched Envelope (FR-ARCH-0012) ---
// After help enrichment, the envelope may carry a help field.

export interface EnrichedEnvelope<T = unknown> extends RunEnvelope<T> {
  help?: HelpTopLevel | HelpCommandDetail;
}

// --- Command Input Base (FR-ARCH-0004, FR-ARCH-0006) ---
// All run delegate inputs must extend this interface.
// Defines the full vocabulary of input fields for commands in this batch.

export interface CommandInput {
  /** Routing parameter: identifies which subcommand to execute (FR-ARCH-0006). */
  subcommand?: string;
  /** Path to the plan JSON file (FR-PLAN-0010 through FR-PLAN-0015). */
  plan_file?: string;
  /** JSON payload: plan/phase/step data (FR-PLAN-0010, FR-PLAN-0015). */
  data?: string | Record<string, unknown>;
  /** Target identifier: step-id, phase-id, or "entire_plan" (FR-PLAN-0011 through FR-PLAN-0015). */
  target_id?: string;
  /** New status value for update_status (FR-PLAN-0012). */
  new_status?: string;
  /** Maximum items to return (FR-PLAN-0011). */
  limit?: number;
  /** Item kind for new items: "phase" | "step" (FR-PLAN-0015). */
  kind?: string;
  /** Parent phase ID for new steps (FR-PLAN-0015). */
  phase_id?: string;

  // FR-PLAN-0030 / FR-PLAN-0031 / FR-PLAN-0034 — kebab-case template parameter fields.
  // Uniform naming across CLI positionals, MCP named fields, and template placeholder names.
  /** FR-PLAN-0030 / FR-PLAN-0034 — value for the [plan-name] placeholder (create-with-template). */
  "plan-name"?: string;
  /** FR-PLAN-0030 / FR-PLAN-0034 — value for the [plan-description] placeholder (create-with-template). */
  "plan-description"?: string;
  /** FR-PLAN-0031 / FR-PLAN-0034 — value for the [phase-id] placeholder (upsert-with-template). */
  "phase-id"?: string;
  /** FR-PLAN-0031 / FR-PLAN-0034 — value for the [phase-name] placeholder (upsert-with-template). */
  "phase-name"?: string;
  /** FR-PLAN-0031 / FR-PLAN-0034 — value for the [phase-description] placeholder (upsert-with-template). */
  "phase-description"?: string;
  /** FR-PLAN-0043 — JSON array of steps appended to the seeded phase (create-with-template, upsert-with-template). Not a placeholder. */
  "phase-steps"?: string;
  /** FR-PLAN-0030 / FR-PLAN-0031 — template name to look up in the kind-scoped registry. */
  template?: string;
  /** FR-PLAN-0045 — move anchor: place target_id immediately before this id. */
  before?: string;
  /** FR-PLAN-0045 — move anchor: place target_id immediately after this id. */
  after?: string;

  // specs command fields (FR-SPECS-*) — additive, mirrors plan's extension style.
  /** Path to the specs document JSON file (FR-SPECS-0071). */
  specs_file?: string;
  /** One or more spec ids: get/delete/purge/approve/deprecate/restore/reopen (FR-SPECS-0011,0014,0016..0020); graph's optional target is carried as ids[0]. */
  ids?: string[];
  /** Query/validate/render scope filter string (FR-SPECS-0012). */
  query?: string;
  /** Required for purge — permanent removal refuses without it (FR-SPECS-0016, FR-ARCH-0015). */
  force?: boolean;
  /** Render output format: markdown | text (FR-SPECS-0023). */
  format?: string;
  /** graph — other specs documents to resolve cross-document references against (FR-SPECS-0022). */
  additional_paths?: string[];
  /** implemented — implementation enum value, when passed outside a data batch item (FR-SPECS-0015). */
  implementation?: string;
  /** implemented — implementation_notes value, when passed outside a data batch item (FR-SPECS-0015). */
  implementation_notes?: string;
  /** Explicit actor override (FR-SPECS-0041). */
  actor?: string;
  /** Caller-supplied system name for add/migrate when the call would create the document (FR-SPECS-0002). */
  system?: string;
  /** migrate — legacy markdown source paths (FR-SPECS-0025). */
  sources?: string[];
  /** query — include Removed specs even without an explicit status:Removed term (FR-SPECS-0011/0012). */
  include_removed?: boolean;

  // transcript command fields (FR-TRNS-0003). `query` and `kind` are reused from above.
  /** Agent whose session log is read: claude | codex | copilot | cursor (FR-TRNS-0002). */
  agent?: string;
  /** Full path of the session's main transcript file (FR-TRNS-0012). */
  path?: string;
  /** Area items: a string (comma or space separated) or a string array (FR-TRNS-0092). */
  area?: string | string[];
  /** dig level: truncated | full (FR-TRNS-0090). */
  level?: string;
  /** Codex store root override (FR-TRNS-0015). */
  codex_root?: string;
  /** Large-field word threshold (FR-TRNS-0032). */
  large_words?: number;
  /** Large-field character threshold (FR-TRNS-0032). */
  large_chars?: number;
  /** Words kept by truncation (FR-TRNS-0034). */
  truncate_words?: number;
  /** Field paths added to the exclude list (FR-TRNS-0031). */
  exclude_add?: string | string[];
  /** Field paths removed from the exclude list (FR-TRNS-0031). */
  exclude_remove?: string | string[];
  /** Output size budget in bytes (FR-TRNS-0065, FR-TRNS-0091). */
  budget_bytes?: number;
  /** Minimum run length collapsed in turn rows (FR-TRNS-0062). */
  collapse_min?: number;
  /** Refs and items kept per list (FR-TRNS-0063). */
  top_n?: number;
  /** Gap threshold in seconds (FR-TRNS-0069). */
  gap_seconds?: number;
  /** extract: the sections to return (FR-TRNS-0056). */
  sections?: string | string[];
  /** extract: path classes, a JSON string or a list of {pattern, class, instruction} items (FR-TRNS-0075). */
  path_classes?: string | Array<{ pattern: string; class: string; instruction?: boolean }>;
  /** Read the Cursor SQLite store (FR-TRNS-0021). */
  include_sqlite?: boolean;
  /** Cursor SQLite file override (FR-TRNS-0021). */
  sqlite_path?: string;
  /** Read Claude subagent meta files (FR-TRNS-0022). */
  include_subagent_meta?: boolean;
  /** Read Claude persisted tool outputs (FR-TRNS-0022). */
  include_tool_results?: boolean;
  /** Read workspace metadata files (FR-TRNS-0022). */
  include_workspace_meta?: boolean;
  /** lookup: treat query as a regular expression (FR-TRNS-0096). */
  regex?: boolean;
  /** lookup: only entries that used this normalized tool name, or answer a call of it (FR-TRNS-0096). */
  tool?: string;
  /** lookup: only entries with this entry role or call role (FR-TRNS-0096). */
  role?: string;
  /** lookup: kinds of things to list, each with an optional `:name` (FR-TRNS-0139). */
  what?: string | string[];
  width?: number;
  last?: number;
  since?: string;
  until?: string;
  /** stats: further session files (FR-TRNS-0140). */
  also?: string | string[];
  /** stats: context sizes at which prices change (FR-TRNS-0141). */
  context_steps?: string | string[];
  /** lookup: probes, a file path or inline JSON string, or a list of probe objects (FR-TRNS-0097). */
  probes?: string | Array<Record<string, unknown>>;
  /** lookup: cap on returned matches (FR-TRNS-0096). */
  max_matches?: number;
  /** extract: items skipped at the start of each top_n list; lookup: matches skipped (FR-TRNS-0100). */
  offset?: number;
  /** lookup: probe rows skipped, to page a long probe list (FR-TRNS-0100). */
  probes_offset?: number;
  /** dig: page of an entry that alone is over the budget (FR-TRNS-0091). */
  part?: number;
}

// --- Run Delegate (FR-ARCH-0004) ---

export type RunDelegate<TInput extends CommandInput = CommandInput, TResult = unknown> = (
  input: TInput,
) => Promise<RunEnvelope<TResult>>;

// --- Tool Definition (FR-ARCH-0001) ---

export interface ToolDef<TInput extends CommandInput = CommandInput, TResult = unknown> {
  name: string;
  brief: string;
  description: string;
  inputSchema: Record<string, unknown>; // JSON Schema object
  outputSchema: Record<string, unknown>; // JSON Schema object
  cli: boolean; // FR-ARCH-0005
  mcp: boolean; // FR-ARCH-0005
  run: RunDelegate<TInput, TResult>; // FR-ARCH-0004
  // FR-HELP-0002 — optional per-command help payload merged into HelpCommandDetail.
  // Carries the full content authored by the command (schemas, notes, plus
  // command-specific extensions like FR-PLAN-0016 plan_file/concepts/limits/templates/etc).
  // Tool's canonical name/brief/description always win over keys in this payload.
  helpContent?: Record<string, unknown>;
  // FR-HELP-0002 (amended) — optional help topics served by `help <command> --topic <name>`; the default help
  // names them under `topics`. Each topic payload is returned with the command's name and the topic name.
  helpTopics?: Record<string, Record<string, unknown>>;
}

// --- Help output shapes (FR-HELP-0001, FR-HELP-0002) ---

export interface HelpCommandEntry {
  name: string;
  brief: string;
}

export interface HelpTopLevel {
  tool: string;
  version: string;
  commands: HelpCommandEntry[];
  guidance: string;
}

// FR-HELP-0002 — required minimum shape: {name, brief, description, schemas, subcommands?, notes}.
// Commands may extend with additional fields per their own FRs (e.g. FR-PLAN-0016 adds plan_file,
// concepts, subagent_fields, limits, templates, plan_authoring_guidance, next_steps_for_ai).
// The index signature accepts these without breaking the strict base shape.
export interface HelpCommandDetail {
  name: string;
  brief: string;
  description: string;
  /** FR-HELP-0002 — flat dictionary: subcommand name → JSON Schema (sourced from per-subcommand declarations). */
  schemas?: Record<string, unknown>;
  /** FR-HELP-0002 — subcommand listing. Each entry may carry richer per-command fields (examples, usage, args, description) per FR-PLAN-0016. */
  subcommands?: Array<Record<string, unknown>>;
  /** FR-HELP-0002 — string array of behavioral notes declared alongside the command's help content. */
  notes?: string[];
  /** Per-command extensions (FR-PLAN-0016 etc.). */
  [key: string]: unknown;
}

/** Consumer-facing success payload: the result object itself. */
export type SuccessPayload<T> = T;

/** Consumer-facing failure payload — never includes envelope wrapper fields. */
export interface FailurePayload {
  error: string;
  help?: HelpTopLevel | HelpCommandDetail;
}

/** Discriminated union returned by extractOutput. ok=true → result payload; ok=false → error payload. */
export type OutputPayload<T> = { ok: true; payload: T } | { ok: false; payload: FailurePayload };
