/**
 * Stage S0: turns the `path` input into a resolved main file and its dialect.
 * Checks, in order: path exists and is a file, codex_root exists, the file matches the agent,
 * the file is not a subagent file, twin snapshot handling. Paths are echoed as given.
 */
import * as fs from "node:fs";
import {
  TranscriptError, agentMismatch, invalidPath, notMainFile, pathNotFound, twinSessionFileMessage,
  unsupportedStore,
} from "../errors.js";
import type { Dialect, DialectRegistry } from "../dialects/types.js";
import { WarningSink } from "../engine/warnings.js";
import type { AgentName, Params, Warning } from "../types.js";
import { readLines } from "./line-reader.js";

export interface ResolvedSession {
  dialect: Dialect;
  agent: AgentName;
  /** Main transcript file that is read (the twin `.jsonl` when the given path was its `.json`). */
  path: string;
  /** The path as the caller gave it. */
  givenPath: string;
  /** First record of the given file. */
  first: unknown;
  sessionId: string;
  codexRoot?: string;
  warnings: Warning[];
}

async function statOrNull(p: string): Promise<fs.Stats | null> {
  try {
    return await fs.promises.stat(p);
  } catch {
    return null;
  }
}

async function firstRecord(file: string): Promise<unknown> {
  for await (const line of readLines(file)) {
    try {
      return JSON.parse(line.text);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export async function resolveSession(
  p: Params,
  registry: DialectRegistry,
): Promise<ResolvedSession | TranscriptError> {
  const st = await statOrNull(p.path);
  if (!st) return pathNotFound("path", p.path);
  if (!st.isFile()) return invalidPath("path", p.path, "not a regular file");

  let codexRoot: string | undefined;
  if (p.codex_root !== undefined) {
    const root = await statOrNull(p.codex_root);
    if (!root) return pathNotFound("codex_root", p.codex_root);
    if (!root.isDirectory()) return invalidPath("codex_root", p.codex_root, "not a folder");
    codexRoot = p.codex_root;
  }

  const first = await firstRecord(p.path);
  const candidates = registry.forAgent(p.agent);
  const verdicts = candidates.map((d) => ({ d, v: d.classify(first, p.path) }));
  const matched = verdicts.find((x) => x.v === "match");
  if (!matched) {
    if (verdicts.some((x) => x.v === "unsupported_store")) return unsupportedStore(p.agent, p.path);
    const other = registry.all().find((d) => !candidates.includes(d) && d.classify(first, p.path) === "match");
    const detected = other ? (other.id.startsWith("copilot") ? "copilot" : other.id) : undefined;
    return agentMismatch(p.agent, detected, p.path);
  }
  const dialect = matched.d;

  const sub = dialect.mainFileOf(p.path, first);
  if (sub) return notMainFile(p.path, sub);

  const warnings = new WarningSink();
  let main = p.path;
  const twin = dialect.twinOf?.(p.path) ?? null;
  if (twin !== null) {
    const ts = await statOrNull(twin);
    if (ts?.isFile()) {
      main = twin;
      warnings.add({ code: "twin_session_file", message: twinSessionFileMessage(p.path), key: p.path });
    }
  }

  return {
    dialect,
    agent: p.agent,
    path: main,
    givenPath: p.path,
    first,
    sessionId: dialect.sessionId(first, main),
    ...(codexRoot !== undefined ? { codexRoot } : {}),
    warnings: warnings.list(),
  };
}
