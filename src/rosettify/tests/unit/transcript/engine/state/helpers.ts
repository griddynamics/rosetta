import type { Dialect } from "../../../../../src/commands/transcript/dialects/types.js";
import type { CopyIndex } from "../../../../../src/commands/transcript/engine/copies.js";
import { runEngine, type EngineOutcome, type Profile, type Sink } from "../../../../../src/commands/transcript/engine/run.js";
import { WarningSink } from "../../../../../src/commands/transcript/engine/warnings.js";
import { areaFilter } from "../../../../../src/commands/transcript/engine/area-filter.js";
import { parseArea } from "../../../../../src/commands/transcript/engine/area.js";
import type { AreaItem, Params } from "../../../../../src/commands/transcript/types.js";
import { FAKE_PARAMS, fakeDialect, makeFakeSession, type FakeThread } from "../../../../fixtures/transcript/fake-dialect.js";

export interface Ran extends EngineOutcome {
  warnings: ReturnType<WarningSink["list"]>;
}

export interface Over {
  params?: Partial<Params>;
  dialect?: Dialect;
  profile?: Profile;
  /** area text; parsed with the real grammar */
  area?: string;
  copies?: CopyIndex;
  sinks?: Sink[];
}

export async function runState(threads: FakeThread[], over: Over = {}): Promise<Ran> {
  const fs = makeFakeSession(threads);
  try {
    const w = new WarningSink();
    let area: AreaItem[] | undefined;
    if (over.area !== undefined) {
      const p = parseArea(over.area);
      if (!Array.isArray(p)) throw new Error("bad area in test");
      area = p;
    }
    const out = await runEngine({
      dialect: over.dialect ?? fakeDialect(), session: fs.session, params: { ...FAKE_PARAMS, ...over.params }, warnings: w,
      ...(over.profile ? { profile: over.profile } : {}), ...(area ? { area } : {}),
      ...(over.copies ? { copies: over.copies } : {}), ...(over.sinks ? { sinks: over.sinks } : {}),
    });
    return { ...out, warnings: w.list() };
  } finally {
    fs.cleanup();
  }
}

export const aliasOf = (r: Ran, id: string): string => r.state.threads.find((t) => t.nativeId === id)?.alias ?? id;
export { areaFilter };
