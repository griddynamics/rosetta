/** Tables are data, not code: rows added to a cloned table change the result with no code change. FR-TRNS-0031, 0035, 0036, 0052. */
import { describe, expect, it } from "vitest";
import { fakeDialect, fakeTable, type FakeRec } from "../../../fixtures/transcript/fake-dialect.js";
import { diagTable, main, runDiag } from "../engine/diag-usage/helpers.js";

const records = (extra: FakeRec[]): FakeRec[] => [{ type: "prompt", text: "go" }, ...extra];

describe("data-not-code (FR-TRNS-0036)", () => {
  const unknown: FakeRec[] = [{ type: "zz-new-kind" }, { type: "zz-new-kind" }];

  it("an unlisted record type warns unknown_type once, with its count", async () => {
    const r = await runDiag(records(unknown));
    const w = r.warnings.filter((x) => x.code === "unknown_type");
    expect(w).toHaveLength(1);
    expect(w[0]?.count).toBe(2);
    expect(w[0]?.message).toContain("zz-new-kind");
  });

  it("a known-type row added to a cloned table silences it, and the shipped table is untouched", async () => {
    const shipped = fakeTable();
    const clone = structuredClone(diagTable());
    clone.knownTypes["type"] = { ...clone.knownTypes["type"], "zz-new-kind": "metadata" };
    const r = await runDiag(records(unknown), { table: clone });
    expect(r.warnings.filter((x) => x.code === "unknown_type")).toEqual([]);
    expect(shipped.knownTypes["type"]?.["zz-new-kind"]).toBeUndefined();
    expect(fakeDialect(shipped).table.knownTypes["type"]?.["zz-new-kind"]).toBeUndefined();
  });

  it("a call-role row added to a cloned table gives the tool that role (FR-TRNS-0052)", async () => {
    const call: FakeRec[] = [{ type: "call", id: "1", tool: "ZzPoll", kind: "other" }];
    const before = await runDiag(records(call));
    expect(main(before).turns[0]!.calls[0]!.role).toBeUndefined();
    const clone = structuredClone(diagTable());
    clone.callRoles = { ...clone.callRoles, ZzPoll: "status" };
    const after = await runDiag(records(call), { table: clone });
    expect(main(after).turns[0]!.calls[0]!.role).toBe("status");
  });
});
