/** Cursor SQLite source: switch, location, read-only, WAL, unavailable reasons. FR-TRNS-0021, 0023, NFR-TRNS-0001. */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

// the rosettify logger writes to a file named by this variable; set before it is first loaded
const LOG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-log-"));
const LOG_FILE = path.join(LOG_DIR, "t.log");
const PRIOR_LOG = process.env["ROSETTIFY_LOG"];
process.env["ROSETTIFY_LOG"] = LOG_FILE;

import { cursorDialect } from "../../../../src/commands/transcript/dialects/cursor.js";
import { WarningSink } from "../../../../src/commands/transcript/engine/warnings.js";
import { type SqliteModule, defaultDbPath, loadSqlite, openMode, readCursorSqlite } from "../../../../src/commands/transcript/session/sqlite.js";
import { CursorThread, SESSION_ID, type StateDb, buildStateDb, sqliteAvailable } from "../../../fixtures/transcript/cursor.js";
import { paramsFor, writeAndTrack } from "./cursor-helpers.js";

afterAll(() => {
  if (PRIOR_LOG === undefined) delete process.env["ROSETTIFY_LOG"];
  else process.env["ROSETTIFY_LOG"] = PRIOR_LOG;
  fs.rmSync(LOG_DIR, { recursive: true, force: true });
});
const has = await sqliteAvailable();
const made: StateDb[] = [];
const extra: string[] = [];
afterEach(() => {
  made.splice(0).forEach((d) => d.cleanup());
  extra.splice(0).forEach((d) => fs.rmSync(d, { recursive: true, force: true }));
});
const db = async (...a: Parameters<typeof buildStateDb>): Promise<StateDb> => {
  const d = await buildStateDb(...a);
  made.push(d);
  return d;
};
const tmp = (): string => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-cp-"));
  extra.push(d);
  return d;
};
const snapshot = (dir: string): string => fs.readdirSync(dir).sort().map((f) => `${f}:${fs.statSync(path.join(dir, f)).mtimeMs}`).join("|");
const real = async (): Promise<SqliteModule> => loadSqlite();
const read = (p: { include_sqlite: boolean; sqlite_path?: string }, over: Parameters<typeof readCursorSqlite>[3] = {}) => {
  const w = new WarningSink();
  return readCursorSqlite(SESSION_ID, p, w, over).then((values) => ({ values, warnings: w.list() }));
};

const SESSION = {
  id: SESSION_ID, model: "model-x", contextPct: 59.4, createdAt: Date.parse("2026-03-01T10:00:00Z"), lastUpdatedAt: Date.parse("2026-03-01T12:30:00Z"),
  tools: [{ result: "ok" }, { result: "ok" }, { result: "bad", error: "boom" }, { status: "error" }, { result: "" }],
};

describe("location (FR-TRNS-0021)", () => {
  it("defaults to the Cursor global storage on macOS only", () => {
    expect(defaultDbPath("darwin", "/home/u")).toBe(path.join("/home/u", "Library", "Application Support", "Cursor", "User", "globalStorage", "state.vscdb"));
    expect(defaultDbPath("linux", "/home/u")).toBeUndefined();
    expect(defaultDbPath("win32", "C:\\Users\\u")).toBeUndefined();
  });
  it("warns 'no database location' on Linux and Windows without sqlite_path, and never loads the module (0021.AC5)", async () => {
    for (const platform of ["linux", "win32"] as const) {
      const load = vi.fn(real);
      const r = await read({ include_sqlite: true }, { platform, load });
      expect(r.values).toBeUndefined();
      expect(r.warnings).toHaveLength(1);
      expect(r.warnings[0]).toMatchObject({ code: "sqlite_unavailable" });
      expect(r.warnings[0]?.message).toContain("no database location");
      expect(load).not.toHaveBeenCalled();
    }
  });
  it("lets sqlite_path override the location on every OS", async () => {
    if (!has) return;
    const d = await db([SESSION]);
    for (const platform of ["linux", "win32", "darwin"] as const) {
      const r = await read({ include_sqlite: true, sqlite_path: d.file }, { platform, home: "/nowhere" });
      expect(r.values?.model).toBe("model-x");
    }
  });
});

