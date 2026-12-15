/** Sidecar values travel from discovery to the extract session block (contract patch: SessionFiles.sqlite / workspace). FR-TRNS-0021, 0022. */
import { afterEach, describe, expect, it } from "vitest";
import { OverviewBuilder, effectiveTable } from "../../../../src/commands/transcript/engine/overview.js";
import { discoverSession } from "../../../../src/commands/transcript/session/files.js";
import { copilotCliDialect } from "../../../../src/commands/transcript/dialects/copilot-cli.js";
import type { ResolvedSession } from "../../../../src/commands/transcript/session/resolve.js";
import { transcriptToolDef } from "../../../../src/commands/transcript/index.js";
import { CliLog, cid, oracleShapedCli, tmp, vsLog, vsPaths, vsRequest, writeVsJsonl, type Tmp } from "../../../fixtures/transcript/copilot.js";
import { paramsFor, run } from "./copilot-helpers.js";
import { expandNotRecorded } from "../../../fixtures/transcript/warnings.js";

let t: Tmp;
afterEach(() => t?.cleanup());

describe("sidecar values reach the session block", () => {
  it("discoverSession forwards workspace and sqlite from the dialect's discovery", async () => {
    t = tmp();
    const file = new CliLog(cid(1)).start().write(t.dir, "name: n\nclient_name: c\n");
    const p = paramsFor(file, { include_workspace_meta: true });
    const fake = { ...copilotCliDialect, discover: async (...a: Parameters<typeof copilotCliDialect.discover>) => ({ ...(await copilotCliDialect.discover(...a)), sqlite: { model: "m-x", tool_results: 2 } }) };
    const r = { dialect: fake, path: file } as unknown as ResolvedSession;
    const d = await discoverSession({ ...r, warnings: [] }, p);
    expect(d.workspace).toEqual({ name: "n", client: "c" });
    expect(d.sqlite).toEqual({ model: "m-x", tool_results: 2 });
  });

  it("extract's session block carries sqlite and workspace when given, and omits them otherwise", async () => {
    t = tmp();
    const file = new CliLog(cid(2)).start().user("x").write(t.dir);
    const ran = await run(file);
    const base = {
      state: ran.state, files: ran.files, params: ran.opened.params, table: effectiveTable(copilotCliDialect.table, ran.opened.params),
      sessionId: cid(2), dialectId: "copilot-cli" as const,
    };
    const without = new OverviewBuilder(base).session();
    expect(without.sqlite).toBeUndefined();
    expect(without.workspace).toBeUndefined();
    const withBoth = new OverviewBuilder({ ...base, sqlite: { model: "m-x", context_pct: 12 }, workspace: { name: "n" } }).session();
    expect(withBoth.sqlite).toEqual({ model: "m-x", context_pct: 12 });
    expect(withBoth.workspace).toEqual({ name: "n" });
  });
});

describe("extract reports the switch-supplied session values not recorded (0023.AC3)", () => {
  const extract = async (file: string, agent: string, over: Record<string, unknown> = {}) =>
    (await transcriptToolDef.run({ subcommand: "extract", agent, path: file, ...over } as never)) as unknown as { ok: boolean; result: { warnings: Array<{ code: string; message: string }> } };
  const names = (r: { result: { warnings: Array<{ code: string; message: string }> } }): string[] =>
    expandNotRecorded(r.result.warnings).filter((w) => w.code === "not_recorded").map((w) => w.message.split(" ")[0] as string);

  it("copilot CLI: session_name, summary and client name the switch; the switch silences them", async () => {
    t = tmp();
    const file = new CliLog(cid(3)).start().user("x").write(t.dir);
    const off = await extract(file, "copilot");
    for (const m of ["session_name", "summary", "client"]) expect(names(off)).toContain(m);
    expect(expandNotRecorded(off.result.warnings).find((w) => w.message.startsWith("client "))?.message).toContain("include_workspace_meta");
    const on = await extract(file, "copilot", { include_workspace_meta: true });
    for (const m of ["session_name", "summary", "client"]) expect(names(on)).not.toContain(m);
  });
  it("copilot VS Code: workspace_folder is reported, session_name is not (no switch supplies it)", async () => {
    t = tmp();
    const file = writeVsJsonl(vsPaths(t.dir), cid(13), vsLog(cid(13), [vsRequest({ id: "a", ts: 0 })]));
    expect(names(await extract(file, "copilot"))).toContain("workspace_folder");
    expect(names(await extract(file, "copilot", { include_workspace_meta: true }))).not.toContain("workspace_folder");
    expect(names(await extract(file, "copilot"))).not.toContain("session_name");
  });
});

describe("extract carries the format's own session token sum (0068.AC3)", () => {
  it("session.tokens is the sum of the shutdown segments and stats.tokens the sum of the thread rows; none without a shutdown", async () => {
    t = tmp();
    const file = oracleShapedCli().write(t.dir);
    const r = (await transcriptToolDef.run({ subcommand: "extract", agent: "copilot", path: file } as never)) as unknown as
      { ok: boolean; result: { session: { tokens?: Record<string, number>; context_snapshot?: number }; stats?: { tokens?: Record<string, number> }; threads: Array<{ tokens?: Array<Record<string, number | string>> }> } };
    expect(r.ok).toBe(true);
    expect(r.result.session.tokens).toEqual({ input: 22, cache_read: 220, cache_write: 20, output: 550 });
    expect(r.result.session.context_snapshot).toBe(900);
    // stats.tokens is the sum of the thread rows, never the shutdown totals (F1)
    const rows: Record<string, number> = {};
    for (const th of r.result.threads) for (const u of th.tokens ?? []) for (const [k, v] of Object.entries(u)) if (typeof v === "number") rows[k] = (rows[k] ?? 0) + v;
    expect(r.result.stats?.tokens).toEqual(rows);
    const none = (await transcriptToolDef.run({ subcommand: "extract", agent: "copilot", path: new CliLog(cid(5)).start().user("x").write(t.dir) } as never)) as unknown as
      { result: { session: { tokens?: unknown } } };
    expect(none.result.session.tokens).toBeUndefined();
  });
});
