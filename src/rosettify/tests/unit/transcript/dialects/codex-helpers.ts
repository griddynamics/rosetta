import { afterEach } from "vitest";
import { codexDialect } from "../../../../src/commands/transcript/dialects/codex.js";
import { runEngine, type EngineOutcome, type Profile, type Sink } from "../../../../src/commands/transcript/engine/run.js";
import { WarningSink } from "../../../../src/commands/transcript/engine/warnings.js";
import { resolveParams } from "../../../../src/commands/transcript/params.js";
import { openSession } from "../../../../src/commands/transcript/session/files.js";
import { TranscriptError } from "../../../../src/commands/transcript/errors.js";
import type { Params, Warning } from "../../../../src/commands/transcript/types.js";
import type { EntryFacts, RawEntry, ThreadState } from "../../../../src/commands/transcript/dialects/types.js";
import { type CodexFile, type CodexStore, type CodexThread, writeCodexStore } from "../../../fixtures/transcript/codex.js";

export interface Ran extends EngineOutcome {
  warnings: Warning[];
  store: CodexStore;
  params: Params;
}
type Over = Partial<Params> & { profile?: Profile; sinks?: Sink[]; main?: number; eval?: boolean };

export async function runCodex(files: CodexFile[], over: Over = {}): Promise<Ran> {
  const store = writeCodexStore(files, over.eval ? { eval: true } : {});
  try {
    const { profile, sinks, main, eval: _e, ...rest } = over;
    const params = { ...resolveParams({ subcommand: "extract", agent: "codex", path: store.paths[main ?? 0] as string }, "extract"), ...rest };
    const opened = await openSession(params);
    if (opened instanceof TranscriptError) throw new Error(opened.detail);
    const w = new WarningSink();
    for (const x of opened.discovered.warnings) w.add({ ...x, key: x.message });
    const out = await runEngine({ dialect: codexDialect, session: opened.discovered, params, warnings: w, ...(profile ? { profile } : {}), ...(sinks ? { sinks } : {}) });
    return { ...out, warnings: w.list(), store, params };
  } catch (e) {
    store.cleanup();
    throw e;
  }
}

export const threadOf = (r: Ran, id: string) => {
  const t = r.state.threads.find((x) => x.nativeId === id);
  if (!t) throw new Error(`no thread ${id}`);
  return t;
};

export function codexRunner(): (files: CodexFile[], over?: Over) => Promise<Ran> {
  const open: Ran[] = [];
  afterEach(() => {
    for (const r of open.splice(0)) r.store.cleanup();
  });
  return async (files, over) => {
    const r = await runCodex(files, over);
    open.push(r);
    return r;
  };
}

/** Opens the session of the first file and returns its discovery result, or the error. */
export async function openCodex(files: CodexFile[], over: Partial<Params> & { main?: number; eval?: boolean } = {}) {
  const store = writeCodexStore(files, over.eval ? { eval: true } : {});
  const { main, eval: _e, ...rest } = over;
  const params = { ...resolveParams({ subcommand: "extract", agent: "codex", path: store.paths[main ?? 0] as string }, "extract"), ...rest };
  return { store, params, opened: await openSession(params) };
}

/** Runs the dialect's `facts` over a built thread record by record (positions are ordinals). */
export function factsOfThread(t: CodexThread, flags: Record<string, boolean> = {}): { per: EntryFacts[][]; st: ThreadState } {
  const st: ThreadState = { nativeId: "t", flags: { ...flags }, priv: undefined };
  const per = t.lines.map((l, i) => {
    const record = typeof l === "string" ? JSON.parse(l) : l;
    const ord = (record as { ordinal?: number }).ordinal;
    const e: RawEntry = { file: 0, line: i + 1, offset: 0, pos: String(ord ?? i), phys: [0, i + 1, 0], record };
    return codexDialect.facts(e, st);
  });
  return { per, st };
}
