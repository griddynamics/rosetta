/**
 * Streaming membership of entries in an `area` (FR-TRNS-0092), used by dig and lookup. Entries are fed in
 * physical order per thread. Positions of one family compare by `comparePos`; a range whose ends cannot be
 * ordered (a Codex `f<k>l<n>` against an ordinal) holds the entries between its two end entries; after the
 * read the end entries' physical keys must not be reversed (D6). Pure apart from its own state.
 */
import { TranscriptError } from "../errors.js";
import type { AreaItem, PhysKey } from "../types.js";
import { formatItem } from "./area.js";
import { comparePhys, comparePos } from "./positions.js";

class ItemMatcher {
  sawFrom = false;
  sawTo = false;
  fromKey?: PhysKey;
  toKey?: PhysKey;
  private open = false;
  private closed = false;

  constructor(readonly item: AreaItem) {}

  match(alias: string, pos: string, phys: PhysKey): boolean {
    const { from, to } = this.item;
    if (alias !== this.item.alias) return false;
    if (from === undefined) return true;
    if (pos === from) {
      this.sawFrom = true;
      this.fromKey = phys;
    }
    if (to === undefined) return pos === from;
    if (pos === to) {
      this.sawTo = true;
      this.toKey = phys;
    }
    const lo = comparePos(from, pos);
    const hi = comparePos(pos, to);
    if (lo !== null && hi !== null) return lo <= 0 && hi <= 0;
    if (!this.open && !this.closed && pos === from) this.open = true;
    if (!this.open) return false;
    if (pos === to) {
      this.open = false;
      this.closed = true;
    }
    return true;
  }
}

export class AreaMatcher {
  private readonly ms: ItemMatcher[];

  constructor(readonly items: readonly AreaItem[]) {
    this.ms = items.map((i) => new ItemMatcher(i));
  }

  /** Index of the first item holding the entry (every item sees every entry so range state stays right); -1 when none. */
  firstMatch(alias: string, pos: string, phys: PhysKey): number {
    let first = -1;
    this.ms.forEach((m, i) => {
      if (m.match(alias, pos, phys) && first < 0) first = i;
    });
    return first;
  }

  /** Positions the area names that no entry has: a single position, or an end of a range (D6). */
  missing(): string[] {
    const out: string[] = [];
    for (const m of this.ms) {
      const { alias, from, to } = m.item;
      if (from === undefined) continue;
      if (!m.sawFrom) out.push(`${alias}:${from}`);
      if (to !== undefined && to !== from && !m.sawTo) out.push(`${alias}:${to}`);
    }
    return [...new Set(out)];
  }

  /** A range whose end entries are in reverse physical order is `invalid_area` (D6). */
  reversed(): TranscriptError | null {
    for (const m of this.ms) {
      if (m.fromKey && m.toKey && comparePhys(m.fromKey, m.toKey) > 0) {
        return new TranscriptError("invalid_area", `${formatItem(m.item)} | range starts after its end`);
      }
    }
    return null;
  }
}
