import { emptyTable, type AgentTable, type Metric } from "../../../../../src/commands/transcript/dialects/types.js";
import { parseArea } from "../../../../../src/commands/transcript/engine/area.js";
import { buildOverview, effectiveTable } from "../../../../../src/commands/transcript/engine/overview.js";
import type { Params } from "../../../../../src/commands/transcript/types.js";
import { FAKE_PARAMS, fakeDialect, fakeTable, type FakeRec, type FakeThread } from "../../../../fixtures/transcript/fake-dialect.js";
import { runState, type Over } from "../state/helpers.js";

/** The fake table with every metric recorded, minus the ones named. */
export function recordedTable(except: Metric[] = []): AgentTable {
  const t = fakeTable();
  for (const m of Object.keys(emptyTable().capabilities) as Metric[]) t.capabilities[m] = except.includes(m) ? "not_recorded" : "recorded";
  return t;
}

export async function overviewOf(threads: FakeThread[], over: Over & { table?: AgentTable } = {}) {
  const table = over.table ?? recordedTable();
  const params: Params = { ...FAKE_PARAMS, ...over.params };
  const r = await runState(threads, { ...over, dialect: fakeDialect(table) });
  const parsed = over.area === undefined ? undefined : parseArea(over.area);
  const area = Array.isArray(parsed) ? parsed : undefined;
  const ov = buildOverview({
    state: r.state, files: r.files, params, table: effectiveTable(table, params), sessionId: "sid", dialectId: "claude",
    ...(area ? { area } : {}),
  });
  return { ov, r };
}

export const rec = (r: FakeRec): FakeRec => r;
export const prompt = (text = "go", extra: Partial<FakeRec> = {}): FakeRec => ({ type: "prompt", text, ...extra });
export const call = (id: string, tool = "Read", extra: Partial<FakeRec> = {}): FakeRec => ({ type: "call", id, tool, kind: "other", ...extra });
export const result = (id: string, failed?: FakeRec["failed"]): FakeRec => ({ type: "result", id, ...(failed ? { failed } : {}) });
