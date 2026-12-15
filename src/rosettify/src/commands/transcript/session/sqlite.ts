/**
 * Cursor SQLite source (FR-TRNS-0021, NFR-TRNS-0001): session-level values from `state.vscdb`, read only, only when
 * `include_sqlite` is set. `node:sqlite` is loaded lazily; a warning it raises goes to the log, never to stderr.
 * Values are session level only: nothing here is attached to a JSONL entry (no bubble-to-line key is approved).
 * Schema (Cursor-internal, undocumented): table `composerHeaders` (column `composerId`, JSON `value` with
 * `contextUsagePercent`), table `cursorDiskKV` (`composerData:<id>` JSON with `modelConfig.modelName`; one
 * `bubbleId:<id>:<bubble>` row per bubble, with `toolFormerData`).
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import type { SqliteValues } from "../output-types.js";
import type { Warnings } from "../types.js";

export interface SqliteStatement {
  get(...args: unknown[]): unknown;
}
export interface SqliteDb {
  prepare(sql: string): SqliteStatement;
  close(): void;
}
export interface SqliteModule {
  DatabaseSync: new (location: string, options?: { readOnly?: boolean }) => SqliteDb;
}

export interface SqliteEnv {
  /** Loads `node:sqlite`; rejects when the module is absent or needs a runtime flag. */
  load?: () => Promise<SqliteModule>;
  platform?: NodeJS.Platform;
  home?: string;
  /** Receives runtime warnings raised while the module loads (default: the rosettify logger, a file). */
  log?: (message: string) => void;
}

export interface SqliteInput {
  include_sqlite: boolean;
  sqlite_path?: string;
}

/** The macOS default location (FR-TRNS-0021); other platforms have no verified default. */
export function defaultDbPath(platform: NodeJS.Platform, home: string, pm: Pick<typeof path, "join"> = path): string | undefined {
  return platform === "darwin" ? pm.join(home, "Library", "Application Support", "Cursor", "User", "globalStorage", "state.vscdb") : undefined;
}

const importSqlite = async (): Promise<SqliteModule> => {
  const spec = "node:sqlite"; // a variable: bundlers and test runners must not resolve it ahead of time
  return (await import(spec)) as SqliteModule;
};

async function toLogger(message: string): Promise<void> {
  const { logger } = await import("../../../shared/logger.js");
  logger.warn({ source: "node:sqlite" }, message);
}

/**
 * Loads `node:sqlite`, capturing runtime warnings into `log` (default: the rosettify logger, a file); the previous
 * `process.emitWarning` is always restored. `importer` is injectable for tests.
 */
export async function loadSqlite(
  log: (m: string) => void = (m) => void toLogger(m), importer: () => Promise<SqliteModule> = importSqlite,
): Promise<SqliteModule> {
  const original = process.emitWarning;
  process.emitWarning = ((w: string | Error): void => log(typeof w === "string" ? w : w.message)) as typeof process.emitWarning;
  try {
    return await importer();
  } finally {
    process.emitWarning = original;
  }
}

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const isoOf = (ms: number | undefined): string | undefined => (ms === undefined ? undefined : new Date(ms).toISOString());

const unavailable = (w: Warnings, reason: string): undefined => {
  w.add({ code: "sqlite_unavailable", message: `SQLite values are not read: ${reason}`, key: "sqlite" });
  return undefined;
};

