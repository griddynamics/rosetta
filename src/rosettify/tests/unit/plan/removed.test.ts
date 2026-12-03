/**
 * Unit tests for the removed status and its effects:
 * FR-PLAN-0002 (status enum), FR-PLAN-0003 (derivation, read-time derivation), FR-PLAN-0004 (deps),
 * FR-PLAN-0011 (next), FR-PLAN-0012 / FR-PLAN-0046 (update_status removed, phase cascade),
 * FR-PLAN-0013 (show_status totals), FR-PLAN-0015 (null phases/steps), FR-PLAN-0010 (create).
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { cmdUpdateStatus } from "../../../src/commands/plan/update-status.js";
import { cmdNext } from "../../../src/commands/plan/next.js";
import { cmdShowStatus } from "../../../src/commands/plan/show-status.js";
import { cmdQuery } from "../../../src/commands/plan/query.js";
import { cmdUpsert } from "../../../src/commands/plan/upsert.js";
import { cmdCreate } from "../../../src/commands/plan/create.js";
import { cmdMove } from "../../../src/commands/plan/move.js";
import {
  type Plan,
  type Status,
  type ShowStatusPlanResult,
  type Phase,
  computeStatusFromChildren,
  propagateStatuses,
  normalizePlan,
  depsSatisfied,
  isDone,
  savePlan,
  loadPlan,
  findStep,
  findPhase,
} from "../../../src/commands/plan/core.js";

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-removed-"));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

type StepSpec = [id: string, status: Status, deps?: string[]];

/** Builds a plan from phase specs: [phaseId, [[stepId, status, deps?], ...]]. */
function buildPlan(phases: Array<[string, StepSpec[]]>): Plan {
  return {
    name: "Removal",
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
      steps: steps.map(([sid, status, deps]) => ({ id: sid, name: sid.toUpperCase(), prompt: `do ${sid}`, status, depends_on: deps ?? [] })),
    })),
  };
}

/** Writes the plan as-is (no derivation), so stale stored statuses survive. */
function writeRaw(plan: unknown): string {
  const file = path.join(tmpDir, "plan.json");
  fs.writeFileSync(file, JSON.stringify(plan, null, 2));
  return file;
}

function backups(file: string): string[] {
  return fs.readdirSync(path.dirname(file)).filter((e) => e.startsWith(path.basename(file) + ".bak"));
}

// ---------------------------------------------------------------------------
// FR-PLAN-0002 / FR-PLAN-0003 / FR-PLAN-0004 — core rules
// ---------------------------------------------------------------------------

