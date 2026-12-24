/**
 * Authored help text of the transcript command (FR-TRNS-0003 help listing, FR-TRNS-0038 clean
 * strings). The schemas dict is attached by index.ts, because schemas.ts reads the descriptions
 * defined here.
 */
import { defaultFor, TRANSCRIPT_PARAMS, TRANSCRIPT_SUBCOMMANDS, type ParamRow, type TranscriptField } from "./params.js";
import { VALID_AGENTS_TEXT } from "./errors.js";
import { EVENT_KINDS } from "./engine/census/events.js";
import { DEFAULT_PATH_CLASSES, DEFAULT_PATH_CLASS_TABLE } from "./tables/path-classes.js";

export const TRANSCRIPT_BRIEF = "Analyse one AI coding agent session log. Start with `transcript stats <agent> <path>`: the census of everything in it; then extract (summary), then dig and lookup (detail)";

export const TRANSCRIPT_DESCRIPTION =
  "Reads the session log that Claude Code, Codex, GitHub Copilot or Cursor wrote and returns a compact, " +
  "addressable view of that one session. START with stats (counts everything), then extract (summary), then dig and lookup (entries). " +
  `Subcommands: ${TRANSCRIPT_SUBCOMMANDS.join(", ")}.`;

export const SUBCOMMAND_DESCRIPTION = `Subcommand: ${TRANSCRIPT_SUBCOMMANDS.join(", ")}`;

