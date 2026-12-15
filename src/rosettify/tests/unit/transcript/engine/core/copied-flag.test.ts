/** Contract: the engine tells the dialect, at its next call, whether the previous record was copied history. FR-TRNS-0051. */
import { describe, expect, it } from "vitest";
import { fakeDialect } from "../../../../fixtures/transcript/fake-dialect.js";
import { mainOnly, runFake } from "./helpers.js";

describe("copied flag on the thread state", () => {
  it("is false for own records and true after a copied one, per thread", async () => {
    const seen: Array<[string, boolean | undefined]> = [];
    const base = fakeDialect();
    const dialect = { ...base, facts: (e: Parameters<typeof base.facts>[0], st: Parameters<typeof base.facts>[1]) => {
      seen.push([String((e.record as { type: string }).type) + e.pos, st.flags["copied"]]);
      return base.facts(e, st);
    } };
    const own = { type: "prompt", text: "a", copyKey: "k1" };
    await runFake([
      { id: "main", records: [own, { type: "meta", cwd: "/x" }] },
      { id: "s1", parent: "main", start: "2026-01-01T00:00:01Z", records: [own, { type: "meta", cwd: "/y" }, { type: "meta", cwd: "/z" }] },
    ], { dialect });
    expect(seen).toEqual([
      ["prompt1", undefined], ["meta2", false], // main owns k1
      ["prompt1", undefined], ["meta2", true], ["meta3", false], // s1's first record is a copy of k1
    ]);
  });
  it("stays undefined when the dialect names no copy key", async () => {
    const seen: Array<boolean | undefined> = [];
    const base = fakeDialect();
    const dialect = { ...base, facts: (e: Parameters<typeof base.facts>[0], st: Parameters<typeof base.facts>[1]) => { seen.push(st.flags["copied"]); return base.facts(e, st); } };
    await runFake(mainOnly([{ type: "prompt", text: "a" }, { type: "prompt", text: "b" }]), { dialect });
    expect(seen).toEqual([undefined, false]);
  });
});
