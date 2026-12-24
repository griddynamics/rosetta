/**
 * stats delegate (FR-TRNS-0130 to 0134): the first call on an unknown session. The same engine run as extract with the
 * census beside it; the counts extract gives in its section `stats` (here `totals`) come from the same code, so the two never differ.
 */
import type { RunEnvelope } from "../../registry/types.js";
import { ok } from "../../shared/envelope.js";
import { Census } from "./engine/census/census.js";
import { fitTables } from "./engine/census/fit.js";
import { asText } from "./engine/census/text.js";
import { REQUEST_TABLES, STATS_TABLES, type FullTable, type StatsTable, type TablesInput, buildTables, timeOf, totalsOf } from "./engine/census/tables.js";
import { OUTPUT_CEILING, measure } from "./engine/page.js";
import { isRecorded } from "./engine/recorded.js";
import { TranscriptError } from "./errors.js";
import { type Overview, openOverview } from "./extract.js";
import type { StatsResult, StatsText } from "./output-types.js";
import type { Params, Warning } from "./types.js";

/** Rows per table in the whole census; one table asked for alone shows all that fit. */
const DEFAULT_ROWS = 15;
/** List length inside the shared engine run: the tables page over these lists. */
const ENGINE_TOP = 500;

const HOW_TO_READ =
  "Tables are cols + rows; `total` counts all rows, `more` = options that show the next ones. ref `<thread>:<pos>` feeds dig. chars = characters, _s = seconds, other sizes are tokens. " +
  "input_total = context sent, summed over model calls (input + cache read + cache write). repeated_chars = text this thread already had. tokens_est = tokens a source added; input_est = those tokens summed over every later call that replayed them, so what the source cost; both are estimates split by characters. brief_chars = size of the prompt that started the thread, file_text_chars = size of what it wrote to files. A missing column or field is not recorded, not 0.";

const quote = (s: string): string => (/^[\w./~:@,-]+$/.test(s) ? s : `'${s.replace(/'/g, "'\\''")}'`);

export interface Analyzed { o: Overview; census: Census; input: TablesInput; full: Record<StatsTable, FullTable> }

/** One session with its census and every table, before anything is chosen or cut. */
export async function analyze(p: Params): Promise<Analyzed | RunEnvelope<never>> {
  let census!: Census;
  const on = { steps: (p.context_steps ?? []).map(Number), ...Object.fromEntries(REQUEST_TABLES.map((n) => [n, p.sections?.includes(n) === true])) };
  const o = await openOverview({ ...p, top_n: ENGINE_TOP }, (d) => (census = new Census(d, on)));
  if (!("builder" in o)) return o;
  const { table, area } = o.builder.o;
  const input: TablesInput = {
    census, state: o.state, alias: o.builder.alias, failuresRecorded: isRecorded(table, "per_call_failures"), timesRecorded: isRecorded(table, "tool_durations"), outputRecorded: isRecorded(table, "tool_output_chars"),
    ...(area && area.length > 0 ? { named: new Set(area.map((x) => x.alias)) } : {}),
  };
  return { o, census, input, full: buildTables(input) };
}

