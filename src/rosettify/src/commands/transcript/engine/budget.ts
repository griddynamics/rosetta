/**
 * The extract budget (FR-TRNS-0065, 0071, 0064). The cut is never applied by trimming a built result:
 * the uncut part is built first (all 9 steps applied), then steps are restored in reverse order while the
 * whole result, `cut` list and warnings included, still fits. Only sections the call selected are built
 * and measured. Warnings are never cut.
 */
import type { CutCall, CutEntry, ExtractResult } from "../output-types.js";
import type { Warning } from "../types.js";
import type { AggregateState } from "./aggregates.js";
import { type OverviewBuilder } from "./overview.js";
import { areaFilter } from "./area-filter.js";
import { type CurrentCall, measure, pageCalls, pageToBudget } from "./page.js";

export const CUT_STEPS = 9;

export interface BudgetInput {
  builder: OverviewBuilder;
  /** `sections` of the call; absent = all. */
  sections: readonly string[] | undefined;
  budgetBytes: number;
  warnings: readonly Warning[];
  /** Page a cut result still over the budget down to it (FR-TRNS-0100); default true. False returns the cut result as built. */
  page?: boolean;
  /** `area` of the call as given, kept on narrower page calls. */
  area?: string;
}

export interface BudgetOutput {
  result: ExtractResult;
  overflowed: boolean;
  /** Steps applied in the returned result. */
  cuts: number;
  /** Size of the returned result in bytes. */
  bytes: number;
}

export { measure };

/** Holds the latest variant of each piece: pieces change only along the monotone restore walk. */
class Memo {
  private readonly held = new Map<string, { key: string; value: unknown }>();
  get<T>(name: string, key: string, make: () => T): T {
    const h = this.held.get(name);
    if (h && h.key === key) return h.value as T;
    const value = make();
    this.held.set(name, { key, value });
    return value;
  }
}

/** Step 9 keeps this many items of each diagnostics list. */
const diagLimit = (topN: number): number => Math.max(1, Math.floor(topN / 2));

/** Lengths of the diagnostics lists with full detail, to tell whether step 9 removes anything. */
function diagListLengths(b: OverviewBuilder): Record<string, number> {
  const d = b.diagnostics({ timelines: false, spawnRows: false, refs: false, compactions: false, whole: true }) as unknown as Record<string, unknown>;
  return Object.fromEntries(["output_by_class", "context_jumps", "repeated_calls", "rewritten_files", "cross_thread_reads", "cache_drops"]
    .map((k) => [k, Array.isArray(d[k]) ? (d[k] as unknown[]).length : 0]));
}

