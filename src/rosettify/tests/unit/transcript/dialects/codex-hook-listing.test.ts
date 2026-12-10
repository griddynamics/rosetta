/** Codex through extract: hook runs not recorded, a HookPrompt item still listed. FR-TRNS-0083. */
import { afterEach, describe, expect, it } from "vitest";
import { transcriptToolDef } from "../../../../src/commands/transcript/index.js";
import type { ExtractResult } from "../../../../src/commands/transcript/output-types.js";
import { CodexThread, type CodexStore, idOf, writeCodexStore } from "../../../fixtures/transcript/codex.js";
import { expandNotRecorded } from "../../../fixtures/transcript/warnings.js";

const A = idOf(1);
const stores: CodexStore[] = [];
afterEach(() => stores.splice(0).forEach((s) => s.cleanup()));

async function extract(withHook: boolean): Promise<ExtractResult> {
  const t = new CodexThread(A).meta().started("a").context("a").user("a", "go").reason("a");
  if (withHook) t.item("a", { type: "HookPrompt", id: "h1", fragments: [] });
  t.tur("a", "r1", new CodexThread("x").usage(1, 0, 1)).complete("a");
  const store = writeCodexStore([{ thread: t }]);
  stores.push(store);
  const r = await transcriptToolDef.run({ subcommand: "extract", agent: "codex", path: store.paths[0] } as never);
  expect(r.ok, r.error ?? "").toBe(true);
  return r.result as ExtractResult;
}

describe("codex hooks (FR-TRNS-0083)", () => {
  it("lists a HookPrompt item and still reports hook runs not recorded", async () => {
    const r = await extract(true);
    expect(r.aggregates?.session?.hooks).toEqual([expect.objectContaining({ event: "HookPrompt", runs: 1 })]);
    expect(expandNotRecorded(r.warnings).some((w) => w.code === "not_recorded" && w.message.startsWith("hooks "))).toBe(true);
  });
  it("omits the hook list when the session holds no hook item", async () => {
    const r = await extract(false);
    expect(r.aggregates?.session?.hooks).toBeUndefined();
    expect(expandNotRecorded(r.warnings).some((w) => w.code === "not_recorded" && w.message.startsWith("hooks "))).toBe(true);
  });
});
