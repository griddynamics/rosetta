/**
 * Unit tests: plan next enforces phase depends_on (FR-PLAN-0004, FR-PLAN-0011; issue #394).
 * - Untargeted: the active phase is the first phase, in array order, that is not complete and
 *   whose phase dependencies are all done (complete or removed).
 * - Targeted: a phase with a phase dependency that is not done returns no steps (count 0),
 *   with parent and Overall* counts as usual.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { cmdNext } from "../../../src/commands/plan/next.js";
import type { Plan, Status } from "../../../src/commands/plan/core.js";

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-phasedeps-"));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

type PhaseSpec = [id: string, deps: string[], steps: Array<[string, Status]>];

function writePlan(phases: PhaseSpec[]): string {
  const plan: Plan = {
    name: "Deps",
    description: "",
    status: "open",
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    previous_version: null,
    phases: phases.map(([id, deps, steps]) => ({
      id,
      name: id.toUpperCase(),
      description: "",
      status: "open",
      depends_on: deps,
      steps: steps.map(([sid, status]) => ({ id: sid, name: sid.toUpperCase(), prompt: `do ${sid}`, status, depends_on: [] })),
    })),
  };
  const file = path.join(tmpDir, "plan.json");
  fs.writeFileSync(file, JSON.stringify(plan, null, 2));
  return file;
}

const ids = (r: Awaited<ReturnType<typeof cmdNext>>): string[] => r.result!.next.map((s) => s.id);

describe("next --target with phase depends_on (FR-PLAN-0004)", () => {
  it("returns no steps while a phase dependency is open (issue #394 repro 1)", async () => {
    const file = writePlan([["p1", [], [["s1", "open"]]], ["p2", ["p1"], [["s2", "open"]]]]);
    const r = await cmdNext(file, "p2");
    expect(r.ok).toBe(true);
    expect(r.result!.count).toBe(0);
    expect(r.result!.next).toEqual([]);
    expect(r.result!.parent!.id).toBe("p2");
    expect(r.result!.parent!.status).toBe("open");
    expect(r.result!.OverallOpenCount).toBe(1);
  });

  it("returns no steps of any status while the phase is gated", async () => {
    const file = writePlan([
      ["p1", [], [["s1", "in_progress"]]],
      ["p2", ["p1"], [["a", "in_progress"], ["b", "blocked"], ["c", "failed"]]],
    ]);
    const r = await cmdNext(file, "p2", 10);
    expect(r.result!.count).toBe(0);
    expect(r.result!.OverallInProgressCount).toBe(1);
    expect(r.result!.OverallBlockedCount).toBe(1);
    expect(r.result!.OverallFailedCount).toBe(1);
  });

  it("returns steps once the phase dependency is complete", async () => {
    const file = writePlan([["p1", [], [["s1", "complete"]]], ["p2", ["p1"], [["s2", "open"]]]]);
    expect(ids(await cmdNext(file, "p2"))).toEqual(["s2"]);
  });

  it("a phase dependency whose steps are all removed is satisfied", async () => {
    const file = writePlan([["p1", [], [["s1", "removed"]]], ["p2", ["p1"], [["s2", "open"]]]]);
    expect(ids(await cmdNext(file, "p2"))).toEqual(["s2"]);
  });

  it("a phase dependency that has no steps is satisfied", async () => {
    const file = writePlan([["p1", [], []], ["p2", ["p1"], [["s2", "open"]]]]);
    expect(ids(await cmdNext(file, "p2"))).toEqual(["s2"]);
  });

  it("without phase dependencies --target still bypasses sequential order", async () => {
    const file = writePlan([["p1", [], [["s1", "open"]]], ["p2", [], [["s2", "open"]]]]);
    expect(ids(await cmdNext(file, "p2"))).toEqual(["s2"]);
  });
});

describe("next without target and phase depends_on (FR-PLAN-0011)", () => {
  it("skips a first phase that depends on a later phase (issue #394 repro 2)", async () => {
    const file = writePlan([["p2", ["p1"], [["s2", "open"]]], ["p1", [], [["s1", "open"]]]]);
    expect(ids(await cmdNext(file, undefined, 1))).toEqual(["s1"]);
  });

  it("returns the gated phase once its dependency is done", async () => {
    const file = writePlan([["p2", ["p1"], [["s2", "open"]]], ["p1", [], [["s1", "complete"]]]]);
    expect(ids(await cmdNext(file))).toEqual(["s2"]);
  });

  it("a removed phase dependency is satisfied", async () => {
    const file = writePlan([["p2", ["p1"], [["s2", "open"]]], ["p1", [], [["s1", "removed"]]]]);
    expect(ids(await cmdNext(file))).toEqual(["s2"]);
  });

  it("keeps sequential order among eligible phases", async () => {
    const file = writePlan([["p1", [], [["s1", "open"]]], ["p2", [], [["s2", "open"]]]]);
    expect(ids(await cmdNext(file))).toEqual(["s1"]);
  });

  it("returns count 0 when no phase that is not complete is eligible", async () => {
    // Writes reject an unknown dependency; this file is hand-edited so p1 depends on a missing phase.
    const file = writePlan([["p2", ["p1"], [["s2", "open"]]], ["p1", ["ghost"], [["s1", "open"]]]]);
    const r = await cmdNext(file);
    expect(r.ok).toBe(true);
    expect(r.result!.count).toBe(0);
    expect(r.result!.plan_status).toBe("open");
  });
});