describe("switch and runtime (FR-TRNS-0021)", () => {
  it("does nothing and loads nothing when include_sqlite is false (0021.AC4)", async () => {
    const load = vi.fn(real);
    const r = await read({ include_sqlite: false, sqlite_path: "/x/state.vscdb" }, { load });
    expect(r).toEqual({ values: undefined, warnings: [] });
    expect(load).not.toHaveBeenCalled();
  });
  it("warns once and returns no values when node:sqlite cannot be loaded (0021.AC2)", async () => {
    const r = await read({ include_sqlite: true, sqlite_path: "/x/state.vscdb" }, { load: () => Promise.reject(new Error("needs --experimental-sqlite")) });
    expect(r.values).toBeUndefined();
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]?.message).toContain("node:sqlite is not available");
  });
  it("sends a warning raised while the module loads to the log, never to stderr, and restores process.emitWarning", async () => {
    const original = process.emitWarning;
    const seen: string[] = [];
    const err = vi.spyOn(process.stderr, "write");
    await loadSqlite((m) => seen.push(m), async () => { process.emitWarning("experimental"); process.emitWarning(new Error("as error")); return {} as SqliteModule; });
    expect(seen).toEqual(["experimental", "as error"]);
    expect(process.emitWarning).toBe(original);
    await expect(loadSqlite(() => undefined, () => Promise.reject(new Error("no")))).rejects.toThrow("no");
    expect(process.emitWarning).toBe(original);
    await loadSqlite(undefined, async () => { process.emitWarning("to the file"); return {} as SqliteModule; });
    await vi.waitFor(() => expect(fs.existsSync(LOG_FILE) && fs.readFileSync(LOG_FILE, "utf8")).toContain("to the file"));
    expect(err).not.toHaveBeenCalled();
    err.mockRestore();
  });
});

describe.skipIf(!has)("values (FR-TRNS-0021.AC1, AC3)", () => {
  it("reads model, context percent, created, updated and tool counts of the session", async () => {
    const d = await db([SESSION, { id: "other", model: "m2" }]);
    const r = await read({ include_sqlite: true, sqlite_path: d.file });
    expect(r.warnings).toEqual([]);
    expect(r.values).toEqual({
      model: "model-x", context_pct: 59.4, created: "2026-03-01T10:00:00.000Z", updated: "2026-03-01T12:30:00.000Z", tool_results: 3, tool_errors: 2,
    });
  });
  it("falls back to composerData when the header row is missing, and omits what is absent", async () => {
    const d = await db([{ id: SESSION_ID, model: "m", header: false }]);
    const r = await read({ include_sqlite: true, sqlite_path: d.file });
    expect(r.values).toEqual({ model: "m" });
  });
  it("opens the database with readOnly true, and a read-only handle refuses a write (0021.AC3)", async () => {
    const d = await db([SESSION]);
    const opens: Array<{ location: string; options: unknown }> = [];
    const mod = await real();
    const spy: SqliteModule = { DatabaseSync: class extends mod.DatabaseSync { constructor(location: string, options?: { readOnly?: boolean }) { super(location, options); opens.push({ location, options }); } } };
    await read({ include_sqlite: true, sqlite_path: d.file }, { load: async () => spy });
    expect(opens).toHaveLength(1);
    expect(opens[0]?.options).toEqual({ readOnly: true });
    const h = new mod.DatabaseSync(opens[0]!.location, { readOnly: true });
    expect(() => h.prepare("insert into cursorDiskKV (key, value) values ('k', 'v')").get()).toThrow(/readonly/i);
    h.close();
  });
});

describe.skipIf(!has)("unavailable reasons (FR-TRNS-0021)", () => {
  it("warns when the database holds no row for the session (21 of 337 ids had none)", async () => {
    const d = await db([{ id: "someone-else", model: "m" }]);
    const r = await read({ include_sqlite: true, sqlite_path: d.file });
    expect(r.values).toBeUndefined();
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]?.message).toContain("no row for the session");
  });
  it("warns when the file is missing or is not a Cursor database", async () => {
    const dir = tmp();
    const missing = await read({ include_sqlite: true, sqlite_path: path.join(dir, "none.vscdb") });
    expect(missing.warnings[0]?.message).toContain("cannot be read");
    const junk = path.join(dir, "junk.vscdb");
    fs.writeFileSync(junk, "not a database at all, just text of some length ".repeat(10));
    const bad = await read({ include_sqlite: true, sqlite_path: junk });
    expect(bad.values).toBeUndefined();
    expect(bad.warnings).toHaveLength(1);
    expect(fs.readdirSync(dir).sort()).toEqual(["junk.vscdb"]);
  });
  it("warns when the Cursor tables are missing", async () => {
    const mod = await real();
    const dir = tmp();
    const f = path.join(dir, "plain.vscdb");
    const w = new mod.DatabaseSync(f);
    w.prepare("create table other (a)").get();
    w.close();
    const r = await read({ include_sqlite: true, sqlite_path: f });
    expect(r.warnings[0]?.message).toContain("cannot be read");
  });
  it("omits the tool counts when the bubble scan fails", async () => {
    const d = await db([{ id: SESSION_ID, model: "m" }]);
    const mod = await real();
    const failing: SqliteModule = {
      DatabaseSync: class extends mod.DatabaseSync {
        override prepare(sql: string) { if (sql.includes("toolFormerData")) throw new Error("boom"); return super.prepare(sql); }
      },
    };
    const r = await read({ include_sqlite: true, sqlite_path: d.file }, { load: async () => failing });
    expect(r.values).toEqual({ model: "m" });
  });
});

