/**
 * Single source of the transcript inputs. Layers 2 (inputSchema), 4 (CLI) and 6 (help) are
 * generated from these rows. No prose here: descriptions live in help-content.ts.
 * FR-TRNS-0003 and the per-field units cited in the rows.
 */
import type { CommandInput } from "../../registry/types.js";
import { STATS_SECTIONS } from "./engine/census/tables.js";
import { DEFAULT_PATH_CLASSES } from "./tables/path-classes.js";
import { AGENTS, type Params, type PathClass, type TranscriptSubcommand } from "./types.js";

export const TRANSCRIPT_SUBCOMMANDS = ["stats", "extract", "dig", "lookup"] as const satisfies readonly TranscriptSubcommand[];
const ALL = TRANSCRIPT_SUBCOMMANDS;

export type ParamType = "string" | "integer" | "boolean" | "string-list" | "json-list" | "probe-list" | "path-list";

export interface ParamRow {
  field: keyof CommandInput;
  type: ParamType;
  subcommands: readonly TranscriptSubcommand[];
  /** Plain default, or one per subcommand. Absent = no default. */
  default?: string | number | boolean | readonly string[] | Readonly<Partial<Record<TranscriptSubcommand, number>>>;
  /** Integer that may be 0 (checked as non-negative, not positive). */
  min0?: boolean;
  /** CLI: positional slot (1-based) or option flag. `area` is also a trailing positional of dig. */
  cli?: { positional: number } | { flag: string; positionalFor?: TranscriptSubcommand };
}

export const TRANSCRIPT_PARAMS = [
  { field: "subcommand", type: "string", subcommands: ALL }, // FR-TRNS-0001
  { field: "agent", type: "string", subcommands: ALL, cli: { positional: 1 } }, // FR-TRNS-0002
  { field: "path", type: "string", subcommands: ALL, cli: { positional: 2 } }, // FR-TRNS-0012
  { field: "area", type: "string-list", subcommands: ALL, cli: { flag: "--area <items>", positionalFor: "dig" } }, // 0092
  { field: "query", type: "string", subcommands: ["lookup"], cli: { positional: 3 } }, // 0095
  { field: "level", type: "string", subcommands: ["dig"], default: "truncated", cli: { flag: "--level <level>" } }, // 0090
  { field: "codex_root", type: "string", subcommands: ALL, cli: { flag: "--codex-root <dir>" } }, // 0015
  { field: "large_words", type: "integer", subcommands: ALL, default: 100, cli: { flag: "--large-words <n>" } }, // 0032
  { field: "large_chars", type: "integer", subcommands: ALL, default: 1000, cli: { flag: "--large-chars <n>" } }, // 0032
  { field: "truncate_words", type: "integer", subcommands: ["dig", "lookup"], default: 100, cli: { flag: "--truncate-words <n>" } }, // 0034
  { field: "exclude_add", type: "string-list", subcommands: ALL, default: [], cli: { flag: "--exclude-add <paths>" } }, // 0031
  { field: "exclude_remove", type: "string-list", subcommands: ALL, default: [], cli: { flag: "--exclude-remove <paths>" } }, // 0031
  { field: "budget_bytes", type: "integer", subcommands: ["stats", "extract", "dig"], default: { stats: 20000, extract: 25000, dig: 28000 }, cli: { flag: "--budget-bytes <n>" } }, // 0065, 0091
  { field: "collapse_min", type: "integer", subcommands: ["extract"], default: 2, cli: { flag: "--collapse-min <n>" } }, // 0062
  { field: "top_n", type: "integer", subcommands: ["stats", "extract"], default: { extract: 20 }, cli: { flag: "--top-n <n>" } }, // 0063, 0071
  { field: "gap_seconds", type: "integer", subcommands: ["extract"], default: 60, cli: { flag: "--gap-seconds <n>" } }, // 0069
  { field: "sections", type: "string-list", subcommands: ["stats", "extract"], cli: { flag: "--sections <names>" } }, // 0056
  { field: "format", type: "string", subcommands: ["stats", "lookup"], default: "json", cli: { flag: "--format <json|text>" } }, // 0138
  { field: "path_classes", type: "json-list", subcommands: ["extract"], default: [], cli: { flag: "--path-classes <json>" } }, // 0075, 0087
  { field: "include_sqlite", type: "boolean", subcommands: ALL, default: false, cli: { flag: "--include-sqlite" } }, // 0021
  { field: "sqlite_path", type: "string", subcommands: ALL, cli: { flag: "--sqlite-path <file>" } }, // 0021
  { field: "include_subagent_meta", type: "boolean", subcommands: ALL, default: false, cli: { flag: "--include-subagent-meta" } }, // 0022
  { field: "include_tool_results", type: "boolean", subcommands: ALL, default: false, cli: { flag: "--include-tool-results" } }, // 0022
  { field: "include_workspace_meta", type: "boolean", subcommands: ALL, default: false, cli: { flag: "--include-workspace-meta" } }, // 0022
  { field: "regex", type: "boolean", subcommands: ["lookup"], default: false, cli: { flag: "--regex" } }, // 0096
  { field: "kind", type: "string", subcommands: ["lookup"], cli: { flag: "--kind <type>" } }, // 0096
  { field: "tool", type: "string", subcommands: ["lookup"], cli: { flag: "--tool <name>" } }, // 0096
  { field: "role", type: "string", subcommands: ["lookup"], cli: { flag: "--role <role>" } }, // 0096
  { field: "probes", type: "probe-list", subcommands: ["lookup"], cli: { flag: "--probes <path|json>" } }, // 0097
  { field: "max_matches", type: "integer", subcommands: ["lookup"], default: 50, min0: true, cli: { flag: "--max-matches <n>" } }, // 0096, 0125 (0 = count only)
  { field: "offset", type: "integer", subcommands: ["stats", "extract", "lookup"], min0: true, cli: { flag: "--offset <n>" } }, // 0100
  { field: "probes_offset", type: "integer", subcommands: ["lookup"], min0: true, cli: { flag: "--probes-offset <n>" } }, // 0100
  { field: "what", type: "string-list", subcommands: ["lookup"], cli: { flag: "--what <kinds>" } }, // 0139
  { field: "width", type: "integer", subcommands: ["lookup"], default: 160, cli: { flag: "--width <n>" } }, // 0139
  { field: "last", type: "integer", subcommands: ["lookup"], cli: { flag: "--last <n>" } }, // 0139
  { field: "since", type: "string", subcommands: ["lookup"], cli: { flag: "--since <time|ref>" } }, // 0139
  { field: "until", type: "string", subcommands: ["lookup"], cli: { flag: "--until <time|ref>" } }, // 0139
  { field: "also", type: "path-list", subcommands: ["stats"], cli: { flag: "--also <paths>" } }, // 0140
  { field: "context_steps", type: "string-list", subcommands: ["stats"], cli: { flag: "--context-steps <tokens>" } }, // 0141
  { field: "part", type: "integer", subcommands: ["dig"], default: 1, cli: { flag: "--part <n>" } }, // 0091
] as const satisfies readonly ParamRow[];

