/** Lookup: echo records are left out and event roles list every event of a kind (FR-TRNS-0096). Content is invented test data. */
import { describe, expect, it } from "vitest";
import { Thread, toolUse, usage } from "../../../../fixtures/transcript/claude.js";
import { claudeTable } from "../../../../../src/commands/transcript/tables/claude.js";
import { lookup, session } from "./helpers.js";
import { transcriptToolDef } from "../../../../../src/commands/transcript/index.js";

describe("FR-TRNS-0096 lookup leaves out echo records", () => {
  const main = (): Thread => {
    const t = new Thread().prompt("find the needle here").tick(1);
    t.noise("queue-operation", { operation: "enqueue", content: "find the needle here" });
    t.noise("api-request-blob", { blob: "a needle in a request echo" });
    return t;
  };
  it("a plain search counts the distinct event once; a kind filter naming the echo type still reaches it", async () => {
    const s = session({ main: main() });
    const plain = await lookup({ agent: "claude", path: s.main, query: "needle" });
    expect(plain.result!.total).toBe(1);
    expect(plain.result!.matches[0]!.type).toBe("user");
    const echo = await lookup({ agent: "claude", path: s.main, query: "needle", kind: "queue-operation" });
    expect(echo.result!.total).toBe(1);
    expect(claudeTable.echoTypes).toEqual(["queue-operation", "api-request-blob"]);
  });
  it("a probe naming an echo type does not let echoes reach the plain query or the probes without that kind", async () => {
    const s = session({ main: main() });
    const r = await lookup({
      agent: "claude", path: s.main, query: "needle",
      probes: [{ id: "echo", pattern: "needle", kind: "queue-operation" }, { id: "plain", pattern: "needle" }, { id: "other", pattern: "needle", kind: "user" }],
    });
    expect(r.ok, r.error ?? "").toBe(true);
    expect(r.result!.total).toBe(1);
    expect(r.result!.matches.map((m) => m.type)).toEqual(["user"]);
    const count = (id: string): number | undefined => r.result!.probes!.find((x) => x.id === id)!.count;
    expect([count("echo"), count("plain"), count("other")]).toEqual([1, 1, 1]);
  });
});

describe("FR-TRNS-0096 event roles list every event of a kind", () => {
  it("lookup --role failed_call lists each failed result once; interrupt and skill_load are roles too", async () => {
    const t = new Thread().prompt("go").tick(1)
      .assistant("m1", [toolUse("a", "Bash", { command: "false" }), toolUse("b", "Bash", { command: "true" }), toolUse("c", "Bash", { command: "false 2" })], usage(1, 5, 0, 1)).tick(1)
      .result("a", "boom", {}, true).result("b", "fine").result("c", "bang", {}, true);
    const s = session({ main: t });
    const failed = await lookup({ agent: "claude", path: s.main, query: ".", regex: true, role: "failed_call" });
    expect(failed.result!.total).toBe(2);
    expect(failed.result!.matches.map((m) => m.ref)).toEqual(["main:5", "main:7"]);
    const bad = await lookup({ agent: "claude", path: s.main, query: ".", regex: true, role: "no-such-role" });
    expect(bad.ok).toBe(false);
    const none = await lookup({ agent: "claude", path: s.main, query: ".", regex: true, role: "skill_load" });
    expect(none.result!.total).toBe(0);
  });
  it("skill_load and spawn_call give one entry per event, the call entry, as event_refs counts them", async () => {
    const t = new Thread().prompt("go").tick(1)
      .assistant("m1", [toolUse("k1", "Skill", { skill: "x" }), toolUse("g1", "Agent", { subagent_type: "w", prompt: "p" })], usage(1, 5, 0, 1)).tick(1)
      .result("k1", "loaded").result("g1", "done");
    const s = session({ main: t });
    const skill = await lookup({ agent: "claude", path: s.main, query: ".", regex: true, role: "skill_load" });
    const spawn = await lookup({ agent: "claude", path: s.main, query: ".", regex: true, role: "spawn_call" });
    expect(skill.result!.total).toBe(1);
    expect(spawn.result!.total).toBe(1);
    const r = (await transcriptToolDef.run({ subcommand: "extract", agent: "claude", path: s.main, sections: "diagnostics" } as never)) as unknown as
      { result: { diagnostics: { event_refs: Record<string, { count: number }> } } };
    expect(r.result.diagnostics.event_refs["spawn"]!.count).toBe(1);
    expect(r.result.diagnostics.event_refs["skill_load"]!.count).toBe(1);
  });
});
