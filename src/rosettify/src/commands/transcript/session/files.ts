/**
 * Stage S1: the files and threads of one resolved session. Only transcript files are listed;
 * other sources are read by their own switches in later stages (default: none).
 */
import { TranscriptError } from "../errors.js";
import { WarningSink } from "../engine/warnings.js";
import { defaultRegistry } from "../dialects/index.js";
import type { DialectRegistry } from "../dialects/types.js";
import type { Params, SessionFiles, Warning } from "../types.js";
import { resolveSession, type ResolvedSession } from "./resolve.js";

export interface DiscoveredSession extends SessionFiles {
  warnings: Warning[];
}

export async function discoverSession(r: ResolvedSession, p: Params): Promise<DiscoveredSession> {
  const w = new WarningSink();
  for (const x of r.warnings) w.add({ ...x, key: x.message });
  const found = await r.dialect.discover(r.path, p, w);
  return {
    files: found.files, threads: found.threads, heads: found.heads, warnings: w.list(),
    ...(found.workspace ? { workspace: found.workspace } : {}), ...(found.sqlite ? { sqlite: found.sqlite } : {}), ...(found.header ? { header: found.header } : {}),
  };
}

export interface OpenedSession {
  resolved: ResolvedSession;
  discovered: DiscoveredSession;
}

/** S0 + S1 over a registry (the default one unless injected). */
export async function openSession(
  p: Params,
  registry: DialectRegistry = defaultRegistry,
): Promise<OpenedSession | TranscriptError> {
  const resolved = await resolveSession(p, registry);
  if (resolved instanceof TranscriptError) return resolved;
  return { resolved, discovered: await discoverSession(resolved, p) };
}
