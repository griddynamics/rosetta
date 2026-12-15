import { afterEach } from "vitest";
import { cursorDialect } from "../../../../src/commands/transcript/dialects/cursor.js";
import type { EntryFacts, RawEntry, ThreadState } from "../../../../src/commands/transcript/dialects/types.js";
import { type EngineOutcome, runEngine } from "../../../../src/commands/transcript/engine/run.js";
import { WarningSink } from "../../../../src/commands/transcript/engine/warnings.js";
import { TranscriptError } from "../../../../src/commands/transcript/errors.js";
import { resolveParams } from "../../../../src/commands/transcript/params.js";
import { openSession } from "../../../../src/commands/transcript/session/files.js";
import type { Params, Warning } from "../../../../src/commands/transcript/types.js";
import { type CursorSession, type CursorThread, writeCursorSession } from "../../../fixtures/transcript/cursor.js";

export interface Ran extends EngineOutcome {
  warnings: Warning[];
  session: CursorSession;
  params: Params;
}

export const paramsFor = (file: string, over: Partial<Params> = {}): Params => ({
  ...resolveParams({ subcommand: "extract", agent: "cursor", path: file }, "extract"), ...over,
});

const open: CursorSession[] = [];
afterEach(() => open.splice(0).forEach((s) => s.cleanup()));

/** Writes a session and runs the whole engine over it. */
export async function runCursor(main: CursorThread, subs: CursorThread[] = [], over: Partial<Params> = {}): Promise<Ran> {
  const session = writeCursorSession(main, subs);
  open.push(session);
  const params = paramsFor(session.main, over);
  const opened = await openSession(params);
  if (opened instanceof TranscriptError) throw new Error(opened.detail);
  const w = new WarningSink();
  for (const x of opened.discovered.warnings) w.add({ ...x, key: x.message });
  const out = await runEngine({ dialect: cursorDialect, session: opened.discovered, params, warnings: w });
  return { ...out, warnings: w.list(), session, params };
}

export const writeAndTrack = (main: CursorThread, subs: CursorThread[] = []): CursorSession => {
  const s = writeCursorSession(main, subs);
  open.push(s);
  return s;
};

export function threadOf(r: Ran, id: string) {
  const t = r.state.threads.find((x) => x.nativeId === id);
  if (!t) throw new Error(`no thread ${id}`);
  return t;
}

/** Runs `facts` over the records of a thread one by one (positions are line numbers). */
export function factsOfThread(t: CursorThread): { per: EntryFacts[][]; st: ThreadState } {
  const st: ThreadState = { nativeId: "t", flags: {}, priv: undefined };
  const per = t.lines.map((l, i) => {
    const record = typeof l === "string" ? JSON.parse(l) : l;
    const e: RawEntry = { file: 0, line: i + 1, offset: 0, pos: String(i + 1), phys: [0, i + 1, 0], record };
    return cursorDialect.facts(e, st);
  });
  return { per, st };
}
