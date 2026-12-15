/**
 * Area membership for counts (FR-TRNS-0072, 0074.AC4). Pure.
 * No area: everything is in. A whole-thread item takes every position of that thread. Positions of
 * different families cannot be ordered here (mixed Codex forms): they count as inside, like the
 * area grammar does; the physical-key check happens after the read (AN section 3.3, 0092).
 */
import type { AreaItem } from "../types.js";
import { comparePos } from "./positions.js";

export type InArea = (alias: string, pos: string) => boolean;

export const everything: InArea = () => true;

export function areaFilter(items: readonly AreaItem[] | undefined): InArea {
  if (!items || items.length === 0) return everything;
  return (alias, pos) =>
    items.some((it) => {
      if (it.alias !== alias) return false;
      if (it.from === undefined) return true;
      if (it.to === undefined) return it.from === pos;
      const lo = comparePos(it.from, pos);
      const hi = comparePos(pos, it.to);
      return (lo === null || lo <= 0) && (hi === null || hi <= 0);
    });
}
