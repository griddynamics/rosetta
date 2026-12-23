/**
 * Unit tests: every structural write validates the resulting plan against the
 * FR-PLAN-0017 schema. A rejected write changes no file and makes no backup.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { planToolDef } from "../../../src/commands/plan/index.js";
import { planHelpContent } from "../../../src/commands/plan/help-content.js";
import { createTemplates, upsertTemplates } from "../../../src/commands/plan/templates/index.js";

let tmpDir: string;
let planFile: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-schema-"));
  planFile = path.join(tmpDir, "plan.json");
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

type Obj = Record<string, unknown>;

const SEEDED_PREP = createTemplates["for-orchestrator"].content.phases[0]!.steps.length;
const SEEDED_PHASE = upsertTemplates["for-subagent"].content.steps.length;

function run(input: Obj) {
  return planToolDef.run({ plan_file: planFile, ...input });
}

function step(extra: Obj = {}): Obj {
  return { id: "s1", name: "S1", prompt: "do it", ...extra };
}

function phase(extra: Obj = {}, steps: unknown[] = [step()]): Obj {
  return { id: "p1", name: "P1", steps, ...extra };
}

function plan(phases: unknown[] = [phase()], extra: Obj = {}): Obj {
  return { name: "Schema", phases, ...extra };
}

/** Drops the key when value is ABSENT, else sets it. */
const ABSENT = Symbol("absent");
function withField(item: Obj, field: string, value: unknown): Obj {
  const out: Obj = { ...item, [field]: value };
  if (value === ABSENT) delete out[field];
  return out;
}

function writeRaw(phases: unknown[]): void {
  const stored = {
    name: "Schema",
    description: "",
    status: "open",
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    previous_version: null,
    phases,
  };
  fs.writeFileSync(planFile, JSON.stringify(stored, null, 2));
}

function seed(): void {
  writeRaw([
    {
      id: "p1", name: "P1", description: "", status: "open", depends_on: [],
      steps: [{ id: "s1", name: "S1", prompt: "do it", status: "open", depends_on: [] }],
    },
  ]);
}

function snapshot(): string | null {
  return fs.existsSync(planFile) ? fs.readFileSync(planFile, "utf8") : null;
}

/** The write fails with `error`, the file keeps its bytes (or stays absent) and has no backup. */
async function expectRejected(input: Obj, error: string): Promise<void> {
  const before = snapshot();
  const result = await run(input);
  expect(result.error).toBe(error);
  expect(result.ok).toBe(false);
  expect(snapshot()).toBe(before);
  expect(fs.readdirSync(tmpDir).filter((e) => e.includes(".bak"))).toEqual([]);
}

async function expectAccepted(input: Obj): Promise<void> {
  const result = await run(input);
  expect(result.error ?? null).toBeNull();
  expect(result.ok).toBe(true);
}

const create = (data: unknown): Obj => ({ subcommand: "create", data });
const upsert = (target_id: string, data: unknown, extra: Obj = {}): Obj =>
  ({ subcommand: "upsert", target_id, data, ...extra });
const createWithTemplate = (steps: unknown[]): Obj => ({
  subcommand: "create-with-template",
  template: "for-orchestrator",
  "plan-name": "Schema",
  "plan-description": "d",
  "phase-steps": JSON.stringify(steps),
});
const upsertWithTemplate = (phaseId: string, steps: unknown[]): Obj => ({
  subcommand: "upsert-with-template",
  template: "for-subagent",
  "phase-id": phaseId,
  "phase-name": "Phase",
  "phase-description": "d",
  "phase-steps": JSON.stringify(steps),
});

// ---------------------------------------------------------------------------
// Data root
// ---------------------------------------------------------------------------

describe("data root must be an object", () => {
  const ROOT_MSG = "invalid_data: data must be an object";
  const ROOTS: Array<[string, unknown]> = [
    ["array text", "[1,2]"],
    ["number text", "5"],
    ["string text", '"str"'],
    ["true text", "true"],
    ["array value", [1, 2]],
  ];
  const TARGETS: Array<[string, boolean, (data: unknown) => Obj]> = [
    ["create", false, create],
    ["upsert entire_plan, new file", false, (d) => upsert("entire_plan", d)],
    ["upsert entire_plan", true, (d) => upsert("entire_plan", d)],
    ["upsert phase", true, (d) => upsert("p1", d)],
    ["upsert step", true, (d) => upsert("s1", d)],
  ];

  describe.each(TARGETS)("%s", (_label, seeded, input) => {
    it.each(ROOTS)("rejects %s", async (_root, data) => {
      if (seeded) seed();
      await expectRejected(input(data), ROOT_MSG);
    });
  });

  it.each(["null", "0", "false", '""'])("%s stays missing_data", async (data) => {
    await expectRejected(create(data), "missing_data");
    await expectRejected(upsert("entire_plan", data), "missing_data");
  });
});

