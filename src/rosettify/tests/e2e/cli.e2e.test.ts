/**
 * CLI E2E tests — spawns the built rosettify binary as a subprocess.
 *
 * Requires: npm run build must have been run first.
 */
import { describe, it, expect, beforeAll, beforeEach, afterEach } from "vitest";
import { spawn, spawnSync } from "child_process";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { fileURLToPath, pathToFileURL } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../");
const BIN = path.join(REPO_ROOT, "dist/bin/rosettify.js");
const NODE = process.execPath;

let tmpDir: string;

beforeAll(() => {
  if (!fs.existsSync(BIN)) {
    throw new Error(`Binary not found: ${BIN}. Run 'npm run build --prefix rosettify' first.`);
  }
});

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rosettify-e2e-cli-"));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function planFile(name = "plan.json"): string {
  return path.join(tmpDir, name);
}

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------

interface SpawnResult {
  stdout: string;
  stderr: string;
  status: number | null;
  json: unknown;
}

function run(args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}): SpawnResult {
  const result = spawnSync(NODE, [BIN, ...args], {
    cwd: options.cwd,
    env: options.env,
    encoding: "utf8",
    timeout: 15000,
  });
  let json: unknown = null;
  const out = result.stdout ?? "";
  try {
    json = JSON.parse(out);
  } catch {
    // not JSON — that's ok for some cases
  }
  return {
    stdout: out,
    stderr: result.stderr ?? "",
    status: result.status,
    json,
  };
}

function runAsync(args: string[]): Promise<SpawnResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(NODE, [BIN, ...args], { stdio: "pipe", timeout: 15000 });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (data) => { stdout += data; });
    child.stderr.on("data", (data) => { stderr += data; });
    child.on("error", reject);
    child.on("close", (status) => {
      try {
        resolve({ stdout, stderr, status, json: JSON.parse(stdout) });
      } catch (error) {
        reject(new Error(`Invalid CLI output (exit ${status}): ${stdout} ${stderr}`, { cause: error }));
      }
    });
  });
}

function loggingEnv(homeDir: string): NodeJS.ProcessEnv {
  const env = { ...process.env, HOME: homeDir };
  delete env.ROSETTIFY_LOG;
  delete env.ROSETTIFY_LOG_LEVEL;
  return env;
}

// ---------------------------------------------------------------------------
// help command
// ---------------------------------------------------------------------------

describe("CLI — help command", () => {
  it("rosettify help returns top-level listing", () => {
    const r = run(["help"]);
    expect(r.status).toBe(0);
    // Success: r.json IS the result payload directly (no envelope wrapper)
    expect((r.json as any).ok).toBeUndefined();
    expect((r.json as any).include_help).toBeUndefined();
    const res = r.json as { tool: string; version: string; commands: { name: string }[] };
    expect(res.tool).toBe("rosettify");
    expect(res.version).toBeDefined();
    expect(Array.isArray(res.commands)).toBe(true);
  });

  it("rosettify help plan returns plan detail with subcommands", () => {
    const r = run(["help", "plan"]);
    expect(r.status).toBe(0);
    // Success: r.json IS the result payload directly
    expect((r.json as any).ok).toBeUndefined();
    const res = r.json as { name: string; subcommands: { name: string }[] };
    expect(res.name).toBe("plan");
    expect(Array.isArray(res.subcommands)).toBe(true);
    const subNames = res.subcommands.map((s) => s.name);
    expect(subNames).toContain("create");
    expect(subNames).toContain("next");
  });

  it("rosettify --help returns top-level help", () => {
    const r = run(["--help"]);
    expect(r.status).toBe(0);
    const res = r.json as { tool: string };
    expect(res.tool).toBe("rosettify");
  });
});

describe("CLI — logging", () => {
  it("writes warning logs to the user's Rosetta directory by default", () => {
    const homeDir = path.join(tmpDir, "home");
    const r = run(["plan", "unknown"], { cwd: tmpDir, env: loggingEnv(homeDir) });

    expect(r.status).toBe(1);
    expect(r.stderr).toBe("");
    const logFile = path.join(homeDir, ".rosetta", "rosettify.log");
    expect(fs.readFileSync(logFile, "utf8")).toContain('"level":40');
    expect(fs.existsSync(path.join(tmpDir, "rosettify.log"))).toBe(false);
  });

  it("writes trace-level diagnostics when --verbose is supplied", () => {
    const homeDir = path.join(tmpDir, "home");
    const r = run(["--verbose", "help"], { cwd: tmpDir, env: loggingEnv(homeDir) });

    expect(r.status).toBe(0);
    expect(r.stderr).toBe("");
    const logContents = fs.readFileSync(path.join(homeDir, ".rosetta", "rosettify.log"), "utf8");
    expect(logContents).toContain('"level":30');
    expect(logContents).toContain("help top-level");
  });
});

