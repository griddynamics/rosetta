/**
 * Authored help text of the transcript command (FR-TRNS-0003 help listing, FR-TRNS-0038 clean
 * strings). The schemas dict is attached by index.ts, because schemas.ts reads the descriptions
 * defined here.
 */
import { defaultFor, TRANSCRIPT_PARAMS, TRANSCRIPT_SUBCOMMANDS, type ParamRow, type TranscriptField } from "./params.js";
import { VALID_AGENTS_TEXT } from "./errors.js";
import { DEFAULT_PATH_CLASSES, DEFAULT_PATH_CLASS_TABLE } from "./tables/path-classes.js";

export const TRANSCRIPT_BRIEF = "Read one AI coding agent session log: overview, entry detail and search";

export const TRANSCRIPT_DESCRIPTION =
  "Reads the session log that Claude Code, Codex, GitHub Copilot or Cursor wrote and returns a compact, " +
  "addressable view of that one session. " +
  `Subcommands: ${TRANSCRIPT_SUBCOMMANDS.join(", ")}.`;

export const SUBCOMMAND_DESCRIPTION = `Subcommand: ${TRANSCRIPT_SUBCOMMANDS.join(", ")}`;

export const PARAM_DESCRIPTIONS: Record<TranscriptField, string> = {
  subcommand: SUBCOMMAND_DESCRIPTION,
  agent: `Agent that wrote the session: ${VALID_AGENTS_TEXT}`,
  path: "Full path of the session's main transcript file (a session id is not accepted)",
  area: "Entries: <alias>, <alias>:<pos> or <alias>:<pos>-<pos>, comma or space separated. Required for dig; narrows extract and lookup. In extract, an area naming threads limits the thread rows to them (page threads with it)",
  query: "lookup: text to search for (one argument; quote multi-word queries)",
  level: "dig: truncated or full",
  codex_root: "Folder scanned for the other rollouts of a Codex session; default: the store found from path",
  large_words: "A value over this many words is a large field",
  large_chars: "A value over this many characters is a large field",
  truncate_words: "Words kept when a large value is truncated (dig) or around a match (lookup)",
  exclude_add: "Field paths added to the exclude list of the call's level; comma or space separated; path inside the record, `a.b[].c` (items are `[]`; a leading `record.` or `.` and an index such as `[3]` are accepted)",
  exclude_remove: "Field paths removed from the exclude list of the call's level; comma or space separated; same syntax as exclude_add",
  budget_bytes: "Soft size target of the output, in bytes",
  collapse_min: "extract: shortest run of similar calls shown as one collapsed item ",
  top_n: "extract: refs and items kept per list (first and last refs are never cut)",
  gap_seconds: "extract: idle time between entries reported as a gap, in seconds",
  sections: "extract: sections to return (session, stats, facets, threads, turns, aggregates, diagnostics, gaps, cut); warnings are always returned. Default: all. A narrow list is built and measured alone, so it keeps detail the whole overview would cut",
  path_classes: "extract: JSON list of {pattern, class, instruction}; glob over file paths of calls, first match wins, no match = unclassified; groups tool output characters by class. Not given: the default table (default_path_classes; named in session.path_classes) applies; a given list replaces it",
  include_sqlite: "Also read the Cursor SQLite store (read-only)",
  sqlite_path: "Cursor SQLite file to read instead of the default location",
  include_subagent_meta: "Also read Claude subagent meta files",
  include_tool_results: "Also read Claude persisted tool output files in the session folder",
  include_workspace_meta: "Also read workspace metadata files (Copilot)",
  regex: "lookup: treat query as a regular expression",
  kind: "lookup: only search entries of this record type",
  tool: "lookup: only entries of calls to this normalized tool name, and the results of those calls",
  role: "lookup: entry role (prompt, injected, model_call, tool_call, tool_result, message, hook, compaction, spawn, metadata), event role (interrupt, rejected_call, mid_turn_message, failed_call, skill_load) or call role (wait, sleep, status, ask_user, plan)",
  probes: "lookup: probes checked in one pass (count = matching entries, one per entry), a JSON file path or inline JSON list (max 200); query then optional. Probe: {id, pattern, regex?, tool?, role?, area?, kind?, min?, max?, before? | after?, order_scope?}",
  max_matches: "lookup: most matches returned",
};

/** Defaults that are derived or built in, as the FR-TRNS-0003 table words them. */
const DERIVED_DEFAULTS: Partial<Record<TranscriptField, string>> = {
  sections: "every section",
  codex_root: "derived from path",
  sqlite_path: "the default Cursor state.vscdb location (macOS only)",
};

