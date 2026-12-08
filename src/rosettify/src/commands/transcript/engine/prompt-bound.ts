/**
 * Bounds a turn prompt when the analyzer stores it (NFR-TRNS-0002): the raw prompt of every turn would keep
 * its whole text (or content-block tree) alive for the run. The overview-level rendering is computed once, copied into
 * fresh strings (no substring keeps a parent line alive), and its descriptor refs are bound at output, when the aliases
 * are final.
 */
import type { AgentTable } from "../dialects/types.js";
import type { Params } from "../types.js";
import { OmissionTally, render } from "./render.js";

/** Ref placeholder inside stored descriptors; replaced by `bindPromptRef`. */
const REF_HOLE = "\u0000ref";

export function boundPrompt(prompt: unknown, table: AgentTable, params: Params): unknown {
  const r = render(prompt, { level: "overview", table, params, ref: REF_HOLE, type: "prompt", omissions: new OmissionTally() });
  // a fresh copy: strings that passed through render unchanged may be slices of the raw line
  return r === undefined ? undefined : JSON.parse(JSON.stringify(r));
}

/** The stored prompt with its descriptor refs set to `ref`. */
export function bindPromptRef(v: unknown, ref: string): unknown {
  if (Array.isArray(v)) return v.map((x) => bindPromptRef(x, ref));
  if (v === null || typeof v !== "object") return v;
  const o = v as Record<string, unknown>;
  const d = o["$descriptor"] as Record<string, unknown> | undefined;
  if (d && d["ref"] === REF_HOLE) return { $descriptor: { ...d, ref } };
  return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, bindPromptRef(x, ref)]));
}
