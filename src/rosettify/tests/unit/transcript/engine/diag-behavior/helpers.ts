import type { Metric } from "../../../../../src/commands/transcript/dialects/types.js";
import type { FakeRec } from "../../../../fixtures/transcript/fake-dialect.js";
import { diagTable } from "../diag-usage/helpers.js";

export { diagTable, main, runDiag } from "../diag-usage/helpers.js";

export const ALL_B: Metric[] = [
  "interrupt", "rejected_call", "mid_turn_message", "permission_denial", "hook_block", "hook_context",
  "agent_definition", "fork_mode",
];
export const tableB = (recorded: Metric[] = ALL_B) => diagTable(recorded);

/** A call record with extra call fields. */
export const call = (id: string, tool: string, call: object = {}, extra: Partial<FakeRec> = {}): FakeRec => ({
  type: "call", id, tool, kind: "other", x: { call: call as never }, ...extra,
});
export const result = (id: string, res: object = {}, extra: Partial<FakeRec> = {}): FakeRec => ({
  type: "result", id, x: { result: res as never }, ...extra,
});
export const prompt = (text = "p"): FakeRec => ({ type: "prompt", text });
/** The shell source a shell-heuristic artifact of each op carries (FR-TRNS-0081): a cat read, a `>` write, a `sed -i` edit, a `>>` append. */
export const VIA: Record<string, string> = { read: "cat", write: ">", edit: "sed -i", append: ">>", create: "mkdir", delete: "rm" };
export const art = (op: string, value: string, method = "native") =>
  ({ kind: "file", value, op, method, ...(method === "shell-heuristic" && VIA[op] ? { via: VIA[op] } : {}) }) as never;