/** True when the header of the file says WAL journal mode (bytes 18 and 19 are 2). Read with flag `r` only. */
function isWal(file: string): boolean {
  const fd = fs.openSync(file, "r");
  try {
    const h = Buffer.alloc(20);
    return fs.readSync(fd, h, 0, 20, 0) >= 20 && h[18] === 2 && h[19] === 2;
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * How to open the file without writing near it (NFR-TRNS-0001). A WAL database whose `-wal` and `-shm` both exist is
 * a live one: shared read lock, read-only. With neither sidecar a plain read-only open would create them, so the file
 * is opened `immutable` (its main file is consistent; nothing is created). Exactly one sidecar: not readable safely.
 */
export function openMode(file: string): { location: string; options: { readOnly: true } } | { unsafe: string } {
  if (!isWal(file)) return { location: file, options: { readOnly: true } };
  const wal = fs.existsSync(`${file}-wal`);
  const shm = fs.existsSync(`${file}-shm`);
  if (wal && shm) return { location: file, options: { readOnly: true } };
  if (!wal && !shm) return { location: `${pathToFileURL(file).href}?immutable=1`, options: { readOnly: true } };
  return { unsafe: "the database has only one of its -wal and -shm files" };
}

const firstLineOf = (e: unknown): string => String((e as Error)?.message ?? e).split("\n")[0]?.slice(0, 200) ?? "";

function jsonOf(v: unknown): Record<string, unknown> | undefined {
  try {
    const x: unknown = JSON.parse(typeof v === "string" ? v : "");
    return typeof x === "object" && x !== null && !Array.isArray(x) ? (x as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

/** Counts of tool results and tool errors of the session's bubbles: a key range scan, `toolFormerData` only. */
function toolCounts(db: SqliteDb, id: string): Pick<SqliteValues, "tool_results" | "tool_errors"> {
  const lo = `bubbleId:${id}:`;
  const hi = `bubbleId:${id};`;
  try {
    const r = db.prepare(
      "select "
      + "sum(json_extract(value, '$.toolFormerData.result') is not null and json_extract(value, '$.toolFormerData.result') != '') as results, "
      + "sum(json_extract(value, '$.toolFormerData.status') = 'error' or coalesce(json_extract(value, '$.toolFormerData.error'), '') != '') as errors "
      + "from cursorDiskKV where key >= ? and key < ? and json_valid(value)",
    ).get(lo, hi) as { results: number | null; errors: number | null } | undefined;
    return { ...(r?.results != null ? { tool_results: r.results } : {}), ...(r?.errors != null ? { tool_errors: r.errors } : {}) };
  } catch {
    return {};
  }
}

/**
 * Reads the session-level values for one composer id. Every failure is one `sqlite_unavailable` warning with the
 * reason and `undefined`; the JSONL result is never blocked. With the switch off nothing is loaded (FR-TRNS-0021.AC4).
 */
export async function readCursorSqlite(
  sessionId: string, p: SqliteInput, w: Warnings, env: SqliteEnv = {},
): Promise<SqliteValues | undefined> {
  if (!p.include_sqlite) return undefined;
  const platform = env.platform ?? process.platform;
  const file = p.sqlite_path ?? defaultDbPath(platform, env.home ?? (await import("node:os")).homedir());
  if (file === undefined) return unavailable(w, "no database location");
  let mod: SqliteModule;
  try {
    mod = await (env.load ?? (() => loadSqlite(env.log)))();
  } catch (e) {
    return unavailable(w, `node:sqlite is not available (${firstLineOf(e)})`);
  }
  let db: SqliteDb | undefined;
  try {
    const mode = openMode(file);
    if ("unsafe" in mode) return unavailable(w, mode.unsafe);
    db = new mod.DatabaseSync(mode.location, mode.options);
    const header = jsonOf((db.prepare("select value from composerHeaders where composerId = ?").get(sessionId) as { value?: unknown } | undefined)?.value);
    const rowRaw = db.prepare("select createdAt, lastUpdatedAt from composerHeaders where composerId = ?").get(sessionId) as { createdAt?: unknown; lastUpdatedAt?: unknown } | undefined;
    const data = jsonOf((db.prepare("select value from cursorDiskKV where key = ?").get(`composerData:${sessionId}`) as { value?: unknown } | undefined)?.value);
    if (!rowRaw && !data) return unavailable(w, "the database holds no row for the session");
    const modelConfig = data?.["modelConfig"];
    const model = typeof modelConfig === "object" && modelConfig !== null ? (modelConfig as Record<string, unknown>)["modelName"] : undefined;
    const ctx = num(header?.["contextUsagePercent"]) ?? num(data?.["contextUsagePercent"]);
    const created = isoOf(num(rowRaw?.createdAt) ?? num(data?.["createdAt"]));
    const updated = isoOf(num(rowRaw?.lastUpdatedAt) ?? num(data?.["lastUpdatedAt"]));
    return {
      ...(typeof model === "string" && model !== "" ? { model } : {}), ...(ctx !== undefined ? { context_pct: ctx } : {}),
      ...(created !== undefined ? { created } : {}), ...(updated !== undefined ? { updated } : {}), ...toolCounts(db, sessionId),
    };
  } catch (e) {
    return unavailable(w, `the database cannot be read (${firstLineOf(e)})`);
  } finally {
    try { db?.close(); } catch { /* already closed */ }
  }
}
