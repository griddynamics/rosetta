/**
 * lookup matching over one record (FR-TRNS-0096). The searched values are the strings left by the `truncated` exclude list
 * (with `exclude_add`/`exclude_remove`), opaque values excepted, whole (no large-field step); field paths the table marks
 * as instruction text are searched even when an exclude path covers them. Pure.
 */
import type { AgentTable } from "../dialects/types.js";
import type { Params } from "../types.js";
import { isOpaqueString } from "./measure.js";
import { excludedPaths } from "./render.js";

export interface Hit {
  path: string;
  snippet: string;
}

export interface Searcher {
  /** The first matching string of the record, or undefined. */
  first(record: unknown): Hit | undefined;
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Up to `words` words around the match (centred), with `…` where text was left out. */
export function snippetOf(s: string, at: number, len: number, words: number): string {
  const max = Math.max(words, 1);
  const span = max * 16;
  const from = Math.max(0, at - span);
  const to = Math.min(s.length, at + len + span);
  const win = s.slice(from, to);
  // words at a cut edge of the window may be partial: they are not used
  const toks = [...win.matchAll(/\S+/g)]
    .map((m) => ({ i: m.index as number, e: (m.index as number) + m[0].length, t: m[0] }))
    .filter((t) => !(from > 0 && t.i === 0) && !(to < s.length && t.e === win.length));
  const ms = at - from;
  const me = ms + len;
  const first = toks.findIndex((t) => t.e > ms);
  const lastHit = toks.map((t) => t.i < me).lastIndexOf(true);
  if (first < 0 || lastHit < first) return s.slice(at, at + len);
  let lo = first;
  let hi = Math.min(lastHit, first + max - 1);
  let room = max - (hi - lo + 1);
  const left = Math.min(lo, Math.floor(room / 2));
  lo -= left;
  room -= left;
  const right = Math.min(toks.length - 1 - hi, room);
  hi += right;
  room -= right;
  const more = Math.min(lo, room);
  lo -= more;
  const text = toks.slice(lo, hi + 1).map((t) => t.t).join(" ");
  const cutLeft = from > 0 || lo > 0;
  const cutRight = to < s.length || hi < toks.length - 1;
  return `${cutLeft ? "… " : ""}${text}${cutRight ? " …" : ""}`;
}

/** The compiled matcher of a query: case-insensitive text, or a case-sensitive regular expression. */
export const compileQuery = (query: string, regex: boolean): RegExp => new RegExp(regex ? query : escape(query), regex ? "" : "i");

export type StringVisit<R> = (text: string, path: string) => R | undefined;

/** The strings of one record that lookup searches, in record order: the one place that decides what is searched. */
export function makeWalker(
  table: Pick<AgentTable, "exclude" | "opaquePaths" | "instructionPaths">,
  params: Pick<Params, "large_words" | "large_chars" | "truncate_words" | "exclude_add" | "exclude_remove">,
): <R>(record: unknown, visit: StringVisit<R>) => R | undefined {
  const excluded = excludedPaths({ level: "truncated", table, params });
  const opaque = new Set(table.opaquePaths);
  const ips = table.instructionPaths;
  const covered = (p: string): boolean => ips.some((ip) => p === ip || p.startsWith(`${ip}.`) || p.startsWith(`${ip}[]`));
  const leadsToInstruction = (p: string): boolean => covered(p) || ips.some((ip) => ip.startsWith(`${p}.`) || ip.startsWith(`${p}[]`));

  function walk<R>(v: unknown, path: string, inExcluded: boolean, visit: StringVisit<R>): R | undefined {
    if (typeof v === "string") {
      if (inExcluded && !covered(path)) return undefined;
      if ((opaque.has(path) || isOpaqueString(v)) && !covered(path)) return undefined;
      return visit(v, path);
    }
    if (typeof v !== "object" || v === null) return undefined;
    if (Array.isArray(v)) {
      const cp = `${path}[]`;
      for (const x of v) {
        const h = walk(x, cp, inExcluded, visit);
        if (h !== undefined) return h;
      }
      return undefined;
    }
    for (const [k, x] of Object.entries(v)) {
      const p = path === "" ? k : `${path}.${k}`;
      const ex = inExcluded || excluded.has(p);
      if (ex && !leadsToInstruction(p)) continue;
      if (opaque.has(p) && !covered(p)) continue;
      const h = walk(x, p, ex, visit);
      if (h !== undefined) return h;
    }
    return undefined;
  }
  return (record, visit) => walk(record, "", false, visit);
}

export function makeSearcher(
  query: string, regex: boolean, table: Pick<AgentTable, "exclude" | "opaquePaths" | "instructionPaths">,
  params: Pick<Params, "large_words" | "large_chars" | "truncate_words" | "exclude_add" | "exclude_remove">,
): Searcher {
  const re = compileQuery(query, regex);
  const walkStrings = makeWalker(table, params);
  const test: StringVisit<Hit> = (s, path) => {
    const m = re.exec(s);
    if (!m) return undefined;
    return { path, snippet: snippetOf(s, m.index, Math.max(m[0].length, 1), params.truncate_words) };
  };
  return { first: (record) => walkStrings(record, test) };
}
