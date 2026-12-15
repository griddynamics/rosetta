/** Lookup matching: skill names, call-filtered matching, file_write, regex flags, count-only lookup (FR-TRNS-0121 to 0125). Content is invented test data. */
import { describe, expect, it } from "vitest";
import { Thread, toolUse, usage } from "../../../../fixtures/transcript/claude.js";
import { claudeRunner } from "../../dialects/claude-helpers.js";
import { lookup, session } from "./helpers.js";
import { compileQuery } from "../../../../../src/commands/transcript/engine/search.js";

const runC = claudeRunner();
const bash = (id: string, command: string) => toolUse(id, "Bash", { command });

describe("skill names, call-filtered matching and file_write (0121-0123)", () => {
  it("a Skill call with a plugin namespace and a read of the skill's file count as one skill (0121.AC1)", async () => {
    const main = new Thread().prompt("go").tick(1)
      .assistant("m1", [toolUse("s1", "Skill", { skill: "rosetta:hitl" })], usage(1, 0, 0, 1)).result("s1", "Launching skill: rosetta:hitl")
      .assistant("m2", [toolUse("r1", "Read", { file_path: "/p/skills/hitl/SKILL.md" })], usage(1, 0, 0, 1)).result("r1", "body");
    const r = await runC({ main });
    const skills = [...(r.state.aggregates?.session.skillsLoaded.values() ?? [])];
    expect(skills.map((s) => [s.name, s.count])).toEqual([["hitl", 2]]);
  });
  it("with a role or tool, the query matches the call input or result, not record metadata (0122.AC1, AC2)", async () => {
    const main = new Thread().prompt("go").tick(1)
      .assistant("m1", [toolUse("s1", "Skill", { skill: "rosetta:hitl" })], usage(1, 0, 0, 1)).result("s1", "ok")
      .assistant("m2", [toolUse("s2", "Skill", { skill: "rosetta:orchestration" })], usage(1, 0, 0, 1), { extra: { attributionSkill: "rosetta:hitl" } }).result("s2", "ok")
      .assistant("m3", [toolUse("t1", "Agent", { description: "Discover repo", prompt: "p", subagent_type: "x" })], usage(1, 0, 0, 1), { model: "m-model" });
    const s = session({ main });
    const loads = await lookup({ agent: "claude", path: s.main, query: "hitl", role: "skill_load" });
    expect(loads.result?.total).toBe(1);
    const any = await lookup({ agent: "claude", path: s.main, query: "hitl" });
    expect(any.result!.total).toBeGreaterThan(1);
    const spawn = await lookup({ agent: "claude", path: s.main, query: ".", regex: true, role: "spawn_call" });
    expect(spawn.result?.matches[0]?.path).toBe("message.content[].input.description");
    const probes = await lookup({ agent: "claude", path: s.main, probes: [{ id: "h", pattern: "hitl", role: "skill_load" }] });
    expect((probes.result as unknown as { probes: Array<{ count: number }> }).probes[0]?.count).toBe(1);
  });
  it("a shell heredoc write has the role file_write; a Write probe does not see it (0123.AC1)", async () => {
    const main = new Thread().prompt("go").tick(1)
      .assistant("m1", [bash("b1", "cat > agents/state.md <<'EOF'\nx\nEOF")], usage(1, 0, 0, 1)).result("b1", "")
      .assistant("m2", [bash("b2", "cat agents/state.md")], usage(1, 0, 0, 1)).result("b2", "x");
    const s = session({ main });
    const r = await lookup({ agent: "claude", path: s.main, probes: [{ id: "w", pattern: "agents/state.md", role: "file_write" }, { id: "t", pattern: "agents/state.md", tool: "Write" }] });
    const rows = (r.result as unknown as { probes: Array<{ id: string; count: number; first_ref?: string }> }).probes;
    expect(rows.find((x) => x.id === "w")).toMatchObject({ count: 1, first_ref: "main:2" });
    expect(rows.find((x) => x.id === "t")?.count).toBe(0);
    // the query matches the written path, not other text of the call
    const other = await lookup({ agent: "claude", path: s.main, query: "EOF", role: "file_write" });
    expect(other.result?.total).toBe(0);
    const hit = await lookup({ agent: "claude", path: s.main, query: "state", role: "file_write" });
    expect(hit.result?.matches[0]).toMatchObject({ ref: "main:2", path: "written", snippet: "agents/state.md" });
  });
});

describe("regex flags, errors without help, count-only lookup (0124, 0125)", () => {
  it("a leading (?i) makes a regex case-insensitive; other regexes stay case-sensitive (0124.AC1)", () => {
    expect(compileQuery("(?i)wait TIMED", true).test("Wait timed out")).toBe(true);
    expect(compileQuery("(?is)a.b", true).flags).toBe("is");
    expect(compileQuery("WAIT", true).test("wait")).toBe(false);
    expect(compileQuery("(?i)", false).test("x(?i)y")).toBe(true);
  });
  it("an invalid regex or probe is an error without help; a probe pattern may start with (?i) (0124.AC2)", async () => {
    const s = session({ main: new Thread().prompt("Go now") });
    const bad = await lookup({ agent: "claude", path: s.main, query: "(", regex: true });
    expect(bad).toMatchObject({ ok: false, include_help: false });
    const probe = await lookup({ agent: "claude", path: s.main, probes: [{ id: "p", pattern: "(?i)go NOW", regex: true }] });
    expect((probe.result as unknown as { probes: Array<{ count: number }> }).probes[0]?.count).toBe(1);
  });
  it("max_matches 0 gives the total and no match (0125.AC1)", async () => {
    const s = session({ main: new Thread().prompt("needle one").tick(1).prompt("needle two") });
    const r = await lookup({ agent: "claude", path: s.main, query: "needle", max_matches: 0 });
    expect(r.result).toMatchObject({ total: 2, matches: [] });
    expect(r.result).not.toHaveProperty("next_offset");
  });
});
