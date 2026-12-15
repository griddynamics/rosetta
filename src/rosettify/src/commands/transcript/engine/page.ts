/**
 * Output ceiling of extract (FR-TRNS-0065, amended; FR-TRNS-0100). Runs after the nine cut steps when their result is still
 * over the budget: it pages whole units out of the result, never a part of one, and names a call for each page.
 * Order: whole sections when the call selected several (largest first), thread rows (by thread alias), per-thread maps
 * inside diagnostics (by thread alias), then the lone section left with a narrower call. A page call is strictly narrower than the current call, so following it converges; a page that is still too big
 * pages again when it is called.
 */
import type { CutCall, CutEntry, ExtractResult } from "../output-types.js";

/** Size of a value in bytes of compact JSON. */
export const measure = (r: unknown): number => Buffer.byteLength(JSON.stringify(r) ?? "");

/** No output of the command is longer than this, in bytes of compact JSON (bytes are never fewer than characters). */
export const OUTPUT_CEILING = 28_000;
/** Room kept for the cut entries the paging adds. */
const CUT_ROOM = 1_500;
/** A page is filled to this share of the budget, so its own call fits with its warnings and cut list. */
const PAGE_SHARE = 0.6;

const ALIAS = /^(main|s[0-9a-f]{8,64})$/;
const SECTION_KEYS = ["session", "stats", "facets", "threads", "turns", "turn_ranges", "gaps", "gap_counts", "aggregates", "diagnostics"] as const;
type SectionKey = (typeof SECTION_KEYS)[number];
/** The `sections` value that shows a result key. */
const SECTION_OF: Record<SectionKey, string> = {
  session: "session", stats: "stats", facets: "facets", threads: "threads", turns: "turns", turn_ranges: "turns",
  gaps: "gaps", gap_counts: "gaps", aggregates: "aggregates", diagnostics: "diagnostics",
};

/** Groups items into pages of at most `room` bytes each (an item bigger than `room` is a page of its own). */
function pagesOf<T>(items: readonly T[], size: (x: T) => number, room: number): T[][] {
  const pages: T[][] = [];
  let cur: T[] = [];
  let used = 0;
  for (const x of items) {
    const n = size(x) + 1;
    if (cur.length > 0 && used + n > room) {
      pages.push(cur);
      cur = [];
      used = 0;
    }
    cur.push(x);
    used += n;
  }
  if (cur.length > 0) pages.push(cur);
  return pages;
}

/** Keeps the longest prefix that fits `room`; returns the kept and the rest. */
function prefix<T>(items: readonly T[], size: (x: T) => number, room: number): [T[], T[]] {
  let used = 0;
  let i = 0;
  for (; i < items.length; i++) {
    const n = size(items[i]!) + 1;
    if (used + n > room) break;
    used += n;
  }
  return [items.slice(0, i), items.slice(i)];
}

export interface PageInput {
  result: ExtractResult;
  budget: number;
  /** `sections` of the call (absent = all). */
  sections: readonly string[] | undefined;
  /** `top_n` of the call; a page call for a lone section lowers it. */
  topN: number;
  /** `area` of the call, kept on the narrower call of a lone section. */
  area?: string;
  /** `offset` of the call, kept on the narrower call of a lone section. */
  offset?: number;
  /** Aliases of the threads the call covers (its area's threads, or every thread), for thread pages of a lone section. */
  aliases?: readonly string[];
}

/** Pages the result down to `budget`; returns it unchanged when it already fits. */
export function pageToBudget(i: PageInput): ExtractResult {
  const r: ExtractResult = { ...i.result, cut: [...(i.result.cut ?? [])] };
  const cut = r.cut!;
  const fits = (): boolean => measure(r) <= i.budget;
  const pageRoom = Math.max(2_000, Math.floor(i.budget * PAGE_SHARE));
  if (fits()) return i.result;

  // 1. several sections: whole sections leave first, largest first; each is then reached by a call of its own
  const several = SECTION_KEYS.filter((k) => r[k] !== undefined);
  if (new Set(several.map((k) => SECTION_OF[k])).size > 1) {
    for (const k of [...several].sort((a, b) => measure(r[b]) - measure(r[a]))) {
      if (fits() || SECTION_KEYS.filter((x) => r[x] !== undefined).length === 1) break;
      const bytes = measure(r[k]);
      delete r[k];
      cut.push({ removed: `section ${k} (${bytes} bytes)`, call: { subcommand: "extract", sections: SECTION_OF[k] } });
    }
  }
  // 2. thread rows: keep a prefix, page the rest by alias
  if (r.threads && r.threads.length > 1) {
    const rows = r.threads;
    const others = measure({ ...r, threads: [] });
    const [kept, rest] = prefix(rows, measure, i.budget - others - CUT_ROOM - 60 * Math.ceil(measure(rows) / pageRoom));
    if (rest.length > 0) {
      r.threads = kept;
      for (const page of pagesOf(rest, measure, pageRoom)) {
        cut.push({ removed: `thread rows ${page[0]!.alias}..${page[page.length - 1]!.alias} (${page.length})`, call: { subcommand: "extract", sections: "threads", area: page.map((t) => t.alias).join(",") } });
      }
    }
  }
  // 3. per-thread maps inside diagnostics (keyed by thread alias)
  if (!fits() && r.diagnostics) {
    const d = { ...(r.diagnostics as unknown as Record<string, unknown>) };
    r.diagnostics = d as unknown as ExtractResult["diagnostics"];
    const maps = Object.entries(d)
      .filter(([, v]) => v !== null && typeof v === "object" && !Array.isArray(v) && Object.keys(v as object).length > 1 && Object.keys(v as object).every((k) => ALIAS.test(k)))
      .sort((a, b) => measure(b[1]) - measure(a[1]));
    for (const [key, v] of maps) {
      if (fits()) break;
      const entries = Object.entries(v as Record<string, unknown>);
      const others = measure({ ...r, diagnostics: { ...d, [key]: {} } });
      const [kept, rest] = prefix(entries, measure, i.budget - others - CUT_ROOM);
      if (rest.length === 0) continue;
      d[key] = Object.fromEntries(kept);
      for (const page of pagesOf(rest, measure, pageRoom)) {
        cut.push({ removed: `diagnostics ${key} of threads ${page[0]![0]}..${page[page.length - 1]![0]} (${page.length})`, call: { subcommand: "extract", sections: "diagnostics", area: page.map(([a]) => a).join(",") } });
      }
    }
  }
  // 4. last resort, one section left: it leaves too and a narrower call is named
  for (const k of SECTION_KEYS.filter((x) => r[x] !== undefined)) {
    if (fits()) break;
    const bytes = measure(r[k]);
    delete r[k];
    for (const call of narrower(SECTION_OF[k], i)) cut.push({ removed: `section ${k} (${bytes} bytes)`, call });
  }
  return r;
}