function defaultText(row: ParamRow): string {
  const derived = DERIVED_DEFAULTS[row.field as TranscriptField];
  if (derived !== undefined) return derived;
  const parts = TRANSCRIPT_SUBCOMMANDS.map((s) => [s, defaultFor(row, s)] as const).filter(([, d]) => d !== undefined);
  if (parts.length === 0) return row.field === "area" ? "whole session" : "none";
  const values = new Set(parts.map(([, d]) => JSON.stringify(d)));
  if (values.size === 1) return JSON.stringify(parts[0]![1]);
  return parts.map(([s, d]) => `${s} ${JSON.stringify(d)}`).join(", ");
}

const REQUIRED: Record<string, string[]> = {
  extract: ["agent", "path"],
  dig: ["agent", "path", "area"],
  lookup: ["agent", "path"],
};

const inputs = (TRANSCRIPT_PARAMS as readonly ParamRow[])
  .filter((r) => r.field !== "subcommand")
  .map((r) => ({
    name: r.field,
    type: r.type === "string-list" ? "string or string array" : r.type === "json-list" || r.type === "probe-list" ? "JSON string or list of objects" : r.type,
    subcommands: r.subcommands.length === TRANSCRIPT_SUBCOMMANDS.length ? ["all"] : [...r.subcommands],
    default: REQUIRED.extract!.includes(r.field) ? "required" : r.field === "query" ? "required unless probes is given" : defaultText(r),
    description: PARAM_DESCRIPTIONS[r.field as TranscriptField],
  }));

/** Example probe list for the help payload: caller-style data, not shipped as probes. */
const PROBE_EXAMPLE = [
  { id: "no-rereads", pattern: "<file name>", tool: "Read", max: 1 },
  { id: "plan-before-edit", pattern: "<plan>", before: "first-edit", order_scope: "thread" },
  { id: "first-edit", pattern: "<edit>", tool: "Edit" },
];

/** Example path_classes list for the help payload: caller-style data, not shipped as classes (first match wins). */
const PATH_CLASSES_EXAMPLE = [
  { pattern: "**/SKILL.md", class: "skill", instruction: true },
  { pattern: "**/*.md", class: "docs" },
];

/** First-call recipe, in call order; every step stays under 30 KB on the largest real session. */
export const FIRST_CALL_RECIPE = [
  "1. transcript extract <agent> <path> --sections stats,facets,warnings --top-n 200 (counts, facets with every thread alias under `thread`, what is not recorded)",
  "2. transcript extract <agent> <path> --sections threads --area <alias>,<alias>,... (rows of those threads; about 20 per page; aliases from the step 1 `thread` facet)",
  "3. transcript extract <agent> <path> --sections diagnostics (--area main: main thread only; event_refs gives first and last ref of each event kind)",
  "4. transcript dig <agent> <path> <alias>:<pos>-<pos> (entries; --level full for complete values)",
  "5. transcript lookup <agent> <path> \"<text>\" (find the ref, then dig it)",
];

/** What a field means and its unit: the schemas topic has the shapes, not the meaning. */
export const FIELD_NOTES = [
  "units: input, cache_read, cache_write, output, reasoning, peak_context.tokens, first_call and context_jumps.increase are in tokens; _s is seconds, _ms milliseconds",
  "no_hook_context (diagnostics) lists the threads with no hook-injected context recorded; the thread row field hook_context says the same per thread; both are absent when the format records none",
  "a list or count the format does not record is absent and named in warnings (not_recorded); an empty list or 0 means recorded and none; stats.interventions lists every recorded kind, 0 when none happened; failure_runs, failure_signatures and a failed count of 0 are absent when the format records call failures for no tool or some tools only (failure_signatures can still list turn-level errors)",
  "advisor_tokens (thread rows, stats; Claude, when the advisor tool ran): the advisor model's calls, input, output, cache_read, cache_write; not in tokens, peak_context, context_jumps or cache_drops, which follow the caller's own last request",
  "event_refs (diagnostics): count, first_ref, last_ref per event kind (interrupt, rejected_call, mid_turn_message, failed_call, skill_load, spawn), never cut by top_n or budget (refs follow processing order, main first); list items keep first_ref and last_ref, spawn rows ref, context jumps and cache drops prev_ref. All refs of a kind: lookup <agent> <path> . --regex --role <kind> --max-matches <n> (spawn: --role spawn_call; --area <alias> narrows)",
  "path classes in output chars (diagnostics output_chars): the class `mixed` is a call whose files fall in more than one class; `opaque` is the characters of result content that is not text (images, encrypted advisor results), counted apart from chars and in no class",
];

