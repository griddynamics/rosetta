/**
 * Text that entered a thread's context more than once (FR-TRNS-0133). Compared line by line, so a block is found again
 * inside a different output, and a fixed wrapper is found around different contents. Bounded: line hashes are kept per
 * thread up to MAX_LINES and dropped at its end.
 */
export const MIN_LINE = 20;
/** Lines longer than this are split at sentence ends, so a one-line report is compared in parts. */
const LONG_LINE = 400;
const MAX_LINES = 200_000;
const MIN_PASSAGE = 200;
const MIN_SHARED = 500;
const MAX_SHARED = 50_000;
const HEAD = 90;

/** 53-bit string hash (cyrb53): exact enough to compare lines, and no line text is retained. */
export function hash53(s: string, seed = 0): number {
  let a = 0xdeadbeef ^ seed;
  let b = 0x41c6ce57 ^ seed;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0);
}

/** A copy that keeps no parent string alive. */
export const fresh = (s: string): string => Buffer.from(s, "utf8").toString("utf8");
export const headOf = (s: string, n = HEAD): string => fresh(s.slice(0, n * 4).replace(/\s+/g, " ").trim().slice(0, n));

function* segments(text: string): Generator<string> {
  for (const raw of text.split(/\r?\n|\\n/)) {
    const line = raw.trim();
    if (line.length < MIN_LINE) continue;
    if (line.length <= LONG_LINE) { yield line; continue; }
    let from = 0;
    for (const m of line.matchAll(/[.;!?] /g)) {
      const end = m.index + 1;
      if (end - from < MIN_LINE) continue;
      yield line.slice(from, end).trim();
      from = end + 1;
    }
    if (line.length - from >= MIN_LINE) yield line.slice(from).trim();
  }
}

export interface Passage {
  thread: string;
  times: number;
  /** Characters of one copy. */
  chars: number;
  source: string;
  lastSource: string;
  first: string;
  last: string;
  starts: string;
}

export interface SharedBlock { threads: number; copies: number; chars: number; source: string; thread: string; pos: string; starts: string }

interface Rep { first: number; last: number; times: number; chars: number; head: string }

/** The repeats of one thread. */
export class ThreadRepeats {
  private readonly lines = new Map<number, number>();
  private readonly reps = new Map<number, Rep>();
  private readonly units: Array<{ pos: string; source: string }> = [];
  /** Lines past MAX_LINES were not compared. */
  capped = false;

  /** Adds one text; returns its characters that the thread already had from an earlier text, and the key of the whole text. */
  add(pos: string, source: string, text: string): { repeated: number; key: number } {
    const at = this.units.push({ pos, source }) - 1;
    let repeated = 0;
    let key = 0;
    for (const s of segments(text)) {
      const h = hash53(s);
      key = hash53(String(h), key % 4294967296);
      const first = this.lines.get(h);
      if (first === undefined) {
        if (this.lines.size < MAX_LINES) this.lines.set(h, at);
        else this.capped = true;
        continue;
      }
      if (first === at) continue; // a line repeated inside one text is that text's own content
      repeated += s.length;
      const r = this.reps.get(h);
      if (!r) this.reps.set(h, { first, last: at, times: 2, chars: s.length, head: headOf(s) });
      else if (r.last !== at) { r.last = at; r.times += 1; }
    }
    return { repeated, key };
  }

  /** Lines that came first, last and equally often together make one passage. */
  passages(thread: string): Passage[] {
    const by = new Map<string, Passage>();
    for (const r of this.reps.values()) {
      const k = `${r.first}:${r.last}:${r.times}`;
      const p = by.get(k);
      if (p) { p.chars += r.chars; continue; }
      const a = this.units[r.first]!;
      const b = this.units[r.last]!;
      by.set(k, { thread, times: r.times, chars: r.chars, source: a.source, lastSource: b.source, first: a.pos, last: b.pos, starts: r.head });
    }
    return [...by.values()].filter((p) => p.chars >= MIN_PASSAGE);
  }
}

/** The same text given to several threads (instructions, listings, files each subagent reads again). */
export class SharedTexts {
  private readonly seen = new Map<number, SharedBlock & { lastThread: string }>();

  add(thread: string, pos: string, source: string, text: string, key: number): void {
    if (text.length < MIN_SHARED || key === 0) return;
    const s = this.seen.get(key);
    if (!s) {
      if (this.seen.size < MAX_SHARED) this.seen.set(key, { threads: 1, copies: 1, chars: text.length, source, thread, pos, starts: headOf(text), lastThread: thread });
      return;
    }
    s.copies += 1;
    // threads are read one after another, so a change of thread is a new thread
    if (s.lastThread !== thread) { s.threads += 1; s.lastThread = thread; }
  }

  rows(): SharedBlock[] {
    return [...this.seen.values()].filter((s) => s.threads > 1).sort((a, b) => b.chars * (b.threads - 1) - a.chars * (a.threads - 1));
  }
}
