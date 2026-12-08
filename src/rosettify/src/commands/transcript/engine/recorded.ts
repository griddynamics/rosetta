/** One rule for "the format does not record it" (FR-TRNS-0070): a field of an unrecorded metric is left out, never given as 0. */
import type { AgentTable, Metric } from "../dialects/types.js";

export const isRecorded = (t: AgentTable, m: Metric): boolean => t.capabilities[m] === "recorded";

/**
 * A failed count is shown when the format records call failures and the count says something: a format that records them for
 * some tools only (`failureKinds`) cannot say "none failed" at 0 (it may be a tool it does not cover), so a 0 is left out there (FR-TRNS-0070, 0073).
 */
export const failuresShown = (t: AgentTable, n: number): boolean =>
  isRecorded(t, "per_call_failures") && (t.failureKinds === undefined || n > 0);

/** The fields when the metric is recorded, else nothing; spread it into a row. */
export const whenRecorded = <T extends object>(t: AgentTable, m: Metric, fields: T): T | Record<string, never> =>
  isRecorded(t, m) ? fields : {};

/**
 * Failure fields the format leaves out, each with its reason, so a reader says "not recorded" and never 0 or none
 * (FR-TRNS-0070, 0073, 0078, 0109). `calls` are the in-area calls of the tool kinds whose failures the format records
 * (`failureKinds`), `failed` how many of them failed; both matter only for such a format. Undefined: every field is recorded.
 */
export function failureGaps(t: AgentTable, calls: number, failed: number): Record<string, string> | undefined {
  if (!isRecorded(t, "per_call_failures")) {
    const why = "not recorded: the format records no per-call failure";
    return { failed_calls: why, failure_runs: why, failure_signatures: why, "event_refs.failed_call": why, "facets.failed_tool": why };
  }
  if (t.failureKinds === undefined) return undefined;
  const kinds = t.failureKinds.join(", ");
  const base = `the format records call failures only for ${kinds} tool parts (${calls} in the area, ${failed} failed)`;
  return {
    ...(failed === 0 ? { failed_calls: `not recorded for other tools: ${base}` } : {}),
    failure_runs: `not recorded: ${base}; runs of consecutive failed calls over all tools cannot be counted`,
    ...(calls === 0 ? {
      failure_signatures: `not recorded: no ${kinds} tool part in the area; ${base}`,
      "event_refs.failed_call": `not recorded: no ${kinds} tool part in the area; ${base}`,
      "facets.failed_tool": `not recorded: no ${kinds} tool part in the area; ${base}`,
    } : {}),
  };
}