export const PARAM_DESCRIPTIONS: Record<TranscriptField, string> = {
  subcommand: SUBCOMMAND_DESCRIPTION,
  agent: `Agent that wrote the session: ${VALID_AGENTS_TEXT}`,
  path: "Full path of the session's main transcript file (a session id is not accepted)",
  area: "Entries: <alias>, <alias>:<pos> or <alias>:<pos>-<pos>, comma or space separated. Required for dig; narrows stats, extract and lookup. In extract, an area naming threads limits the thread rows to them (page threads with it)",
  query: "lookup: text to search for (one argument; quote multi-word queries)",
  level: "dig: truncated or full",
  codex_root: "Folder scanned for the other rollouts of a Codex session; default: the store found from path",
  large_words: "A value over this many words is a large field",
  large_chars: "A value over this many characters is a large field",
  truncate_words: "Words kept when a large value is truncated (dig) or around a match (lookup)",
  exclude_add: "Field paths added to the exclude list of the call's level; comma or space separated; path inside the record, `a.b[].c` (items are `[]`; a leading `record.` or `.` and an index such as `[3]` are accepted)",
  exclude_remove: "Field paths removed from the exclude list of the call's level; comma or space separated; same syntax as exclude_add",
  budget_bytes: "Size target of the output, in bytes; at most 28000 (a larger value is lowered to it)",
  collapse_min: "extract: shortest run of similar calls shown as one collapsed item ",
  top_n: "stats: rows per table (default 15 or 30; with sections: all that fit). extract: refs and items kept per list (first and last refs are never cut)",
  gap_seconds: "extract: idle time between entries reported as a gap, in seconds",
  sections: "stats: session, totals, time or any table name. extract: session, stats, facets, threads, turns, aggregates, diagnostics, gaps, cut; warnings are always returned. Default: all. A narrow list is built and measured alone, so it keeps detail the whole overview would cut",
  path_classes: "extract: JSON list of {pattern, class, instruction}; glob over file paths of calls, first match wins, no match = unclassified; groups tool output characters by class. Not given: the default table (default_path_classes; named in session.path_classes) applies; a given list replaces it",
  what: "lookup: list things of these kinds: prompt, text, tool, mcp, spawn, wait, result, error, injected, skill, hook, message, file, response, compaction, intervention, record, all; `kind:name` narrows (tool:Bash, 'file:*.md'); query then filters by content (topic what)",
  width: "with what: characters of text per row",
  last: "with what: only the last n",
  since: "with what: from this time: seconds from the start, HH:MM:SS (UTC), ISO time or ref",
  until: "with what: up to this time (same forms)",
  also: "stats: more sessions, comma separated (`codex:/path` for another agent): one row each",
  context_steps: "stats: context sizes in tokens where a price changes, for --sections token_classes, e.g. 100000,272000",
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
  max_matches: "lookup: most matches returned (0: total only)",
  probes_offset: "lookup: probe rows skipped",
  format: "stats, lookup --what: json, or text (one line per row)",
  offset: "stats: rows skipped in each selected table (a table's `more` gives the next value); extract: items skipped at the start of each top_n list; lookup: matches skipped. A cut entry or next_offset names the value that continues",
  part: "dig: page of an entry over the budget; next_part names the next page (keep the other options)",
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
  stats: ["agent", "path"],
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

/** Hard size directives (FR-TRNS-0100): every output is at or under 28,000 bytes by design; the harness moves a longer one to a file. */
export const SIZE_DIRECTIVES = [
  "MUST keep each call's output at or under 28,000 characters: the harness moves a longer output to a file (the reader sees 2 KB). Every output is built to stay under it: nothing is lost, it pages: extract names in each `cut` entry the call that shows its page (`--offset` continues long lists), dig continues through `next` (+ `--part` when one entry is too big), lookup through `next_offset` (probe rows: `probes_next_offset`).",
  "NEVER redirect, pipe, slice or save output to get around the size; follow the cut calls, or narrow: --sections, --area, --top-n. budget_bytes above 28000 is lowered to it.",
];

/** First-call recipe, in call order; every step stays under 28,000 characters on the largest real session. */
export const FIRST_CALL_RECIPE = [
  "1. ORIENT: transcript stats <agent> <path> (everything the session holds, counted: cost, waste, waits, subagents, tools). One thread: --area <thread>. More rows: a table's `more` options. Several sessions, one row each: --also <path>,<path>",
  "2. SUMMARY: transcript extract <agent> <path> --sections turns (prompts and calls); --sections diagnostics --top-n 5 (phases, interventions, plans, outcomes, spawn rows); --sections threads; --sections stats,facets --top-n 200; run each `cut` entry's call",
  "3. LIST any kind of thing, one line each: transcript lookup <agent> <path> --what tool:Agent,text --last 20 --format text (running sessions too; topic what)",
  "4. DIG: transcript lookup <agent> <path> . --regex --role <role> --max-matches 300 (every ref of one kind: prompt, interrupt, failed_call, skill_load, spawn_call, ...) or lookup \"<text>\"; transcript dig <agent> <path> <alias>:<pos>-<pos> (entries; --level full for complete values)",
  "Do not read the raw log or write a parser before these.",
];

/** What a field means and its unit: the schemas topic has the shapes, not the meaning. */
export const FIELD_NOTES = [
  "units: input, cache_read, cache_write, output, reasoning, peak_context.tokens, first_call and context_jumps.increase are in tokens; _s is seconds, _ms milliseconds",
  "a list or count the format does not record is absent and named in a not_recorded warning (also facts no record holds, e.g. context_window_limit); empty or 0 means recorded, none; stats.interventions: every recorded kind, 0 if none; MUST answer `not recorded` (never 0 or none) for a field a not_recorded warning or field names; failures_recorded_for: kinds with recorded failures, calls, failed; other absent fields were cut or paged (cut)",
  "refs read <alias>:<position>; position = file line, except codex (record ordinal) and VS Code (request index): dig entries and lookup matches then add file_line `<file>:L<line>`. Codex role prompt = the UserMessage items (mid-turn ones too); a codex turn starts at task_started",
  "more notes: topics stats-tables, what and extract-fields",
];

/** Meaning of extract fields that few callers need: help topic `extract-fields`, so the default help stays under its limit. */
export const EXTRACT_FIELD_NOTES = [
  "token totals (stats.token_split, diagnostics.phases) = input + cache_read + cache_write + output (reasoning is inside output); token_split: all-thread total, main and subagent totals and shares, largest thread, top 3 subagents; phases: one row per main prompt (phase 0 = before it) = its own calls plus every subagent spawned in it (descendants included), with its share",
  "no_hook_context (diagnostics) lists the threads with no hook-injected context recorded (thread row hook_context: the same per thread); both absent when the format records none",
  "advisor_tokens (thread rows, stats; Claude, when the advisor tool ran): the advisor model's calls and tokens; not in tokens, peak_context, context_jumps or cache_drops; the advisor call is a tool call",
  "event_refs (diagnostics): count, first_ref, last_ref per event kind (interrupt, rejected_call, mid_turn_message, failed_call, skill_load, spawn), never cut; all refs of a kind: lookup --role <kind> (spawn: --role spawn_call)",
  "failure_signatures: one per failed call, signature = `<tool>: <first non-empty error line>` masked (digits #, paths <path>, ids <id>), hash = first 8 hex of its sha1; distinct = list length + omitted_items.failure_signatures; turn_failure_signatures: turn-end errors, not call failures; repeat_max: no call repeats, first call at count 1; instructions loads_total = native loads, shell reads in shell_reads",
  "files: files read or file-read events = stats.file_scopes.native (agent tools; Codex parsed_cmd, FileChange); format, patch, shell apart; shell = file operands of read verbs, `>`, tee, `sed -i` (per verb: shell.by_source, appends there only); all_methods mixes all; lists aggregates.file_scopes <scope>:read|written|deleted; facets fetch_host, shell_host",
  "candidates (aggregates; stats.candidates; facet method regex-heuristic): regex guesses over strings of tool calls and results (paths, URLs, queries); never in exact counts",
  "output chars by class (diagnostics output_by_class, output_by_tool = tool then class; thread output_chars): a call is classed by its explicit path field, a skill load by its skill, else by the path tokens of its command; `mixed` = paths of several classes; `opaque` (images, encrypted results) is counted apart and in no class; codex items: output_item_layer. Class tables: help topic path-classes",
];

/** What the tables of stats hold: help topic `stats-tables`, so the default help stays short. */
export const STATS_TABLE_NOTES = [
  "stats tables: attention (what often means waste or a broken run; heuristics), threads (one row per subagent: id, role, title, model, context first/last/peak), roles, models, prompts (with the answer before each), tools, mcp, shell (calls = by first working command; in_calls = calls that run it anywhere in the line, with their whole time: the time of tests and builds), skills, hooks, context_sources (every kind of text that entered the context; input_est = its tokens times the calls that replayed them; all sources add up to the input), instructions (the same per skill, rule file and hook text: what an instruction cost), context_growth (timeline; wait_only_input = input of model calls that only waited), context_jumps, cache_rewrites (calls that wrote most of the context again; a pause longer than the cache lifetime is the usual cause), waits, largest_texts, largest_inputs, repeats, shared_texts, files, errors, records (in_format_table no = a type this version does not know), names_offered (tools, skills, servers listed to the model), fields (every field name with its values; no list of known fields exists). Only when named in sections: timeline (one line per prompt, text, call and error; with --area for one thread), responses (token classes and model of every response), token_classes (the same summed per thread and model, split at --context-steps: multiply by your prices; the tool knows no prices), agent_prompts (prompts sent to subagents, in full), thread_state (per thread: started in the background or not, when the call says so, tokens of its first call, model, tool and waiting time, last sign of life). With --also, or --sections sessions: one row per session, and any table with the session in front; late_subagents = subagents that wrote after the main thread ended: a broken run, or one still running",
  "duplicates (stats): repeats = passages one thread got more than once, compared by line (a fixed wrapper: many times, few chars); shared_texts = one text given to several threads; not found: reworded or cut copies, lines under 20 characters, images",
];

export const transcriptNotes: string[] = [
  "CLI flags are kebab-case (--budget-bytes); snake_case (--budget_bytes) is accepted too",
  "rules of probes: help topic probes",
  "path is the session's main file; a subagent file is refused with the main file named; agent must match the file format",
  "values from session files are returned as recorded; values over the large-field limits are replaced by a descriptor or truncated",
  "extract cuts in a fixed order, listing each cut with the call that shows it; still over budget, it pages and sets overflowed",
  "lookup skips record types that only repeat an entry (Claude queue-operation, api-request-blob); tool and role also narrow a plain lookup; a tool result belongs to the call it answers",
  "a regex runs as written: avoid nested repetition such as (a+)+; quote a multi-word query",
  "only transcript files are read by default (include_* switches add sources)",
];

export const transcriptHelpContent = {
  name: "transcript",
  brief: TRANSCRIPT_BRIEF,
  description: TRANSCRIPT_DESCRIPTION,
  agents: [...VALID_AGENTS_TEXT.split(", ")],
  directives: SIZE_DIRECTIVES,
  first_call: FIRST_CALL_RECIPE,
  subcommands: [
    {
      name: "stats",
      description: "FIRST CALL: census of the session, one table per category, unknown tools, hooks and record types included",
      required: REQUIRED.stats,
      usage: "transcript stats <agent> <path> [--area <thread>] [--sections <names>] [options]",
      examples: {
        cli: "transcript stats claude /path/to/session.jsonl",
        mcp: { subcommand: "stats", agent: "claude", path: "/path/to/session.jsonl" },
      },
    },
    {
      name: "extract",
      description: "Summary of the session after stats: turns, threads, diagnostics, facets (its section `stats` = the `totals` of the subcommand stats)",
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
      usage: "transcript lookup <agent> <path> [query] [--what <kinds>] [--probes <path|json>] [--area <items>] [--regex] [--tool <name>] [--role <role>] [options]",
      examples: {
        cli: 'transcript lookup claude /path/to/session.jsonl "git push" --max-matches 10',
        mcp: { subcommand: "lookup", agent: "claude", path: "/path/to/session.jsonl", query: "git push" },
        regex_cli: 'transcript lookup claude /path/to/session.jsonl "git (push|pull)" --regex --tool Bash',
      },
    },
  ],
  inputs,
  errors: {
    usage: ["unsupported_agent", "invalid_parameter", "invalid_area", "invalid_level", "missing_query"],
    other: ["path_not_found", "invalid_path", "agent_mismatch", "unsupported_store", "not_main_file", "invalid_regex", "invalid_probe"],
  },
  topics: [
    { name: "schemas", how: "help transcript --topic <name> (CLI: `help transcript --topic schemas` or `transcript --help --topic schemas`) | MCP help {subcommand: transcript, topic: <name>}", description: "the shapes of the extract input and output" },
    { name: "schemas-stats", description: "the shapes of the stats input and output" },
    { name: "schemas-dig-lookup", description: "the shapes of the dig and lookup inputs and outputs" },
    { name: "stats-tables", description: "what each table of stats holds" },
    { name: "extract-fields", description: "meaning of extract fields" },
    { name: "what", description: "lookup --what, token classes for prices, examples" },
    { name: "path-classes", description: "the default path class table and a custom path_classes example" },
    { name: "probes", description: "probe rules, verdicts and examples" },
  ],
  field_notes: FIELD_NOTES,
  notes: transcriptNotes,
};

/** Help topic what (FR-HELP-0002 topics). */
export const WHAT_TOPIC = {
  description: "lookup --what: one list of any kind of thing in a session, filtered by kind, name, content, thread and time",
  kinds: { ...EVENT_KINDS, all: "prompt, text, tool, error, injected, skill, message, compaction, intervention: the story, each thing once" },
  notes: [
    "names: exact, case ignored, `*` = any text (quote it: shells expand it); a tool call also answers to its MCP server, first shell command (tool:npm), subagent title or role; a file to its path or file name",
    "query filters by content (whole input of a call, whole text), --regex as in lookup; --area thread or range; rows are in time order; sums and by_thread cover every match, shown or not; next_offset continues",
    "s = seconds from call to result; at_s = seconds from the session start; read a row in full: dig <ref> --level full",
    "the tool knows no prices; for an exact figure multiply the rows of transcript stats <agent> <path> --sections token_classes --context-steps <sizes where a price changes> (one row per thread, model and step; of_which_1h is inside cache_write and priced apart); up to a point in time: --what response --until <ref>, by_thread per model",
  ],
  examples: {
    last_steps: "transcript lookup claude /path/to/session.jsonl --what text,spawn,error --last 5 --width 300 --format text",
    who_ran: "transcript lookup claude /path/to/session.jsonl pkill --what tool",
    briefs: "transcript lookup claude /path/to/session.jsonl --what spawn --width 9000 --format text",
    touched: "transcript lookup claude /path/to/session.jsonl --what 'file:*.ts'",
    tokens_until: "transcript lookup claude /path/to/session.jsonl --what response --until main:57",
    before_an_action: "transcript lookup claude /path/to/session.jsonl --what skill,injected --until main:57",
    runs: "transcript stats claude /path/to/a.jsonl --also /path/to/b.jsonl,codex:/path/to/c.jsonl --format text",
  },
};

/** Help topic extract-fields (FR-HELP-0002 topics). */
export const EXTRACT_FIELDS_TOPIC = { description: "Meaning of extract fields: failure signatures, file scopes, candidates, output classes", field_notes: EXTRACT_FIELD_NOTES };

/** Help topic stats-tables (FR-HELP-0002 topics). */
export const STATS_TABLES_TOPIC = { description: "What each table of stats holds, which ones are given on request only, how duplicates are found", notes: STATS_TABLE_NOTES };

/** Help topic path-classes (FR-HELP-0002 topics). */
export const PATH_CLASSES_TOPIC = {
  description: "Path classes of tool output characters: the default table applies when path_classes is not given; first match wins",
  default_path_classes: { table: DEFAULT_PATH_CLASS_TABLE, items: DEFAULT_PATH_CLASSES },
  path_classes_example: {
    cli: `transcript extract claude /path/to/session.jsonl --path-classes '${JSON.stringify(PATH_CLASSES_EXAMPLE)}'`,
    mcp: { subcommand: "extract", agent: "claude", path: "/path/to/session.jsonl", path_classes: PATH_CLASSES_EXAMPLE },
  },
};

/** Help topic probes (FR-HELP-0002 topics). */
export const PROBES_TOPIC = {
  description: "Probes: caller rules checked by lookup in one pass",
  notes: [
    "probes (a JSON file path, or an inline JSON list starting with `[`) give one row per probe: verdict pass, fail or not_recorded, count, first_ref, last_ref, threads and, for before/after, the refs compared; rows are never cut; probe_summary totals the verdicts",
    "not_exercised true on a passed row: the probe's own area holds no entry, so a max 0 proves nothing; probe_summary.not_exercised counts these",
    "a probe passes when its count is between min (default 1, but 0 when max is 0) and max (default none) and its before/after order holds; order_scope session compares recorded time (ties by processing order; not_recorded when entries of different threads have no time); order_scope thread compares inside each thread holding both probes",
    "a probe whose tool or role filter needs something this agent does not record is not_recorded with a reason, never fail; the probe file is caller data and the tool ships no probes",
    "matching (probes and lookup): a regex is JavaScript, case-sensitive; a leading (?i) ignores case. With tool or a call role or call event role (failed_call, rejected_call, skill_load, spawn_call), the pattern matches the call input and the result output, not record metadata such as Claude attributionSkill; with role file_write it matches the paths the entry writes by any method (Write, Edit, apply_patch, shell redirect, heredoc, tee, sed -i), interpreter writes excepted",
    "count per entry: one Skill call is one skill_load entry; lookup --max-matches 0 returns the total only",
  ],
  examples: {
    cli: "transcript lookup claude /path/to/session.jsonl --probes /path/to/probes.json",
    mcp: { subcommand: "lookup", agent: "claude", path: "/path/to/session.jsonl", probes: PROBE_EXAMPLE },
  },
};