describe("core — removed counts as complete (FR-PLAN-0003)", () => {
  it.each<[Status[], Status]>([
    [["complete", "removed"], "complete"],
    [["removed", "removed"], "complete"],
    [["removed", "open"], "in_progress"],
    [["removed", "failed"], "failed"],
    [["removed", "blocked"], "blocked"],
  ])("steps %j derive %s", (statuses, expected) => {
    expect(computeStatusFromChildren(statuses)).toBe(expected);
  });

  it("an empty child list takes the whenEmpty status", () => {
    expect(computeStatusFromChildren([], "complete")).toBe("complete");
    expect(computeStatusFromChildren([])).toBe("open");
  });

  it("a phase with no steps derives complete; a plan with no phases derives open", () => {
    const plan = buildPlan([["p1", []]]);
    plan.phases[0]!.status = "in_progress";
    propagateStatuses(plan);
    expect(plan.phases[0]!.status).toBe("complete");
    expect(plan.status).toBe("complete");

    const empty = buildPlan([]);
    empty.status = "complete";
    propagateStatuses(empty);
    expect(empty.status).toBe("open");
  });

  it("phase p1 [complete] and p2 [removed]: p2 complete and plan complete", () => {
    const plan = buildPlan([["p1", [["a", "complete"]]], ["p2", [["b", "removed"]]]]);
    propagateStatuses(plan);
    expect(plan.phases[1]!.status).toBe("complete");
    expect(plan.status).toBe("complete");
  });

  it("normalizePlan turns null or absent phases into []; absent steps are read as [] without being added", () => {
    const plan = { name: "X", phases: null } as unknown as Plan;
    normalizePlan(plan);
    expect(plan.phases).toEqual([]);
    expect(plan.status).toBe("open");

    const p2 = { name: "Y", phases: [{ id: "p1", steps: null }, { id: "p2" }] } as unknown as Plan;
    normalizePlan(p2);
    expect(p2.phases.map((p) => p.steps)).toEqual([null, undefined]);
    expect(p2.phases.map((p) => p.status)).toEqual(["complete", "complete"]);
  });

  it("depsSatisfied accepts complete and removed only (FR-PLAN-0004)", () => {
    const map = new Map<string, Status>([["a", "removed"], ["b", "complete"], ["c", "open"]]);
    expect(depsSatisfied({ depends_on: ["a", "b"] }, map)).toBe(true);
    expect(depsSatisfied({ depends_on: ["a", "c"] }, map)).toBe(false);
    expect(isDone("removed")).toBe(true);
    expect(isDone("failed")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// FR-PLAN-0002 / FR-PLAN-0046 — update_status removed on a step
// ---------------------------------------------------------------------------

describe("update_status <step> removed (FR-PLAN-0046)", () => {
  it("an open step is stored removed with name, prompt and depends_on unchanged", async () => {
    const file = writeRaw(buildPlan([["p1", [["s0", "complete"], ["s1", "open", ["s0"]]]]]));
    const result = await cmdUpdateStatus(file, "s1", "removed");
    expect(result.error).toBeNull();
    expect(result.result).toEqual({ id: "s1", status: "removed", plan_status: "complete" });
    expect(findStep(loadPlan(file)!, "s1")!.step).toEqual({ id: "s1", name: "S1", prompt: "do s1", status: "removed", depends_on: ["s0"] });
  });

  it("a complete step can be removed", async () => {
    const file = writeRaw(buildPlan([["p1", [["s1", "complete"], ["s2", "open"]]]]));
    const result = await cmdUpdateStatus(file, "s1", "removed");
    expect(result.ok).toBe(true);
    expect(findStep(loadPlan(file)!, "s1")!.step.status).toBe("removed");
  });

  it("an in_progress step is rejected; the file is byte-identical and no backup exists", async () => {
    const file = writeRaw(buildPlan([["p1", [["s1", "in_progress"]]]]));
    const before = fs.readFileSync(file);
    const result = await cmdUpdateStatus(file, "s1", "removed");
    expect(result.ok).toBe(false);
    expect(result.error).toBe("cannot_remove_in_progress: s1");
    expect(fs.readFileSync(file).equals(before)).toBe(true);
    expect(backups(file)).toEqual([]);
  });

  it("an already removed step stays removed", async () => {
    const file = writeRaw(buildPlan([["p1", [["s1", "removed"], ["s2", "open"]]]]));
    const result = await cmdUpdateStatus(file, "s1", "removed");
    expect(result.ok).toBe(true);
    expect(findStep(loadPlan(file)!, "s1")!.step.status).toBe("removed");
  });

  it("a removed step set back to open is returned by next again", async () => {
    const file = writeRaw(buildPlan([["p1", [["s1", "removed"], ["s2", "complete"]]]]));
    expect((await cmdUpdateStatus(file, "s1", "open")).result!.status).toBe("open");
    const next = await cmdNext(file);
    expect(next.result!.next.map((s) => s.id)).toEqual(["s1"]);
  });

  it("a step depending on a removed step becomes ready (FR-PLAN-0004)", async () => {
    const file = writeRaw(buildPlan([["p1", [["s1a", "open"]]], ["p2", [["s2a", "open", ["s1a"]]]]]));
    expect((await cmdNext(file, "p2")).result!.count).toBe(0);
    await cmdUpdateStatus(file, "s1a", "removed");
    expect((await cmdNext(file, "p2")).result!.next.map((s) => s.id)).toEqual(["s2a"]);
  });

  it("an unknown status is still rejected (FR-PLAN-0002)", async () => {
    const file = writeRaw(buildPlan([["p1", [["s1", "open"]]]]));
    expect((await cmdUpdateStatus(file, "s1", "done")).error).toBe("invalid_status: done");
  });
});

// ---------------------------------------------------------------------------
// FR-PLAN-0012 / FR-PLAN-0046 — update_status <phase> removed (cascade)
// ---------------------------------------------------------------------------

describe("update_status <phase> removed — cascade (FR-PLAN-0046)", () => {
  it("removes every step that is not complete; complete stays complete; the phase derives complete", async () => {
    const file = writeRaw(buildPlan([["p1", [["a", "complete"], ["b", "failed"], ["c", "open"]]], ["p2", [["x", "open"]]]]));
    const result = await cmdUpdateStatus(file, "p1", "removed");
    expect(result.error).toBeNull();
    expect(result.result).toEqual({ id: "p1", status: "removed", plan_status: "in_progress" });
    const plan = loadPlan(file)!;
    expect(plan.phases[0]!.steps.map((s) => s.status)).toEqual(["complete", "removed", "removed"]);
    expect(plan.phases[0]!.status).toBe("complete");
    expect(plan.phases[1]!.steps[0]!.status).toBe("open");
  });

  it("p1 [a complete, b open]: a stays complete, b is removed", async () => {
    const file = writeRaw(buildPlan([["p1", [["a", "complete"], ["b", "open"]]]]));
    expect((await cmdUpdateStatus(file, "p1", "removed")).ok).toBe(true);
    expect(loadPlan(file)!.phases[0]!.steps.map((s) => [s.id, s.status])).toEqual([["a", "complete"], ["b", "removed"]]);
  });

  it("rejects the whole call listing every in_progress step in plan order; nothing changes", async () => {
    const file = writeRaw(buildPlan([["p1", [["s1", "open"], ["s2", "in_progress"], ["s3", "in_progress"]]]]));
    const before = fs.readFileSync(file);
    const result = await cmdUpdateStatus(file, "p1", "removed");
    expect(result.error).toBe("cannot_remove_in_progress: s2, s3");
    expect(fs.readFileSync(file).equals(before)).toBe(true);
    expect(backups(file)).toEqual([]);
    expect(findStep(loadPlan(file)!, "s1")!.step.status).toBe("open");
  });

  it("a phase with no steps is accepted with no step changed and derives complete", async () => {
    const file = writeRaw(buildPlan([["p1", []], ["p2", [["x", "open"]]]]));
    const result = await cmdUpdateStatus(file, "p1", "removed");
    expect(result.ok).toBe(true);
    const plan = loadPlan(file)!;
    expect(plan.phases[0]!.steps).toEqual([]);
    expect(plan.phases[0]!.status).toBe("complete");
  });

  it("a phase id with any other status is phase_status_is_derived (FR-PLAN-0012)", async () => {
    const file = writeRaw(buildPlan([["p1", [["a", "open"]]]]));
    expect((await cmdUpdateStatus(file, "p1", "open")).error).toBe("phase_status_is_derived");
    expect((await cmdUpdateStatus(file, "p1", "complete")).error).toBe("phase_status_is_derived");
  });
});

// ---------------------------------------------------------------------------
// FR-PLAN-0011 — next with removed steps and empty phases
// ---------------------------------------------------------------------------

describe("next with removed steps (FR-PLAN-0011)", () => {
  it("skips removed steps and counts them in OverallRemovedCount", async () => {
    const file = writeRaw(buildPlan([["p1", [["s1", "removed"], ["s2", "open"]]]]));
    const r = (await cmdNext(file)).result!;
    expect(r.next.map((s) => s.id)).toEqual(["s2"]);
    expect(r.OverallRemovedCount).toBe(1);
  });

  it.each<[string, StepSpec[]]>([
    ["[complete, removed]", [["a", "complete"], ["b", "removed"]]],
    ["[removed, removed]", [["a", "removed"], ["b", "removed"]]],
    ["no steps", []],
  ])("phase-1 %s does not stall next: phase-2 is active", async (_label, steps) => {
    const file = writeRaw(buildPlan([["p1", steps], ["p2", [["x", "open"]]]]));
    const r = (await cmdNext(file)).result!;
    expect(r.next.map((s) => s.id)).toEqual(["x"]);
  });

  it("target phase whose steps are all removed: count 0, parent complete, only removed counted", async () => {
    const file = writeRaw(buildPlan([["p1", [["a", "open"]]], ["p2", [["x", "removed"], ["y", "removed"], ["z", "removed"]]]]));
    const r = (await cmdNext(file, "p2")).result!;
    expect(r.count).toBe(0);
    expect(r.parent!.status).toBe("complete");
    expect(r.OverallRemovedCount).toBe(3);
    expect([r.OverallOpenCount, r.OverallInProgressCount, r.OverallBlockedCount, r.OverallFailedCount, r.OverallCompleteCount]).toEqual([0, 0, 0, 0, 0]);
  });

  it("the six Overall* fields sum to the number of steps in scope", async () => {
    const file = writeRaw(buildPlan([["p1", [["a", "open"], ["b", "in_progress"], ["c", "blocked"], ["d", "failed"], ["e", "complete"], ["f", "removed"]]]]));
    const r = (await cmdNext(file)).result!;
    const sum = r.OverallOpenCount + r.OverallInProgressCount + r.OverallBlockedCount + r.OverallFailedCount + r.OverallCompleteCount + r.OverallRemovedCount;
    expect(sum).toBe(6);
  });
});

// ---------------------------------------------------------------------------
// FR-PLAN-0003 — reads derive statuses at read time and never write
// ---------------------------------------------------------------------------

describe("read-time derivation of stale stored statuses (FR-PLAN-0003)", () => {
  function staleFile(): string {
    const plan = buildPlan([["p-empty", []], ["p2", [["x", "open"]]]]);
    plan.phases[0]!.status = "open"; // stale: a phase with no steps derives complete
    plan.status = "failed"; // stale: derives open
    return writeRaw(plan);
  }

  it("next treats a stored-open empty phase as complete and reports the derived plan status", async () => {
    const file = staleFile();
    const before = fs.readFileSync(file);
    const r = (await cmdNext(file)).result!;
    expect(r.next.map((s) => s.id)).toEqual(["x"]);
    expect(r.plan_status).toBe("in_progress");
    expect(fs.readFileSync(file).equals(before)).toBe(true);
    expect(backups(file)).toEqual([]);
  });

  it("show_status and query report the derived phase status without writing", async () => {
    const file = staleFile();
    const before = fs.readFileSync(file);
    const show = (await cmdShowStatus(file)).result as ShowStatusPlanResult;
    expect(show.phase_summary[0]!.status).toBe("complete");
    expect(show.status).toBe("in_progress");
    const phase = (await cmdQuery(file, "p-empty")).result as Phase;
    expect(phase.status).toBe("complete");
    expect(fs.readFileSync(file).equals(before)).toBe(true);
  });

  it("reads of a plan file stored with phases null do not crash", async () => {
    const file = writeRaw({ ...buildPlan([]), phases: null });
    expect((await cmdNext(file)).result!.count).toBe(0);
    expect(((await cmdShowStatus(file)).result as ShowStatusPlanResult).steps.total).toBe(0);
    expect(((await cmdQuery(file)).result as Plan).phases).toEqual([]);
    expect((await cmdUpdateStatus(file, "zz", "open")).error).toBe("target_not_found");
  });
});

// ---------------------------------------------------------------------------
// FR-PLAN-0013 — show_status totals with removed
// ---------------------------------------------------------------------------

describe("show_status totals (FR-PLAN-0013)", () => {
  it("1 complete, 1 removed, 2 open: removed=1 and progress_pct=50", async () => {
    const file = writeRaw(buildPlan([["p1", [["a", "complete"], ["b", "removed"], ["c", "open"], ["d", "open"]]]]));
    const r = (await cmdShowStatus(file)).result as ShowStatusPlanResult;
    expect(r.steps).toMatchObject({ total: 4, removed: 1, complete: 1, progress_pct: 50 });
  });

  it("all steps removed: removed=total and progress_pct=100", async () => {
    const file = writeRaw(buildPlan([["p1", [["a", "removed"], ["b", "removed"]]]]));
    const r = (await cmdShowStatus(file)).result as ShowStatusPlanResult;
    expect(r.steps.removed).toBe(r.steps.total);
    expect(r.steps.progress_pct).toBe(100);
    expect(r.phases.removed).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// FR-PLAN-0015 — null phases / steps in upsert; FR-PLAN-0010 — create derives phase status
// ---------------------------------------------------------------------------

describe("upsert with null phases or steps (FR-PLAN-0015)", () => {
  it("{phases: null} leaves phases [] and plan open; later calls succeed", async () => {
    const file = writeRaw(buildPlan([["p1", [["a", "complete"]]]]));
    const result = await cmdUpsert(file, "entire_plan", { phases: null });
    expect(result.error).toBeNull();
    expect(result.result!.plan.status).toBe("open");
    const plan = loadPlan(file)!;
    expect(plan.phases).toEqual([]);
    expect(plan.status).toBe("open");
    expect((await cmdNext(file)).ok).toBe(true);
    expect((await cmdShowStatus(file)).ok).toBe(true);
    expect((await cmdQuery(file)).ok).toBe(true);
    expect((await cmdUpsert(file, "p-new", { name: "New" }, "phase")).ok).toBe(true);
  });

  it("{phases: null} on a missing file creates a plan with phases []", async () => {
    const file = path.join(tmpDir, "fresh.json");
    const result = await cmdUpsert(file, "entire_plan", { name: "Fresh", phases: null });
    expect(result.ok).toBe(true);
    expect(loadPlan(file)!.phases).toEqual([]);
  });

  it("p1 {steps: null} on a phase stored in_progress: steps [] and complete; plan re-derived", async () => {
    const plan = buildPlan([["p1", [["a", "complete"], ["b", "open"]]], ["p2", [["x", "open"]]]]);
    propagateStatuses(plan);
    expect(plan.phases[0]!.status).toBe("in_progress");
    const file = writeRaw(plan);
    const result = await cmdUpsert(file, "p1", { steps: null });
    expect(result.ok).toBe(true);
    const stored = loadPlan(file)!;
    expect(findPhase(stored, "p1")).toMatchObject({ steps: [], status: "complete" });
    expect(stored.status).toBe("in_progress");
  });

  it("steps: null inside an entire_plan phase patch leaves that phase with steps []", async () => {
    const file = writeRaw(buildPlan([["p1", [["a", "open"]]]]));
    const result = await cmdUpsert(file, "entire_plan", { phases: [{ id: "p1", steps: null }, { id: "p2", name: "P2", steps: null }] });
    expect(result.ok).toBe(true);
    const stored = loadPlan(file)!;
    expect(stored.phases.map((p) => [p.id, p.steps, p.status])).toEqual([["p1", [], "complete"], ["p2", [], "complete"]]);
    expect(stored.status).toBe("complete");
  });

  it("writes keep a stored phase without a steps key in that shape, with its status derived", async () => {
    const plan = buildPlan([["p-empty", []], ["p1", [["a", "open"]]]]) as unknown as { phases: Record<string, unknown>[] };
    delete plan.phases[0]!["steps"];
    const file = writeRaw(plan);
    expect((await cmdUpdateStatus(file, "p-empty", "removed")).ok).toBe(true);
    expect((await cmdUpsert(file, "p1", { name: "Renamed" })).ok).toBe(true);
    const stored = loadPlan(file)!.phases[0]!;
    expect("steps" in stored).toBe(false);
    expect(stored.status).toBe("complete");
    // a new step added to that phase creates its steps array
    expect((await cmdUpsert(file, "s-new", { name: "N", prompt: "n" }, "step", "p-empty")).ok).toBe(true);
    expect(loadPlan(file)!.phases[0]!.steps.map((s) => s.id)).toEqual(["s-new"]);
  });

  it("upsert reaches a step in a file stored without phases array", async () => {
    const file = writeRaw({ ...buildPlan([]), phases: undefined });
    const result = await cmdUpsert(file, "p1", { name: "P1" }, "phase");
    expect(result.ok).toBe(true);
    expect(loadPlan(file)!.phases.map((p) => p.status)).toEqual(["complete"]);
  });
});

describe("create derives phase status (FR-PLAN-0010)", () => {
  it("a phase with steps is open, a phase with no steps is complete", async () => {
    const file = path.join(tmpDir, "created.json");
    const result = await cmdCreate(file, {
      name: "C",
      phases: [{ id: "p1", name: "P1", steps: [{ id: "s1", name: "S1", prompt: "x" }] }, { id: "p2", name: "P2" }],
    });
    expect(result.ok).toBe(true);
    expect(result.result!.phases.map((p) => p.status)).toEqual(["open", "complete"]);
    expect(result.result!.phases[0]!.steps[0]!.status).toBe("open");
  });
});

// ---------------------------------------------------------------------------
// FR-PLAN-0015 / FR-PLAN-0010 — phases/steps that are neither array, absent, nor null are invalid_data
// ---------------------------------------------------------------------------

describe("non-array phases or steps are invalid_data (FR-PLAN-0015)", () => {
  function badFile(kind: "phases" | "steps"): string {
    const plan = buildPlan([["p1", [["a", "open"], ["b", "open"]]]]) as unknown as Record<string, unknown>;
    if (kind === "phases") plan["phases"] = { p1: {} };
    else (plan["phases"] as Record<string, unknown>[])[0]!["steps"] = "a,b";
    return writeRaw(plan);
  }

  it.each(["phases", "steps"] as const)("stored %s value: reads return invalid_data", async (kind) => {
    const file = badFile(kind);
    for (const r of [await cmdNext(file), await cmdShowStatus(file), await cmdQuery(file)]) {
      expect(r.ok).toBe(false);
      expect(r.error).toMatch(/^invalid_data: /);
    }
  });

  it.each(["phases", "steps"] as const)("stored %s value: writes return invalid_data with no write and no backup", async (kind) => {
    const file = badFile(kind);
    const bytes = fs.readFileSync(file);
    for (const r of [
      await cmdUpdateStatus(file, "a", "complete"),
      await cmdMove(file, "a", undefined, "b"),
      await cmdUpsert(file, "entire_plan", { name: "X" }),
    ]) {
      expect(r.error).toMatch(/^invalid_data: /);
    }
    expect(fs.readFileSync(file).equals(bytes)).toBe(true);
    expect(backups(file)).toEqual([]);
  });

  it.each<[string, string, Record<string, unknown>, string | undefined]>([
    ["phases string on entire_plan", "entire_plan", { phases: "p1" }, undefined],
    ["phases object on entire_plan", "entire_plan", { phases: { id: "p1" } }, undefined],
    ["steps string on a phase target", "p1", { steps: "a" }, undefined],
    ["steps object in an entire_plan phase", "entire_plan", { phases: [{ id: "p1", steps: { id: "a" } }] }, undefined],
    ["steps string on a new phase", "p-new", { name: "N", steps: "x" }, "phase"],
  ])("upsert %s → invalid_data, no write, no backup", async (_label, target, data, kind) => {
    const file = writeRaw(buildPlan([["p1", [["a", "open"]]]]));
    const bytes = fs.readFileSync(file);
    const r = await cmdUpsert(file, target, data, kind);
    expect(r.error).toMatch(/^invalid_data: /);
    expect(fs.readFileSync(file).equals(bytes)).toBe(true);
    expect(backups(file)).toEqual([]);
  });

  it("upsert entire_plan with phases string on a missing file → invalid_data, no file", async () => {
    const file = path.join(tmpDir, "none.json");
    expect((await cmdUpsert(file, "entire_plan", { phases: "x" })).error).toMatch(/^invalid_data: /);
    expect(fs.existsSync(file)).toBe(false);
  });

  it.each<[string, Record<string, unknown>]>([
    ["phases object", { name: "C", phases: { id: "p1" } }],
    ["steps string", { name: "C", phases: [{ id: "p1", name: "P1", steps: "s1" }] }],
  ])("create with %s → invalid_data, no file", async (_label, data) => {
    const file = path.join(tmpDir, "created.json");
    expect((await cmdCreate(file, data)).error).toMatch(/^invalid_data: /);
    expect(fs.existsSync(file)).toBe(false);
  });

  it("null phases and null steps are still accepted by create", async () => {
    const file = path.join(tmpDir, "created.json");
    const r = await cmdCreate(file, { name: "C", phases: [{ id: "p1", name: "P1", steps: null }] });
    expect(r.ok).toBe(true);
    expect(loadPlan(file)!.phases[0]!.steps).toEqual([]);
  });
});
