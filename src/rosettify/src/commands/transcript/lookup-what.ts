/**
 * `lookup --what` (FR-TRNS-0139): one list of any kind of thing in the session, filtered by kind, name, text, thread and
 * time, with sums over everything that matches. Same engine and census as stats, so the counts are the same.
 */
import type { RunEnvelope } from "../../registry/types.js";
import { ok } from "../../shared/envelope.js";
import { Census } from "./engine/census/census.js";
import { type EventKind, EventList, type Kept, parseWhat } from "./engine/census/events.js";
import { asText } from "./engine/census/text.js";
import { type Cell, table } from "./engine/census/tables.js";
import { OUTPUT_CEILING, measure } from "./engine/page.js";
import { TranscriptError } from "./errors.js";
import { openOverview } from "./extract.js";
import type { LookupListResult, StatsText } from "./output-types.js";
import type { Params } from "./types.js";

const SUMS = ["s", "in_chars", "out_chars", "input", "cache_read", "cache_write", "cache_write_1h", "output"] as const;
/** Threads listed under `by_thread`. */
const THREADS = 40;
const sec = (ms: number): number => Math.round(ms / 100) / 10;

/** A point in time: seconds from the session start, a UTC clock time, an ISO time, or the ref of an entry. */
function pointOf(v: string, field: string, start: number | undefined, refs: ReadonlyMap<string, number>): number | TranscriptError {
  const bad = (why: string): TranscriptError => new TranscriptError("invalid_parameter", `${field}: ${why}`);
  if (start === undefined) return bad("the session records no times");
  if (/^\d+(\.\d+)?$/.test(v)) return start + Number(v) * 1000;
  const c = /^(\d\d?):(\d\d)(?::(\d\d))?$/.exec(v);
  if (c && Number(c[1]) < 24 && Number(c[2]) < 60) {
    const day = new Date(start);
    const t = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), Number(c[1]), Number(c[2]), Number(c[3] ?? 0));
    // a clock time before the start belongs to the next day
    return t < Math.floor(start / 60000) * 60000 ? t + 86_400_000 : t;
  }
  if (/^\d{4}-/.test(v) && !Number.isNaN(Date.parse(v))) return Date.parse(v);
  return refs.get(v) ?? bad(`${v} is no time and no ref of a timed entry; give seconds from the start, HH:MM:SS (UTC), an ISO time or a ref`);
}

const numbers = (e: Kept): Partial<Record<(typeof SUMS)[number], number>> => ({ s: e.s, in_chars: e.in_chars, out_chars: e.out_chars, ...e.tokens }) as never;

function sums(list: readonly Kept[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of list) {
    const n = numbers(e);
    for (const k of SUMS) if (n[k] !== undefined) out[k] = (out[k] ?? 0) + n[k];
  }
  if (out["s"] !== undefined) out["s"] = Math.round(out["s"] * 10) / 10;
  return out;
}

export async function cmdLookupWhat(p: Params): Promise<RunEnvelope<LookupListResult | StatsText>> {
  const want = parseWhat(p.what ?? []);
  if ("unknown" in want) return new TranscriptError("invalid_parameter", `what: ${want.unknown}`).toEnvelope();
  const events = new EventList(want, p.width, p.query, p.regex);
  let census!: Census;
  const o = await openOverview({ ...p, top_n: 1 }, (d) => (census = new Census(d, { events }, [p.since, p.until].filter((x): x is string => x !== undefined))));
  if (!("builder" in o)) return o;
  const { state, warnings, builder } = o;
  const start = state.start !== undefined ? Date.parse(state.start) : undefined;
  const refs = new Map([...census.refTimes].map(([k, ms]) => { const [id, pos] = k.split("\0"); return [`${builder.alias(id!)}:${pos}`, ms]; }));
  let list: Kept[] = events.rows;
  for (const [field, keep] of [["since", (ms: number, t: number) => ms >= t], ["until", (ms: number, t: number) => ms <= t]] as const) {
    const v = p[field];
    if (v === undefined) continue;
    const t = pointOf(v, field, start, refs);
    if (t instanceof TranscriptError) return t.toEnvelope();
    list = list.filter((e) => e.ms !== undefined && keep(e.ms, t));
  }
  if (list.every((e) => e.ms !== undefined)) list = [...list].sort((a, b) => a.ms! - b.ms!);
  if (p.last !== undefined) list = list.slice(-p.last);
  const offset = p.offset ?? 0;
  if (offset > 0 && offset >= list.length) return new TranscriptError("invalid_parameter", `offset ${offset} is past the ${list.length} matches`).toEnvelope();

  const by: Partial<Record<EventKind, number>> = {};
  const threads = new Map<string, Kept[]>();
  for (const e of list) {
    by[e.what] = (by[e.what] ?? 0) + 1;
    // token classes are priced per model, so responses are summed per model too
    const key = `${e.thread}\0${e.what === "response" ? e.names[0] : ""}`;
    (threads.get(key) ?? threads.set(key, []).get(key)!).push(e);
  }
  const full = table(["ref", "at_s", "what", "name", "s", "in_chars", "out_chars", "failed", "context", "input", "cache_read", "cache_write", "of_which_1h", "output", "text"], list.slice(offset, offset + p.max_matches).map((e): Cell[] => {
    const k = e.tokens;
    return [
      `${builder.alias(e.thread)}:${e.pos}`, e.ms !== undefined && start !== undefined ? sec(e.ms - start) : null, e.what, e.names[0]?.slice(0, 120) ?? null,
      e.s !== undefined ? Math.round(e.s * 10) / 10 : null, e.in_chars ?? null, e.out_chars ?? null, e.failed ? "failed" : null,
      k?.context ?? null, k?.input ?? null, k?.cache_read ?? null, k?.cache_write ?? null, k?.cache_write_1h ?? null, k?.output ?? null, e.text,
    ];
  }));
  const result = (n: number): LookupListResult => {
    const end = offset + n;
    return {
      total: list.length, by, sums: sums(list),
      ...(threads.size > 1 ? { by_thread: [...threads].map(([key, l]) => ({ thread: builder.alias(key.split("\0")[0]!), ...(key.endsWith("\0") ? {} : { model: key.split("\0")[1]! }), count: l.length, ...sums(l) })).sort((a, b) => b.count - a.count).slice(0, THREADS) } : {}),
      cols: full.cols, rows: full.rows.slice(0, n),
      ...(end < list.length && n > 0 ? { next_offset: end } : {}),
      // what the format lacks was told by stats; here only what concerns this call
      warnings: warnings.list().filter((w) => w.code !== "unknown_type" && w.code !== "not_recorded"),
    };
  };
  let room = OUTPUT_CEILING - 200 - measure(result(0));
  let n = 0;
  for (const r of full.rows) {
    room -= measure(r) + 1;
    if (room < 0 && n > 0) break;
    n += 1;
  }
  const out = result(n);
  return ok(p.format === "text" ? { format: "text", text: asText({ matches: { total: list.length, cols: out.cols, rows: out.rows, ...(out.next_offset !== undefined ? { more: `--offset ${out.next_offset}` } : {}) }, sums: { ...by, ...out.sums }, ...(out.by_thread ? { by_thread: out.by_thread } : {}), warnings: out.warnings }) } : out);
}
