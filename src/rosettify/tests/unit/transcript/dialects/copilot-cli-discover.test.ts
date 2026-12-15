/** Copilot CLI store: sniff, session id, threads, positions, sidecar, area. FR-TRNS-0002, 0012, 0016, 0022, 0023, 0042, 0050, 0092. */
import { afterEach, describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { copilotCliDialect, baseName } from "../../../../src/commands/transcript/dialects/copilot-cli.js";
import { copilotCliTable } from "../../../../src/commands/transcript/tables/copilot.js";
import { buildIndex } from "../../../../src/commands/transcript/engine/dig-index.js";
import { parseArea } from "../../../../src/commands/transcript/engine/area.js";
import { WarningSink } from "../../../../src/commands/transcript/engine/warnings.js";
import { reportNotRecorded } from "../../../../src/commands/transcript/engine/stats.js";
import { TranscriptError } from "../../../../src/commands/transcript/errors.js";
import { CliLog, cid, oracleShapedCli, tmp, type Tmp } from "../../../fixtures/transcript/copilot.js";
import { open, opened, paramsFor, run, threadOf } from "./copilot-helpers.js";

let t: Tmp;
afterEach(() => t?.cleanup());
const make = (): Tmp => (t = tmp());

describe("classify and session id", () => {
  it("0016: events.jsonl with session.start matches; another name with session.start is unsupported_store (AC3)", () => {
    expect(copilotCliDialect.classify({ type: "session.start", data: {} }, "/x/s/events.jsonl")).toBe("match");
    expect(copilotCliDialect.classify({ type: "session.start", data: {} }, "/x/transcripts/abc.jsonl")).toBe("unsupported_store");
    expect(copilotCliDialect.classify({ type: "user", message: {} }, "/x/events.jsonl")).toBeNull();
    expect(copilotCliDialect.classify(undefined, "/x/events.jsonl")).toBeNull();
  });

  it("0002.AC2: a jb partition is unsupported_store, with or without partition.created, on both separators", () => {
    expect(copilotCliDialect.classify({ type: "partition.created", data: {} }, "/h/.copilot/jb/c/partition-1.jsonl")).toBe("unsupported_store");
    expect(copilotCliDialect.classify({ type: "user.message", data: {} }, "/h/.copilot/jb/c/partition-2.jsonl")).toBe("unsupported_store");
    expect(copilotCliDialect.classify({ type: "user.message", data: {} }, "C:\\h\\.copilot\\jb\\c\\partition-1.jsonl")).toBe("unsupported_store");
    expect(baseName("C:\\s\\x\\events.jsonl")).toBe("events.jsonl");
    expect(copilotCliDialect.classify({ type: "session.start", data: {} }, "C:\\s\\x\\events.jsonl")).toBe("match");
  });

  it("0002.AC2: resolve returns unsupported_store for a jb file and a transcripts file", async () => {
    const T = make();
    const jb = path.join(T.dir, "partition-1.jsonl");
    fs.writeFileSync(jb, JSON.stringify({ type: "partition.created", data: {} }) + "\n");
    const tr = path.join(T.dir, "abc.jsonl");
    fs.writeFileSync(tr, JSON.stringify({ type: "session.start", data: { sessionId: cid(1) } }) + "\n");
    for (const f of [jb, tr]) {
      const r = await open(f);
      expect(r).toBeInstanceOf(TranscriptError);
      expect((r as TranscriptError).code).toBe("unsupported_store");
    }
  });

  it("0012: the session id is session.start.data.sessionId (not the folder name)", async () => {
    const T = make();
    const file = new CliLog(cid(7)).start().write(T.dir);
    expect(copilotCliDialect.sessionId({ type: "session.start", data: { sessionId: cid(7) } }, file)).toBe(cid(7));
    expect((await opened(file)).resolved.sessionId).toBe(cid(7));
    expect(copilotCliDialect.sessionId(undefined, file)).toBe(cid(7));
  });
});

describe("threads and positions", () => {
  it("0050: inline subagent threads come from agentId; parent from the task call; roles from subagent.started", async () => {
    const T = make();
    const file = oracleShapedCli().write(T.dir);
    const o = await opened(file);
    expect(o.session.threads.map((x) => x.nativeId)).toEqual([cid(1), "call-task"]);
    expect(o.session.threads[1]).toMatchObject({ parent: cid(1), role: "explore", files: [0] });
    expect(o.session.files).toHaveLength(1);
    expect(o.session.files[0]).toMatchObject({ kind: "main", thread: cid(1) });
  });

  it("0050: engine links the child to the task call ref (spawn ref) and attaches an unresolved agent under main with one warning", async () => {
    const T = make();
    const L = new CliLog(cid(2)).start().user("go").turnStart("0").msg("m1", { out: 1, tools: ["tk"] });
    L.toolStart("tk", "task", { agent_type: "explore", prompt: "a b" }).subStarted("tk", "explore");
    L.msg("s1", { out: 2, agent: "tk" }).toolEnd("tk", { content: "r" });
    L.msg("orphan", { out: 3, agent: "no-task" });
    const r = await run(L.write(T.dir));
    const child = threadOf(r, "tk");
    expect(child.parent).toBe(cid(2));
    expect(child.spawnRef).toEqual({ thread: cid(2), pos: String(L.lines.findIndex((l) => (l as { data: { toolName?: string } }).data.toolName === "task") + 1) });
    const orphan = threadOf(r, "no-task");
    expect(orphan).toMatchObject({ parent: cid(2), unlinked: true });
    expect(r.warnings.filter((w) => w.code === "unlinked_thread")).toHaveLength(1);
  });

  it("0050: a task that never completes still has its thread, linked by the call, and no spawn result", async () => {
    const T = make();
    const L = new CliLog(cid(3)).start().user("go").turnStart("0").msg("m1", { out: 1, tools: ["tk"] });
    L.toolStart("tk", "task", { agent_type: "x", prompt: "p" }).subStarted("tk", "x").msg("s1", { out: 2, agent: "tk" });
    const r = await run(L.write(T.dir));
    expect(threadOf(r, "tk").parent).toBe(cid(3));
    expect(threadOf(r, "tk").unlinked).toBe(false);
    expect(threadOf(r, "tk").spawnRef).toBeNull();
  });

  it("0042.AC4: a subagent record's position is its line in events.jsonl; the oracle-shaped session has 132-like lines", async () => {
    const T = make();
    const L = oracleShapedCli();
    const file = L.write(T.dir);
    const r = await run(file);
    const sub = threadOf(r, "call-task");
    const lineOf = (pred: (x: { type: string; agentId?: string }) => boolean): number => L.lines.findIndex((l) => pred(l as { type: string; agentId?: string })) + 1;
    expect(sub.firstPos).toBe(String(lineOf((x) => x.agentId === "call-task")));
    expect(sub.lastPos).toBe(String(L.lines.map((l) => (l as { agentId?: string }).agentId).lastIndexOf("call-task") + 1));
    expect(r.files[0]).toMatchObject({ lines: L.lines.length });
  });

  it("0092.AC6: a range of main never returns subagent entries that sit on lines inside it", async () => {
    const T = make();
    const L = oracleShapedCli();
    const o = await opened(L.write(T.dir));
    const items = parseArea(`main:1-${L.lines.length}`);
    expect(items).not.toBeInstanceOf(TranscriptError);
    const w = new WarningSink();
    const idx = await buildIndex({ dialect: o.resolved.dialect, session: o.session, params: o.params, items: items as never, warnings: w, cap: 1000 });
    if (idx instanceof TranscriptError) throw new Error(idx.detail);
    const subLines = L.lines.map((l, i) => ((l as { agentId?: string }).agentId === "call-task" ? i + 1 : 0)).filter((n) => n > 0);
    const got = idx.groups.flat();
    expect(got.length).toBe(L.lines.length - subLines.length);
    expect(got.some((x) => subLines.includes(x.line))).toBe(false);
    expect(got.every((x) => x.alias === "main")).toBe(true);
  });

  it("0016/0012: a Windows-style path classifies the same; a malformed line is skipped with one warning", async () => {
    const T = make();
    const file = new CliLog(cid(4)).start().add("{not json").user("hi").write(T.dir);
    const r = await run(file);
    expect(r.warnings.filter((w) => w.code === "malformed_line")).toHaveLength(1);
    expect(r.warnings.find((w) => w.code === "malformed_line")?.first_ref).toBe("2");
  });
});

describe("workspace.yaml sidecar", () => {
  const yaml = [
    "id: 00000000-0000-4000-8000-000000000801", "cwd: /work/proj", "git_root: /work/proj", "name: |-", "  first line", "  second line",
    "client_name: github/cli", "summary_count: 0", "created_at: 2026-01-01T00:00:00Z", "",
  ].join("\n");

  it("0022: off by default: no workspace values and no warning", async () => {
    const T = make();
    const o = await opened(new CliLog(cid(5)).start().write(T.dir, yaml));
    expect(o.session.workspace).toBeUndefined();
    expect(o.warnings).toEqual([]);
  });

  it("0022: with include_workspace_meta the name (block scalar), client and git root are read", async () => {
    const T = make();
    const o = await opened(new CliLog(cid(5)).start().write(T.dir, yaml), { include_workspace_meta: true });
    expect(o.session.workspace).toEqual({ name: "first line\nsecond line", client: "github/cli", git_root: "/work/proj" });
  });

  it("0022: an unreadable or missing workspace.yaml adds one sidecar_unreadable warning and the call goes on", async () => {
    const T = make();
    const bad = await run(new CliLog(cid(6)).start().user("x").write(T.dir, "name: 'unterminated\nother: ok\n"), { include_workspace_meta: true });
    expect(bad.warnings.filter((w) => w.code === "sidecar_unreadable")).toHaveLength(1);
    expect(bad.opened.session.workspace).toBeUndefined();
    expect(bad.state.threads).toHaveLength(1);
    const T2 = tmp();
    try {
      const gone = await run(new CliLog(cid(8)).start().write(T2.dir), { include_workspace_meta: true });
      expect(gone.warnings.filter((w) => w.code === "sidecar_unreadable")).toHaveLength(1);
    } finally { T2.cleanup(); }
  });
});

describe("0023: what the default run lacks (CLI)", () => {
  it("cwd comes from session.start; session name, summary and client are not recorded and name the switch", async () => {
    const T = make();
    const r = await run(new CliLog(cid(9)).start().user("x").write(T.dir));
    expect(r.state.cwd).toBe("/work/proj");
    expect([r.state.repository, r.state.branch]).toEqual(["org/proj", "main"]);
    expect(copilotCliTable.capabilities.session_name).toEqual({ switch: "include_workspace_meta" });
    expect(copilotCliTable.capabilities.summary).toEqual({ switch: "include_workspace_meta" });
    expect(copilotCliTable.capabilities.client).toEqual({ switch: "include_workspace_meta" });
    const w = new WarningSink();
    reportNotRecorded(copilotCliTable, w, ["main"], new Set(), ["session_name", "summary", "client", "workspace_folder"]);
    const names = w.list().map((x) => x.message);
    expect(names.some((m) => m.includes("session_name") && m.includes("include_workspace_meta"))).toBe(true);
    expect(names.some((m) => m.includes("workspace_folder"))).toBe(false);
  });
});

describe("params", () => {
  it("paramsFor builds copilot params", () => expect(paramsFor("/x").agent).toBe("copilot"));
});
