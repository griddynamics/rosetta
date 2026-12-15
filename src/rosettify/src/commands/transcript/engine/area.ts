/**
 * Area grammar (FR-TRNS-0092). Pure.
 * Item = `<alias>` | `<alias>:<pos>` | `<alias>:<pos>-<pos>`. Separators between items are commas
 * and/or whitespace. Whether an alias exists, and how mixed Codex forms order, is decided later
 * (D6: after the read, by physical key); this module checks the grammar and the ranges it can order.
 */
import { TranscriptError } from "../errors.js";
import type { AreaItem, Ref } from "../types.js";
import { MAIN_ALIAS } from "./threads.js";
import { comparePos, isPosition, isReversedRange } from "./positions.js";

const ALIAS = /^(main|s(?:[0-9a-f]{8}|[0-9a-f]{16}|[0-9a-f]{64}))$/;

const invalid = (item: string, reason: string): TranscriptError =>
  new TranscriptError("invalid_area", `${item} | ${reason}`);

/** Splits raw area input (string or string array) into trimmed item texts. */
export function splitArea(raw: string | readonly string[]): string[] {
  const parts = typeof raw === "string" ? [raw] : raw;
  return parts.flatMap((p) => p.split(/[\s,]+/)).filter((t) => t.length > 0);
}

export function formatItem(item: AreaItem): string {
  if (item.from === undefined) return item.alias;
  return item.to === undefined ? `${item.alias}:${item.from}` : `${item.alias}:${item.from}-${item.to}`;
}

function parseItem(text: string): AreaItem | TranscriptError {
  const colon = text.indexOf(":");
  const alias = colon < 0 ? text : text.slice(0, colon);
  if (!ALIAS.test(alias)) return invalid(text, `unknown alias form; use ${MAIN_ALIAS} or s<hex>`);
  if (colon < 0) return { alias };
  const rest = text.slice(colon + 1);
  const bounds = rest.split("-");
  if (bounds.length > 2) return invalid(text, "expected <alias>:<pos> or <alias>:<pos>-<pos>");
  for (const b of bounds) if (!isPosition(b)) return invalid(text, `${b === "" ? "empty" : b} is not a position`);
  const [from, to] = bounds as [string, string | undefined];
  if (to === undefined) return { alias, from };
  if (isReversedRange(from, to) === true) return invalid(text, "range starts after its end");
  return { alias, from, to };
}

export function parseArea(raw: string | readonly string[]): AreaItem[] | TranscriptError {
  const items: AreaItem[] = [];
  for (const text of splitArea(raw)) {
    const item = parseItem(text);
    if (item instanceof TranscriptError) return item;
    items.push(item);
  }
  return items;
}

/** The first item naming an alias outside `known`, as an error; null when all are known. */
export function checkAliases(items: readonly AreaItem[], known: ReadonlySet<string>): TranscriptError | null {
  for (const it of items) if (!known.has(it.alias)) return invalid(formatItem(it), `no thread with alias ${it.alias}`);
  return null;
}

function contains(item: AreaItem, ref: Ref): boolean {
  if (item.alias !== ref.thread) return false;
  if (item.from === undefined) return true;
  if (item.to === undefined) return item.from === ref.pos;
  const lo = comparePos(item.from, ref.pos);
  const hi = comparePos(ref.pos, item.to);
  return (lo === null || lo <= 0) && (hi === null || hi <= 0);
}

/**
 * The area that continues from the first entry not returned: the item holding it, narrowed to start
 * there, then the items after it. `ref.thread` is the alias. A whole-thread item has no end in the
 * grammar, so the caller passes `lastPos`, the last position of that thread.
 */
export function nextArea(items: readonly AreaItem[], firstNotReturned: Ref, lastPos?: string): string {
  const at = items.findIndex((it) => contains(it, firstNotReturned));
  const { thread: alias, pos } = firstNotReturned;
  if (at < 0) return `${alias}:${pos}`;
  const item = items[at] as AreaItem;
  let head: string;
  if (item.from === undefined) {
    if (lastPos === undefined) throw new Error("nextArea needs lastPos for a whole-thread item");
    head = lastPos === pos ? `${alias}:${pos}` : `${alias}:${pos}-${lastPos}`;
  } else if (item.to === undefined || item.to === pos) {
    head = `${alias}:${pos}`;
  } else {
    head = `${alias}:${pos}-${item.to}`;
  }
  return [head, ...items.slice(at + 1).map(formatItem)].join(",");
}
