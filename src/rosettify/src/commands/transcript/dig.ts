/**
 * dig delegate (FR-TRNS-0090-0092): session opening, pass 1 (index), pass 2 (emit). The `hooks` argument lets a test
 * act between the two passes (a line appended there must not appear, D11).
 */
import type { RunEnvelope } from "../../registry/types.js";
import { ok } from "../../shared/envelope.js";
import { parseArea } from "./engine/area.js";
import { emitDig } from "./engine/dig-emit.js";
import { buildIndex } from "./engine/dig-index.js";
import { WarningSink } from "./engine/warnings.js";
import { OUTPUT_CEILING } from "./engine/page.js";
import { TranscriptError } from "./errors.js";
import type { DigResult } from "./output-types.js";
import { openSession } from "./session/files.js";
import type { Params } from "./types.js";

export interface DigHooks {
  afterPass1?: () => void | Promise<void>;
}

/** One entry renders to at least this many bytes, so no group needs more than budget / MIN_ENTRY_BYTES + 2 entries. */
const MIN_ENTRY_BYTES = 40;

export async function cmdDig(p: Params, hooks: DigHooks = {}): Promise<RunEnvelope<DigResult>> {
  const s = await openSession(p);
  if (s instanceof TranscriptError) return s.toEnvelope();
  const { resolved, discovered } = s;
  const items = parseArea(p.area ?? []);
  if (items instanceof TranscriptError) return items.toEnvelope();
  const warnings = new WarningSink();
  for (const w of discovered.warnings) warnings.add({ ...w, key: w.message });
  // no output is over the ceiling: a larger budget_bytes is lowered to it (FR-TRNS-0100)
  if (p.budget_bytes > OUTPUT_CEILING) {
    warnings.add({ code: "budget_clamped", message: `budget_bytes ${p.budget_bytes} lowered to the output ceiling ${OUTPUT_CEILING}`, key: "budget_clamped" });
    p = { ...p, budget_bytes: OUTPUT_CEILING };
  }
  const index = await buildIndex({
    dialect: resolved.dialect, session: discovered, params: p, items, warnings,
    cap: Math.ceil(p.budget_bytes / MIN_ENTRY_BYTES) + 2,
  });
  if (index instanceof TranscriptError) return index.toEnvelope();
  await hooks.afterPass1?.();
  const level = p.level === "full" ? "full" : "truncated";
  return ok(await emitDig({ dialect: resolved.dialect, params: p, items, index, warnings, level }));
}
