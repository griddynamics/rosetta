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
