/** Session stores are never modified: bytes, modification times and the file list stay as they were. NFR-TRNS-0001.AC1. */
import { afterAll, describe, expect, it } from "vitest";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { Thread, textBlock, toolUse, usage, writeClaudeSession } from "../../../fixtures/transcript/claude.js";
import { buildStateDb, sqliteAvailable } from "../../../fixtures/transcript/cursor.js";
import { MARKER, allSubcommands, buildSessions, call } from "./helpers.js";

function snapshot(root: string): string {
  const out: string[] = [];
  const walk = (d: string): void => {
    for (const n of fs.readdirSync(d).sort()) {
      const p = path.join(d, n);
      const st = fs.statSync(p);
      if (st.isDirectory()) { out.push(`${p}/`); walk(p); }
      else out.push(`${p}:${st.size}:${st.mtimeMs}:${crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex")}`);
    }
  };
  walk(root);
  return out.join("\n");
}

const ALL = { include_sqlite: true, include_subagent_meta: true, include_tool_results: true, include_workspace_meta: true };
const cleanups: Array<() => void> = [];
afterAll(() => cleanups.forEach((c) => c()));

describe("read-only (NFR-TRNS-0001.AC1)", () => {
  it("extract, dig and lookup with every include switch on leave all five stores untouched", async () => {
    const sessions = buildSessions();
    cleanups.push(() => sessions.forEach((s) => s.cleanup()));
    for (const s of sessions) {
      const before = snapshot(s.root);
      const out = await allSubcommands(s, ALL);
      for (const [name, r] of Object.entries(out)) expect(r.ok, `${s.label} ${name}: ${r.error}`).toBe(true);
      expect(snapshot(s.root), s.label).toBe(before);
    }
  });

  it("a Claude session with subagent meta and persisted output files is untouched with the switches on", async () => {
    const kid = new Thread(true, "aa11").prompt("kid task").tick(1).assistant("k1", [textBlock("hi")], usage(1, 1, 0, 1));
    const main = new Thread().prompt("p").tick(1).assistant("m1", [toolUse("t1", "Agent", {})], usage(1, 1, 0, 1)).tick(1).result("t1", "done");
    const s = writeClaudeSession({ main, subs: [{ agentId: "aa11", thread: kid, meta: { agentType: "explore" } }], toolResults: { "t.txt": "persisted text" } });
    cleanups.push(s.cleanup);
    const before = snapshot(s.dir);
    for (const sub of ["extract", "dig", "lookup"]) {
      const r = await call({ subcommand: sub, agent: "claude", path: s.main, area: "main", query: "done", ...ALL });
      expect(r.ok, r.error).toBe(true);
    }
    expect(snapshot(s.dir)).toBe(before);
  });

  it("a Cursor session with its state database named by sqlite_path creates no -wal or -shm and changes nothing", async () => {
    if (!(await sqliteAvailable())) return;
    const sessions = buildSessions();
    const cursor = sessions.find((s) => s.label === "cursor")!;
    cleanups.push(() => sessions.forEach((s) => s.cleanup()));
    const id = path.basename(cursor.path, ".jsonl");
    const db = await buildStateDb([{ id, model: "model-x", contextPct: 12.5, tools: [{ result: "ok" }] }]);
    db.close(true);
    cleanups.push(db.cleanup);
    const dbDir = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-ro-db-"));
    cleanups.push(() => fs.rmSync(dbDir, { recursive: true, force: true }));
    const copy = path.join(dbDir, "state.vscdb");
    fs.copyFileSync(db.file, copy);
    const beforeDb = snapshot(dbDir);
    const beforeSession = snapshot(cursor.root);
    const r = await call({ subcommand: "extract", agent: "cursor", path: cursor.path, ...ALL, sqlite_path: copy });
    expect(r.ok, r.error).toBe(true);
    expect((r.result?.["session"] as { sqlite?: { model?: string } }).sqlite?.model).toBe("model-x");
    for (const sub of ["dig", "lookup"]) expect((await call({ subcommand: sub, agent: "cursor", path: cursor.path, area: "main", query: MARKER, ...ALL, sqlite_path: copy })).ok).toBe(true);
    expect(snapshot(dbDir)).toBe(beforeDb);
    expect(fs.readdirSync(dbDir)).toEqual(["state.vscdb"]);
    expect(snapshot(cursor.root)).toBe(beforeSession);
  });
});
