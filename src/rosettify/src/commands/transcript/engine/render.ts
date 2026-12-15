/**
 * Level-aware rendering of one record's values (FR-TRNS-0031-0035). Pure; agent knowledge comes
 * only from the table passed in.
 * Order per value: excluded path (dropped, counted) -> opaque -> children first -> measure ->
 * level handling. Containers are measured over their rendered children. The record itself (the
 * root) is never replaced by a descriptor or cut: only values below it are.
 */
import type { Level, AgentTable } from "../dialects/types.js";
import type { Descriptor, Omission, TruncatedString } from "../output-types.js";
import type { Params } from "../types.js";
import { countWords, detectKind, isLarge, isOpaqueString, measure } from "./measure.js";

/** Counts omitted fields per (entry type, path). */
export class OmissionTally {
  private readonly counts = new Map<string, Omission>();
  add(type: string, path: string): void {
    const id = `${type}\u0000${path}`;
    const o = this.counts.get(id);
    if (o) o.count++;
    else this.counts.set(id, { type, path, count: 1 });
  }
  addAll(list: readonly Omission[]): void {
    for (const o of list) {
      const id = `${o.type}\u0000${o.path}`;
      const have = this.counts.get(id);
      if (have) have.count += o.count;
      else this.counts.set(id, { ...o });
    }
  }
  list(): Omission[] {
    return [...this.counts.values()].map((o) => ({ ...o }));
  }
}

export interface RenderCtx {
  level: Level;
  /** Record-relative path of `value`; `""` for the record. Array items use `[]`. */
  path?: string;
  table: Pick<AgentTable, "exclude" | "opaquePaths">;
  params: Pick<Params, "large_words" | "large_chars" | "truncate_words" | "exclude_add" | "exclude_remove">;
  /** Ref of the entry holding the value, put into descriptors. */
  ref: string;
  /** Entry type, for the omission tally. */
  type: string;
  omissions: OmissionTally;
}

interface Run {
  ctx: RenderCtx;
  excluded: Set<string>;
  opaque: Set<string>;
}

export function descriptorOf(v: unknown, ref: string): Descriptor {
  const m = measure(v);
  return {
    $descriptor: {
      kind: detectKind(v),
      words: m.words,
      chars: m.chars,
      lines: m.lines,
      ...(m.items !== undefined ? { items: m.items } : {}),
      ref,
    },
  };
}

/** First `maxWords` words of `s`, at most `maxChars` characters, with what was left out. */
export function truncateString(s: string, maxWords: number, maxChars: number): TruncatedString {
  let end = s.length;
  let seen = 0;
  for (const m of s.matchAll(/\S+/g)) {
    seen++;
    if (seen > maxWords) {
      end = m.index as number;
      break;
    }
  }
  let head = s.slice(0, end).trimEnd();
  if (head.length > maxChars) {
    let cut = maxChars;
    const code = head.charCodeAt(cut - 1);
    if (code >= 0xd800 && code <= 0xdbff) cut--;
    head = head.slice(0, cut);
  }
  return {
    $truncated: {
      head,
      words_left: Math.max(0, countWords(s) - countWords(head)),
      chars_left: s.length - head.length,
    },
  };
}

const MARKER_KEYS = ["$truncated", "$descriptor"];

/** The value with truncation markers and descriptors its children carry removed: a container is measured over original content only (FR-TRNS-0032, 0034). */
function withoutMarkers(v: unknown): unknown {
  if (Array.isArray(v)) return v.filter((x) => !(x && typeof x === "object" && "$more" in x)).map(withoutMarkers);
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    const keys = Object.keys(o);
    if (keys.length === 1 && MARKER_KEYS.includes(keys[0] as string)) return "";
    return Object.fromEntries(keys.filter((k) => k !== "$more").map((k) => [k, withoutMarkers(o[k])]));
  }
  return v;
}

function renderNode(v: unknown, path: string, run: Run): unknown {
  const { ctx } = run;
  if (typeof v !== "object" && typeof v !== "string") return v;
  if (v === null) return v;
  if (run.opaque.has(path)) return descriptorOf(v, ctx.ref);
  const { large_words, large_chars, truncate_words } = ctx.params;

  if (typeof v === "string") {
    if (isOpaqueString(v)) return descriptorOf(v, ctx.ref);
    if (!isLarge(measure(v), large_words, large_chars)) return v;
    if (ctx.level === "overview") return descriptorOf(v, ctx.ref);
    if (ctx.level === "truncated") return truncateString(v, truncate_words, large_chars);
    return v;
  }

  let rendered: unknown[] | Record<string, unknown>;
  if (Array.isArray(v)) {
    const childPath = `${path}[]`;
    rendered = v.map((x) => renderNode(x, childPath, run));
  } else {
    const entries: Array<[string, unknown]> = [];
    for (const [k, x] of Object.entries(v)) {
      const p = path === "" ? k : `${path}.${k}`;
      if (run.excluded.has(p)) {
        ctx.omissions.add(ctx.type, p);
        continue;
      }
      entries.push([k, renderNode(x, p, run)]);
    }
    rendered = Object.fromEntries(entries);
  }
  if (path === "" || !isLarge(measure(withoutMarkers(rendered)), large_words, large_chars)) return rendered;
  if (ctx.level === "overview") return descriptorOf(rendered, ctx.ref);
  if (ctx.level === "full") return rendered;

  // still large at truncated: the largest children become descriptors, largest first, until the container is no longer
  // large; item order and count are kept (FR-TRNS-0034)
  const slots: Array<string | number> = Array.isArray(rendered) ? rendered.map((_, i) => i) : Object.keys(rendered);
  const get = (x: unknown, k: string | number): unknown => (x as Record<string | number, unknown>)[k];
  const sizes = new Map<string | number, number>(slots.map((k) => [k, measure(withoutMarkers(get(rendered, k))).chars]));
  const out: Record<string | number, unknown> | unknown[] = Array.isArray(rendered) ? [...rendered] : { ...rendered };
  // ties: later items first, so the first ones stay whole
  const order = [...slots].reverse().sort((a, b) => (sizes.get(b) as number) - (sizes.get(a) as number));
  for (const k of order) {
    if (!isLarge(measure(withoutMarkers(out)), large_words, large_chars)) break;
    if ((sizes.get(k) as number) === 0) break;
    (out as Record<string | number, unknown>)[k] = descriptorOf(get(v, k), ctx.ref);
  }
  return out;
}

/**
 * A caller's field path in the record-relative form the tables use (`a.b[].c`): a leading `record.` (the dig output key)
 * or `.` is dropped and an array index `[3]` reads as `[]`.
 */
export function normalizePath(p: string): string {
  return p.trim().replace(/^record\./, "").replace(/^\./, "").replace(/\[\d+\]/g, "[]");
}

/** Paths excluded for this call: the table list at the level, plus exclude_add, minus exclude_remove. */
export function excludedPaths(ctx: Pick<RenderCtx, "level" | "table" | "params">): Set<string> {
  const out = new Set([...ctx.table.exclude[ctx.level], ...ctx.params.exclude_add.map(normalizePath)]);
  for (const p of ctx.params.exclude_remove.map(normalizePath)) out.delete(p);
  return out;
}

export function render(value: unknown, ctx: RenderCtx): unknown {
  return renderNode(value, ctx.path ?? "", {
    ctx,
    excluded: excludedPaths(ctx),
    opaque: new Set(ctx.table.opaquePaths),
  });
}
