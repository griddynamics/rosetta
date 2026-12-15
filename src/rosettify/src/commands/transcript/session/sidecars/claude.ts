/**
 * Claude sidecars (FR-TRNS-0022), read only when their switch is on: `agent-*.meta.json` and the
 * session's own `tool-results/` folder. A missing or unreadable sidecar adds one warning per kind and
 * never fails the call. A persisted output outside the session's `tool-results/` is a pointer, not read.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import type { ThreadMeta, Warnings } from "../../types.js";

const KEYS = ["agentType", "description", "finished", "requestShape", "toolUseId", "model"] as const;

/** Meta values of a parsed `meta.json`; unknown keys are ignored, wrong types skipped. */
export function metaOf(raw: unknown): ThreadMeta {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: ThreadMeta = {};
  for (const k of KEYS) {
    const v = o[k];
    if (k === "finished" ? typeof v === "boolean" : typeof v === "string") (out as Record<string, unknown>)[k] = v;
  }
  if (typeof o["spawnDepth"] === "number") out.spawnDepth = o["spawnDepth"];
  return out;
}

/** `agent-x.jsonl` to `agent-x.meta.json`, in the same folder. */
export function metaPathOf(jsonl: string, pm: Pick<typeof path, "join" | "dirname" | "basename"> = path): string {
  return pm.join(pm.dirname(jsonl), pm.basename(jsonl, ".jsonl") + ".meta.json");
}

/** Reads the meta of every file; one `sidecar_unreadable` warning for the kind when any is missing or invalid. */
export async function readSubagentMetas(
  files: ReadonlyArray<{ path: string }>, w: Warnings,
): Promise<Array<ThreadMeta | undefined>> {
  const out: Array<ThreadMeta | undefined> = [];
  let bad = 0;
  for (const f of files) {
    try {
      out.push(metaOf(JSON.parse(await fs.promises.readFile(metaPathOf(f.path), "utf8"))));
    } catch {
      bad += 1;
      out.push(undefined);
    }
  }
  if (bad > 0) {
    w.add({
      code: "sidecar_unreadable", key: "claude-subagent-meta", count: bad,
      message: `${bad} subagent meta.json file(s) are missing or not valid JSON; those threads have no sidecar values`,
    });
  }
  return out;
}

/** The session's own tool-results folder: `<main folder>/<session id>/tool-results`. */
export function toolResultsDir(main: string, pm: Pick<typeof path, "join" | "dirname" | "basename"> = path): string {
  return pm.join(pm.dirname(main), pm.basename(main, ".jsonl"), "tool-results");
}

export type PersistedKind = "inside" | "outside";

/** A `persistedOutputPath` is read only when it lies under the session's tool-results folder. */
export function persistedKind(
  dir: string, file: string, pm: Pick<typeof path, "relative" | "isAbsolute" | "sep"> = path,
): PersistedKind {
  const rel = pm.relative(dir, file);
  return rel !== "" && !rel.startsWith("..") && !pm.isAbsolute(rel) ? "inside" : "outside";
}