describe.skipIf(!has)("no write near the store (NFR-TRNS-0001)", () => {
  const copyTo = (src: string, dir: string, names: string[]): string => {
    for (const n of names) fs.copyFileSync(path.join(path.dirname(src), n), path.join(dir, n));
    return path.join(dir, "state.vscdb");
  };

  it("reads a WAL database copied without -wal and -shm: no new file, no changed mtime", async () => {
    const d = await db([SESSION]);
    d.close(true);
    const dir = tmp();
    const copy = copyTo(d.file, dir, ["state.vscdb"]);
    expect(fs.readdirSync(dir)).toEqual(["state.vscdb"]);
    const before = snapshot(dir);
    const r = await read({ include_sqlite: true, sqlite_path: copy });
    expect(r.values?.model).toBe("model-x");
    expect(snapshot(dir)).toBe(before);
  });
  it("answers sqlite_unavailable, still writing nothing, when the copy lacks the WAL that held the data", async () => {
    const d = await db([SESSION]);
    const dir = tmp();
    expect(fs.existsSync(`${d.file}-wal`)).toBe(true);
    const copy = copyTo(d.file, dir, ["state.vscdb"]);
    const before = snapshot(dir);
    const r = await read({ include_sqlite: true, sqlite_path: copy });
    expect(r.values).toBeUndefined();
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toMatchObject({ code: "sqlite_unavailable" });
    expect(snapshot(dir)).toBe(before);
  });
  it("refuses a database that has only one of -wal and -shm, writing nothing", async () => {
    const d = await db([SESSION]);
    const dir = tmp();
    const copy = copyTo(d.file, dir, ["state.vscdb", "state.vscdb-wal"]);
    const before = snapshot(dir);
    const r = await read({ include_sqlite: true, sqlite_path: copy });
    expect(r.values).toBeUndefined();
    expect(r.warnings[0]?.message).toContain("only one of its -wal and -shm");
    expect(snapshot(dir)).toBe(before);
  });
  it("reads a live copy (both sidecars) and creates no other file", async () => {
    const d = await db([SESSION]);
    const dir = tmp();
    const copy = copyTo(d.file, dir, ["state.vscdb", "state.vscdb-wal", "state.vscdb-shm"]);
    const names = fs.readdirSync(dir).sort();
    const r = await read({ include_sqlite: true, sqlite_path: copy });
    expect(r.values?.model).toBe("model-x");
    expect(fs.readdirSync(dir).sort()).toEqual(names);
  });
  it("opens a non-WAL database as it is", async () => {
    const mod = await real();
    const dir = tmp();
    const f = path.join(dir, "rollback.vscdb");
    const w = new mod.DatabaseSync(f);
    w.prepare("create table t (a)").get();
    w.close();
    expect(openMode(f)).toEqual({ location: f, options: { readOnly: true } });
  });
});

describe.skipIf(!has)("through the dialect (FR-TRNS-0021.AC1, 0023.AC2)", () => {
  it("adds the values to the discovery result when the switch is on, and nothing when off", async () => {
    const d = await db([SESSION]);
    const s = writeAndTrack(new CursorThread().prompt("a"));
    const w = new WarningSink();
    const on = (await cursorDialect.discover(s.main, paramsFor(s.main, { include_sqlite: true, sqlite_path: d.file }), w)) as { sqlite?: { model?: string } };
    expect(on.sqlite?.model).toBe("model-x");
    expect(w.list()).toEqual([]);
    const off = (await cursorDialect.discover(s.main, paramsFor(s.main, { sqlite_path: d.file }), w)) as { sqlite?: unknown };
    expect(off.sqlite).toBeUndefined();
  });
  it("warns once and still discovers every file when the database is unavailable", async () => {
    const s = writeAndTrack(new CursorThread().prompt("a"), [new CursorThread().prompt("q")]);
    const w = new WarningSink();
    const found = await cursorDialect.discover(s.main, paramsFor(s.main, { include_sqlite: true, sqlite_path: path.join(s.root, "absent.vscdb") }), w);
    expect(found.files).toHaveLength(2);
    expect(w.list().map((x) => x.code)).toEqual(["sqlite_unavailable"]);
  });
});