/** Top-level extract sections (FR-TRNS-0056). */
export const SECTION_NAMES = ["session", "stats", "facets", "threads", "turns", "aggregates", "diagnostics", "gaps", "cut", "warnings"] as const;

/** Section names a subcommand takes. */
export const sectionNamesOf = (sub: TranscriptSubcommand): readonly string[] => (sub === "stats" ? ["sessions", ...STATS_SECTIONS, "warnings"] : SECTION_NAMES);

export type TranscriptField = (typeof TRANSCRIPT_PARAMS)[number]["field"];

/** Fields whose value, when given, must be a positive integer (checked in the delegate). */
export const POSITIVE_INTEGER_FIELDS: readonly string[] = (TRANSCRIPT_PARAMS as readonly ParamRow[])
  .filter((r) => r.type === "integer" && r.min0 !== true)
  .map((r) => r.field);

/** Integer fields that may be 0 (checked as non-negative integers in the delegate). */
export const NON_NEGATIVE_INTEGER_FIELDS: readonly string[] = (TRANSCRIPT_PARAMS as readonly ParamRow[])
  .filter((r) => r.type === "integer" && r.min0 === true)
  .map((r) => r.field);

const ROWS: readonly ParamRow[] = TRANSCRIPT_PARAMS;

/** Default of a row for a subcommand, or undefined. */
export function defaultFor(row: ParamRow, sub: TranscriptSubcommand): unknown {
  const d = row.default;
  if (d === undefined) return undefined;
  if (typeof d === "object" && !Array.isArray(d)) return (d as Partial<Record<TranscriptSubcommand, number>>)[sub];
  return d;
}

/** Splits list values on commas and whitespace, flattening arrays. */
export function toList(v: unknown): string[] {
  const parts = Array.isArray(v) ? v : v === undefined || v === null ? [] : [v];
  return parts
    .flatMap((p) => String(p).split(/[,\s]+/))
    .filter((s) => s.length > 0);
}

/** Paths split at commas only: a path can hold spaces. Undefined when none is given. */
export function toPaths(v: unknown): string[] | undefined {
  const list = (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]).flatMap((x) => String(x).split(",")).map((s) => s.trim()).filter((s) => s !== "");
  return list.length > 0 ? list : undefined;
}

export interface TranscriptInput extends CommandInput {}

/** Result of reading `path_classes`: the list, or what is wrong with it (FR-TRNS-0003, 0075). */
export type PathClassesResult = { ok: true; list: PathClass[] } | { ok: false; detail: string };

