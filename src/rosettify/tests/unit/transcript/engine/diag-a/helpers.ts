import type { AgentTable, Metric } from "../../../../../src/commands/transcript/dialects/types.js";
import type { PathClass } from "../../../../../src/commands/transcript/types.js";
import { fakeDialect, fakeTable, type FakeRec, type FakeThread } from "../../../../fixtures/transcript/fake-dialect.js";
import { runState, type Over, type Ran } from "../state/helpers.js";

export const ALL_DIAG: Metric[] = ["tool_output_chars", "context_jumps", "time_breakdown", "cache_reuse", "assistant_text"];

/** Fake table with the diagnostics A metrics recorded, a few call roles and one notification kind. */
export function diagTable(recorded: Metric[] = ALL_DIAG, extra: Partial<AgentTable> = {}): AgentTable {
  const t = fakeTable();
  for (const m of recorded) t.capabilities[m] = "recorded";
  t.callRoles = {
    wait_agent: "wait", AskQuestion: "ask_user", "shell:sleep": "sleep", list_agents: "status", update_plan: "plan",
  };
  t.notificationKinds = ["task-notification"];
  return Object.assign(t, extra);
}

export async function runDiag(
  records: Array<FakeRec | string> | FakeThread[], over: Over & { table?: AgentTable; classes?: PathClass[] } = {},
): Promise<Ran> {
  const threads: FakeThread[] = records.length > 0 && typeof records[0] === "object" && "id" in (records[0] as object) && "records" in (records[0] as object)
    ? (records as FakeThread[])
    : [{ id: "main", records: records as Array<FakeRec | string> }];
  const { table, classes, ...rest } = over;
  return runState(threads, {
    ...rest,
    dialect: rest.dialect ?? fakeDialect(table ?? diagTable()),
    params: { ...(classes ? { path_classes: classes } : {}), ...rest.params },
  });
}

export const main = (r: Ran) => r.state.threads.find((t) => t.isMain)!;
export const iso = (s: number): string => new Date(Date.UTC(2026, 0, 1, 0, 0, 0) + s * 1000).toISOString();