export async function cmdStats(p: Params): Promise<RunEnvelope<StatsResult | StatsText>> {
  if (p.also || p.sections?.includes("sessions")) return (await import("./sessions.js")).cmdSessions(p);
  const a = await analyze(p);
  if (!("full" in a)) return a;
  const { o, census, input, full } = a;
  const { builder, warnings } = o;
  const table = builder.o.table;
  const want = (s: string): boolean => !p.sections || p.sections.length === 0 || p.sections.includes(s);
  const tables: Partial<Record<StatsTable, FullTable>> = {};
  for (const n of [...STATS_TABLES, ...REQUEST_TABLES.filter((x) => p.sections?.includes(x))]) if (want(n) && (full[n].rows.length > 0 || p.sections)) tables[n] = full[n];
  const names = Object.keys(tables);
  const offset = p.offset ?? 0;
  if (offset > 0 && (names.length === 0 || names.every((n) => offset >= full[n as StatsTable].rows.length))) {
    return new TranscriptError("invalid_parameter", `offset ${offset} is past the last row of ${names.join(", ") || "the selected sections (offset pages tables only)"}`).toEnvelope();
  }
  if (census.cappedThreads.length > 0) {
    warnings.add({ code: "anomaly", key: "repeats_capped", threads: census.cappedThreads.map(builder.alias), message: "repeated_chars, repeats and shared_texts are lower bounds: these threads hold more distinct lines than are compared" });
  }
  const s = builder.session();
  const scope = p.area && p.area.length > 0 ? ` --area ${quote(p.area.join(","))}` : "";
  const root = p.codex_root !== undefined ? ` --codex-root ${quote(p.codex_root)}` : "";
  const call = (sub: string, rest: string): string => `transcript ${sub} ${p.agent} ${quote(p.path)}${rest}${root}`;
  const empty = STATS_TABLES.filter((n) => want(n) && full[n].rows.length === 0);
  // a call for chosen sections continues a census already read: guidance and format gaps are not repeated
  const whole = !p.sections || p.sections.length === 0;
  const result: StatsResult = {
    ...(whole ? { how_to_read: HOW_TO_READ } : {}),
    ...(want("session") ? {
      session: {
        agent: s.agent, session_id: s.session_id, ...(s.store ? { store: s.store } : {}), ...(s.cwd !== undefined ? { cwd: s.cwd } : {}),
        ...(s.models ? { models: s.models } : {}), versions: s.versions, files: { count: o.files.length, bytes: o.files.reduce((n, f) => n + f.bytes, 0), lines: o.files.reduce((n, f) => n + f.lines, 0) },
      },
    } : {}),
    ...(want("totals") ? { totals: totalsOf(builder.stats(), input) } : {}),
    ...(want("time") && isRecorded(table, "timestamps") ? { time: timeOf(input) } : {}),
    ...(empty.length > 0 ? { empty } : {}),
    ...(whole ? { next: [
      `one thread: ${call("stats", " --area <thread>")}`,
      `rows a table does not show: ${call("stats", `${scope} <its more options>`)}`,
      `on request only: ${call("stats", `${scope} --sections <${REQUEST_TABLES.join(" | ")}>`)} (one line per prompt, text, call and error | tokens of every response | tokens per thread, model and context size, ready for prices | the briefs subagents got: read them early, they explain most of what a subagent does | start cost, time split and last sign of life per thread)`,
      `summary, turn by turn: ${call("extract", `${scope} --sections turns,diagnostics`)}`,
      `list any kind of thing: ${call("lookup", `${scope} --what tool:Bash,text --last 20 --format text`)} (kinds: help topic what)`,
      `find: ${call("lookup", `${scope} "<text>"`)}`,
      `read entries: ${call("dig", " <ref or thread:from-to>")}`,
    ] } : {}),
    // record types the format table does not list are rows of `records` (in_format_table = no), not warnings
    warnings: warnings.list().filter((w: Warning) => w.code !== "unknown_type" && (whole || w.code !== "not_recorded")),
  };
  if (p.budget_bytes > OUTPUT_CEILING) result.warnings.push({ code: "budget_clamped", message: `budget_bytes ${p.budget_bytes} lowered to the output ceiling ${OUTPUT_CEILING}` });
  const budget = Math.min(p.budget_bytes, OUTPUT_CEILING);
  const cap = p.top_n ?? (p.sections && p.sections.length > 0 ? undefined : DEFAULT_ROWS);
  const { next, warnings: list, ...head } = result;
  const out: StatsResult = { ...head, ...fitTables({ tables, room: budget - measure(result), offset, ...(cap !== undefined ? { cap, exact: p.top_n !== undefined } : {}) }), ...(next ? { next } : {}), warnings: list };
  return ok(p.format === "text" ? { format: "text", text: asText(out) } : out);
}
