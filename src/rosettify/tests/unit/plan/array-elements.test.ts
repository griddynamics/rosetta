/**
 * Unit tests: every element of `phases` and of each `steps` array must be an object
 * (FR-PLAN-0010, FR-PLAN-0015). A null, scalar, or array element is invalid_data on every
 * subcommand, in a stored file and in an incoming payload, with no write and no backup.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { cmdNext } from "../../../src/commands/plan/next.js";
import { cmdShowStatus } from "../../../src/commands/plan/show-status.js";
import { cmdQuery } from "../../../src/commands/plan/query.js";
import { cmdUpdateStatus } from "../../../src/commands/plan/update-status.js";
import { cmdMove } from "../../../src/commands/plan/move.js";
import { cmdUpsert } from "../../../src/commands/plan/upsert.js";
import { cmdCreate } from "../../../src/commands/plan/create.js";
import { validateArrayShapes, type Plan } from "../../../src/commands/plan/core.js";

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-elements-"));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function goodPlan(): Record<string, unknown> {
  return {
    name: "Elements",
    description: "",
    status: "open",
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    previous_version: null,
    phases: [
      {
        id: "p1", name: "P1", description: "", status: "open", depends_on: [],
        steps: [
          { id: "a", name: "A", prompt: "do a", status: "open", depends_on: [] },
          { id: "b", name: "B", prompt: "do b", status: "open", depends_on: [] },
        ],
      },
    ],
  };
}

function writeRaw(plan: unknown): string {
  const file = path.join(tmpDir, "plan.json");
  fs.writeFileSync(file, JSON.stringify(plan, null, 2));
  return file;
}

function backups(file: string): string[] {
  return fs.readdirSync(path.dirname(file)).filter((e) => e.startsWith(path.basename(file) + ".bak"));
}

const PHASE_MSG = "invalid_data: phases[0] must be an object";
const STEP_MSG = "invalid_data: steps[0] of p1 must be an object";

// Stored files: [label, plan mutation, expected error]
const STORED: Array<[string, (p: Record<string, unknown>) => void, string]> = [
  ["phases [5]", (p) => { p["phases"] = [5]; }, PHASE_MSG],
  ["phases [null]", (p) => { p["phases"] = [null]; }, PHASE_MSG],
  ["phases [[]]", (p) => { p["phases"] = [[]]; }, PHASE_MSG],
  ["steps [null]", (p) => { (p["phases"] as Record<string, unknown>[])[0]!["steps"] = [null]; }, STEP_MSG],
  ["steps [5]", (p) => { (p["phases"] as Record<string, unknown>[])[0]!["steps"] = [5]; }, STEP_MSG],
];

describe("validateArrayShapes — element checks (FR-PLAN-0015)", () => {
  it("reports the index of the first bad phase", () => {
    const plan = { phases: [{ id: "p1", steps: [] }, "x"] } as unknown as Plan;
    expect(validateArrayShapes(plan)).toBe("invalid_data: phases[1] must be an object");
  });

  it("reports the index and phase of the first bad step", () => {
    const plan = { phases: [{ id: "p1", steps: [{ id: "a" }, ["b"]] }] } as unknown as Plan;
    expect(validateArrayShapes(plan)).toBe("invalid_data: steps[1] of p1 must be an object");
  });

  it("accepts object elements, null steps, and absent phases", () => {
    expect(validateArrayShapes({ phases: [{ id: "p1", steps: null }] } as unknown as Plan)).toBeNull();
    expect(validateArrayShapes({} as Plan)).toBeNull();
  });
});

describe("stored non-object element → invalid_data on reads (FR-PLAN-0015)", () => {
  it.each(STORED)("%s: next, show_status, query", async (_label, mutate, msg) => {
    const plan = goodPlan();
    mutate(plan);
    const file = writeRaw(plan);
    for (const r of [await cmdNext(file), await cmdNext(file, "p1"), await cmdShowStatus(file), await cmdQuery(file)]) {
      expect(r.ok).toBe(false);
      expect(r.error).toBe(msg);
    }
  });
});

describe("stored non-object element → invalid_data on writes, no write, no backup (FR-PLAN-0015)", () => {
  it.each(STORED)("%s: update_status, move, upsert", async (_label, mutate, msg) => {
    const plan = goodPlan();
    mutate(plan);
    const file = writeRaw(plan);
    const bytes = fs.readFileSync(file);
    for (const r of [
      await cmdUpdateStatus(file, "a", "complete"),
      await cmdMove(file, "a", undefined, "b"),
      await cmdUpsert(file, "entire_plan", { name: "X" }),
      await cmdUpsert(file, "p1", { name: "X" }),
    ]) {
      expect(r.ok).toBe(false);
      expect(r.error).toBe(msg);
    }
    expect(fs.readFileSync(file).equals(bytes)).toBe(true);
    expect(backups(file)).toEqual([]);
  });
});

describe("payload non-object element → invalid_data, no write, no backup (FR-PLAN-0015)", () => {
  it.each<[string, string, Record<string, unknown>, string | undefined, string]>([
    ["entire_plan phases [null]", "entire_plan", { phases: [null] }, undefined, PHASE_MSG],
    ["entire_plan phases [5]", "entire_plan", { phases: [5] }, undefined, PHASE_MSG],
    ["entire_plan steps [null] in a stored phase", "entire_plan", { phases: [{ id: "p1", steps: [null] }] }, undefined, STEP_MSG],
    ["entire_plan steps [5] in a new phase", "entire_plan", { phases: [{ id: "p9", steps: [5] }] }, undefined, "invalid_data: steps[0] of p9 must be an object"],
    ["phase target steps [null]", "p1", { steps: [null] }, undefined, STEP_MSG],
    ["new phase steps [[]]", "p9", { name: "N", steps: [[]] }, "phase", "invalid_data: steps[0] of p9 must be an object"],
  ])("upsert %s", async (_label, target, data, kind, msg) => {
    const file = writeRaw(goodPlan());
    const bytes = fs.readFileSync(file);
    const r = await cmdUpsert(file, target, data, kind);
    expect(r.ok).toBe(false);
    expect(r.error).toBe(msg);
    expect(fs.readFileSync(file).equals(bytes)).toBe(true);
    expect(backups(file)).toEqual([]);
  });

  it("upsert entire_plan phases [null] on a missing file → invalid_data, no file", async () => {
    const file = path.join(tmpDir, "none.json");
    const r = await cmdUpsert(file, "entire_plan", { phases: [null] });
    expect(r.error).toBe(PHASE_MSG);
    expect(fs.existsSync(file)).toBe(false);
  });

  it.each<[string, Record<string, unknown>, string]>([
    ["phases [null]", { name: "C", phases: [null] }, PHASE_MSG],
    ["phases [5]", { name: "C", phases: [5] }, PHASE_MSG],
    ["steps [null]", { name: "C", phases: [{ id: "p1", name: "P1", steps: [null] }] }, STEP_MSG],
  ])("create with %s → invalid_data, no file", async (_label, data, msg) => {
    const file = path.join(tmpDir, "created.json");
    const r = await cmdCreate(file, data);
    expect(r.ok).toBe(false);
    expect(r.error).toBe(msg);
    expect(fs.existsSync(file)).toBe(false);
  });

  it("a valid step patch on a valid file still succeeds", async () => {
    const file = writeRaw(goodPlan());
    const r = await cmdUpsert(file, "a", { name: "A2" });
    expect(r.ok).toBe(true);
  });
});
