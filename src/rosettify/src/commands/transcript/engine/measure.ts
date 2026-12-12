/**
 * Value measurement and kind detection (FR-TRNS-0032, 0033, 0035). Pure.
 * Strings are measured as one string, even when they hold JSON. Containers are measured over the
 * dense JSON of the value passed in, so a caller that renders children first measures what it emits.
 */
import type { DescriptorKind } from "../output-types.js";

export interface Measure {
  words: number;
  chars: number;
  lines: number;
  items?: number;
}

/** Same set as the regex class `\s`. */
export function isSpace(c: number): boolean {
  if (c < 128) return c === 32 || (c >= 9 && c <= 13);
  return c === 0xa0 || c === 0x1680 || (c >= 0x2000 && c <= 0x200a) || c === 0x2028 || c === 0x2029 || c === 0x202f
    || c === 0x205f || c === 0x3000 || c === 0xfeff;
}

/**
 * Word count of a string: runs of non-whitespace characters. A scan, not `match(/\S+/g)`: that builds one string per
 * word, which for large tool results is the main young-generation churn of a run (NFR-TRNS-0002).
 */
export function countWords(s: string): number {
  let n = 0;
  let inWord = false;
  for (let i = 0; i < s.length; i++) {
    const space = isSpace(s.charCodeAt(i));
    if (!space && !inWord) n++;
    inWord = !space;
  }
  return n;
}

/**
 * `s.replace(/\s+/g, " ")` without a regex pass. Returns `s` itself when it has nothing to collapse (the common case for
 * the JSON of a large tool input), so a large input costs no copy.
 */
export function collapseSpace(s: string): string {
  const n = s.length;
  let parts: string[] | undefined;
  let last = 0;
  let i = 0;
  while (i < n) {
    const c = s.charCodeAt(i);
    if (!isSpace(c)) { i++; continue; }
    let j = i + 1;
    while (j < n && isSpace(s.charCodeAt(j))) j++;
    if (j - i > 1 || c !== 32) (parts ??= []).push(s.slice(last, i), " "), (last = j);
    i = j;
  }
  if (!parts) return s;
  parts.push(s.slice(last));
  return parts.join("");
}

/** Line count of a string: 0 when empty, else line breaks + 1 (a trailing break adds no line). */
export function countLines(s: string): number {
  if (s.length === 0) return 0;
  let n = 1;
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) === 10 && i < s.length - 1) n++;
  return n;
}

function isContainer(v: unknown): v is unknown[] | Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

/** Words and lines over the strings a value holds (object keys are not counted). */
function walkStrings(v: unknown, acc: { words: number; lines: number }): void {
  if (typeof v === "string") {
    acc.words += countWords(v);
    acc.lines += countLines(v);
  } else if (Array.isArray(v)) {
    for (const x of v) walkStrings(x, acc);
  } else if (isContainer(v)) {
    for (const x of Object.values(v)) walkStrings(x, acc);
  }
}

export function measure(v: unknown): Measure {
  if (typeof v === "string") return { words: countWords(v), chars: cpLen(v), lines: countLines(v) };
  if (isContainer(v)) {
    const acc = { words: 0, lines: 0 };
    walkStrings(v, acc);
    return {
      words: acc.words,
      chars: cpLen(JSON.stringify(v) ?? ""),
      lines: acc.lines,
      items: Array.isArray(v) ? v.length : Object.keys(v).length,
    };
  }
  const text = String(v);
  return { words: 1, chars: cpLen(text), lines: 1 };
}

/** Large when over either threshold (strictly more than). */
export function isLarge(m: Measure, largeWords: number, largeChars: number): boolean {
  return m.words > largeWords || m.chars > largeChars;
}

const DIFF_HEAD = /^(--- |\+\+\+ |@@|diff --git|\*\*\* Begin Patch)/m;
const BASE64_BODY = /^[A-Za-z0-9+/=_-]{256,}$/;
// C0 controls except \t \n \r
// eslint-disable-next-line no-control-regex
const BINARY = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/;

export function isBase64Like(s: string): boolean {
  return s.startsWith("data:") || BASE64_BODY.test(s);
}

export function isBinaryLike(s: string): boolean {
  return BINARY.test(s);
}

/** Strings whose kind makes them opaque: descriptor at every level (FR-TRNS-0035). */
export function isOpaqueString(s: string): boolean {
  return isBase64Like(s) || isBinaryLike(s);
}

function parsesAsJson(s: string): boolean {
  const first = s.trimStart()[0];
  if (first !== "{" && first !== "[") return false;
  try {
    JSON.parse(s);
    return true;
  } catch {
    return false;
  }
}

export function detectKind(v: unknown): DescriptorKind {
  if (isContainer(v)) return "json";
  if (typeof v !== "string") return "text";
  if (isBase64Like(v)) return "base64";
  if (isBinaryLike(v)) return "binary";
  if (DIFF_HEAD.test(v)) return "diff";
  if (parsesAsJson(v)) return "json";
  return "text";
}

const SURROGATE = /[\uD800-\uDFFF]/;
/** Characters as Unicode code points (an astral character, stored as a UTF-16 surrogate pair, counts once; FR-TRNS-0075). */
export function cpLen(s: string): number {
  if (!SURROGATE.test(s)) return s.length;
  let n = s.length;
  for (let i = 0; i < s.length - 1; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) { n--; i++; }
    }
  }
  return n;
}
