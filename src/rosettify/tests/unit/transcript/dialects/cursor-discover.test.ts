/** Cursor dialect: sniff, main file, subagent discovery, ids. FR-TRNS-0012, 0015, 0016, 0017. */
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { cursorDialect, mainFileIn, stemOf, subagentsDirOf } from "../../../../src/commands/transcript/dialects/cursor.js";
import { createRegistry } from "../../../../src/commands/transcript/dialects/index.js";
import { TranscriptError } from "../../../../src/commands/transcript/errors.js";
import { WarningSink } from "../../../../src/commands/transcript/engine/warnings.js";
import { openSession } from "../../../../src/commands/transcript/session/files.js";
import { CursorThread, SESSION_ID, dynamicTask, stamp, subId } from "../../../fixtures/transcript/cursor.js";
import { paramsFor, writeAndTrack } from "./cursor-helpers.js";

const registry = createRegistry([cursorDialect]);

describe("cursor sniff (FR-TRNS-0016)", () => {
  it("matches a first record with role user or assistant and a message content list, or a turn_ended", () => {
    expect(cursorDialect.classify({ role: "user", message: { content: [] } }, "x.jsonl")).toBe("match");
    expect(cursorDialect.classify({ role: "assistant", message: { content: [{ type: "text", text: "a" }] } }, "x.jsonl")).toBe("match");
    expect(cursorDialect.classify({ type: "turn_ended", status: "success" }, "x.jsonl")).toBe("match");
  });
  it("does not match other stores or malformed first records (0016.AC1)", () => {
    expect(cursorDialect.classify({ type: "user", message: { role: "user", content: [] } }, "x.jsonl")).toBeNull();
    expect(cursorDialect.classify({ type: "session_meta", payload: {} }, "x.jsonl")).toBeNull();
    expect(cursorDialect.classify({ role: "user", message: {} }, "x.jsonl")).toBeNull();
    expect(cursorDialect.classify({ role: "tool", message: { content: [] } }, "x.jsonl")).toBeNull();
    expect(cursorDialect.classify(undefined, "x.jsonl")).toBeNull();
    expect(cursorDialect.classify("text", "x.jsonl")).toBeNull();
  });
  it("answers agent_mismatch naming claude for a Claude record", async () => {
    const s = writeAndTrack(new CursorThread().raw({ type: "user", message: { role: "user", content: "hi" } }));
    const claudeLike = { ...cursorDialect, id: "claude" as const, classify: (f: unknown) => ((f as { type?: string })?.type === "user" ? ("match" as const) : null) };
    const r = await openSession(paramsFor(s.main), createRegistry([cursorDialect, claudeLike]));
    expect(r).toBeInstanceOf(TranscriptError);
    expect((r as TranscriptError).code).toBe("agent_mismatch");
  });
  it("uses the file stem as session id (0012)", () => {
    expect(cursorDialect.sessionId({}, `/x/${SESSION_ID}/${SESSION_ID}.jsonl`)).toBe(SESSION_ID);
  });
});