const LISTED = new Set(["aggregates", "diagnostics"]);

/**
 * The calls that show a removed part between them, each narrower than the current call: a smaller top_n (`threadsFirst`
 * false; the lists of aggregates or diagnostics in page mode, from offset 0 when the call gave none, so their own cut entries
 * name the next page) or one call per half of the threads the call covers, so no thread is left out.
 */
export function narrower(section: string, i: Pick<PageInput, "topN" | "area" | "offset" | "aliases">, threadsFirst = false): CutCall[] {
  // pages are reached only after every cut step, so the lists already show top_n items: a first page (offset 0) of the same
  // top_n would show the same and name the call itself; page mode with a smaller top_n, or thread halves, is narrower
  const off = i.offset !== undefined ? { offset: i.offset } : LISTED.has(section) ? { offset: 0 } : {};
  const area = i.area ? { area: i.area } : {};
  const aliases = i.aliases ?? ["main"];
  const smaller = (): CutCall[] => [{ subcommand: "extract", sections: section, ...area, top_n: Math.max(1, Math.floor(i.topN / 4)), ...off }];
  const halves = (): CutCall[] => {
    const half = Math.ceil(aliases.length / 2);
    return [aliases.slice(0, half), aliases.slice(half)].map((a) => ({ subcommand: "extract", sections: section, area: a.join(","), top_n: i.topN, ...off }));
  };
  const canSmaller = i.topN > 1 && (LISTED.has(section) || section === "facets");
  if (aliases.length > 1 && (threadsFirst || !canSmaller)) return halves();
  if (canSmaller) return smaller();
  // one thread: its own part of the call (never the whole thread when the call names a range)
  return [{ subcommand: "extract", sections: section, area: i.area ?? aliases[0] ?? "main", top_n: i.topN, ...off }];
}

/** The current call in the shape of a cut call, to tell a page call from the call itself. */
export interface CurrentCall {
  sections: readonly string[] | undefined;
  area?: string;
  topN: number;
  /** Given = page mode. */
  offset?: number;
}

const norm = (sections: string | readonly string[] | undefined): string =>
  (sections === undefined ? [] : typeof sections === "string" ? sections.split(",") : [...sections]).filter((x) => x && x !== "cut" && x !== "warnings").sort().join(",") || "*";

/** True when `call` would show the same as the current call (a page call never names its own call, FR-TRNS-0100). */
export function sameCall(call: CutCall, cur: CurrentCall): boolean {
  return norm(call.sections) === norm(cur.sections) && (call.area ?? "") === (cur.area ?? "")
    && (call.top_n ?? cur.topN) === cur.topN && (call.offset ?? 0) === (cur.offset ?? 0);
}

/**
 * Makes every cut call reach its part: it keeps the current area, a call of the lists of a section keeps the current offset, and a call equal to
 * the current call is replaced by the narrower calls that show the same part between them (for one thread: halves of its
 * position range from `split`, else a dig of the area). No cut entry is ever dropped.
 */
export function pageCalls(cut: readonly CutEntry[], cur: CurrentCall, aliases: readonly string[], split?: () => string[] | undefined): CutEntry[] {
  const out: CutEntry[] = [];
  for (const e of cut) {
    let call: CutCall = e.call;
    // a page keeps the call's area and, for the lists of a section, its offset
    if (cur.area && call.area === undefined) call = { ...call, area: cur.area };
    if (cur.offset !== undefined && call.offset === undefined && LISTED.has(call.sections ?? "")) call = { ...call, offset: cur.offset };
    if (!sameCall(call, cur)) {
      out.push(call === e.call ? e : { ...e, call });
      continue;
    }
    const section = call.sections ?? "stats";
    const calls = narrower(section, { topN: cur.topN, ...(cur.area ? { area: cur.area } : {}), ...(cur.offset !== undefined ? { offset: cur.offset } : {}), aliases }, true)
      .filter((c) => !sameCall(c, cur));
    // one thread, no shorter list: halves of its position range by turns, and when it cannot be split, dig of the area (pages every entry)
    if (calls.length === 0) {
      const halves = split?.() ?? [];
      if (halves.length > 1) for (const area of halves) calls.push({ ...call, area });
      else calls.push({ subcommand: "dig", area: cur.area ?? aliases[0] ?? "main" });
    }
    for (const c of calls) out.push({ ...e, call: c });
  }
  return out;
}

