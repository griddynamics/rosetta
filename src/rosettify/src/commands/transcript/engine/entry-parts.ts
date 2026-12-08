/**
 * Parts of a dig entry that alone is over the budget (FR-TRNS-0091, 0100): nothing is cut, the entry is paged. The record
 * is flattened to its leaves (`path` -> primitive); a string too long for one part is split into character slices whose
 * key names the range (`<path> [chars <from>-<to> of <length>]`, code points, never a split surrogate pair); leaves are then
 * packed in order into parts of at most `room` bytes of compact JSON. The same record and room always give the same parts.
 */

export type Leaf = [string, unknown];

const IDENT = /^[A-Za-z_$][\w$]*$/;
const key = (prefix: string, k: string): string => (IDENT.test(k) ? (prefix ? `${prefix}.${k}` : k) : `${prefix}[${JSON.stringify(k)}]`);

/** Leaves of a JSON value in document order; an empty object or array is a leaf of its own. */
export function leavesOf(v: unknown, prefix = ""): Leaf[] {
  if (Array.isArray(v)) {
    if (v.length === 0) return [[prefix, []]];
    return v.flatMap((x, i) => leavesOf(x, `${prefix}[${i}]`));
  }
  if (v !== null && typeof v === "object") {
    const entries = Object.entries(v as Record<string, unknown>);
    if (entries.length === 0) return [[prefix, {}]];
    return entries.flatMap(([k, x]) => leavesOf(x, key(prefix, k)));
  }
  return [[prefix, v]];
}

const size = (l: Leaf): number => Buffer.byteLength(JSON.stringify(l[0])) + Buffer.byteLength(JSON.stringify(l[1]) ?? "null") + 2;

/** Byte size of one code point inside a JSON string. */
const cpBytes = (cp: string): number => Buffer.byteLength(JSON.stringify(cp)) - 2;

/**
 * Packs the leaves of `value` into parts of at most `room` bytes each (at least one part). A string leaf that does not fit
 * the part being filled is split: its first slice fills that part, the next slices fill whole parts.
 */
export function partsOf(value: unknown, room: number): Array<Record<string, unknown>> {
  const parts: Array<Record<string, unknown>> = [];
  let cur: Record<string, unknown> = {};
  let used = 2;
  const close = (): void => {
    parts.push(cur);
    cur = {};
    used = 2;
  };
  for (const l of leavesOf(value)) {
    const n = size(l);
    if (used + n <= room) {
      cur[l[0]] = l[1];
      used += n;
      continue;
    }
    if (typeof l[1] !== "string" || n <= room) {
      if (Object.keys(cur).length > 0) close();
      cur[l[0]] = l[1];
      used += n;
      continue;
    }
    const cps = Array.from(l[1]);
    const head = Buffer.byteLength(JSON.stringify(l[0])) + 48;
    let from = 0;
    while (from < cps.length) {
      // a part with less than 256 bytes left starts afresh, so a slice is never a few characters
      if (room - used - head < 256 && Object.keys(cur).length > 0) close();
      const cap = Math.max(64, room - used - head);
      let bytes = 2;
      let to = from;
      while (to < cps.length && (bytes + cpBytes(cps[to]!) <= cap || to === from)) bytes += cpBytes(cps[to++]!);
      const k = `${l[0]} [chars ${from}-${to} of ${cps.length}]`;
      const v = cps.slice(from, to).join("");
      cur[k] = v;
      used += size([k, v]);
      from = to;
    }
  }
  parts.push(cur);
  return parts;
}
