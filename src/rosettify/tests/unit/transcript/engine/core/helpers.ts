import { runEngine, type EngineOutcome, type Sink } from "../../../../../src/commands/transcript/engine/run.js";
import { WarningSink } from "../../../../../src/commands/transcript/engine/warnings.js";
import type { Params } from "../../../../../src/commands/transcript/types.js";
import {
  FAKE_PARAMS, fakeDialect, makeFakeSession, type FakeRec, type FakeThread,
} from "../../../../fixtures/transcript/fake-dialect.js";
import type { Dialect } from "../../../../../src/commands/transcript/dialects/types.js";

export interface Ran extends EngineOutcome {
  warnings: ReturnType<WarningSink["list"]>;
}

/** Runs the engine over a fake session; the folder is removed afterwards. */
export async function runFake(
  threads: FakeThread[],
  over: { params?: Partial<Params>; dialect?: Dialect; scope?: string[]; sinks?: Sink[] } = {},
): Promise<Ran> {
  const fs = makeFakeSession(threads);
  try {
    const w = new WarningSink();
    const out = await runEngine({
      dialect: over.dialect ?? fakeDialect(),
      session: fs.session,
      params: { ...FAKE_PARAMS, ...over.params },
      warnings: w,
      ...(over.scope ? { scope: new Set(over.scope) } : {}),
      ...(over.sinks ? { sinks: over.sinks } : {}),
    });
    return { ...out, warnings: w.list() };
  } finally {
    fs.cleanup();
  }
}

/** Records of the main thread only. */
export const mainOnly = (records: Array<FakeRec | string>): FakeThread[] => [{ id: "main", records }];

export const thread = (ran: Ran, id: string) => {
  const t = ran.state.threads.find((x) => x.nativeId === id);
  if (!t) throw new Error(`no thread ${id}`);
  return t;
};