// ---------------------------------------------------------------------------
// plan — no args (show help)
// ---------------------------------------------------------------------------

describe("CLI — plan no args", () => {
  it("rosettify plan returns plan help content", () => {
    const r = run(["plan"]);
    expect(r.status).toBe(0);
    // Success: r.json IS the result payload directly (no envelope wrapper)
    expect((r.json as any).ok).toBeUndefined();
    expect((r.json as any).include_help).toBeUndefined();
    // planHelpContent must contain all required guidance fields (FR-PLAN-0022)
    const res = r.json as {
      plan_file?: unknown;
      concepts?: unknown;
      schemas?: unknown;
      limits?: unknown;
      next_steps_for_ai?: unknown;
      plan_authoring_guidance?: unknown;
      subcommands?: unknown[];
    };
    expect(res).toBeDefined();
    expect(res.plan_file).toBeDefined();
    expect(res.concepts).toBeDefined();
    expect(res.schemas).toBeDefined();
    expect(res.limits).toBeDefined();
    expect(res.next_steps_for_ai).toBeDefined();
    expect(res.plan_authoring_guidance).toBeDefined();
    expect(Array.isArray(res.subcommands)).toBe(true);
    expect(res.subcommands!.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// plan create
// ---------------------------------------------------------------------------

describe("CLI — plan create", () => {
  it("creates a plan file and exits 0", () => {
    const file = planFile();
    const data = JSON.stringify({ name: "CLI Test Plan" });
    const r = run(["plan", "create", file, data]);
    expect(r.status).toBe(0);
    // Success: r.json IS the result payload directly (compressed-tree shape)
    expect((r.json as any).ok).toBeUndefined();
    expect((r.json as any).include_help).toBeUndefined();
    const res = r.json as { plan: { name: string; status: string; previous_version: unknown }; phases: unknown[] };
    expect(res.plan.name).toBe("CLI Test Plan");
    expect(res.plan.status).toBe("open");
    // FR-PLAN-0040 — previous_version=null on first create (FR-PLAN-0010)
    expect(res.plan.previous_version).toBeNull();
    // No previous_version at result root level
    expect((res as Record<string, unknown>)["previous_version"]).toBeUndefined();
    expect(Array.isArray(res.phases)).toBe(true);
    expect(fs.existsSync(file)).toBe(true);
  });

  it("exits 1 when data is missing", () => {
    const file = planFile();
    const r = run(["plan", "create", file]);
    // Commander will error about missing argument
    expect(r.status).toBe(1);
  });
});

describe("CLI — plan create refuses an existing file (FR-PLAN-0010)", () => {
  it.each(["create", "create-with-template"])("%s fails with plan_already_exists and leaves the latest plan untouched", (subcommand) => {
    const file = planFile();
    expect(run(["plan", "create", file, JSON.stringify({ name: "Original", phases: [
      { id: "p1", name: "P1", steps: [{ id: "s1", name: "S1", prompt: "do" }] },
    ] })]).status).toBe(0);
    expect(run(["plan", "update_status", file, "s1", "complete"]).status).toBe(0);
    const before = fs.readFileSync(file);
    const entries = fs.readdirSync(tmpDir).sort();
    const result = run(subcommand === "create"
      ? ["plan", subcommand, file, '{"name":"Replacement"}']
      : ["plan", subcommand, file, "for-orchestrator", "Replacement", "desc", "[]"]);
    expect(result.status).toBe(1);
    expect((result.json as { error: string }).error).toBe("plan_already_exists");
    expect(fs.readFileSync(file)).toEqual(before);
    expect(fs.readdirSync(tmpDir).sort()).toEqual(entries);
  });

  it("create fails the same way on a corrupted file, and upsert first create still links null", () => {
    const file = planFile();
    fs.writeFileSync(file, "corrupted");
    const result = run(["plan", "create", file, '{"name":"Recovered"}']);
    expect(result.status).toBe(1);
    expect((result.json as { error: string }).error).toBe("plan_already_exists");
    expect(fs.readFileSync(file, "utf8")).toBe("corrupted");
    expect(fs.readdirSync(tmpDir)).toEqual(["plan.json"]);
    const first = run(["plan", "upsert", planFile("new.json"), "entire_plan", '{"name":"First"}']);
    expect(first.status).toBe(0);
    expect((first.json as { plan: { previous_version: null } }).plan.previous_version).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// plan next
// ---------------------------------------------------------------------------

describe("CLI — plan next", () => {
  function createPlan(file: string): void {
    const data = JSON.stringify({
      name: "Next Test",
      phases: [
        {
          id: "p1",
          name: "Phase 1",
          description: "",
          steps: [{ id: "s1", name: "Step 1", prompt: "Do it" }],
        },
      ],
    });
    run(["plan", "create", file, data]);
  }

  function createPlanWithManySteps(file: string): void {
    const steps = Array.from({ length: 6 }, (_, i) => ({
      id: `s${i + 1}`,
      name: `Step ${i + 1}`,
      prompt: `Do step ${i + 1}`,
    }));
    const data = JSON.stringify({
      name: "Many Steps Test",
      phases: [
        {
          id: "p1",
          name: "Phase 1",
          description: "",
          steps,
        },
      ],
    });
    run(["plan", "create", file, data]);
  }

  it("returns steps and exits 0", () => {
    const file = planFile();
    createPlan(file);
    const r = run(["plan", "next", file]);
    expect(r.status).toBe(0);
    // Success: r.json IS the result payload directly
    expect((r.json as any).ok).toBeUndefined();
    const res = r.json as { next: { id: string }[]; count: number };
    expect(Array.isArray(res.next)).toBe(true);
    expect(res.next[0]!.id).toBe("s1");
    expect(res.count).toBe(1);
  });

  it("returns plan_not_found and exits 1 for missing file", () => {
    const r = run(["plan", "next", "/tmp/nonexistent-cli-next.json"]);
    expect(r.status).toBe(1);
    // Failure: r.json IS the error payload {error: "..."}
    expect((r.json as any).ok).toBeUndefined();
    const payload = r.json as { error: string };
    expect(payload.error).toBe("plan_not_found");
  });

  it("next <file> with >3 actionable steps returns exactly 3 (default is 3, not 10)", () => {
    const file = planFile();
    createPlanWithManySteps(file);
    const r = run(["plan", "next", file]);
    expect(r.status).toBe(0);
    expect((r.json as any).ok).toBeUndefined();
    const res = r.json as { next: unknown[]; count: number };
    expect(res.count).toBe(3);
    expect(res.next.length).toBe(3);
  });

  it("next <file> 2 (positional) returns 2", () => {
    const file = planFile();
    createPlanWithManySteps(file);
    const r = run(["plan", "next", file, "2"]);
    expect(r.status).toBe(0);
    expect((r.json as any).ok).toBeUndefined();
    const res = r.json as { next: unknown[]; count: number };
    expect(res.count).toBe(2);
    expect(res.next.length).toBe(2);
  });

  it("next <file> --limit 2 (hidden flag) returns 2", () => {
    const file = planFile();
    createPlanWithManySteps(file);
    const r = run(["plan", "next", file, "--limit", "2"]);
    expect(r.status).toBe(0);
    expect((r.json as any).ok).toBeUndefined();
    const res = r.json as { next: unknown[]; count: number };
    expect(res.count).toBe(2);
    expect(res.next.length).toBe(2);
  });

  it("next <file> 2 --limit 5 (both given) positional wins: returns 2", () => {
    const file = planFile();
    createPlanWithManySteps(file);
    const r = run(["plan", "next", file, "2", "--limit", "5"]);
    expect(r.status).toBe(0);
    expect((r.json as any).ok).toBeUndefined();
    const res = r.json as { next: unknown[]; count: number };
    expect(res.count).toBe(2);
    expect(res.next.length).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// plan show_status
// ---------------------------------------------------------------------------

describe("CLI — plan show_status", () => {
  function createPlan(file: string): void {
    const data = JSON.stringify({
      name: "Status Test",
      phases: [
        {
          id: "p1",
          name: "Phase 1",
          description: "",
          steps: [{ id: "s1", name: "Step 1", prompt: "Do it" }],
        },
      ],
    });
    run(["plan", "create", file, data]);
  }

  it("returns status summary and exits 0", () => {
    const file = planFile();
    createPlan(file);
    const r = run(["plan", "show_status", file]);
    expect(r.status).toBe(0);
    // Success: r.json IS the result payload directly
    expect((r.json as any).ok).toBeUndefined();
    const res = r.json as { name: string; status: string };
    expect(res.name).toBe("Status Test");
    expect(res.status).toBe("open");
  });
});

// ---------------------------------------------------------------------------
// plan update_status
// ---------------------------------------------------------------------------

describe("CLI — plan update_status", () => {
  function createAndGetFile(): string {
    const file = planFile();
    const data = JSON.stringify({
      name: "Update Test",
      phases: [
        {
          id: "p1",
          name: "Phase 1",
          description: "",
          steps: [{ id: "s1", name: "Step 1", prompt: "Do it" }],
        },
      ],
    });
    run(["plan", "create", file, data]);
    return file;
  }

  it("updates step status and exits 0", () => {
    const file = createAndGetFile();
    const r = run(["plan", "update_status", file, "s1", "complete"]);
    expect(r.status).toBe(0);
    // Success: r.json IS the result payload directly
    expect((r.json as any).ok).toBeUndefined();
    const res = r.json as { id: string; status: string; plan_status: string };
    expect(res.id).toBe("s1");
    expect(res.status).toBe("complete");
    expect(res.plan_status).toBe("complete");
  });

  it("returns error and exits 1 for invalid status", () => {
    const file = createAndGetFile();
    const r = run(["plan", "update_status", file, "s1", "invalid-status"]);
    expect(r.status).toBe(1);
    // Failure: r.json IS the error payload {error: "..."}
    expect((r.json as any).ok).toBeUndefined();
    const payload = r.json as { error: string };
    expect(typeof payload.error).toBe("string");
  });
});

// ---------------------------------------------------------------------------
// plan list-templates (FR-PLAN-0032)
// ---------------------------------------------------------------------------

describe("CLI — plan list-templates (FR-PLAN-0032)", () => {
  it("returns template catalog without plan_file and exits 0", () => {
    const r = run(["plan", "list-templates"]);
    expect(r.status).toBe(0);
    // FR-SHRD-0008 — densest JSON: stdout trimmed must equal JSON.stringify(parsed) exactly.
    // Catches ANY indentation (spaces, tabs, multi-space) — the previous .not.toContain("\n  ")
    // assertion would have missed tab or 4-space indents. Stdout has a trailing newline from
    // the CLI's println; rtrim before comparing, but assert no INTERNAL newlines.
    expect(r.stdout.trim()).toBe(JSON.stringify(r.json));
    expect(r.stdout.trimEnd()).not.toContain("\n");
    expect((r.json as any).ok).toBeUndefined();
    const catalog = r.json as { create: { name: string; brief: string; placeholders: string[] }[]; upsert: { name: string; brief: string; placeholders: string[] }[] };
    expect(Array.isArray(catalog.create)).toBe(true);
    expect(Array.isArray(catalog.upsert)).toBe(true);
    const createNames = catalog.create.map((e) => e.name);
    const upsertNames = catalog.upsert.map((e) => e.name);
    expect(createNames).toContain("for-orchestrator");
    expect(upsertNames).toContain("for-subagent");
  });

  it("each catalog entry has name, brief, and placeholders", () => {
    const r = run(["plan", "list-templates"]);
    expect(r.status).toBe(0);
    const catalog = r.json as { create: unknown[]; upsert: unknown[] };
    for (const entry of [...catalog.create, ...catalog.upsert]) {
      const e = entry as { name: string; brief: string; placeholders: string[] };
      expect(typeof e.name).toBe("string");
      expect(typeof e.brief).toBe("string");
      expect(Array.isArray(e.placeholders)).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// plan create-with-template (FR-PLAN-0030)
// ---------------------------------------------------------------------------

describe("CLI — plan create-with-template (FR-PLAN-0030)", () => {
  it("creates a plan file from for-orchestrator template and exits 0", () => {
    const file = planFile();
    // CLI positional args: create-with-template <plan_file> <template> <plan-name> <plan-description> <phase-steps>
    const r = run([
      "plan", "create-with-template", file,
      "for-orchestrator", "CLI Template Plan", "Created via template", "[]",
    ]);
    expect(r.status).toBe(0);
    // Success: dense JSON output (FR-SHRD-0008) — single line (no trailing newline in payload JSON)
    expect((r.json as any).ok).toBeUndefined();
    // Result is PlanWriteResult: {plan, phases}
    const tree = r.json as { plan: { name: string; status: string; previous_version: unknown }; phases: unknown[] };
    expect(tree.plan.name).toBe("CLI Template Plan");
    expect(tree.plan.status).toBe("open");
    // FR-PLAN-0040 — previous_version=null on first create (FR-PLAN-0010)
    expect(tree.plan.previous_version).toBeNull();
    // No previous_version at result root level
    expect((tree as Record<string, unknown>)["previous_version"]).toBeUndefined();
    expect(Array.isArray(tree.phases)).toBe(true);
    // Plan file is created on disk
    expect(fs.existsSync(file)).toBe(true);
    // .bak* files should NOT exist yet (first write)
    const bakFiles = fs.readdirSync(path.dirname(file)).filter((f) => f.includes(".bak"));
    expect(bakFiles.length).toBe(0);
  });

  // FR-PLAN-0043 — backward compatibility: phase-steps positional may be omitted (treated as [])
  it("omitting the phase-steps positional succeeds with only the seeded ph-prep steps", () => {
    const file = planFile();
    const r = run([
      "plan", "create-with-template", file,
      "for-orchestrator", "No Steps Plan", "Created without phase-steps",
    ]);
    expect(r.status).toBe(0);
    const tree = r.json as { phases: { id: string; steps: unknown[] }[] };
    const prep = tree.phases.find((p) => p.id === "ph-prep")!;
    expect(prep.steps).toHaveLength(3);
  });

  it("placeholder substitution: plan-name appears in file on disk", () => {
    const file = planFile();
    run(["plan", "create-with-template", file, "for-orchestrator", "SubstTest", "desc", "[]"]);
    const raw = fs.readFileSync(file, "utf8");
    expect(raw).toContain("SubstTest");
  });

  it("returns error for unknown template name", () => {
    const file = planFile();
    const r = run(["plan", "create-with-template", file, "no-such-template", "X", "Y", "[]"]);
    expect(r.status).toBe(1);
    const payload = r.json as { error: string };
    expect(payload.error).toContain("invalid_template");
  });

  // FR-PLAN-0043 — happy path: non-empty phase-steps array injected into ph-prep
  it("non-empty phase-steps array: injected step appears after seeded steps in plan file", () => {
    const file = planFile();
    const injectedSteps = JSON.stringify([
      { id: "ph-prep-s-my-custom", name: "My Custom Step", prompt: "Do something custom" },
    ]);
    const r = run([
      "plan", "create-with-template", file,
      "for-orchestrator", "Phase Steps E2E", "E2E test for phase-steps", injectedSteps,
    ]);
    expect(r.status).toBe(0);
    expect((r.json as any).ok).toBeUndefined();
    // Plan file must contain the injected step id
    const raw = fs.readFileSync(file, "utf8");
    expect(raw).toContain("ph-prep-s-my-custom");
    expect(raw).toContain("My Custom Step");
    // The plan must have ph-prep with 4 steps (3 seeded + 1 injected)
    const plan = JSON.parse(raw) as { phases: Array<{ id: string; steps: unknown[] }> };
    const prepPhase = plan.phases.find((p) => p.id === "ph-prep")!;
    expect(prepPhase).toBeDefined();
    expect(prepPhase.steps.length).toBe(4);
  });
});

// ---------------------------------------------------------------------------
// plan upsert-with-template (FR-PLAN-0031)
// ---------------------------------------------------------------------------

describe("CLI — plan upsert-with-template (FR-PLAN-0031)", () => {
  function createBasePlan(file: string): void {
    const data = JSON.stringify({ name: "Template Upsert Base" });
    run(["plan", "create", file, data]);
  }

  it("upserts phases from for-subagent template and exits 0", () => {
    const file = planFile();
    createBasePlan(file);
    // CLI positional args: upsert-with-template <plan_file> <phase-id> <template> <phase-name> <phase-description> <phase-steps>
    const r = run([
      "plan", "upsert-with-template", file,
      "ph-impl", "for-subagent", "Implementation", "Implement features", "[]",
    ]);
    expect(r.status).toBe(0);
    expect((r.json as any).ok).toBeUndefined();
    // Result is PlanWriteResult: {plan, phases}
    const tree = r.json as { plan: { name: string; status: string; previous_version: unknown }; phases: unknown[] };
    expect(tree.plan).toBeDefined();
    // FR-PLAN-0040 — result.plan.previous_version is the backup path (non-null after write)
    expect(tree.plan.previous_version).not.toBeNull();
    // No previous_version at result root level
    expect((tree as Record<string, unknown>)["previous_version"]).toBeUndefined();
    expect(Array.isArray(tree.phases)).toBe(true);
    // .bak* file exists on disk (FR-PLAN-0031 atomic write cycle)
    const dir = path.dirname(file);
    const base = path.basename(file);
    const bakFiles = fs.readdirSync(dir).filter((f) => f.startsWith(base + ".bak"));
    expect(bakFiles.length).toBeGreaterThan(0);
  });

  it("placeholder substitution: phase-id appears in plan on disk", () => {
    const file = planFile();
    createBasePlan(file);
    run(["plan", "upsert-with-template", file, "ph-test", "for-subagent", "Testing", "Run all tests", "[]"]);
    const raw = fs.readFileSync(file, "utf8");
    expect(raw).toContain("ph-test");
  });

  it("returns error for unknown template name", () => {
    const file = planFile();
    createBasePlan(file);
    const r = run(["plan", "upsert-with-template", file, "ph-x", "no-such-template", "X", "Y", "[]"]);
    expect(r.status).toBe(1);
    const payload = r.json as { error: string };
    expect(payload.error).toContain("invalid_template");
  });
});

// ---------------------------------------------------------------------------
// error cases
// ---------------------------------------------------------------------------

describe("CLI — error cases", () => {
  it("exits 1 for unknown command", () => {
    const r = run(["unknown-command-xyz"]);
    expect(r.status).toBe(1);
  });

  it("exits 1 for unknown plan subcommand", () => {
    const r = run(["plan", "badsubcmd"]);
    expect(r.status).toBe(1);
    // Failure: r.json IS the error payload {error: "..."}
    expect((r.json as any).ok).toBeUndefined();
    const payload = r.json as { error: string };
    expect(payload.error).toContain("unknown_command");
  });

  it("plan --help returns plan detail", () => {
    const r = run(["plan", "--help"]);
    expect(r.status).toBe(0);
    // Success: r.json IS the result payload directly (no envelope)
    expect((r.json as any).ok).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Output flushing (FR-CLI-0004) and frontend isolation (NFR-PERF-0001)
// ---------------------------------------------------------------------------

describe("CLI — output and startup", () => {
  // Regression: stdout.write() followed at once by process.exit() cut a piped payload at the
  // 64 KiB pipe buffer, so agents reading through a pipe got truncated, unparseable JSON.
  it("delivers a payload larger than 64 KiB through a pipe in full (FR-CLI-0004)", async () => {
    const file = planFile();
    const prompt = "p".repeat(900);
    const phases = Array.from({ length: 10 }, (_, i) => ({
      id: `ph${i}`,
      name: `Phase ${i}`,
      steps: Array.from({ length: 10 }, (_, j) => ({ id: `ph${i}-s${j}`, name: `Step ${j}`, prompt })),
    }));
    // The plan travels as one argv entry. Linux caps a single argument at 128 KiB
    // (MAX_ARG_STRLEN, E2BIG), so keep it under that while the output still exceeds the
    // 64 KiB pipe buffer.
    const data = JSON.stringify({ name: "big", phases });
    expect(Buffer.byteLength(data)).toBeLessThan(120 * 1024);
    const created = run(["plan", "create", file, data]);
    expect(created.status, created.stderr).toBe(0);

    const r = await runAsync(["plan", "query", file]);
    expect(r.status).toBe(0);
    expect(Buffer.byteLength(r.stdout)).toBeGreaterThan(80 * 1024);
    const plan = r.json as { phases: { steps: unknown[] }[] };
    expect(plan.phases).toHaveLength(10);
    expect(plan.phases.every((phase) => phase.steps.length === 10)).toBe(true);
  });

  // Records the URL of every module the entry point resolves while it runs `args`.
  function loadedModules(args: string[], input?: string): { status: number | null; stderr: string; loaded: string[] } {
    const loadLog = path.join(tmpDir, `loaded-${args.join("-")}.txt`);
    const hook = path.join(tmpDir, "record-loads.mjs");
    fs.writeFileSync(
      hook,
      [
        'import { registerHooks } from "node:module";',
        'import { appendFileSync } from "node:fs";',
        "registerHooks({",
        "  resolve(specifier, context, next) {",
        "    const result = next(specifier, context);",
        '    appendFileSync(process.env.LOAD_LOG, result.url + "\\n");',
        "    return result;",
        "  },",
        "});",
      ].join("\n"),
    );
    const result = spawnSync(NODE, ["--import", pathToFileURL(hook).href, BIN, ...args], {
      env: { ...process.env, LOAD_LOG: loadLog },
      encoding: "utf8",
      input,
      timeout: 15000,
    });
    const loaded = fs.existsSync(loadLog) ? fs.readFileSync(loadLog, "utf8").split("\n").filter(Boolean) : [];
    return { status: result.status, stderr: result.stderr, loaded };
  }

  it("a CLI invocation loads no MCP SDK module (NFR-PERF-0001)", () => {
    const { status, stderr, loaded } = loadedModules(["help", "plan"]);
    expect(status, stderr).toBe(0);
    expect(loaded.some((url) => url.endsWith("/frontends/cli.js"))).toBe(true);
    expect(loaded.filter((url) => url.includes("@modelcontextprotocol") || url.endsWith("/frontends/mcp.js"))).toEqual([]);
  });

  it("--mcp loads no CLI frontend module (NFR-PERF-0001)", () => {
    // stdin ends at once, so the stdio server shuts down after it has been loaded
    const { stderr, loaded } = loadedModules(["--mcp"], "");
    expect(loaded.some((url) => url.endsWith("/frontends/mcp.js")), stderr).toBe(true);
    expect(loaded.filter((url) => url.endsWith("/frontends/cli.js"))).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Multi-process concurrent writers (FR-PLAN-0024, FR-PLAN-0025)
// ---------------------------------------------------------------------------

// FR-PLAN-0025 / FR-PLAN-0024 acceptance: parallel writers must not lose data.
// This regression test exists because earlier implementations using POSIX rename
// (overwrite semantics) and hardlink-claim (no exclusion across the read-mutate-write
// window) both exhibited lost writes under real multi-process load (verified at 30
// and 50 concurrent CLI invocations). The mkdir-lock implementation passes; this
// test asserts that contract end-to-end through the actual binary.
describe("CLI — concurrent writers (FR-PLAN-0024 / FR-PLAN-0025)", () => {
  it("12 concurrent creates on a missing file: exactly one succeeds and the rest get plan_already_exists", async () => {
    const N = 12;
    const file = planFile("only-one.json");
    const results = await Promise.all(Array.from({ length: N }, (_, i) =>
      runAsync(["plan", "create", file, JSON.stringify({ name: `writer-${i}` })])));
    const winners = results.filter((result) => result.status === 0);
    expect(winners, results.map((result) => result.stdout + result.stderr).join("\n")).toHaveLength(1);
    for (const result of results) {
      if (result.status !== 0) expect((result.json as { error: string }).error).toBe("plan_already_exists");
    }
    const winner = (winners[0]!.json as { plan: { name: string; previous_version: null } }).plan;
    expect(winner.previous_version).toBeNull();
    const final = JSON.parse(fs.readFileSync(file, "utf8"));
    expect(final.name).toBe(winner.name);
    expect(final.previous_version).toBeNull();
    expect(fs.readdirSync(tmpDir)).toEqual(["only-one.json"]);
  }, 60_000);

  it("12 concurrent first writes mixing create and upsert lose no successful write", async () => {
    const N = 12;
    const file = planFile("first.json");
    const results = await Promise.all(Array.from({ length: N }, (_, i) => {
      const data = JSON.stringify({ name: `writer-${i}` });
      return runAsync(i % 2 ? ["plan", "upsert", file, "entire_plan", data] : ["plan", "create", file, data]);
    }));
    // upsert always lands (first write or merge); create lands only when it is the first writer.
    results.forEach((result, i) => {
      if (i % 2) expect(result.status, result.stdout + result.stderr).toBe(0);
      else if (result.status !== 0) expect((result.json as { error: string }).error).toBe("plan_already_exists");
    });
    const createWins = results.filter((result, i) => i % 2 === 0 && result.status === 0);
    expect(createWins.length).toBeLessThanOrEqual(1);
    for (const win of createWins) expect((win.json as { plan: { previous_version: null } }).plan.previous_version).toBeNull();
    const writes = results.filter((result) => result.status === 0)
      .map((result) => (result.json as { plan: { name: string; previous_version: string | null } }).plan);
    const W = writes.length;
    const index = (backup: string | null) => backup === null ? -1 : Number(backup.split(".bak").pop());
    expect(writes.map((write) => index(write.previous_version)).sort((a, b) => a - b)).toEqual(
      Array.from({ length: W }, (_, i) => i - 1),
    );
    const backups = fs.readdirSync(tmpDir).filter((name) => name.startsWith("first.json.bak")).sort();
    const kept = Math.min(5, W - 1);
    expect(backups).toEqual(Array.from({ length: kept }, (_, i) => `first.json.bak${String(W - 1 - kept + i).padStart(3, "0")}`));
    for (const write of writes) {
      const nextIndex = index(write.previous_version) + 1;
      const snapshot = nextIndex === W - 1 ? file : `${file}.bak${String(nextIndex).padStart(3, "0")}`;
      if (nextIndex < W - 1 - kept) {
        // Default retention deliberately prunes these older successful writes.
        expect(fs.existsSync(snapshot)).toBe(false);
      } else {
        const saved = JSON.parse(fs.readFileSync(snapshot, "utf8"));
        expect(saved.name).toBe(write.name);
        expect(saved.previous_version).toBe(write.previous_version);
      }
    }
    expect(fs.existsSync(file + ".lock")).toBe(false);
  }, 60_000);

  it("create racing 12 status writers is refused and no status write is lost", async () => {
    const file = planFile("status-race.json");
    const steps = Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, name: `S${i}`, prompt: "do" }));
    const phases = [{ id: "p1", name: "P1", steps }];
    expect(run(["plan", "create", file, JSON.stringify({ name: "Original", phases })]).status).toBe(0);
    // Each status write moves the plan file to a backup before it writes the new one. A create
    // that checked for the file outside the lock could find the path empty and write a fresh plan.
    const [created, ...updated] = await Promise.all([
      runAsync(["plan", "create", file, JSON.stringify({ name: "Replacement", phases })]),
      ...steps.map((step) => runAsync(["plan", "update_status", file, step.id, "complete"])),
    ]);
    expect(created.status, created.stdout + created.stderr).toBe(1);
    expect((created.json as { error: string }).error).toBe("plan_already_exists");
    for (const result of updated) expect(result.status, result.stdout + result.stderr).toBe(0);
    const final = JSON.parse(fs.readFileSync(file, "utf8"));
    expect(final.name).toBe("Original");
    expect(final.phases[0].steps.every((step: { status: string }) => step.status === "complete")).toBe(true);
    const backups = fs.readdirSync(tmpDir).filter((name) => name.startsWith("status-race.json.bak")).sort();
    expect(backups).toEqual([7, 8, 9, 10, 11].map((i) => `status-race.json.bak${String(i).padStart(3, "0")}`));
    expect(fs.existsSync(file + ".lock")).toBe(false);
  }, 60_000);

  // 10 concurrent processes is enough to surface the bug consistently; the unit-style
  // suite covers single-process write-cycle paths.
  it("10 concurrent upsert-with-template processes against one plan: no lost writes", async () => {
    const N = 10;
    const file = planFile("concurrent.json");

    // Seed plan first (sequential, single process).
    const seed = run(["plan", "create-with-template", file, "for-orchestrator", "Concurrent", "MPP test", "[]"]);
    expect(seed.status).toBe(0);

    // Spawn N processes in parallel via Node child_process.spawn (non-blocking).
    const { spawn } = await import("child_process");
    const exitCodes: number[] = await Promise.all(
      Array.from({ length: N }, (_, i) => {
        const phaseId = `ph-mpp-${i + 1}`;
        const args = [BIN, "plan", "upsert-with-template", file, phaseId, "for-subagent", `Phase ${i + 1}`, `Worker ${i + 1}`, "[]"];
        return new Promise<number>((resolve) => {
          const child = spawn(NODE, args, { stdio: "pipe" });
          child.on("close", (code) => resolve(code ?? -1));
        });
      }),
    );

    // Every process must report success — the FR-PLAN-0024 cycle has 50 retries so contention alone
    // cannot exhaust it at N=10.
    expect(exitCodes.every((c) => c === 0)).toBe(true);

    // Final plan must be valid JSON.
    const finalPlan = JSON.parse(fs.readFileSync(file, "utf8"));

    // Every successfully-reported upsert MUST be present in the final plan (no silent loss).
    const phaseIds = new Set(finalPlan.phases.map((p: { id: string }) => p.id));
    for (let i = 1; i <= N; i++) {
      const id = `ph-mpp-${i}`;
      expect(phaseIds.has(id), `lost write: ${id} reported success but not in final plan`).toBe(true);
    }

    // Retention enforced (default 5): at most 5 .bak* files remain in the same directory.
    const bakFiles = fs
      .readdirSync(path.dirname(file))
      .filter((name) => name.startsWith(path.basename(file) + ".bak"));
    expect(bakFiles.length).toBeLessThanOrEqual(5);

    // Every retained bak file is valid JSON (no corruption mid-write).
    for (const bak of bakFiles) {
      const bakPath = path.join(path.dirname(file), bak);
      expect(() => JSON.parse(fs.readFileSync(bakPath, "utf8"))).not.toThrow();
    }

    // No leftover lock directory.
    expect(fs.existsSync(file + ".lock")).toBe(false);
  }, 60_000);
});

// ---------------------------------------------------------------------------
// plan update_status removed and plan move (FR-PLAN-0046, FR-PLAN-0045)
// ---------------------------------------------------------------------------

describe("CLI — plan remove and move (FR-PLAN-0045 / FR-PLAN-0046)", () => {
  function seed(): string {
    const file = planFile();
    const data = JSON.stringify({
      name: "RM",
      phases: [
        { id: "p1", name: "P1", steps: [{ id: "a", name: "A", prompt: "a" }, { id: "b", name: "B", prompt: "b" }] },
        { id: "p2", name: "P2", steps: [{ id: "x", name: "X", prompt: "x" }] },
      ],
    });
    expect(run(["plan", "create", file, data]).status).toBe(0);
    return file;
  }

  it("update_status <phase> removed cascades and next moves to the next phase", () => {
    const file = seed();
    const r = run(["plan", "update_status", file, "p1", "removed"]);
    expect(r.status).toBe(0);
    expect(r.json).toEqual({ id: "p1", status: "removed", plan_status: "in_progress" });
    const next = run(["plan", "next", file]).json as { next: { id: string }[]; OverallRemovedCount: number };
    expect(next.next.map((s) => s.id)).toEqual(["x"]);
    expect(next.OverallRemovedCount).toBe(2);
  });

  it("update_status <step> removed on an in_progress step exits 1 with cannot_remove_in_progress", () => {
    const file = seed();
    run(["plan", "update_status", file, "a", "in_progress"]);
    const r = run(["plan", "update_status", file, "p1", "removed"]);
    expect(r.status).toBe(1);
    expect((r.json as { error: string }).error).toBe("cannot_remove_in_progress: a");
  });

  it("move --before / --after reorders steps and phases", () => {
    const file = seed();
    const r1 = run(["plan", "move", file, "b", "--before", "a"]);
    expect(r1.status).toBe(0);
    expect((r1.json as { phases: { steps: { id: string }[] }[] }).phases[0]!.steps.map((s) => s.id)).toEqual(["b", "a"]);
    const r2 = run(["plan", "move", file, "p2", "--before", "p1"]);
    expect(r2.status).toBe(0);
    expect((r2.json as { phases: { id: string }[] }).phases.map((p) => p.id)).toEqual(["p2", "p1"]);
    const r3 = run(["plan", "move", file, "a", "--after", "x"]);
    expect((r3.json as { phases: { id: string; steps: { id: string }[] }[] }).phases.map((p) => p.steps.map((s) => s.id))).toEqual([["x", "a"], ["b"]]);
  });

  it("move with no anchor or both anchors returns the envelope error", () => {
    const file = seed();
    expect((run(["plan", "move", file, "a"]).json as { error: string }).error).toBe("missing_anchor");
    const both = run(["plan", "move", file, "a", "--before", "b", "--after", "b"]);
    expect(both.status).toBe(1);
    expect((both.json as { error: string }).error).toBe("conflicting_anchors");
  });
});