const list = (a: readonly string[]): string => a.join(",");
/** The call's area items of these threads (a position range stays a range), else the thread aliases. */
const within = (aliases: readonly string[], area?: string): string => {
  if (!area) return list(aliases);
  const keep = new Set(aliases);
  const items = area.split(",").filter((it) => keep.has(it.split(":")[0]!));
  return items.length > 0 ? items.join(",") : list(aliases);
};
const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? "" : "s"}`;

/**
 * The calls that show the removed spawn rows: strictly narrower than the current one, so they can fit.
 * top_n above 1: the same rows with top_n 1 (their refs lists are what weigh most). Already 1: two calls, each for half
 * of the rows by parent position range, so every row is reached.
 */
function spawnRowsCalls(b: OverviewBuilder): CutCall[] {
  const rows = b.o.state.diag?.delegation?.spawnRows ?? [];
  if (b.o.params.top_n > 1) return [{ subcommand: "extract", sections: "diagnostics", top_n: 1 }];
  const half = Math.max(1, Math.ceil(rows.length / 2));
  return [rows.slice(0, half), rows.slice(half)].filter((page) => page.length > 0).map((page) => {
    const byParent = new Map<string, string[]>();
    for (const r of page) (byParent.get(b.alias(r.parent)) ?? byParent.set(b.alias(r.parent), []).get(b.alias(r.parent))!).push(r.pos);
    const area = [...byParent].map(([a, pos]) => (pos.length === 1 ? `${a}:${pos[0]}` : `${a}:${pos[0]}-${pos[pos.length - 1]}`)).join(",");
    return { subcommand: "extract", sections: "diagnostics", area };
  });
}

/** A call that continues the lists of a section after the `kept` items this call shows (FR-TRNS-0100). */
function continuation(section: string, b: OverviewBuilder, kept: number, area?: string): CutCall {
  return { subcommand: "extract", sections: section, ...(area ? { area } : {}), top_n: b.o.params.top_n, offset: (b.o.params.offset ?? 0) + kept };
}

/** Items of the aggregate lists after the first `offset + n` (FR-TRNS-0100). */
function aggItemsAfter(b: OverviewBuilder, n: number): number {
  const s = (b.o.state.aggregates as AggregateState).session;
  const off = b.o.params.offset ?? 0;
  return [s.files.size, s.tools.size, s.skillsLoaded.size, s.rules.size, s.hooks.size, s.web.size, s.mcp.size, s.spawns.length, s.candidates.size, s.scoped?.size ?? 0, s.skillsAvailable?.names?.size ?? 0]
    .reduce((a, x) => a + Math.max(0, x - off - n), 0);
}

/**
 * Page mode (an offset given): every list shows top_n items from the offset; these entries name the call of the next
 * page while items follow, so every item is reached (FR-TRNS-0100).
 */
function pageEntries(b: OverviewBuilder, want: (s: string) => boolean, area?: string): CutEntry[] {
  if (b.o.params.offset === undefined) return [];
  const topN = b.o.params.top_n;
  const out: CutEntry[] = [];
  const agg = want("aggregates") ? aggItemsAfter(b, topN) : 0;
  if (agg > 0) out.push({ removed: `${plural(agg, "aggregate item")} after this page`, call: continuation("aggregates", b, topN, area) });
  const diag = want("diagnostics") && b.o.state.diag ? Math.max(0, ...Object.values(diagListLengths(b))) - b.o.params.offset - topN : 0;
  if (diag > 0) out.push({ removed: "diagnostics measure-list items after this page", call: continuation("diagnostics", b, topN, area) });
  return out;
}

/** Cut entries of step `step` (1..9) for the selected sections; empty when the step removes nothing. */
function entriesOf(step: number, b: OverviewBuilder, want: (s: string) => boolean, area?: string): CutEntry[] {
  const st = b.o.state;
  const topN = b.o.params.top_n;
  const agg = st.aggregates as AggregateState;
  const diag = st.diag;
  switch (step) {
    case 1: {
      const counts = want("gaps") ? b.gapCounts() : {};
      const aliases = Object.keys(counts);
      const n = Object.values(counts).reduce((a, c) => a + c, 0);
      return n === 0 ? [] : [{ removed: `gap lists (${plural(n, "gap")} in ${plural(aliases.length, "thread")}) replaced by gap_counts`, call: { subcommand: "extract", area: within(aliases, area), sections: "gaps" } }];
    }
    case 2: {
      const events = [...(diag?.ledger?.threads.values() ?? [])].reduce((a, l) => a + l.timeline.length, 0);
      const loads = [...(diag?.instructions?.threads.values() ?? [])].reduce((a, l) => a + l.loads.length, 0);
      if (!want("diagnostics") || events + loads === 0) return [];
      return [{ removed: `ledger timelines (${plural(events, "event")}) and instruction-load timelines (${plural(loads, "load")}) replaced by per-thread counts`, call: { subcommand: "extract", sections: "diagnostics" } }];
    }
    case 3: {
      const aliases = want("turns") ? b.turnAliases(false) : [];
      return aliases.length === 0 ? [] : [{ removed: `turn rows of ${plural(aliases.length, "subagent thread")}`, call: { subcommand: "extract", area: within(aliases, area), sections: "turns" } }];
    }
    case 4: {
      const out: CutEntry[] = [];
      if (want("aggregates") && agg.threads.size > 0) out.push({ removed: `per-thread aggregates of ${plural(agg.threads.size, "thread")}`, call: { subcommand: "extract", sections: "aggregates" } });
      if (want("threads") && st.threads.some((t) => t.outputChars && b.o.area === undefined)) out.push({ removed: "per-thread output_chars of thread rows", call: { subcommand: "extract", sections: "threads" } });
      const rows = want("diagnostics") ? (diag?.delegation?.spawnRows.length ?? 0) : 0;
      if (rows > 0) for (const call of spawnRowsCalls(b)) out.push({ removed: `spawn rows (${rows})`, call });
      return out;
    }
    case 5: {
      const aliases = want("turns") ? b.turnAliases(true) : [];
      return aliases.length === 0 ? [] : [{ removed: "main turn rows collapsed to turn_ranges", call: { subcommand: "extract", area: within(aliases, area), sections: "turns" } }];
    }
    case 6: {
      const s = agg.session;
      const hasAgg = want("aggregates") && s.files.size + s.tools.size + s.skillsLoaded.size + s.rules.size + s.hooks.size + s.web.size + s.mcp.size + s.spawns.length + s.candidates.size + (s.scoped?.size ?? 0) > 0;
      const hasDiag = want("diagnostics") && measure(b.diagnostics({ timelines: false, spawnRows: false, refs: true, compactions: false }))
        !== measure(b.diagnostics({ timelines: false, spawnRows: false, refs: false, compactions: false }));
      const out: CutEntry[] = [];
      if (hasAgg) out.push({ removed: "refs of aggregate items replaced by counts", call: { subcommand: "extract", sections: "aggregates" } });
      if (hasDiag) out.push({ removed: "refs of diagnostics items replaced by counts", call: { subcommand: "extract", sections: "diagnostics" } });
      return out;
    }
    case 7: {
      // page mode already shows top_n items per list: pageEntries names its next page
      const left = b.o.params.offset === undefined ? aggItemsAfter(b, topN) : 0;
      return want("aggregates") && left > 0 ? [{ removed: `${plural(left, "aggregate item")} after the ${topN} shown per list, counted in omitted_items; the call continues the lists`, call: continuation("aggregates", b, topN, area) }] : [];
    }
    case 8: {
      const n = want("diagnostics") ? st.threads.reduce((a, t) => a + t.compactions.length, 0) : 0;
      return n === 0 ? [] : [{ removed: `compaction lists (${plural(n, "compaction")}) replaced by compaction_counts`, call: { subcommand: "extract", sections: "diagnostics" } }];
    }
    default: {
      const kept = diagLimit(topN);
      const over = want("diagnostics") && diag ? Math.max(0, ...Object.values(diagListLengths(b))) - (b.o.params.offset ?? 0) > kept : false;
      return over ? [{ removed: `diagnostics measure lists (not event lists) shortened to ${kept} items each, the rest counted in omitted_items; the call continues the lists`, call: continuation("diagnostics", b, kept, area) }] : [];
    }
  }
}

/**
 * Two areas that split one thread's part of the call by its turns: the first from the thread's first position to the first
 * position of the middle turn, the second from there to the thread's last position (that one position is in both, so
 * nothing falls between them). Undefined when the part holds fewer than two turns.
 */
function turnHalves(b: OverviewBuilder, alias: string): string[] | undefined {
  const t = b.o.state.threads.find((x) => x.alias === alias);
  if (!t) return undefined;
  const inArea = areaFilter(b.o.area);
  const turns = t.turns.filter((u) => inArea(alias, u.firstPos));
  if (turns.length < 2) return undefined;
  const items = (b.o.area ?? []).filter((it) => it.alias === alias && it.from !== undefined && it.to !== undefined);
  const lo = items.length === 1 ? items[0]!.from! : (t.firstPos ?? turns[0]!.firstPos);
  const hi = items.length === 1 ? items[0]!.to! : (t.lastPos ?? turns[turns.length - 1]!.lastPos);
  const mid = turns[Math.floor(turns.length / 2)]!.firstPos;
  if (mid === lo) return undefined;
  return [`${alias}:${lo}-${mid}`, `${alias}:${mid}-${hi}`];
}

export function fitToBudget(i: BudgetInput): BudgetOutput {
  const { builder: b } = i;
  const topN = b.o.params.top_n;
  const offset = b.o.params.offset;
  const areaAliases = i.area ? new Set(i.area.split(",").map((x) => x.split(":")[0]!)) : undefined;
  const aliases = b.o.state.threads.map((t) => t.alias).filter((a) => !areaAliases || areaAliases.has(a));
  const cur: CurrentCall = { sections: i.sections, ...(i.area ? { area: i.area } : {}), topN, ...(offset !== undefined ? { offset } : {}) };
  const split = (): string[] | undefined => (aliases.length === 1 ? turnHalves(b, aliases[0]!) : undefined);
  const want = (s: string): boolean => i.sections === undefined || i.sections.length === 0 || i.sections.includes(s);
  const memo = new Memo();
  const entries = new Map<number, CutEntry[]>();
  const pages = pageEntries(b, want, i.area);
  const stepEntries = (step: number): CutEntry[] => {
    let e = entries.get(step);
    if (!e) entries.set(step, (e = entriesOf(step, b, want, i.area)));
    return e;
  };

  /** The result with steps 1..k applied. */
  const assemble = (k: number, overflowed: boolean, extra: readonly Warning[]): ExtractResult => {
    const r: ExtractResult = { warnings: [] };
    if (want("session")) r.session = memo.get("session", "", () => b.session());
    if (want("stats")) r.stats = memo.get("stats", "", () => b.stats());
    if (want("facets")) r.facets = memo.get("facets", "", () => b.facets());
    if (want("threads")) r.threads = memo.get("threads", String(k < 4), () => b.threads(k < 4));
    if (want("turns")) {
      r.turns = memo.get("turns", `${k < 3}${k < 5}`, () => b.turns(k < 5, k < 3));
      if (k >= 5) r.turn_ranges = memo.get("ranges", "", () => b.turnRanges());
    }
    if (want("gaps")) {
      if (k < 1) r.gaps = memo.get("gaps", "", () => b.gaps());
      else r.gap_counts = memo.get("gapCounts", "", () => b.gapCounts());
    }
    if (want("aggregates")) {
      r.aggregates = memo.get("aggregates", `${k < 4}${k < 6}${k < 7}`, () => b.aggregates(k < 4, { refs: k < 6, ...(k >= 7 ? { limit: topN } : {}) }));
    }
    if (want("diagnostics")) {
      r.diagnostics = memo.get("diagnostics", `${k < 2}${k < 4}${k < 6}${k < 8}${k < 9}`, () => b.diagnostics({ timelines: k < 2, spawnRows: k < 4, refs: k < 6, compactions: k < 8, ...(k >= 9 ? { limit: diagLimit(topN) } : {}) }));
    }
    r.warnings = [...i.warnings, ...extra];
    // a narrowed call still names what the cut removed: an empty-looking section is never silent
    const cut = pageCalls([...Array.from({ length: k }, (_, n) => stepEntries(n + 1)).flat(), ...pages], cur, aliases, split);
    if (want("cut")) {
      r.cut = cut;
      r.overflowed = overflowed;
    } else if (cut.length > 0) r.cut = cut;
    return r;
  };

  let k = CUT_STEPS;
  let best = assemble(k, false, []);
  let bytes = measure(best);
  if (bytes > i.budgetBytes) {
    const warning: Warning = {
      code: "budget_exceeded",
      message: i.page === false
        ? `the uncut part is ${bytes} bytes, over budget_bytes ${i.budgetBytes}; narrow with sections or area`
        : `the cut result is ${bytes} bytes, over budget_bytes ${i.budgetBytes}; whole sections, thread rows or per-thread diagnostics were paged out: each cut entry names the call that shows its page`,
    };
    best = assemble(k, true, [warning]);
    if (i.page !== false) {
      best = pageToBudget({ result: best, budget: i.budgetBytes, sections: i.sections, topN, ...(i.area ? { area: i.area } : {}), ...(offset !== undefined ? { offset } : {}), aliases });
      if (best.cut) best.cut = pageCalls(best.cut, cur, aliases, split);
    }
    return { result: best, overflowed: true, cuts: k, bytes: measure(best) };
  }
  let builtK = k;
  for (let step = CUT_STEPS; step >= 1; step--) {
    // a step that removes nothing restores nothing: no rebuild, no measure
    if (stepEntries(step).length === 0) {
      k = step - 1;
      continue;
    }
    const cand = assemble(step - 1, false, []);
    const size = measure(cand);
    if (size > i.budgetBytes) {
      k = step;
      break;
    }
    best = cand;
    bytes = size;
    k = step - 1;
    builtK = k;
  }
  if (builtK !== k) {
    best = assemble(k, false, []);
    bytes = measure(best);
  }
  return { result: best, overflowed: false, cuts: k, bytes };
}
