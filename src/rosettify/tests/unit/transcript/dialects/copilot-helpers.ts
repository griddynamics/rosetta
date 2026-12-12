import { copilotCliDialect } from "../../../../src/commands/transcript/dialects/copilot-cli.js";
import { copilotVscodeDialect } from "../../../../src/commands/transcript/dialects/copilot-vscode.js";
import { createRegistry } from "../../../../src/commands/transcript/dialects/index.js";
import type { EntryFacts, RawEntry, ThreadState } from "../../../../src/commands/transcript/dialects/types.js";
import { runEngine, type EngineOutcome, type Profile, type Sink } from "../../../../src/commands/transcript/engine/run.js";
import { WarningSink } from "../../../../src/commands/transcript/engine/warnings.js";
import { TranscriptError } from "../../../../src/commands/transcript/errors.js";
import { resolveParams } from "../../../../src/commands/transcript/params.js";
import { resolveSession, type ResolvedSession } from "../../../../src/commands/transcript/session/resolve.js";
import type { Params, SessionFiles, Warning } from "../../../../src/commands/transcript/types.js";

/** The two copilot dialects only: tests never import `dialects/index.ts` defaults (a sibling's file may be half written). */
export const registry = createRegistry([copilotCliDialect, copilotVscodeDialect]);

export const paramsFor = (file: string, over: Partial<Params> = {}): Params => ({
  ...resolveParams({ subcommand: "extract", agent: "copilot", path: file }, "extract"), ...over,
});

export interface Opened { resolved: ResolvedSession; session: SessionFiles; warnings: Warning[]; params: Params }

export async function open(file: string, over: Partial<Params> = {}): Promise<Opened | TranscriptError> {
  const params = paramsFor(file, over);
  const resolved = await resolveSession(params, registry);
  if (resolved instanceof TranscriptError) return resolved;
  const w = new WarningSink();
  for (const x of resolved.warnings) w.add({ ...x, key: x.message });
  const session = await resolved.dialect.discover(resolved.path, params, w);
  return { resolved, session, warnings: w.list(), params };
}

export async function opened(file: string, over: Partial<Params> = {}): Promise<Opened> {
  const o = await open(file, over);
  if (o instanceof TranscriptError) throw new Error(`${o.code}: ${o.detail}`);
  return o;
}

export interface Ran extends EngineOutcome { warnings: Warning[]; opened: Opened }

export async function run(file: string, over: Partial<Params> & { profile?: Profile; sinks?: Sink[] } = {}): Promise<Ran> {
  const { profile, sinks, ...rest } = over;
  const o = await opened(file, rest);
  const w = new WarningSink();
  for (const x of o.warnings) w.add({ ...x, key: x.message });
  const out = await runEngine({
    dialect: o.resolved.dialect, session: o.session, params: o.params, warnings: w, ...(profile ? { profile } : {}), ...(sinks ? { sinks } : {}),
  });
  return { ...out, warnings: w.list(), opened: o };
}

export const threadOf = (r: Ran, id: string) => {
  const t = r.state.threads.find((x) => x.nativeId === id);
  if (!t) throw new Error(`no thread ${id}`);
  return t;
};

/** Every raw entry the dialect reads from the opened session, in read order. */
export async function entriesOf(o: Opened): Promise<RawEntry[]> {
  const w = new WarningSink();
  const out: RawEntry[] = [];
  for (const f of o.session.files) for await (const e of o.resolved.dialect.read(f, w)) out.push(e);
  return out;
}

/** Facts of every entry, each thread with its own state, as the engine runs them. */
export async function factsOf(o: Opened): Promise<Array<{ e: RawEntry; facts: EntryFacts[] }>> {
  const states = new Map<string, ThreadState>();
  const main = o.session.threads[0]?.nativeId as string;
  return (await entriesOf(o)).map((e) => {
    const id = e.thread ?? main;
    let st = states.get(id);
    if (!st) states.set(id, (st = { nativeId: id, flags: {}, priv: undefined }));
    return { e, facts: o.resolved.dialect.facts(e, st) };
  });
}

export const flat = (r: Array<{ facts: EntryFacts[] }>): EntryFacts[] => r.flatMap((x) => x.facts);