describe("cursor main file (FR-TRNS-0017)", () => {
  it("names the main file and parent thread of a file under <id>/subagents/", () => {
    const sub = `/store/agent-transcripts/${SESSION_ID}/subagents/${subId(1)}.jsonl`;
    expect(cursorDialect.mainFileOf(sub, {})).toEqual({ main: `/store/agent-transcripts/${SESSION_ID}/${SESSION_ID}.jsonl`, parentThread: SESSION_ID });
    expect(cursorDialect.mainFileOf(`/store/agent-transcripts/${SESSION_ID}/${SESSION_ID}.jsonl`, {})).toBeNull();
  });
  it("answers not_main_file with the main file for a subagent file (0017.AC1)", async () => {
    const s = writeAndTrack(new CursorThread().prompt("p"), [new CursorThread().prompt("q")]);
    const r = await openSession(paramsFor(s.subs[0] as string), registry);
    expect(r).toBeInstanceOf(TranscriptError);
    expect((r as TranscriptError).code).toBe("not_main_file");
    expect((r as TranscriptError).detail).toContain(s.main);
  });
  it("is separator-aware: a Windows path resolves with path.win32 (NFR-PORT-0001)", () => {
    const sub = `C:\\Users\\u\\.cursor\\projects\\p\\agent-transcripts\\${SESSION_ID}\\subagents\\${subId(1)}.jsonl`;
    const got = mainFileIn(path.win32, sub);
    expect(got).toEqual({ main: `C:\\Users\\u\\.cursor\\projects\\p\\agent-transcripts\\${SESSION_ID}\\${SESSION_ID}.jsonl`, parentThread: SESSION_ID });
    expect(mainFileIn(path.win32, got!.main)).toBeUndefined();
    expect(subagentsDirOf(path.win32, got!.main)).toBe(`C:\\Users\\u\\.cursor\\projects\\p\\agent-transcripts\\${SESSION_ID}\\subagents`);
    expect(stemOf(`C:\\x\\${SESSION_ID}.jsonl`, path.win32)).toBe(SESSION_ID);
  });
});

describe("cursor discovery (FR-TRNS-0015, 0050)", () => {
  it("lists the main file and every subagent file, each subagent parented to the main thread by folder nesting", async () => {
    const subs = Array.from({ length: 12 }, (_, i) => new CursorThread().prompt(`task ${i}`, { stamp: stamp("Oct", 2 + (i % 3), 2026, `${(i % 9) + 1}:05 AM`) }).say("done"));
    const main = new CursorThread().prompt("go");
    for (let i = 0; i < 12; i++) main.assistant([dynamicTask(`do ${i}`)]);
    const s = writeAndTrack(main, subs);
    const opened = await openSession(paramsFor(s.main));
    expect(opened).not.toBeInstanceOf(TranscriptError);
    const d = (opened as Exclude<typeof opened, TranscriptError>).discovered;
    expect(d.files.map((f) => f.kind)).toEqual(["main", ...Array(12).fill("subagent")]);
    expect(d.threads).toHaveLength(13);
    expect(d.threads[0]).toMatchObject({ nativeId: SESSION_ID, files: [0] });
    expect(d.threads[0]?.parent).toBeUndefined();
    expect(d.threads.slice(1).every((t) => t.parent === SESSION_ID)).toBe(true);
    expect(d.threads.slice(1).map((t) => t.nativeId)).toEqual(Array.from({ length: 12 }, (_, i) => subId(i + 1)).sort());
    expect(d.threads[1]?.start).toBeDefined();
    expect(d.warnings).toEqual([]);
  });
  it("lists only the main file when there is no subagents folder entry", async () => {
    const s = writeAndTrack(new CursorThread().prompt("go"));
    const d = (await openSession(paramsFor(s.main))) as Exclude<Awaited<ReturnType<typeof openSession>>, TranscriptError>;
    expect(d.discovered.files).toHaveLength(1);
    expect(d.discovered.threads.map((t) => t.nativeId)).toEqual([SESSION_ID]);
  });
  it("leaves the thread start out when the head has no timestamp tag", async () => {
    const s = writeAndTrack(new CursorThread().prompt("go"), [new CursorThread().prompt("q")]);
    const d = (await openSession(paramsFor(s.main))) as Exclude<Awaited<ReturnType<typeof openSession>>, TranscriptError>;
    expect(d.discovered.threads.every((t) => t.start === undefined)).toBe(true);
  });
  it("discovers without reading any SQLite database by default (0020.AC1)", async () => {
    const s = writeAndTrack(new CursorThread().prompt("go"));
    const w = new WarningSink();
    const found = await cursorDialect.discover(s.main, paramsFor(s.main), w);
    expect((found as { sqlite?: unknown }).sqlite).toBeUndefined();
    expect(w.list()).toEqual([]);
  });
});
