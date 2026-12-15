/** aliasesFor. FR-TRNS-0041.AC1-AC2. */
import { createHash } from "node:crypto";
import { describe, it, expect, vi } from "vitest";
import { aliasesFor } from "../../../../src/commands/transcript/engine/threads.js";

const sha = (id: string): string => createHash("sha256").update(id).digest("hex");

describe("aliasesFor", () => {
  it("FR-TRNS-0041.AC2: s + first 8 hex of the SHA-256 of the native id", () => {
    const m = aliasesFor(["agent-1", "agent-2"]);
    expect(m.get("agent-1")).toBe(`s${sha("agent-1").slice(0, 8)}`);
    expect(m.get("agent-2")).toBe(`s${sha("agent-2").slice(0, 8)}`);
  });
  it("FR-TRNS-0041.AC1: adding a thread without a prefix match leaves earlier aliases unchanged", () => {
    const before = aliasesFor(["a", "b", "c"]);
    const after = aliasesFor(["a", "b", "c", "d"]);
    for (const k of ["a", "b", "c"]) expect(after.get(k)).toBe(before.get(k));
  });
  it("is independent of input order and ignores repeated ids", () => {
    expect([...aliasesFor(["x", "y", "x"]).entries()]).toEqual([...aliasesFor(["x", "y"]).entries()]);
    expect(aliasesFor(["y", "x"]).get("x")).toBe(aliasesFor(["x", "y"]).get("x"));
  });
  it("two threads sharing 8 hex use 16 each; the others stay short", () => {
    // deterministic birthday search for two ids with the same 8-hex prefix
    const seen = new Map<string, string>();
    let pair: [string, string] | undefined;
    for (let i = 0; !pair; i++) {
      const id = `t${i}`;
      const p = sha(id).slice(0, 8);
      const other = seen.get(p);
      if (other) pair = [other, id];
      else seen.set(p, id);
    }
    const m = aliasesFor([pair[0], "lone", pair[1]]);
    expect(m.get(pair[0])).toBe(`s${sha(pair[0]).slice(0, 16)}`);
    expect(m.get(pair[1])).toBe(`s${sha(pair[1]).slice(0, 16)}`);
    expect(m.get("lone")).toBe(`s${sha("lone").slice(0, 8)}`);
  });
});
