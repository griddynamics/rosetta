import { afterEach } from "vitest";
import { claudeDialect } from "../../../../src/commands/transcript/dialects/claude.js";
import { runEngine, type EngineOutcome, type Profile, type Sink } from "../../../../src/commands/transcript/engine/run.js";
import { WarningSink } from "../../../../src/commands/transcript/engine/warnings.js";
import { resolveParams } from "../../../../src/commands/transcript/params.js";
import { openSession } from "../../../../src/commands/transcript/session/files.js";
import { TranscriptError } from "../../../../src/commands/transcript/errors.js";
import type { Params, Warning } from "../../../../src/commands/transcript/types.js";
import type { EntryFacts, RawEntry, ThreadState } from "../../../../src/commands/transcript/dialects/types.js";
import { type ClaudeSessionSpec, type ClaudeSession, type Thread, writeClaudeSession } from "../../../fixtures/transcript/claude.js";

export interface Ran extends EngineOutcome {
  warnings: Warning[];
  session: ClaudeSession;
  params: Params;
}

type Over = Partial<Params> & { profile?: Profile; sinks?: Sink[] };

/** Writes the fixture session, opens it through discovery and runs the engine with the real claude dialect. */
export async function runClaude(spec: ClaudeSessionSpec, over: Over = {}): Promise<Ran> {
  const session = writeClaudeSession(spec);
  try {
    const { profile, sinks, ...rest } = over;
    const params = { ...resolveParams({ subcommand: "extract", agent: "claude", path: session.main }, "extract"), ...rest };
    const opened = await openSession(params);
    if (opened instanceof TranscriptError) throw new Error(opened.detail);
    const w = new WarningSink();
    for (const x of opened.discovered.warnings) w.add({ ...x, key: x.message });
    const out = await runEngine({
      dialect: claudeDialect, session: opened.discovered, params, warnings: w,
      ...(profile ? { profile } : {}), ...(sinks ? { sinks } : {}),
    });
    return { ...out, warnings: w.list(), session, params };
  } catch (e) {
    session.cleanup();
    throw e;
  }
}

export const threadOf = (r: Ran, id: string) => {
  const t = r.state.threads.find((x) => x.nativeId === id);
  if (!t) throw new Error(`no thread ${id}`);
  return t;
};

/** A runner that removes its fixture folders after each test. */
export function claudeRunner(): (spec: ClaudeSessionSpec, over?: Over) => Promise<Ran> {
  const open: Ran[] = [];
  afterEach(() => {
    for (const r of open.splice(0)) r.session.cleanup();
  });
  return async (spec, over) => {
    const r = await runClaude(spec, over);
    open.push(r);
    return r;
  };
}


/** Runs the dialect's `facts` over a built thread, record by record (positions are line numbers), then `endThread`. */
export function factsOfThread(t: Thread, flags: Record<string, boolean> = {}): { per: EntryFacts[][]; end: EntryFacts[]; st: ThreadState } {
  const st: ThreadState = { nativeId: "t", flags: { ...flags }, priv: undefined };
  const per = t.lines.map((l, i) => {
    const record = typeof l === "string" ? JSON.parse(l) : l;
    const e: RawEntry = { file: 0, line: i + 1, offset: 0, pos: String(i + 1), phys: [0, i + 1, 0], record };
    return claudeDialect.facts(e, st);
  });
  return { per, end: claudeDialect.endThread(st), st };
}