// ---------------------------------------------------------------------------
// Required fields
// ---------------------------------------------------------------------------

const BAD_IDS: Array<[string, unknown]> = [["absent", ABSENT], ["null", null], ["empty", ""]];
const BAD_STRINGS: Array<[string, unknown]> = [["absent", ABSENT], ["null", null], ["numeric", 7]];

const mustBe = (field: string, id: string): string => `invalid_data: ${field} of ${id} must be a string`;
const notArray = (id: string): string => `invalid_data: depends_on of ${id} must be an array`;

// [command label, seeded, input for a bad phase]
const PHASE_WRITES: Array<[string, boolean, (p: Obj) => Obj, number]> = [
  ["create", false, (p) => create(plan([p])), 0],
  ["upsert entire_plan, new file", false, (p) => upsert("entire_plan", plan([p])), 0],
  ["upsert entire_plan", true, (p) => upsert("entire_plan", { phases: [p] }), 1],
];

// [command label, seeded, input for a bad step, phase id, position of the step]
const STEP_WRITES: Array<[string, boolean, (s: Obj) => Obj, string, number]> = [
  ["create", false, (s) => create(plan([phase({}, [s])])), "p1", 0],
  ["upsert entire_plan, new file", false, (s) => upsert("entire_plan", plan([phase({}, [s])])), "p1", 0],
  ["upsert entire_plan", true, (s) => upsert("entire_plan", { phases: [{ id: "p1", steps: [s] }] }), "p1", 1],
  ["upsert phase", true, (s) => upsert("p1", { steps: [s] }), "p1", 1],
  ["create-with-template", false, (s) => createWithTemplate([s]), "ph-prep", SEEDED_PREP],
  ["upsert-with-template, new phase", true, (s) => upsertWithTemplate("p2", [s]), "p2", SEEDED_PHASE],
  ["upsert-with-template, existing phase", true, (s) => upsertWithTemplate("p1", [s]), "p1", 1 + SEEDED_PHASE],
];

describe("phase required fields", () => {
  describe.each(PHASE_WRITES)("%s", (_label, seeded, input, position) => {
    const newPhase = phase({ id: "p9" }, []);

    it.each(BAD_IDS)("%s id", async (_kind, value) => {
      if (seeded) seed();
      await expectRejected(input(withField(newPhase, "id", value)), "missing_id");
    });

    it("numeric id", async () => {
      if (seeded) seed();
      await expectRejected(input(withField(newPhase, "id", 7)), mustBe("id", `phases[${position}]`));
    });

    it.each(BAD_STRINGS)("%s name", async (_kind, value) => {
      if (seeded) seed();
      await expectRejected(input(withField(newPhase, "name", value)), mustBe("name", "p9"));
    });
  });
});

describe("step required fields", () => {
  describe.each(STEP_WRITES)("%s", (_label, seeded, input, phaseId, position) => {
    const newStep = step({ id: "s9" });

    it.each(BAD_IDS)("%s id", async (_kind, value) => {
      if (seeded) seed();
      await expectRejected(input(withField(newStep, "id", value)), "missing_id");
    });

    it("numeric id", async () => {
      if (seeded) seed();
      const where = `steps[${position}] of ${phaseId}`;
      await expectRejected(input(withField(newStep, "id", 7)), mustBe("id", where));
    });

    describe.each(["name", "prompt"])("%s", (field) => {
      it.each(BAD_STRINGS)("%s", async (_kind, value) => {
        if (seeded) seed();
        await expectRejected(input(withField(newStep, field, value)), mustBe(field, "s9"));
      });
    });
  });
});

describe("upsert of one item", () => {
  it.each(BAD_STRINGS)("new phase with %s name", async (_kind, value) => {
    seed();
    // an absent name defaults to the target id (FR-PLAN-0015), so only a present value can be bad
    if (value === ABSENT) return expectAccepted(upsert("p2", {}, { kind: "phase" }));
    await expectRejected(upsert("p2", { name: value }, { kind: "phase" }), mustBe("name", "p2"));
  });

  describe.each(["name", "prompt"])("new step, %s", (field) => {
    it.each(BAD_STRINGS)("%s", async (_kind, value) => {
      seed();
      const data = withField({ name: "S2", prompt: "x" }, field, value);
      await expectRejected(upsert("s2", data, { kind: "step", phase_id: "p1" }), mustBe(field, "s2"));
    });
  });

  it.each<[string, string, unknown]>([
    ["p1", "name", null],
    ["p1", "name", 7],
    ["s1", "name", null],
    ["s1", "name", 7],
    ["s1", "prompt", null],
    ["s1", "prompt", 7],
  ])("patch of %s with %s %s", async (target, field, value) => {
    seed();
    await expectRejected(upsert(target, { [field]: value }), mustBe(field, target));
  });
});

