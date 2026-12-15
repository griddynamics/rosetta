/**
 * Position grammar and comparison (FR-TRNS-0040, 0042, 0092). Pure.
 * Forms: integer (line or ordinal, or a VS Code request index), `f<k>l<n>` (Codex record without
 * ordinal), `<i>.<j>` (VS Code response part).
 */
import type { PhysKey } from "../types.js";

export type ParsedPos =
  | { form: "int"; n: number }
  | { form: "file-line"; k: number; n: number }
  | { form: "part"; i: number; j: number };

const INT = /^\d+$/;
const FILE_LINE = /^f(\d+)l(\d+)$/;
const PART = /^(\d+)\.(\d+)$/;

/** Parses a position, or null when it does not follow the grammar. */
export function parsePos(pos: string): ParsedPos | null {
  if (INT.test(pos)) return { form: "int", n: Number(pos) };
  let m = FILE_LINE.exec(pos);
  if (m) return { form: "file-line", k: Number(m[1]), n: Number(m[2]) };
  m = PART.exec(pos);
  if (m) return { form: "part", i: Number(m[1]), j: Number(m[2]) };
  return null;
}

export function isPosition(pos: string): boolean {
  return parsePos(pos) !== null;
}

const sign = (d: number): number => (d < 0 ? -1 : d > 0 ? 1 : 0);

/** Lexicographic order of physical keys: file, line, part. */
export function comparePhys(a: PhysKey, b: PhysKey): number {
  for (let i = 0; i < 3; i++) {
    const d = (a[i] as number) - (b[i] as number);
    if (d !== 0) return sign(d);
  }
  return 0;
}

/**
 * Orders two positions of the same family; null when the families differ (an ordinal against an
 * `f<k>l<n>`: only the physical keys of the entries can order those). Integer and `<i>.<j>` belong
 * to one family: a bare request index orders before its own parts.
 */
export function comparePos(a: string, b: string): number | null {
  const pa = parsePos(a);
  const pb = parsePos(b);
  if (!pa || !pb) return null;
  if (pa.form === "file-line" && pb.form === "file-line") return comparePhys([pa.k, pa.n, 0], [pb.k, pb.n, 0]);
  if (pa.form === "file-line" || pb.form === "file-line") return null;
  const ka: [number, number] = pa.form === "int" ? [pa.n, -1] : [pa.i, pa.j];
  const kb: [number, number] = pb.form === "int" ? [pb.n, -1] : [pb.i, pb.j];
  return sign(ka[0] - kb[0]) || sign(ka[1] - kb[1]);
}

/**
 * True when a range from `from` to `to` is certainly reversed, false when it is fine, null when
 * the two forms cannot be ordered here. A bare end `n` includes the parts `n.x`, so `2.5-2` is fine.
 */
export function isReversedRange(from: string, to: string): boolean | null {
  const pf = parsePos(from);
  const pt = parsePos(to);
  if (!pf || !pt) return null;
  if (pt.form === "int" && pf.form === "part") return pf.i > pt.n;
  const c = comparePos(from, to);
  return c === null ? null : c > 0;
}
