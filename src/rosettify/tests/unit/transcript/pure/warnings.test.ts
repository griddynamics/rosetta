/** WarningSink dedupe. FR-TRNS-0037 (reported once), 0064 (count), 0070 (threads). */
import { describe, it, expect } from "vitest";
import { WarningSink, groupNotRecorded } from "../../../../src/commands/transcript/engine/warnings.js";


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

describe("grouped not_recorded warnings (0120)", () => {
  it("joins metrics with one reason and the same threads; others stay apart (0120.AC1)", () => {
    const w = (m: string, reason: string, threads = ["main"]) => ({ code: "not_recorded" as const, message: `${m} is not recorded: ${reason}`, threads });
    const out = groupNotRecorded([
      w("hooks", "the format does not record it"), { code: "anomaly" as const, message: "a" }, w("api_errors", "the format does not record it"),
      w("model", "needs include_sqlite"), w("tokens", "the format does not record it", ["main", "s1"]),
    ]);
    expect(out.map((x) => x.message)).toEqual([
      "hooks, api_errors are not recorded: the format does not record it", "a", "model is not recorded: needs include_sqlite",
      "tokens is not recorded: the format does not record it",
    ]);
  });
});