// ---------------------------------------------------------------------------
// Step status
// ---------------------------------------------------------------------------

describe("step status", () => {
  const STATUSES = ["open", "in_progress", "complete", "blocked", "failed", "removed"];

  it.each<[string, (s: Obj) => Obj]>([
    ["create", (s) => create(plan([phase({}, [s])]))],
    ["create-with-template", (s) => createWithTemplate([s])],
  ])("%s rejects an unknown status", async (_label, input) => {
    await expectRejected(input(step({ status: "done" })), "invalid_status: done");
    await expectRejected(input(step({ status: null })), "invalid_status: null");
  });

  it("create rejects a status that has no string form", async () => {
    const bad = step({ status: { toString: 1 } });
    await expectRejected(create(plan([phase({}, [bad])])), 'invalid_status: {"toString":1}');
  });

  it.each(STATUSES)("create accepts %s", async (status) => {
    await expectAccepted(create(plan([phase({}, [step({ status })])])));
  });

  it.each(STATUSES)("create-with-template accepts %s", async (status) => {
    await expectAccepted(createWithTemplate([step({ status })]));
  });

  it("ignores the status of a phase and of the plan", async () => {
    await expectAccepted(create(plan([phase({ status: "done" })], { status: "done" })));
  });
});

// ---------------------------------------------------------------------------
// Optional fields
// ---------------------------------------------------------------------------

describe("optional fields", () => {
  const PHASE_FIELDS = ["description", "subagent", "role", "model"];
  const STEP_FIELDS = ["subagent", "role", "model"];

  // [label, seeded, input]
  const ADD_PHASE: Array<[string, boolean, (extra: Obj) => Obj]> = [
    ["create", false, (x) => create(plan([phase({ id: "p9", ...x }, [])]))],
    ["upsert entire_plan", true, (x) => upsert("entire_plan", { phases: [phase({ id: "p9", ...x }, [])] })],
    ["upsert new phase", true, (x) => upsert("p9", { name: "P9", ...x }, { kind: "phase" })],
  ];
  const ADD_STEP: Array<[string, boolean, (extra: Obj) => Obj]> = [
    ["create", false, (x) => create(plan([phase({}, [step({ id: "s9", ...x })])]))],
    ["upsert phase", true, (x) => upsert("p1", { steps: [step({ id: "s9", ...x })] })],
    ["upsert new step", true, (x) => upsert("s9", { name: "S9", prompt: "x", ...x }, { kind: "step", phase_id: "p1" })],
  ];

  describe.each(ADD_PHASE)("phase added by %s", (_label, seeded, input) => {
    describe.each(PHASE_FIELDS)("%s", (field) => {
      it.each([5, null])("%s", async (value) => {
        if (seeded) seed();
        await expectRejected(input({ [field]: value }), mustBe(field, "p9"));
      });
    });

    it.each([5, null, "zz"])("depends_on %s", async (value) => {
      if (seeded) seed();
      await expectRejected(input({ depends_on: value }), notArray("p9"));
    });
  });

  describe.each(ADD_STEP)("step added by %s", (_label, seeded, input) => {
    describe.each(STEP_FIELDS)("%s", (field) => {
      it.each([5, null])("%s", async (value) => {
        if (seeded) seed();
        await expectRejected(input({ [field]: value }), mustBe(field, "s9"));
      });
    });

    it.each([5, null, "zz"])("depends_on %s", async (value) => {
      if (seeded) seed();
      await expectRejected(input({ depends_on: value }), notArray("s9"));
    });
  });

  it.each(PHASE_FIELDS)("patch of a phase with a numeric %s", async (field) => {
    seed();
    await expectRejected(upsert("p1", { [field]: 5 }), mustBe(field, "p1"));
  });

  it.each(STEP_FIELDS)("patch of a step with a numeric %s", async (field) => {
    seed();
    await expectRejected(upsert("s1", { [field]: 5 }), mustBe(field, "s1"));
  });

  it.each(["p1", "s1"])("patch of %s with a numeric depends_on", async (target) => {
    seed();
    await expectRejected(upsert(target, { depends_on: 5 }), notArray(target));
  });

  it("numeric plan description on create and upsert", async () => {
    const error = "invalid_data: description must be a string";
    await expectRejected(create(plan([], { description: 5 })), error);
    await expectRejected(upsert("entire_plan", plan([], { description: 5 })), error);
    seed();
    await expectRejected(upsert("entire_plan", { description: 5 }), error);
  });

  it("depends_on with a non-string element that matches an id", async () => {
    const phases = [phase({ depends_on: [7] }, []), phase({ id: 7 }, [])];
    await expectRejected(create(plan(phases)), "invalid_data: depends_on of p1 must be an array of strings");
  });

  it("null plan description means absent on create", async () => {
    await expectAccepted(create(plan([phase()], { description: null })));
  });

  it("null in a patch of an existing item removes the key", async () => {
    await expectAccepted(create(plan([phase({ role: "r" }, [step({ model: "m" })])])));
    await expectAccepted(upsert("p1", { role: null }));
    await expectAccepted(upsert("s1", { model: null }));
    expect(snapshot()).not.toContain('"role"');
    expect(snapshot()).not.toContain('"model"');
  });
});

