/** Claude dialect: sniff, main file, sessions files, sidecars. FR-TRNS-0012, 0015, 0016, 0017, 0022, 0023. */
import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { claudeDialect, mainFileIn } from "../../../../src/commands/transcript/dialects/claude.js";
import { createRegistry } from "../../../../src/commands/transcript/dialects/index.js";
import { TranscriptError } from "../../../../src/commands/transcript/errors.js";
import { resolveParams } from "../../../../src/commands/transcript/params.js";
import { openSession } from "../../../../src/commands/transcript/session/files.js";
import { metaOf, metaPathOf, persistedKind, readSubagentMetas, toolResultsDir } from "../../../../src/commands/transcript/session/sidecars/claude.js";
import { WarningSink } from "../../../../src/commands/transcript/engine/warnings.js";
import { type ClaudeSession, Thread, textBlock, toolUse, usage, writeClaudeSession } from "../../../fixtures/transcript/claude.js";

const registry = createRegistry([claudeDialect]);

const made: ClaudeSession[] = [];
afterEach(() => made.splice(0).forEach((s) => s.cleanup()));
const write = (...a: Parameters<typeof writeClaudeSession>): ClaudeSession => {
  const s = writeClaudeSession(...a);
  made.push(s);
  return s;
};
const params = (p: string, over: object = {}) => resolveParams({ subcommand: "extract", agent: "claude", path: p, ...over }, "extract");

function small(): Thread {
  return new Thread().noise("last-prompt").prompt("hello").assistant("m1", [textBlock("hi")], usage(1, 0, 0, 2));
}

describe("claude sniff and main file", () => {
  it("matches a first record whose type is in the table, including bookkeeping first records (0016)", () => {
    for (const type of ["last-prompt", "queue-operation", "custom-title", "mode", "user", "attachment"]) {
      expect(claudeDialect.classify({ type }, "x.jsonl")).toBe("match");
    }
  });
  it("does not match other stores or malformed first records (0016.AC1)", () => {
    expect(claudeDialect.classify({ type: "session_meta" }, "x.jsonl")).toBeNull();
    expect(claudeDialect.classify(undefined, "x.jsonl")).toBeNull();
    expect(claudeDialect.classify({ type: 7 }, "x.jsonl")).toBeNull();
  });
  it("answers agent_mismatch naming codex for a Codex rollout (0016.AC1)", async () => {
    const s = write({ main: new Thread() });
    fs.writeFileSync(s.main, JSON.stringify({ type: "session_meta", payload: {} }) + "\n");
    // the codex dialect is a placeholder until S5: a stand-in that sniffs session_meta
    const codexLike = { ...claudeDialect, id: "codex" as const, classify: (f: unknown) => ((f as { type?: string })?.type === "session_meta" ? ("match" as const) : null) };
    const r = await openSession(params(s.main), createRegistry([claudeDialect, codexLike]));
    expect(r).toBeInstanceOf(TranscriptError);
    expect((r as TranscriptError).code).toBe("agent_mismatch");
    expect((r as TranscriptError).detail).toContain("codex");
  });
  it("uses the file stem as session id (0012)", () => {
    expect(claudeDialect.sessionId({}, path.join("a", "b", "abc-123.jsonl"))).toBe("abc-123");
  });
  it("derives the main file of a subagent file, posix and Windows (0017.AC1)", () => {
    expect(mainFileIn(path, "/p/proj/sid/subagents/agent-x.jsonl")).toBe("/p/proj/sid.jsonl");
    expect(mainFileIn(path.win32, "C:\\p\\proj\\sid\\subagents\\agent-x.jsonl")).toBe("C:\\p\\proj\\sid.jsonl");
    expect(mainFileIn(path, "/p/proj/sid.jsonl")).toBeUndefined();
    expect(claudeDialect.mainFileOf("/p/proj/sid/subagents/agent-x.jsonl", {})).toEqual({ main: "/p/proj/sid.jsonl" });
    expect(claudeDialect.mainFileOf("/p/proj/sid.jsonl", { type: "user" })).toBeNull();
    // a sidechain record outside a subagents folder: not a main file, nothing to derive
    expect(claudeDialect.mainFileOf("/p/other/x.jsonl", { type: "user", isSidechain: true })).toEqual({});
  });
  it("returns not_main_file with the main path for a subagent file (0017.AC1)", async () => {
    const sub = new Thread(true, "aa11").plain("task");
    const s = write({ main: small(), subs: [{ agentId: "aa11", thread: sub }] });
    const r = await openSession(params(s.subFile("aa11")), registry);
    expect(r).toBeInstanceOf(TranscriptError);
    expect((r as TranscriptError).code).toBe("not_main_file");
    expect((r as TranscriptError).detail).toContain(s.main);
  });
});