/** Reads `path_classes` given as a JSON string or as a list of `{pattern, class, instruction?}` items. */
export function parsePathClasses(v: unknown): PathClassesResult {
  if (v === undefined || v === null || v === "") return { ok: true, list: [] };
  let value: unknown = v;
  if (typeof v === "string") {
    try {
      value = JSON.parse(v);
    } catch {
      return { ok: false, detail: "path_classes must be a JSON list of {pattern, class, instruction} items" };
    }
  }
  if (!Array.isArray(value)) return { ok: false, detail: "path_classes must be a list of {pattern, class, instruction} items" };
  const list: PathClass[] = [];
  for (let i = 0; i < value.length; i++) {
    const it: unknown = value[i];
    const at = `path_classes item ${i + 1}`;
    if (typeof it !== "object" || it === null || Array.isArray(it)) return { ok: false, detail: `${at} must be an object` };
    const o = it as Record<string, unknown>;
    if (typeof o["pattern"] !== "string" || o["pattern"].length === 0) return { ok: false, detail: `${at}: pattern must be a non-empty string` };
    if (typeof o["class"] !== "string" || o["class"].length === 0) return { ok: false, detail: `${at}: class must be a non-empty string` };
    if (o["instruction"] !== undefined && typeof o["instruction"] !== "boolean") return { ok: false, detail: `${at}: instruction must be a boolean` };
    list.push({ pattern: o["pattern"], class: o["class"], ...(o["instruction"] === true ? { instruction: true } : {}) });
  }
  return { ok: true, list };
}

/** Applies defaults and list normalization. Does not validate. */
export function resolveParams(input: TranscriptInput, sub: TranscriptSubcommand): Params {
  const out: Record<string, unknown> = {};
  for (const row of ROWS) {
    if (row.field === "subcommand") continue;
    const raw = (input as Record<string, unknown>)[row.field];
    let value: unknown = raw;
    if (row.type === "probe-list") {
      continue; // loaded and validated by the delegate checks, set on the result below
    } else if (row.type === "path-list") {
      value = toPaths(raw);
    } else if (row.type === "json-list") {
      const r = parsePathClasses(raw);
      value = r.ok ? r.list : [];
      // no caller list on extract: the default table of generic instruction locations applies (FR-TRNS-0075)
      if ((sub === "extract" || sub === "stats") && (value as PathClass[]).length === 0) {
        out["path_classes_table"] = "default";
        value = DEFAULT_PATH_CLASSES.map((c) => ({ ...c }));
      } else out["path_classes_table"] = "caller";
    } else if (row.type === "string-list") {
      const list = toList(raw);
      value = list.length > 0 ? list : row.field === "area" || row.field === "sections" || row.field === "what" || row.field === "context_steps" ? undefined : [...(defaultFor(row, sub) as string[] | undefined ?? [])];
    } else if (value === undefined || value === null) {
      value = defaultFor(row, sub);
    }
    if (value !== undefined) out[row.field] = value;
  }
  // a list of things is as long as fits; only a text search has a default number of matches
  if (out["what"] !== undefined && input.max_matches === undefined) out["max_matches"] = 5_000;
  out["subcommand"] = sub;
  return out as unknown as Params;
}

export function isAgent(v: unknown): boolean {
  return typeof v === "string" && (AGENTS as readonly string[]).includes(v);
}

// --- CLI generation ---------------------------------------------------------

export interface CliOption {
  field: string;
  flag: string;
  attr: string;
  kind: ParamType;
}

const camel = (flag: string): string =>
  flag
    .replace(/^--/, "")
    .split(/[\s<]/)[0]!
    .replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase());

/** Options registered on a subcommand: its own flags only; dig takes area positionally. */
export function cliOptionsFor(sub: TranscriptSubcommand): CliOption[] {
  const out: CliOption[] = [];
  for (const row of ROWS) {
    const cli = row.cli;
    if (!cli || !("flag" in cli) || !row.subcommands.includes(sub)) continue;
    if (cli.positionalFor === sub) continue;
    out.push({ field: row.field, flag: cli.flag, attr: camel(cli.flag), kind: row.type });
  }
  return out;
}

/** Builds the delegate input from parsed CLI tokens. Only given values are set. */
export function buildTranscriptInput(
  sub: TranscriptSubcommand,
  positionals: { agent?: string; path?: string; third?: string | string[] },
  opts: Record<string, unknown>,
): TranscriptInput {
  const input: Record<string, unknown> = { subcommand: sub };
  if (positionals.agent !== undefined) input["agent"] = positionals.agent;
  if (positionals.path !== undefined) input["path"] = positionals.path;
  if (positionals.third !== undefined) {
    if (sub === "dig") {
      const area = toList(positionals.third);
      if (area.length > 0) input["area"] = area;
    }
    else if (sub === "lookup") input["query"] = positionals.third;
  }
  for (const o of cliOptionsFor(sub)) {
    const v = opts[o.attr] ?? opts[o.field];
    if (v === undefined || (o.kind === "boolean" && v !== true)) continue;
    input[o.field] = v;
  }
  return input as TranscriptInput;
}
