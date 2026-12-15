/** aliasesFor, 16 -> full hash lengthening with a stubbed hash. FR-TRNS-0041. */
import { describe, it, expect, vi } from "vitest";

const HASH: Record<string, string> = {
  a: "aaaaaaaa" + "11111111" + "x".repeat(48),
  b: "aaaaaaaa" + "11111111" + "y".repeat(48),
  c: "aaaaaaaa" + "22222222" + "z".repeat(48),
  d: "bbbbbbbb" + "33333333" + "w".repeat(48),
};

vi.mock("node:crypto", () => ({
  createHash: () => {
    let data = "";
    const h = { update: (d: string) => ((data = d), h), digest: () => HASH[data] as string };
    return h;
  },
}));

describe("aliasesFor collisions", () => {
  it("lengthens only the colliding threads: 8 -> 16 -> full", async () => {
    const { aliasesFor } = await import("../../../../src/commands/transcript/engine/threads.js");
    const m = aliasesFor(["a", "b", "c", "d"]);
    expect(m.get("d")).toBe("sbbbbbbbb");
    expect(m.get("c")).toBe(`s${HASH["c"]!.slice(0, 16)}`);
    expect(m.get("a")).toBe(`s${HASH["a"]}`);
    expect(m.get("b")).toBe(`s${HASH["b"]}`);
  });
});
