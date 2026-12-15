/** Bounded list kept sorted by a numeric key, largest first; the first seen wins a tie. */
export class TopList<T> {
  readonly items: T[] = [];
  /** Everything offered, kept or not. */
  total = 0;

  constructor(private readonly max: number, private readonly key: (x: T) => number) {}

  push(x: T): void {
    this.total += 1;
    const k = this.key(x);
    const last = this.items[this.items.length - 1];
    if (this.items.length >= this.max && last !== undefined && k <= this.key(last)) return;
    let i = this.items.length;
    while (i > 0 && this.key(this.items[i - 1] as T) < k) i -= 1;
    this.items.splice(i, 0, x);
    if (this.items.length > this.max) this.items.pop();
  }
}

/** 64-bit hash of a string as 16 hex digits (two 32-bit mixes). Identical calls are keyed by this, never by their text. */
export function hash64(s: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9747b28c;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x85ebca6b);
    h2 ^= h2 >>> 13;
  }
  return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
}
