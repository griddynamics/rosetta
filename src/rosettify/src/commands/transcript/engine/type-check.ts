/** Unknown record types, one warning per (path, value) (FR-TRNS-0037). */
import { unknownTypeMessage } from "../errors.js";
import type { AgentTable, EntryFacts, RawEntry } from "../dialects/types.js";
import type { Warnings } from "../types.js";

/** `alias` is the alias of the thread holding the record, for the first ref. */
export function checkTypes(table: AgentTable, warnings: Warnings, alias: string, e: RawEntry, facts: readonly EntryFacts[]): void {
  const seen = new Set<string>();
  for (const f of facts) {
    for (const [path, value] of f.discriminators) {
      if (table.knownTypes[path]?.[value] !== undefined || seen.has(`${path}\0${value}`)) continue;
      seen.add(`${path}\0${value}`);
      warnings.add({
        code: "unknown_type", message: unknownTypeMessage(path, value), key: `${path}\0${value}`,
        first_ref: `${alias}:${e.pos}`, count: 1,
      });
    }
  }
}
