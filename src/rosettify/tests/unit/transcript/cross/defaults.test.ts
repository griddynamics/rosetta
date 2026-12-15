/** The default run reads the transcript files only; a URL is a recorded artifact, never a request. FR-TRNS-0020.AC1, 0080.AC3. */
import { afterAll, describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { Thread, textBlock, toolUse, usage, writeClaudeSession } from "../../../fixtures/transcript/claude.js";
import { call, buildSessions } from "./helpers.js";

const cleanups: Array<() => void> = [];
afterAll(() => cleanups.forEach((c) => c()));

describe("no other source is read unless its switch is set (FR-TRNS-0020.AC1)", () => {
  it("a broken subagent meta file and a missing persisted-output folder cause no sidecar warning with the switches off, and one with them on", async () => {
    const kid = new Thread(true, "aa11").prompt("kid task").tick(1).assistant("k1", [textBlock("hi")], usage(1, 1, 0, 1));
    const main = new Thread().prompt("p").tick(1).assistant("m1", [toolUse("t1", "Agent", {})], usage(1, 1, 0, 1)).tick(1).result("t1", "done");
    const s = writeClaudeSession({ main, subs: [{ agentId: "aa11", thread: kid, meta: "{not json" }] });
    cleanups.push(s.cleanup);
    const off = await call({ subcommand: "extract", agent: "claude", path: s.main });
    expect((off.result?.["warnings"] as Array<{ code: string }>).filter((w) => w.code === "sidecar_unreadable")).toEqual([]);
    expect((off.result?.["session"] as { files: Array<{ path: string }> }).files.every((f) => f.path.endsWith(".jsonl"))).toBe(true);
    const on = await call({ subcommand: "extract", agent: "claude", path: s.main, include_subagent_meta: true });
    expect((on.result?.["warnings"] as Array<{ code: string }>).filter((w) => w.code === "sidecar_unreadable")).toHaveLength(1);
  });

  it("a Cursor extract names no sqlite value and no sqlite warning with the switch off, even when sqlite_path is set to a missing file", async () => {
    const sessions = buildSessions();
    cleanups.push(() => sessions.forEach((x) => x.cleanup()));
    const cursor = sessions.find((x) => x.label === "cursor")!;
    const missing = path.join(cursor.root, "no-such.vscdb");
    const off = await call({ subcommand: "extract", agent: "cursor", path: cursor.path, sqlite_path: missing });
    expect((off.result?.["warnings"] as Array<{ code: string }>).some((w) => w.code === "sqlite_unavailable")).toBe(false);
    expect((off.result?.["session"] as { sqlite?: unknown }).sqlite).toBeUndefined();
    const on = await call({ subcommand: "extract", agent: "cursor", path: cursor.path, sqlite_path: missing, include_sqlite: true });
    expect((on.result?.["warnings"] as Array<{ code: string }>).filter((w) => w.code === "sqlite_unavailable")).toHaveLength(1);
    expect(fs.existsSync(missing)).toBe(false);
  });
});

describe("a URL is recorded, never fetched (FR-TRNS-0080.AC3)", () => {
  it("a curl call to a refused local port is listed as a url artifact, and the call finishes at once with no error or warning about the network", async () => {
    const url = "http://127.0.0.1:9/never-fetched";
    const t = new Thread().prompt("p").tick(1).assistant("m1", [toolUse("t1", "Bash", { command: `curl -s ${url}` })], usage(1, 1, 0, 1)).tick(1).result("t1", "ok");
    const s = writeClaudeSession({ main: t });
    cleanups.push(s.cleanup);
    const started = Date.now();
    const dig = await call({ subcommand: "dig", agent: "claude", path: s.main, area: "main:2" });
    const ex = await call({ subcommand: "extract", agent: "claude", path: s.main });
    expect(Date.now() - started).toBeLessThan(5000);
    expect(JSON.stringify(dig.result)).toContain(`"kind":"url","value":"${url}"`);
    expect(ex.ok).toBe(true);
    expect((ex.result?.["warnings"] as Array<{ message: string }>).some((w) => /ECONN|network|fetch/i.test(w.message))).toBe(false);
  });
});
