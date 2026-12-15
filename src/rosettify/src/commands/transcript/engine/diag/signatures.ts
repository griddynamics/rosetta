/**
 * Failure signatures (FR-TRNS-0079): failed calls grouped by tool + the first non-empty line of the
 * error text, masked (paths, hex ids, digit runs) and cut to 120 characters. Only the normalized
 * signature is kept, never the error text. Distinct signatures are capped (`MAX_DISTINCT`); when the
 * cap is reached the singletons are dropped, and a signature that still does not fit is counted in
 * `untracked`. A codex or cursor turn end with an error text is a turn-level signature (tool `turn`), kept apart in
 * `turnItems`: it is no call failure, so a format that records no per-call failure still has none in `items` (FR-TRNS-0109).
 */
import type { Ref } from "../../types.js";
import type { FactCtx } from "./context.js";
import { TopList } from "./top-list.js";

export interface FailureSignature { signature: string; count: number; firstRef: Ref; lastRef: Ref; threads: string[] }

export interface SignaturesState {
  /** Failures with a signature. */
  total: number;
  /** Distinct signatures seen and tracked. */
  distinct: number;
  /** Failures whose error text was not recorded (no signature). */
  noText: number;
  /** Failures of signatures that did not fit in the tracking cap. */
  untracked: number;
  items: FailureSignature[];
  /** Turn-level signatures (tool `turn`), most frequent first, at most top_n. */
  turnItems: FailureSignature[];
  /** Distinct turn-level signatures (included in `distinct`). */
  turnDistinct: number;
}

export const MAX_DISTINCT = 4096;
const MAX_THREADS = 50;
export const SIGNATURE_CHARS = 120;

/**
 * A path-like token: a drive, `~`, `.`/`..` or root start; or a relative run of 3+ segments; or a relative run that
 * ends in a file extension. A word pair such as `aborted/interrupted` is text, not a path (FR-TRNS-0079).
 */
const PATH = /(?:[A-Za-z]:[\\/]|~[\\/]|\.{1,2}[\\/]|(?<![\w.-])[\\/])[^\s:'"]*|[\w.-]+(?:[\\/][\w.-]+){2,}|[\w.-]+(?:[\\/][\w.-]+)*[\\/][\w-]+\.[\w-]+/g;
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const HEX = /\b0x[0-9a-f]+\b|\b(?=[0-9a-f]*\d)[0-9a-f]{8,}\b/gi;

/** Masks one error line: paths, then hex ids, then digit runs; whitespace collapsed; cut to 120 characters. */
export function normalizeError(text: string): string | undefined {
  const line = text.split(/\r?\n/).map((l) => l.trim()).find((l) => l !== "");
  if (line === undefined) return undefined;
  return line.replace(PATH, "<path>").replace(UUID, "<id>").replace(HEX, "<id>").replace(/\d+/g, "#")
    .replace(/\s+/g, " ").slice(0, SIGNATURE_CHARS);
}

interface Entry { count: number; first: Ref; last: Ref; threads: Set<string> }

export class SignatureCollector {
  private readonly map = new Map<string, Entry>();
  private readonly turnSigs = new Set<string>();
  private total = 0;
  private noText = 0;
  private untracked = 0;

  constructor(private readonly topN: number) {}

  fact(c: FactCtx): void {
    if (!c.inArea) return;
    const r = c.f.result;
    // a failed call counts once: item-layer failures inside it are grouped under the call's output, not one per item (FR-TRNS-0079)
    if (r && c.paired?.layer !== "item" && ((r.itemFailures ?? 0) > 0 || r.failed)) {
      this.add(c, c.paired?.tool ?? "unknown", r.errorText);
      return;
    }
    const e = c.f.turn && "end" in c.f.turn ? c.f.turn.end.errorText : undefined;
    if (e !== undefined) this.add(c, "turn", e, true);
  }

  private add(c: FactCtx, tool: string, text: string | undefined, turn = false): void {
    const n = text === undefined ? undefined : normalizeError(text);
    if (n === undefined) { this.noText += 1; return; }
    const sig = `${tool}: ${n}`;
    this.total += 1;
    let e = this.map.get(sig);
    if (!e) {
      if (this.map.size >= MAX_DISTINCT) this.purge();
      if (this.map.size >= MAX_DISTINCT) { this.untracked += 1; return; }
      if (turn) this.turnSigs.add(sig);
      this.map.set(sig, (e = { count: 0, first: { thread: c.thread, pos: c.pos }, last: { thread: c.thread, pos: c.pos }, threads: new Set() }));
    }
    e.count += 1;
    e.last = { thread: c.thread, pos: c.pos };
    if (e.threads.size < MAX_THREADS) e.threads.add(c.thread);
  }

  private purge(): void {
    for (const [k, v] of this.map) if (v.count < 2) { this.map.delete(k); this.turnSigs.delete(k); this.untracked += v.count; }
  }

  result(): SignaturesState {
    const top = new TopList<FailureSignature>(this.topN, (x) => x.count);
    const turns = new TopList<FailureSignature>(this.topN, (x) => x.count);
    for (const [signature, e] of this.map) {
      (this.turnSigs.has(signature) ? turns : top).push({ signature, count: e.count, firstRef: e.first, lastRef: e.last, threads: [...e.threads] });
    }
    return {
      total: this.total, distinct: this.map.size, noText: this.noText, untracked: this.untracked, items: top.items,
      turnItems: turns.items, turnDistinct: this.turnSigs.size,
    };
  }
}
