/** WarningSink dedupe. FR-TRNS-0037 (reported once), 0064 (count), 0070 (threads). */
import { describe, it, expect } from "vitest";
import { WarningSink } from "../../../../src/commands/transcript/engine/warnings.js";

describe("WarningSink", () => {
  it("FR-TRNS-0037: the same (code, key) appears once", () => {
    const w = new WarningSink();
    w.add({ code: "twin_session_file", message: "m" });
    w.add({ code: "twin_session_file", message: "m" });
    expect(w.list()).toEqual([{ code: "twin_session_file", message: "m" }]);
  });
  it("different key or code are separate warnings; key beats message for identity", () => {
    const w = new WarningSink();
    w.add({ code: "unknown_type", message: "a", key: "p:x" });
    w.add({ code: "unknown_type", message: "b", key: "p:y" });
    w.add({ code: "unknown_type", message: "c", key: "p:x" });
    w.add({ code: "anomaly", message: "a", key: "p:x" });
    expect(w.list().map((x) => x.message)).toEqual(["a", "b", "a"]);
  });
  it("counts add up (a side without count is 1), first ref and message win, key is not emitted", () => {
    const w = new WarningSink();
    w.add({ code: "unknown_type", message: "first", first_ref: "main:3", count: 1, key: "k" });
    w.add({ code: "unknown_type", message: "later", first_ref: "main:9", key: "k" });
    w.add({ code: "unknown_type", message: "x", count: 3, key: "k" });
    expect(w.list()).toEqual([{ code: "unknown_type", message: "first", first_ref: "main:3", count: 5 }]);
  });
  it("merges threads without duplicates and returns copies", () => {
    const w = new WarningSink();
    w.add({ code: "not_recorded", message: "m", threads: ["main", "sa"] });
    w.add({ code: "not_recorded", message: "m", threads: ["sa", "sb"] });
    const first = w.list();
    expect(first[0]!.threads).toEqual(["main", "sa", "sb"]);
    first[0]!.threads!.push("zz");
    expect(w.list()[0]!.threads).toEqual(["main", "sa", "sb"]);
  });
});
