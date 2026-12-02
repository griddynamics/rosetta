/**
 * Unit tests for cmdMove (FR-PLAN-0045) and its routing through the plan run delegate.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { cmdMove } from "../../../src/commands/plan/move.js";
import { cmdNext } from "../../../src/commands/plan/next.js";
import { planToolDef } from "../../../src/commands/plan/index.js";
import { type Plan, type Status, loadPlan } from "../../../src/commands/plan/core.js";
import type { PlanWriteResult } from "../../../src/commands/plan/output.js";

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-move-"));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

type StepSpec = [id: string, status?: Status, deps?: string[]];

function buildPlan(phases: Array<[string, StepSpec[]]>): Plan {
  return {
    name: "Move",
    description: "",
    status: "open",
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    previous_version: null,
    phases: phases.map(([id, steps]) => ({
      id,
      name: id.toUpperCase(),
      description: "",
      status: "open",
      depends_on: [],
      steps: steps.map(([sid, status, deps]) => ({ id: sid, name: sid.toUpperCase(), prompt: `do ${sid}`, status: status ?? "open", depends_on: deps ?? [] })),
    })),
  };
}

function writePlan(phases: Array<[string, StepSpec[]]>): string {
  const file = path.join(tmpDir, "plan.json");
  fs.writeFileSync(file, JSON.stringify(buildPlan(phases), null, 2));
  return file;
}

function stepIds(file: string): string[][] {
  return loadPlan(file)!.phases.map((p) => p.steps.map((s) => s.id));
}

function backups(file: string): string[] {
  return fs.readdirSync(path.dirname(file)).filter((e) => e.startsWith(path.basename(file) + ".bak"));
}

const ABC: Array<[string, StepSpec[]]> = [["p1", [["a", "complete"], ["b", "open", ["a"]], ["c", "blocked"]]]];

describe("cmdMove — steps within a phase (FR-PLAN-0045)", () => {
  it("move c --before a: [c, a, b], statuses and depends_on kept, PlanWriteResult returned", async () => {
    const file = writePlan(ABC);
    const result = await cmdMove(file, "c", "a");
    expect(result.error).toBeNull();
    expect(stepIds(file)).toEqual([["c", "a", "b"]]);
    const steps = loadPlan(file)!.phases[0]!.steps;
    expect(steps.map((s) => [s.id, s.status, s.depends_on])).toEqual([["c", "blocked", []], ["a", "complete", []], ["b", "open", ["a"]]]);
    const r = result.result as PlanWriteResult;
    expect(Object.keys(r).sort()).toEqual(["phases", "plan"]);
    expect(r.phases[0]!.steps.map((s) => s.id)).toEqual(["c", "a", "b"]);
    expect(r.plan.previous_version).toBe(loadPlan(file)!.previous_version);
    expect(r.plan.previous_version).toMatch(/\.bak000$/);
  });

  it("move a --after c: [b, c, a]", async () => {
    const file = writePlan(ABC);
    expect((await cmdMove(file, "a", undefined, "c")).ok).toBe(true);
    expect(stepIds(file)).toEqual([["b", "c", "a"]]);
  });

  it("move a --before b leaves the order unchanged and succeeds", async () => {
    const file = writePlan([["p1", [["a"], ["b"]]]]);
    expect((await cmdMove(file, "a", "b")).ok).toBe(true);
    expect(stepIds(file)).toEqual([["a", "b"]]);
  });
});

describe("cmdMove — steps across phases (FR-PLAN-0045)", () => {
  it("move a --after x: p1 [b], p2 [x, a], a keeps status and depends_on", async () => {
    const file = writePlan([["p1", [["a", "complete", ["b"]], ["b", "complete"]]], ["p2", [["x"]]]]);
    expect((await cmdMove(file, "a", undefined, "x")).ok).toBe(true);
    expect(stepIds(file)).toEqual([["b"], ["x", "a"]]);
    const a = loadPlan(file)!.phases[1]!.steps[1]!;
    expect([a.status, a.depends_on]).toEqual(["complete", ["b"]]);
  });

  it("move a --before x: p1 is left with steps [] and derives complete", async () => {
    const file = writePlan([["p1", [["a"]]], ["p2", [["x"]]]]);
    const result = await cmdMove(file, "a", "x");
    expect(result.ok).toBe(true);
    const plan = loadPlan(file)!;
    expect(plan.phases[0]!.steps).toEqual([]);
    expect(plan.phases[0]!.status).toBe("complete");
    expect(stepIds(file)).toEqual([[], ["a", "x"]]);
  });

  it("a removed step can be moved and stays removed; a removed step can be an anchor", async () => {
    const file = writePlan([["p1", [["a", "removed"], ["b"], ["c"]]]]);
    expect((await cmdMove(file, "a", undefined, "c")).ok).toBe(true);
    expect(stepIds(file)).toEqual([["b", "c", "a"]]);
    expect(loadPlan(file)!.phases[0]!.steps[2]!.status).toBe("removed");
    expect((await cmdMove(file, "b", undefined, "a")).ok).toBe(true);
    expect(stepIds(file)).toEqual([["c", "a", "b"]]);
  });

  it("moving into a phase holding 100 steps is size_limit_exceeded, file unchanged", async () => {
    const full: StepSpec[] = Array.from({ length: 100 }, (_, i) => [`q${i}`] as StepSpec);
    const file = writePlan([["p1", [["a"]]], ["p2", full]]);
    const before = fs.readFileSync(file);
    expect((await cmdMove(file, "a", "q0")).error).toBe("size_limit_exceeded");
    expect(fs.readFileSync(file).equals(before)).toBe(true);
    expect(backups(file)).toEqual([]);
  });
});

describe("cmdMove — phases (FR-PLAN-0045)", () => {
  it("move p3 --before p1: [p3, p1, p2] with their steps; next takes p3 as active", async () => {
    const file = writePlan([["p1", [["a"]]], ["p2", [["b"]]], ["p3", [["c"]]]]);
    expect((await cmdMove(file, "p3", "p1")).ok).toBe(true);
    expect(loadPlan(file)!.phases.map((p) => p.id)).toEqual(["p3", "p1", "p2"]);
    expect(stepIds(file)).toEqual([["c"], ["a"], ["b"]]);
    expect((await cmdNext(file)).result!.next.map((s) => s.id)).toEqual(["c"]);
  });

  it("move p1 --after p3: [p2, p3, p1]", async () => {
    const file = writePlan([["p1", [["a"]]], ["p2", [["b"]]], ["p3", [["c"]]]]);
    expect((await cmdMove(file, "p1", undefined, "p3")).ok).toBe(true);
    expect(loadPlan(file)!.phases.map((p) => p.id)).toEqual(["p2", "p3", "p1"]);
  });

  it("a phase holding an in_progress step can be moved; the step stays in_progress", async () => {
    const file = writePlan([["p1", [["a"]]], ["p2", [["b", "in_progress"]]]]);
    expect((await cmdMove(file, "p2", "p1")).ok).toBe(true);
    const plan = loadPlan(file)!;
    expect(plan.phases[0]!.id).toBe("p2");
    expect(plan.phases[0]!.steps[0]!.status).toBe("in_progress");
  });
});

describe("cmdMove — errors leave the file unchanged with no backup (FR-PLAN-0045)", () => {
  const plan: Array<[string, StepSpec[]]> = [["p1", [["a"], ["b"], ["c"]]], ["p2", [["x", "in_progress"]]]];

  it.each<[string, string, string | undefined, string | undefined, string]>([
    ["self anchor", "a", "a", undefined, "invalid_anchor"],
    ["entire_plan anchor", "a", "entire_plan", undefined, "invalid_anchor"],
    ["entire_plan target", "entire_plan", "a", undefined, "invalid_target"],
    ["step before phase", "a", "p2", undefined, "kind_mismatch"],
    ["phase after step", "p2", undefined, "a", "kind_mismatch"],
    ["unknown target", "zz", "a", undefined, "target_not_found"],
    ["unknown anchor", "a", "zz", undefined, "anchor_not_found"],
    ["no anchor", "a", undefined, undefined, "missing_anchor"],
    ["empty anchors", "a", "", "", "missing_anchor"],
    ["both anchors", "a", "b", "c", "conflicting_anchors"],
    ["in_progress step", "x", "a", undefined, "cannot_move_in_progress"],
  ])("%s → %s", async (_label, target, before, after, expected) => {
    const file = writePlan(plan);
    const bytes = fs.readFileSync(file);
    const result = await cmdMove(file, target, before, after);
    expect(result.ok).toBe(false);
    expect(result.error).toBe(expected);
    expect(fs.readFileSync(file).equals(bytes)).toBe(true);
    expect(backups(file)).toEqual([]);
  });

  it("a missing file is plan_not_found", async () => {
    expect((await cmdMove(path.join(tmpDir, "none.json"), "a", "b")).error).toBe("plan_not_found");
  });

  it("a corrupted file is plan_file_corrupted", async () => {
    const file = path.join(tmpDir, "bad.json");
    fs.writeFileSync(file, "{not json");
    expect((await cmdMove(file, "a", "b")).error).toBe("plan_file_corrupted");
  });
});

describe("cmdMove — dependency order across phases (FR-PLAN-0045)", () => {
  async function rejected(phases: Array<[string, StepSpec[]]>, target: string, before: string | undefined, after: string | undefined, error: string, mutate?: (p: Plan) => void) {
    const p = buildPlan(phases);
    mutate?.(p);
    const file = path.join(tmpDir, "plan.json");
    fs.writeFileSync(file, JSON.stringify(p, null, 2));
    const bytes = fs.readFileSync(file);
    const result = await cmdMove(file, target, before, after);
    expect(result.error).toBe(error);
    expect(fs.readFileSync(file).equals(bytes)).toBe(true);
    expect(backups(file)).toEqual([]);
  }

  it("stall scenario: p1 [a complete], p2 [s1, s2 → s1]; move s2 --after a → dependency_order: s1", async () => {
    await rejected([["p1", [["a", "complete"]]], ["p2", [["s1"], ["s2", "open", ["s1"]]]]], "s2", undefined, "a", "dependency_order: s1");
  });

  it("a dependency moved later than its dependent → dependency_order lists the dependent", async () => {
    await rejected([["p1", [["a"]]], ["p2", [["b", "open", ["a"]]]], ["p3", [["c"]]]], "a", undefined, "c", "dependency_order: b");
  });

  it("a removed dependency follows the same rule: the same move is rejected", async () => {
    await rejected([["p1", [["a", "removed"]]], ["p2", [["b", "open", ["a"]]]], ["p3", [["c"]]]], "a", undefined, "c", "dependency_order: b");
  });

  it("a move inside one phase is rejected when the step already depends on a later phase", async () => {
    await rejected([["p1", [["a", "open", ["x"]], ["b"]]], ["p2", [["x"]]]], "a", undefined, "b", "dependency_order: x");
  });

  it("p2 depends_on p1: move p2 --before p1 → dependency_order: p1; move p1 --after p2 → dependency_order: p2", async () => {
    const dep = (p: Plan) => { p.phases[1]!.depends_on = ["p1"]; };
    await rejected([["p1", [["a"]]], ["p2", [["b"]]]], "p2", "p1", undefined, "dependency_order: p1", dep);
    fs.rmSync(path.join(tmpDir, "plan.json"));
    await rejected([["p1", [["a"]]], ["p2", [["b"]]]], "p1", undefined, "p2", "dependency_order: p2", dep);
  });

  it("a moved phase whose step depends on a step of a phase it jumps ahead of → dependency_order: x", async () => {
    await rejected([["p1", [["a"]]], ["p2", [["x"]]], ["p3", [["y", "open", ["x"]]]]], "p3", "p2", undefined, "dependency_order: x");
  });

  it("a phase jumping behind the phase of a step depending on it lists that dependent", async () => {
    await rejected([["p1", [["x"]]], ["p2", [["y", "open", ["x"]]]], ["p3", [["z"]]]], "p1", undefined, "p3", "dependency_order: y");
  });

  it("within one phase order is not checked: b moved before its dependency a succeeds and waits in next", async () => {
    const file = writePlan([["p1", [["a"], ["b", "open", ["a"]]]]]);
    expect((await cmdMove(file, "b", "a")).ok).toBe(true);
    expect(stepIds(file)).toEqual([["b", "a"]]);
    expect((await cmdNext(file)).result!.next.map((s) => s.id)).toEqual(["a"]);
  });

  it("moves that respect cross-phase order succeed", async () => {
    const file = writePlan([["p1", [["a"]]], ["p2", [["b", "open", ["a"]], ["c"]]]]);
    expect((await cmdMove(file, "c", "a")).ok).toBe(true);
    expect((await cmdMove(file, "a", undefined, "b")).ok).toBe(true);
    expect(stepIds(file)).toEqual([["c"], ["b", "a"]]);
  });
});

describe("plan run delegate — move routing (FR-PLAN-0045)", () => {
  it("MCP-style input {target_id, before} has the same effect as the CLI form", async () => {
    const file = writePlan(ABC);
    const result = await planToolDef.run({ subcommand: "move", plan_file: file, target_id: "c", before: "a" });
    expect(result.ok).toBe(true);
    expect(stepIds(file)).toEqual([["c", "a", "b"]]);
  });

  it("requires plan_file and target_id", async () => {
    expect((await planToolDef.run({ subcommand: "move", target_id: "a", before: "b" })).error).toBe("missing plan_file");
    expect((await planToolDef.run({ subcommand: "move", plan_file: "x.json", before: "b" })).error).toBe("missing target_id");
  });

  it("the plan tool input schema declares before and after", () => {
    const props = (planToolDef.inputSchema as { properties: Record<string, unknown> }).properties;
    expect(props).toHaveProperty("before");
    expect(props).toHaveProperty("after");
  });

  it("unknown_command lists move", async () => {
    const result = await planToolDef.run({ subcommand: "explode" });
    expect(result.error).toBe(
      "unknown_command: explode | valid: create, next, update_status, show_status, query, upsert, create-with-template, upsert-with-template, list-templates, move",
    );
    expect(result.include_help).toBe(true);
  });
});
