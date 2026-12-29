/** JSON schemas of the probe input item and the probe result rows (FR-TRNS-0097, 0098). Plain literals; schemas.ts composes them. */

type Schema = Record<string, unknown>;

const str: Schema = { type: "string" };
const num: Schema = { type: "number" };
const strList: Schema = { type: "array", items: str };
const verdict: Schema = { type: "string", enum: ["pass", "fail", "not_recorded"] };
const scope: Schema = { type: "string", enum: ["session", "thread"] };

/** One probe object; the dict entry `TranscriptProbe` is this schema. */
export const probeSchema: Schema = {
  type: "object",
  properties: {
    id: str, pattern: str, regex: { type: "boolean" }, tool: str, role: str,
    area: { oneOf: [str, strList] }, kind: str, min: { type: "integer" }, max: { type: "integer" }, before: str, after: str,
    order_scope: scope,
  },
  required: ["id", "pattern"],
};

export const probeOutputShapes: Record<"ProbeRow" | "ProbeOrder" | "ProbeSummary", Schema> = {
  ProbeRow: {
    type: "object",
    properties: {
      id: str, verdict, not_exercised: { type: "boolean" }, count: num, first_ref: str, last_ref: str, threads: strList, threads_more: num, order: { $ref: "ProbeOrder" }, reason: str,
    },
    required: ["id", "verdict", "count", "threads"],
  },
  ProbeOrder: {
    type: "object",
    properties: {
      scope, self_ref: str, other_ref: str,
      per_thread: {
        type: "array",
        items: {
          type: "object",
          properties: { thread: str, self_ref: str, other_ref: str, holds: { type: "boolean" } },
          required: ["thread", "self_ref", "other_ref", "holds"],
        },
      },
      per_thread_more: num,
    },
    required: ["scope"],
  },
  ProbeSummary: { type: "object", properties: { pass: num, fail: num, not_recorded: num, not_exercised: num }, required: ["pass", "fail", "not_recorded"] },
};