describe("claude session files", () => {
  it("lists the main file and every subagent file, nested ones included, in one flat folder (0012.AC1, 0015)", async () => {
    const s = write({
      main: small(),
      subs: [
        { agentId: "ab22", thread: new Thread(true, "ab22").plain("two") },
        { agentId: "aa11", thread: new Thread(true, "aa11").plain("one") },
      ],
    });
    const o = await openSession(params(s.main), registry);
    if (o instanceof TranscriptError) throw new Error(o.detail);
    const d = o.discovered;
    expect(d.files.map((f) => [f.index, f.kind, f.thread])).toEqual([[0, "main", s.sessionId], [1, "subagent", "aa11"], [2, "subagent", "ab22"]]);
    expect(d.files.every((f) => f.bytes > 0)).toBe(true);
    expect(d.threads.map((t) => t.nativeId)).toEqual([s.sessionId, "aa11", "ab22"]);
    expect(d.heads).toHaveLength(3);
    expect(d.threads[1]?.start).toBe(new Date(Date.parse("2026-01-01T00:00:00.000Z")).toISOString());
  });
  it("FR-TRNS-0015.AC1: a session with 97 subagent files lists 98 files with sizes and reports 98 threads", async () => {
    const subs = Array.from({ length: 97 }, (_, i) => {
      const id = `a${String(i).padStart(3, "0")}`;
      return { agentId: id, thread: new Thread(true, id).plain(`task ${i}`) };
    });
    const s = write({ main: small(), subs });
    const o = await openSession(params(s.main), registry);
    if (o instanceof TranscriptError) throw new Error(o.detail);
    expect(o.discovered.files).toHaveLength(98);
    expect(o.discovered.files.every((f) => f.bytes > 0)).toBe(true);
    expect(o.discovered.threads).toHaveLength(98);
    expect(new Set(o.discovered.threads.map((t) => t.nativeId)).size).toBe(98);
  });
  it("finds no subagent for a session without a subagents folder", async () => {
    const s = write({ main: small() });
    const o = await openSession(params(s.main), registry);
    if (o instanceof TranscriptError) throw new Error(o.detail);
    expect(o.discovered.threads).toHaveLength(1);
  });
  it("ignores files in subagents/ that are not agent-*.jsonl", async () => {
    const s = write({ main: small(), subs: [{ agentId: "aa11", thread: new Thread(true, "aa11").plain("one"), meta: { agentType: "t" } }] });
    const o = await openSession(params(s.main, { include_subagent_meta: true }), registry);
    if (o instanceof TranscriptError) throw new Error(o.detail);
    expect(o.discovered.files).toHaveLength(2);
  });
});

