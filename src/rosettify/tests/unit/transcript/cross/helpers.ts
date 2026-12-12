/** Cross-cutting test helpers: in-process calls of the transcript tool over the synthetic sessions of every agent. */
import { transcriptToolDef } from "../../../../src/commands/transcript/index.js";
import { type E2eSession, MARKER, buildSessions } from "../../../e2e/transcript-sessions.js";

export { MARKER, buildSessions, type E2eSession };

export interface Out { ok: boolean; result?: Record<string, unknown>; error?: string; help?: unknown }

export async function call(input: Record<string, unknown>): Promise<Out> {
  return (await transcriptToolDef.run(input as never)) as unknown as Out;
}

/** Every subcommand over a session, in the shape the CLI would print. */
export async function allSubcommands(s: E2eSession, extra: Record<string, unknown> = {}): Promise<Record<string, Out>> {
  return {
    extract: await call({ subcommand: "extract", agent: s.agent, path: s.path, ...extra }),
    dig: await call({ subcommand: "dig", agent: s.agent, path: s.path, area: "main", level: "full", ...extra }),
    lookup: await call({ subcommand: "lookup", agent: s.agent, path: s.path, query: MARKER, ...extra }),
  };
}

/** All keys of a JSON value, any depth. */
export function keysOf(v: unknown, out: Set<string> = new Set()): Set<string> {
  if (Array.isArray(v)) for (const x of v) keysOf(x, out);
  else if (v !== null && typeof v === "object") {
    for (const [k, x] of Object.entries(v)) {
      out.add(k);
      keysOf(x, out);
    }
  }
  return out;
}