// ---------------------------------------------------------------------------
// move
// ---------------------------------------------------------------------------

describe("move", () => {
  it("rejects a stored plan with a step without a prompt", async () => {
    writeRaw([
      {
        id: "p1", name: "P1", description: "", depends_on: [],
        steps: [
          { id: "a", name: "A", status: "open", depends_on: [] },
          { id: "b", name: "B", prompt: "do b", status: "open", depends_on: [] },
        ],
      },
    ]);
    await expectRejected({ subcommand: "move", target_id: "b", before: "a" }, mustBe("prompt", "a"));
  });

  it("rejects a stored step depends_on that is not an array", async () => {
    writeRaw([
      {
        id: "p1", name: "P1", description: "", depends_on: [],
        steps: [
          { id: "a", name: "A", prompt: "do a", status: "open", depends_on: 5 },
          { id: "b", name: "B", prompt: "do b", status: "open", depends_on: [] },
        ],
      },
    ]);
    await expectRejected({ subcommand: "move", target_id: "b", before: "a" }, notArray("a"));
  });

  it("rejects a stored phase depends_on that is not an array", async () => {
    writeRaw([
      { id: "p1", name: "P1", description: "", depends_on: 5, steps: [] },
      { id: "p2", name: "P2", description: "", depends_on: [], steps: [] },
    ]);
    await expectRejected({ subcommand: "move", target_id: "p2", before: "p1" }, notArray("p1"));
  });
});

// ---------------------------------------------------------------------------
// Unchanged behaviour
// ---------------------------------------------------------------------------

describe("unchanged behaviour", () => {
  it("defaults absent steps, depends_on and status; allows empty names and prompts", async () => {
    await expectAccepted(create(plan([{ id: "p1", name: "" }, phase({ id: "p2" }, [step({ name: "", prompt: "" })])])));
    const stored = JSON.parse(snapshot()!) as { phases: Obj[] };
    expect(stored.phases[0]).toMatchObject({ steps: [], depends_on: [] });
    expect((stored.phases[1]!["steps"] as Obj[])[0]).toMatchObject({ status: "open", depends_on: [] });
  });

  it("keeps the plan-name code", async () => {
    await expectRejected(create(plan([], { name: 5 })), "size_limit_exceeded");
  });

  it.each<[string, Obj[]]>([
    ["duplicate_id", [{ id: "s1" }, { id: "s1" }]],
    ["unknown_dependency", [{ id: "s1", depends_on: ["zz"] }]],
    ["unknown_dependency", [{ id: "s1", depends_on: [5] }]],
    ["size_limit_exceeded", [{ id: "s1", extra: "x".repeat(100_000) }]],
  ])("%s comes before the field checks", async (error, steps) => {
    await expectRejected(create(plan([phase({}, steps)])), error);
  });

  it("accepts each bundled template", async () => {
    await expectAccepted(createWithTemplate([]));
    await expectAccepted(upsertWithTemplate("p2", []));
    await expectAccepted(upsertWithTemplate("p2", []));
  });

  it("accepts the phase-steps of the help examples", async () => {
    const examples = planHelpContent.subcommands
      .filter((s) => s.name.endsWith("-with-template"))
      .map((s) => JSON.parse(/'(\[.*\])'$/.exec((s as { examples: { real: string } }).examples.real)![1]!) as Obj[]);
    expect(examples).toHaveLength(2);
    await expectAccepted(createWithTemplate(examples[0]!));
    await expectAccepted(upsertWithTemplate("ph-impl", examples[1]!));
  });

  it("reads and updates a stored plan that breaks the schema, which upsert can repair", async () => {
    writeRaw([
      {
        id: "p1", name: "P1", description: "", depends_on: [],
        steps: [
          { id: "a", name: "A", status: "open", depends_on: [] },
          { id: "b", name: "B", prompt: "do b", status: "done", depends_on: [] },
        ],
      },
    ]);
    await expectAccepted({ subcommand: "next" });
    await expectAccepted({ subcommand: "show_status" });
    await expectAccepted({ subcommand: "query" });
    await expectAccepted({ subcommand: "update_status", target_id: "b", new_status: "open" });
    await expectAccepted(upsert("a", { prompt: "do a" }));
    await expectAccepted({ subcommand: "move", target_id: "b", before: "a" });
  });
});
