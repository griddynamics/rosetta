/**
 * How the context of one thread grew and what each model call replayed (FR-TRNS-0132, 0134). The growth between two model
 * calls is measured; its split over the texts that came between them is an estimate, in proportion to their characters.
 * A text is paid again by every later call: `live` holds what each source has in the context, `replay` sums it over the
 * calls, so the replays of all sources add up to the input of the thread. A smaller context shrinks every source alike.
 */
export const FIRST_CALL = "(system prompt, tool schemas and other text not in the log)";
/** Characters per token for the texts before the first call, where no growth can be measured. */
const CHARS_PER_TOKEN = 4;
export const MODEL_OUTPUT = "(model output: texts, thinking, call inputs)";
const UNKNOWN = "(not seen in the log)";
/** A cache write of at least this share of the context, and this size, that read less than this share of the context before it, rebuilt the cache; growth on top of a cache that was read is no rebuild. */
const REWRITE_SHARE = 0.5;
const REWRITE_MIN = 20_000;
const SAMPLES = 10;

export interface CallUse {
  pos: string;
  ms?: number;
  ctx: number;
  cacheRead: number;
  cacheWrite: number;
  out: number;
  calls: number;
  waits: number;
}

export interface Rewrite { pos: string; ms?: number; write: number; read: number; gapS?: number; after?: string }
export interface Jump { pos: string; increase: number; cause?: string; label?: string }

interface Open { at?: number; last?: number; calls: number; waits: number; label?: string; pending: Map<string, number>; top?: { chars: number; pos: string; label: string } }

export class ContextUse {
  readonly uses: CallUse[] = [];
  readonly fill = new Map<string, number>();
  readonly replay = new Map<string, number>();
  private readonly live = new Map<string, number>();
  readonly rewrites: Rewrite[] = [];
  readonly jumps: Jump[] = [];
  private pending = new Map<string, number>();
  private top?: { chars: number; pos: string; label: string };
  private readonly open = new Map<string, Open>();
  private prev?: CallUse & { last?: number; label?: string };

  /** A text that entered the context after the current model call began. */
  /** `part` names the instruction the text is, when it is one. */
  enter(source: string, chars: number, pos: string, label: string, part = ""): void {
    const key = part === "" ? source : `${source}\0${part}`;
    this.pending.set(key, (this.pending.get(key) ?? 0) + chars);
    if (!this.top || chars > this.top.chars) this.top = { chars, pos, label };
  }

  /** A record of the model call `key`. Its context holds what came before its first record. */
  seen(key: string, ms: number | undefined, call?: { wait: boolean; label: string }): void {
    let o = this.open.get(key);
    if (!o) {
      this.open.set(key, (o = { calls: 0, waits: 0, pending: this.pending, ...(this.top ? { top: this.top } : {}), ...(ms !== undefined ? { at: ms } : {}) }));
      this.pending = new Map();
      this.top = undefined;
    }
    if (ms !== undefined) o.last = ms;
    if (call) { o.calls += 1; if (call.wait) o.waits += 1; o.label = call.label; }
  }

  /** Time of the first record of a model call, while it is known. */
  startOf(key: string): number | undefined {
    return this.open.get(key)?.at;
  }

  usage(key: string, pos: string, u: { ctx: number; cacheRead: number; cacheWrite: number; out: number }): void {
    this.seen(key, undefined);
    const o = this.open.get(key)!;
    const use: CallUse = { pos, ...u, calls: 0, waits: 0, ...(o.at !== undefined ? { ms: o.at } : {}) };
    this.uses.push(use);
    this.byKey.set(key, use);
    const p = this.prev;
    if (!p) this.first(u.ctx, o.pending);
    else {
      this.grow(u.ctx - p.ctx, p.out, o.pending);
      if (u.ctx > p.ctx) this.jumps.push({ pos, increase: u.ctx - p.ctx, ...(o.top ? { cause: o.top.pos, label: o.top.label } : {}) });
      if (u.cacheWrite >= REWRITE_MIN && u.cacheWrite >= REWRITE_SHARE * u.ctx && u.cacheRead < REWRITE_SHARE * p.ctx) {
        const from = p.last ?? p.ms;
        this.rewrites.push({
          pos, ...(o.at !== undefined ? { ms: o.at } : {}), write: u.cacheWrite, read: u.cacheRead, ...(from !== undefined && o.at !== undefined ? { gapS: Math.round((o.at - from) / 1000) } : {}),
          ...(p.label !== undefined ? { after: p.label } : {}),
        });
      }
    }
    const total = [...this.live.values()].reduce((a, b) => a + b, 0);
    for (const [k, n] of this.live) {
      const now = total > 0 ? (n * u.ctx) / total : 0;
      this.live.set(k, now);
      this.replay.set(k, (this.replay.get(k) ?? 0) + now);
    }
    this.prev = { ...use, ...(o.last !== undefined ? { last: o.last } : {}), ...(o.label !== undefined ? { label: o.label } : {}) };
  }

  private readonly byKey = new Map<string, CallUse>();

  private add(source: string, tokens: number): void {
    if (tokens <= 0) return;
    this.fill.set(source, (this.fill.get(source) ?? 0) + tokens);
    this.live.set(source, (this.live.get(source) ?? 0) + tokens);
  }

  private first(ctx: number, pending: Map<string, number>): void {
    const known = [...pending.values()].reduce((a, b) => a + b, 0) / CHARS_PER_TOKEN;
    const scale = known > ctx ? ctx / known : 1;
    for (const [s, n] of pending) this.add(s, (n / CHARS_PER_TOKEN) * scale);
    this.add(FIRST_CALL, ctx - known * scale);
  }

  private grow(delta: number, prevOut: number, pending: Map<string, number>): void {
    if (delta <= 0) return;
    const chars = [...pending.values()].reduce((a, b) => a + b, 0);
    const own = Math.min(delta, prevOut);
    this.add(MODEL_OUTPUT, own);
    if (chars === 0) return this.add(UNKNOWN, delta - own);
    for (const [s, n] of pending) this.add(s, ((delta - own) * n) / chars);
  }

  /** Call counts are complete only once every record of the thread was read. */
  close(): void {
    for (const [key, u] of this.byKey) { const o = this.open.get(key)!; u.calls = o.calls; u.waits = o.waits; }
    this.open.clear();
    this.byKey.clear();
  }

  /** `<minutes>m:<context>K` at even steps over the calls, first and last included. */
  timeline(startMs: number | undefined): string {
    const n = this.uses.length;
    const at = new Set<number>();
    for (let i = 0; i < SAMPLES && n > 0; i++) at.add(Math.round((i * (n - 1)) / (SAMPLES - 1)));
    return [...at].map((i) => {
      const u = this.uses[i]!;
      const min = u.ms !== undefined && startMs !== undefined ? `${Math.round((u.ms - startMs) / 60000)}m:` : "";
      return `${min}${Math.round(u.ctx / 1000)}K`;
    }).join(" ");
  }
}
