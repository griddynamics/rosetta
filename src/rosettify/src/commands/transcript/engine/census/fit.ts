/**
 * Fits the tables of `stats` to the budget (FR-TRNS-0130): rows are added table by table in rounds, so no table starves
 * another, and a table that does not fit whole says how many rows it has and the options of the call that continues.
 */
import { measure } from "../page.js";
import type { Cell, FullTable, StatsTable } from "./tables.js";

/** `sessions` is the table of a call over several sessions (FR-TRNS-0140). */
type Name = StatsTable | "sessions";

export interface ShownTable {
  /** Rows of the whole table, shown or not. */
  total: number;
  cols: string[];
  rows: Cell[][];
  /** Options of the `stats` call that shows the rows after the shown ones. */
  more?: string;
}

export interface FitInput {
  tables: Partial<Record<Name, FullTable>>;
  /** Bytes for all tables together. */
  room: number;
  offset: number;
  /** Most rows per table; absent = as many as fit. */
  cap?: number;
  /** The caller chose `cap`: every table gets exactly that many; else the weighted tables get twice as many. */
  exact?: boolean;
}

/** Rows a table gets per round: the threads and tools say most about an unknown session. */
const WEIGHT: Partial<Record<Name, number>> = { threads: 3, tools: 2, context_sources: 2, repeats: 2 };
/** Bytes of the `more` text and the counts of one table. */
const FRAME = 95;

export function fitTables(i: FitInput): Partial<Record<Name, ShownTable>> {
  const names = Object.keys(i.tables) as Name[];
  const shown = new Map(names.map((n) => [n, 0]));
  const left = new Map(names.map((n) => [n, Math.max(0, i.tables[n]!.rows.length - i.offset)]));
  let used = names.reduce((s, n) => s + n.length + measure(i.tables[n]!.cols) + FRAME, 0);
  const open = new Set(names);
  while (open.size > 0) {
    for (const n of [...open]) {
      const w = WEIGHT[n] ?? 1;
      for (let k = 0; k < w && open.has(n); k++) {
        const at = shown.get(n)!;
        if (at >= left.get(n)! || (i.cap !== undefined && at >= i.cap * (i.exact ? 1 : Math.min(w, 2)))) { open.delete(n); break; }
        const bytes = measure(i.tables[n]!.rows[i.offset + at]) + 1;
        // one table alone always shows a row, so paging moves forward
        if (used + bytes > i.room && !(names.length === 1 && at === 0)) { open.delete(n); break; }
        used += bytes;
        shown.set(n, at + 1);
      }
    }
  }
  const out: Partial<Record<Name, ShownTable>> = {};
  for (const n of names) {
    const t = i.tables[n]!;
    const end = i.offset + shown.get(n)!;
    out[n] = {
      total: t.rows.length, cols: t.cols, rows: t.rows.slice(i.offset, end),
      ...(end < t.rows.length ? { more: `--sections ${n} --offset ${end}` } : {}),
    };
  }
  return out;
}
