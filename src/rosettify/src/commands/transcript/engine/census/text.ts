/** Text form of a stats result (FR-TRNS-0138): one line per row, cells separated by ` | `; the rows and the paging of the JSON form. */
import type { StatsResult, StatsTableShown } from "../../output-types.js";

const cell = (v: unknown): string => (v === null || v === undefined ? "-" : typeof v === "object" ? JSON.stringify(v) : String(v).replace(/\s+/g, " "));
const isTable = (v: unknown): v is StatsTableShown => typeof v === "object" && v !== null && Array.isArray((v as StatsTableShown).rows);

export function asText(r: StatsResult): string {
  const out: string[] = [];
  for (const [name, v] of Object.entries(r)) {
    if (isTable(v)) {
      out.push(`## ${name} (${v.rows.length} of ${v.total})${v.more !== undefined ? ` more: ${v.more}` : ""}`, v.cols.join(" | "), ...v.rows.map((x) => x.map(cell).join(" | ")));
    } else if (Array.isArray(v)) {
      if (v.length > 0) out.push(`## ${name}`, ...v.map((x) => (typeof x === "object" && x !== null && "message" in x ? `${cell((x as { code?: string }).code)}: ${cell(x.message)}` : cell(x))));
    } else if (typeof v === "object" && v !== null) {
      out.push(`## ${name}`, ...Object.entries(v).map(([k, x]) => `${k}: ${cell(x)}`));
    } else out.push(cell(v));
  }
  return out.join("\n");
}
