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
  /** The first matching string of the record, or undefined. `callOnly`: only the call and result fields count when the record has any (FR-TRNS-0122). */
  first(record: unknown, callOnly?: boolean): Hit | undefined;
  /** The first matching string of a list, reported under `path`. */
  firstOf(values: readonly string[], path: string): Hit | undefined;
}

/** Roles whose entries a query matches in the call and result fields only (FR-TRNS-0122): call roles and the call events. */
const CALL_TIED: ReadonlySet<string> = new Set(["wait", "sleep", "status", "ask_user", "plan", "failed_call", "rejected_call", "skill_load", "spawn_call", "file_write"]);

/** A filter whose query matches call and result fields only: a tool, or a call-tied role. */
export const callFiltered = (f: { tool?: string | undefined; role?: string | undefined }): boolean =>
  f.tool !== undefined || (f.role !== undefined && CALL_TIED.has(f.role));

/** Fields that hold a call's input or a result's output, in the order a call-filtered match tries them (FR-TRNS-0122). */
const CALL_FIELDS = ["input", "arguments", "output", "content"] as const;
/** Leaf keys that name or type a block, never its content. */
const ID_LEAVES: ReadonlySet<string> = new Set(["type", "id", "tool_use_id", "call_id"]);

/** The call or result field a path runs through (the first of CALL_FIELDS it holds), unless it ends at an id or type leaf. */
export function callFieldOf(path: string): (typeof CALL_FIELDS)[number] | undefined {
  const segs = path.replace(/\[\]/g, "").split(".");
  if (ID_LEAVES.has(segs[segs.length - 1] as string)) return undefined;
  return CALL_FIELDS.find((f) => segs.includes(f));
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

/** Leading inline flags of a regular expression (`(?i)`, `(?is)`); JavaScript has no inline flag group (FR-TRNS-0124). */
const INLINE_FLAGS = /^\(\?([ims]+)\)/;

/**
 * The compiled matcher of a query: case-insensitive text, or a case-sensitive JavaScript regular expression. A leading
 * `(?i)`, `(?s)` or `(?m)` group sets the flag. Throws on an invalid expression.
 */
export function compileQuery(query: string, regex: boolean): RegExp {
  if (!regex) return new RegExp(escape(query), "i");
  const m = INLINE_FLAGS.exec(query);
  return m ? new RegExp(query.slice(m[0].length), [...new Set(m[1] as string)].join("")) : new RegExp(query);
}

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
  return {
    firstOf: (values, path) => {
      for (const v of values) {
        const h = test(v, path);
        if (h) return h;
      }
      return undefined;
    },
    first: (record, callOnly) => {
      if (!callOnly) return walkStrings(record, test);
      // a call-filtered match is a match in the call input or the result output; record metadata (Claude `attributionSkill`) is not
      let seen = false;
      for (const field of CALL_FIELDS) {
        const h = walkStrings(record, (str, path) => {
          if (callFieldOf(path) !== field) return undefined;
          // an empty field (a hook's `content: ""`, an empty result) holds nothing to match: the rest of the record then does
          if (str !== "") seen = true;
          return test(str, path);
        });
        if (h) return h;
      }
      return seen ? undefined : walkStrings(record, test);
    },
  };
}