describe("claude sidecars", () => {
  const sub = (id: string) => new Thread(true, id).plain("task");
  it("reads meta only when include_subagent_meta is set; the meta model alias never replaces message.model (0022.AC1, 0020)", async () => {
    const meta = { agentType: "reviewer", description: "d", spawnDepth: 1, finished: true, requestShape: "background", toolUseId: "toolu_1", model: "opus" };
    const s = write({ main: small(), subs: [{ agentId: "aa11", thread: sub("aa11"), meta }] });
    const off = await openSession(params(s.main), registry);
    const on = await openSession(params(s.main, { include_subagent_meta: true }), registry);
    if (off instanceof TranscriptError || on instanceof TranscriptError) throw new Error("open failed");
    expect(off.discovered.threads[1]?.meta).toBeUndefined();
    expect(on.discovered.threads[1]?.meta).toEqual(meta);
    expect(on.discovered.threads[1]?.role).toBe("reviewer");
  });
  it("adds one warning and returns the rest when a meta.json is not valid JSON (0022.AC4)", async () => {
    const s = write({
      main: small(),
      subs: [
        { agentId: "aa11", thread: sub("aa11"), meta: "{not json" },
        { agentId: "ab22", thread: sub("ab22"), meta: { agentType: "x" } },
        { agentId: "ac33", thread: sub("ac33") },
      ],
    });
    const o = await openSession(params(s.main, { include_subagent_meta: true }), registry);
    if (o instanceof TranscriptError) throw new Error(o.detail);
    const w = o.discovered.warnings.filter((x) => x.code === "sidecar_unreadable");
    expect(w).toHaveLength(1);
    expect(w[0]?.count).toBe(2);
    expect(o.discovered.threads.map((t) => t.role)).toEqual([undefined, undefined, "x", undefined]);
  });
  it("keeps only typed meta values", () => {
    expect(metaOf({ agentType: 1, spawnDepth: "2", finished: "yes", description: "d", extra: 1 })).toEqual({ description: "d" });
    expect(metaOf(null)).toEqual({});
    expect(metaPathOf(path.join("d", "agent-x.jsonl"))).toBe(path.join("d", "agent-x.meta.json"));
  });
  it("reads no meta for no files", async () => {
    expect(await readSubagentMetas([], new WarningSink())).toEqual([]);
  });
  it("tells a persisted output inside the session's tool-results folder from one outside (0022.AC3)", () => {
    const main = path.join("/p", "proj", "sid.jsonl");
    const dir = toolResultsDir(main);
    expect(dir).toBe(path.join("/p", "proj", "sid", "tool-results"));
    expect(persistedKind(dir, path.join(dir, "toolu_1.txt"))).toBe("inside");
    expect(persistedKind(dir, path.join("/private", "tmp", "x", "tasks", "t.output"))).toBe("outside");
    expect(persistedKind(dir, path.join(dir, "..", "other.txt"))).toBe("outside");
    expect(persistedKind(dir, dir)).toBe("outside");
    expect(persistedKind(path.win32.join("C:\\p\\sid\\tool-results"), "C:\\p\\sid\\tool-results\\a.txt", path.win32)).toBe("inside");
    expect(persistedKind("C:\\p\\sid\\tool-results", "D:\\x\\a.txt", path.win32)).toBe("outside");
  });
  it("declares the sidecar-backed metrics as switches (0023)", () => {
    const c = claudeDialect.table.capabilities;
    expect(c.spawn_depth).toEqual({ switch: "include_subagent_meta" });
    expect(c.finished).toEqual({ switch: "include_subagent_meta" });
    expect(c.request_shape).toEqual({ switch: "include_subagent_meta" });
    expect(c.persisted_output).toEqual({ switch: "include_tool_results" });
  });
  it("uses an unknown tool_use only as plain data in a fixture", () => {
    expect(toolUse("t", "Read", { file_path: "/a" })).toMatchObject({ type: "tool_use" });
  });
});

describe("claude subagent entries that are not regular files", () => {
  it("a dangling symlink and a folder named agent-*.jsonl are skipped with a warning, not thrown", async () => {
    const t = new Thread().prompt("go").tick(1).assistant("m1", [textBlock("hi")], usage(1, 1, 0, 1));
    const s = writeClaudeSession({ main: t, subs: [{ agentId: "ok1", thread: new Thread(true, "ok1").plain("task").tick(1).assistant("k1", [textBlock("x")], usage(1, 1, 0, 1)) }] });
    made.push(s);
    const sub = path.dirname(s.subFile("ok1"));
    fs.symlinkSync(path.join(sub, "nowhere.jsonl"), path.join(sub, "agent-dangling.jsonl"));
    fs.mkdirSync(path.join(sub, "agent-folder.jsonl"));
    const o = await openSession(resolveParams({ subcommand: "extract", agent: "claude", path: s.main } as never, "extract"));
    if (o instanceof TranscriptError) throw new Error(o.detail);
    expect(o.discovered.files.map((f) => path.basename(f.path))).toEqual([`${s.sessionId}.jsonl`, "agent-ok1.jsonl"]);
    expect(o.discovered.warnings).toContainEqual(expect.objectContaining({ code: "anomaly", count: 2, message: expect.stringContaining("not a regular file") }));
  });
});