export const transcriptNotes: string[] = [
  "first call: follow first_call; a whole-session extract of a large session is over 30 KB",
  "CLI flags are kebab-case (--budget-bytes); snake_case (--budget_bytes) is accepted too",
  "path is the session's main file; a subagent file is refused with the main file named",
  "agent must match the file format; a mismatch names the agent the file looks like",
  "every ref reads <alias>:<position>; copy refs from extract into dig and lookup areas",
  "values from session files are returned as recorded; values over the large-field limits are replaced by a descriptor or truncated",
  "extract returns an overview under a soft size budget (says when it overflowed); dig gives entry detail",
  "when extract is over budget_bytes it cuts in a fixed order (gap lists, timelines, subagent turn rows, per-thread detail, main turn rows, refs, items beyond top_n, compaction lists, diagnostics list length) and lists each cut with the call that shows it; the uncut part is always returned and overflowed is set when it alone is over budget",
  "probes (a JSON file path, or an inline JSON list starting with `[`) give one row per probe: verdict pass, fail or not_recorded, count, first_ref, last_ref, threads and, for before/after, the refs compared; rows are never cut; probe_summary totals the verdicts",
  "a probe passes when its count is between min (default 1, but 0 when max is 0) and max (default none) and its before/after order holds; order_scope session compares recorded time (ties by processing order; not_recorded when entries of different threads have no time); order_scope thread compares inside each thread holding both probes",
  "a probe whose tool or role filter needs something this agent does not record is not_recorded with a reason, never fail; the probe file is caller data and the tool ships no probes",
  "lookup skips record types that only repeat an entry (Claude queue-operation, api-request-blob) so totals count distinct events; a kind filter naming one still finds it",
  "tool and role also narrow a plain lookup; a tool result belongs to the call it answers",
  "a regex (regex true, also in a probe) runs as written over every searched value: avoid nested repetition such as (a+)+; keep it anchored and bounded",
  "options such as --area may come before or after the query; quote a multi-word query so it stays one argument",
  "only transcript files are read by default (include_* switches add sources); non-fatal problems come back once each in warnings",
];

export const transcriptHelpContent = {
  name: "transcript",
  brief: TRANSCRIPT_BRIEF,
  description: TRANSCRIPT_DESCRIPTION,
  agents: [...VALID_AGENTS_TEXT.split(", ")],
  inputs,
  subcommands: [
    {
      name: "extract",
      description: "Overview of the session: threads, turns, tokens, timing, files, tools, skills, hooks, warnings",
      required: REQUIRED.extract,
      usage: "transcript extract <agent> <path> [--area <items>] [options]",
      examples: {
        cli: "transcript extract claude /path/to/session.jsonl",
        mcp: { subcommand: "extract", agent: "claude", path: "/path/to/session.jsonl" },
      },
    },
    {
      name: "dig",
      description: "Entries of the given area at level truncated or full",
      required: REQUIRED.dig,
      usage: "transcript dig <agent> <path> <area...> [--level truncated|full] [options]",
      examples: {
        cli: "transcript dig claude /path/to/session.jsonl main:5-9 --level full",
        mcp: { subcommand: "dig", agent: "claude", path: "/path/to/session.jsonl", area: "main:5-9", level: "full" },
      },
    },
    {
      name: "lookup",
      description: "Search the entries of the session (refs and snippets), and/or check caller-supplied probes (a verdict per probe)",
      required: REQUIRED.lookup,
      usage: "transcript lookup <agent> <path> [query] [--probes <path|json>] [--area <items>] [--regex] [--tool <name>] [--role <role>] [options]",
      examples: {
        cli: 'transcript lookup claude /path/to/session.jsonl "git push" --max-matches 10',
        mcp: { subcommand: "lookup", agent: "claude", path: "/path/to/session.jsonl", query: "git push" },
        area_cli: 'transcript lookup claude /path/to/session.jsonl --area main:1-40 "git push"',
        regex_cli: 'transcript lookup claude /path/to/session.jsonl "git (push|pull)" --regex --tool Bash',
        probes_cli: "transcript lookup claude /path/to/session.jsonl --probes /path/to/probes.json",
        probes_mcp: { subcommand: "lookup", agent: "claude", path: "/path/to/session.jsonl", probes: PROBE_EXAMPLE },
      },
    },
  ],
  errors: {
    usage: ["unsupported_agent", "invalid_parameter", "invalid_area", "invalid_level", "missing_query", "invalid_regex", "invalid_probe"],
    other: ["path_not_found", "invalid_path", "agent_mismatch", "unsupported_store", "not_main_file"],
  },
  topics: [{ name: "schemas", how: "help transcript --topic schemas (CLI: `help transcript --topic schemas` or `transcript --help --topic schemas`) | MCP help {subcommand: transcript, topic: schemas}", description: "the shapes of all inputs and outputs (not in this default help)" }],
  first_call: FIRST_CALL_RECIPE,
  path_classes_example: {
    cli: `transcript extract claude /path/to/session.jsonl --path-classes '${JSON.stringify(PATH_CLASSES_EXAMPLE)}'`,
    mcp: { subcommand: "extract", agent: "claude", path: "/path/to/session.jsonl", path_classes: PATH_CLASSES_EXAMPLE },
  },
  field_notes: FIELD_NOTES,
  default_path_classes: { table: DEFAULT_PATH_CLASS_TABLE, items: DEFAULT_PATH_CLASSES },
  notes: transcriptNotes,
};
