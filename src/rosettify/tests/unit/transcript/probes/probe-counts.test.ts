/** Probe counts and limits: max 0 (FR-TRNS-0097) and count of entries (FR-TRNS-0098). Content is invented test data. */
import { describe, expect, it } from "vitest";
import { Thread, toolUse, usage } from "../../../fixtures/transcript/claude.js";
import { lookup, session } from "../engine/dig-lookup/helpers.js";
import { transcriptToolDef } from "../../../../src/commands/transcript/index.js";
import type { ExtractResult, LookupResult } from "../../../../src/commands/transcript/output-types.js";

const run = async (input: Record<string, unknown>): Promise<{ ok: boolean; result?: ExtractResult; error?: string }> =>
  (await transcriptToolDef.run({ subcommand: "extract", ...input } as never)) as never;

describe("FR-TRNS-0097 probe max 0", () => {
  it("max 0 without min passes with no match and fails with a match; an explicit min is kept", async () => {
    const t = new Thread().prompt("hello there").tick(1).assistant("m1", [toolUse("t1", "Bash", { command: "echo marker-a" })], usage(1)).tick(1).result("t1", "out");
    const s = session({ main: t });
    const r = await lookup({ agent: "claude", path: s.main, probes: [
      { id: "never", pattern: "absent-xyz", max: 0 }, { id: "seen", pattern: "marker-a", max: 0 }, { id: "min-kept", pattern: "absent-xyz", min: 1, max: 5 },
    ] });
    const v = Object.fromEntries(r.result!.probes!.map((p) => [p.id, p.verdict]));
    expect(v).toEqual({ never: "pass", seen: "fail", "min-kept": "fail" });
  });
});

describe("FR-TRNS-0098: probe count is entries, not field matches", () => {
  it("an entry with several matching fields counts once", async () => {
    const main = new Thread().prompt("go").tick(1)
      .assistant("m1", [toolUse("t1", "Bash", { command: "echo zebra zebra", description: "zebra" })], usage(1, 10, 0, 1)).tick(1)
      .result("t1", "zebra zebra zebra");
    const s = session({ main });
    const r = (await transcriptToolDef.run({ subcommand: "lookup", agent: "claude", path: s.main, probes: [{ id: "z", pattern: "zebra" }] } as never)).result as LookupResult;
    expect(r.probes![0]).toMatchObject({ id: "z", count: 2 });
  });
});
