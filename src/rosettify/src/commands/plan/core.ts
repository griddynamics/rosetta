import * as fs from "fs";
import * as path from "path";
import type { CommandInput } from "../../registry/types.js";
import {
  PLAN_MAX_PHASES,
  PLAN_MAX_STEPS_PER_PHASE,
  PLAN_MAX_DEPENDENCIES_PER_ITEM,
  PLAN_MAX_STRING_LENGTH,
  PLAN_MAX_NAME_LENGTH,
} from "../../shared/constants.js";
import { detectCycle } from "../../shared/graph.js";

// FR-SPECS-0005 — detectCycle lifted to shared/graph.ts (generic DFS cycle detector) so both
// `plan` and `specs` import from `shared/` instead of one command importing from another.
// Re-exported here so existing plan call sites (this file's own validateDependencies, and
// tests importing from plan/core.js) keep resolving without change.
export { detectCycle };

// ---------------------------------------------------------------------------
// Status Enum (FR-PLAN-0002)
// ---------------------------------------------------------------------------

export const VALID_STATUSES = [
  "open",
  "in_progress",
  "complete",
  "blocked",
  "failed",
  "removed",
] as const;

export type Status = (typeof VALID_STATUSES)[number];

// FR-PLAN-0002 — complete and removed are the done statuses
export function isDone(status: Status | undefined): boolean {
  return status === "complete" || status === "removed";
}

// ---------------------------------------------------------------------------
// Data Types
// ---------------------------------------------------------------------------

export interface Step {
  id: string;
  name: string;
  prompt: string;
  status: Status;
  depends_on: string[];
  subagent?: string;
  role?: string;
  model?: string;
}

export interface Phase {
  id: string;
  name: string;
  description: string;
  status: Status;
  depends_on: string[];
  subagent?: string;
  role?: string;
  model?: string;
  steps: Step[];
}

export interface Plan {
  name: string;
  description: string;
  status: Status;
  created_at: string; // ISO 8601
  updated_at: string; // ISO 8601
  /** FR-PLAN-0017 — path of the immediately prior version captured at write time. null on first create. */
  previous_version: string | null;
  phases: Phase[];
}

export interface PlanInput extends CommandInput {}

// ---------------------------------------------------------------------------
// Result Types
// ---------------------------------------------------------------------------

export interface CreateResult {
  plan_file: string;
  name: string;
  status: Status;
}

// FR-PLAN-0011 / FR-HELP-0002 — named exported type for next step items
export interface PlanNextStep {
  id: string;
  name: string;
  prompt: string;
  status: Status;
  depends_on: string[];
  phase_id: string;
  phase_name: string;
  subagent?: string;
  role?: string;
  model?: string;
}

// FR-PLAN-0011 / FR-HELP-0002 — named exported type for phase context in next result
export interface PlanPhaseContext {
  id: string;
  name: string;
  description: string;
  status: Status;
  depends_on: string[];
  subagent?: string;
  role?: string;
  model?: string;
}

export interface PlanNextResult {
  parent?: PlanPhaseContext;
  next: PlanNextStep[];
  count: number;
  plan_status: Status;
  OverallOpenCount: number;
  OverallInProgressCount: number;
  OverallBlockedCount: number;
  OverallFailedCount: number;
  OverallCompleteCount: number;
  OverallRemovedCount: number;
}

// FR-PLAN-0015 / FR-PLAN-0012 — update_status result (id, status, plan_status)
export interface PlanUpdateStatusResult {
  id: string;
  status: Status;
  plan_status: Status;
}

// FR-PLAN-0013 / FR-HELP-0002 — named exported type for status totals
export interface PlanStatusTotals {
  open: number;
  in_progress: number;
  complete: number;
  blocked: number;
  failed: number;
  removed: number;
  total: number;
  progress_pct: number;
}

// FR-PLAN-0013 / FR-HELP-0002 — named exported type for step summary (id, name, status)
export interface PlanStepSummary {
  id: string;
  name: string;
  status: Status;
}

// FR-PLAN-0013 / FR-HELP-0002 — named exported type for phase summary (reused in write result and show_status)
export interface PlanPhaseSummary {
  id: string;
  name: string;
  status: Status;
  steps: PlanStepSummary[];
}

// FR-PLAN-0013 / FR-HELP-0002 — named exported type for step detail (from show_status step target)
export interface PlanStepDetail {
  id: string;
  name: string;
  status: Status;
  depends_on: string[];
  subagent?: string;
  role?: string;
  model?: string;
}

export interface ShowStatusPlanResult {
  name: string;
  status: Status;
  phases: PlanStatusTotals;
  steps: PlanStatusTotals;
  phase_summary: PlanPhaseSummary[];
}

// Named result types per SRP+DRY type rule (FR-PLAN-0013 / FR-HELP-0002)
// PlanPhaseSummary reused for phase-target result (DRY — same shape)
// PlanStepDetail used for step-target result
export type PlanShowStatusResult = ShowStatusPlanResult | PlanPhaseSummary | PlanStepDetail;
export type PlanQueryResult = Plan | Phase | Step;

// FR-PLAN-0040 / FR-HELP-0002 — named exported type for plan summary in write result
export interface PlanSummary {
  name: string;
  status: Status;
  // FR-PLAN-0040 — backup path of the just-replaced version; null on first create (FR-PLAN-0010)
  previous_version: string | null;
}

// ---------------------------------------------------------------------------
// Merge Functions (RFC 7396)
// ---------------------------------------------------------------------------

export function mergePatch(
  target: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  if (typeof patch !== "object" || patch === null || Array.isArray(patch)) {
    return patch as Record<string, unknown>;
  }
  if (typeof target !== "object" || target === null || Array.isArray(target)) {
    target = {};
  }
  const result: Record<string, unknown> = Object.assign({}, target);
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) {
      delete result[key];
    } else {
      result[key] = mergePatch(
        (result[key] as Record<string, unknown>) ?? {},
        value as Record<string, unknown>,
      );
    }
  }
  return result;
}

export type MergeByIdResult<T> = T[] | { error: string };

export function mergeById<T extends Record<string, unknown>>(
  existing: T[],
  incoming: T[],
): MergeByIdResult<T> {
  const result = [...existing];
  for (const patch of incoming) {
    if (!patch["id"]) return { error: "missing_id" };
    const idx = result.findIndex((i) => i["id"] === patch["id"]);
    if (idx >= 0) {
      result[idx] = mergePatch(
        result[idx] as Record<string, unknown>,
        patch as Record<string, unknown>,
      ) as T;
    } else {
      result.push(Object.assign({}, patch));
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Status Functions
// ---------------------------------------------------------------------------

// FR-PLAN-0003 — a removed child counts as complete; whenEmpty is the status of a parent with no children
// (complete for a phase, open for a plan).
export function computeStatusFromChildren(statuses: Status[], whenEmpty: Status = "open"): Status {
  if (!statuses.length) return whenEmpty;
  const derived = statuses.map((s) => (s === "removed" ? "complete" : s));
  if (derived.every((s) => s === "complete")) return "complete";
  if (derived.some((s) => s === "failed")) return "failed";
  if (derived.some((s) => s === "blocked")) return "blocked";
  if (derived.some((s) => s === "in_progress" || s === "complete"))
    return "in_progress";
  return "open";
}

// FR-PLAN-0003 — phase and plan statuses are derived again on every call, also for empty parents
export function propagateStatuses(plan: Plan): void {
  for (const phase of plan.phases ?? []) {
    const stepStatuses = (phase.steps ?? []).map((s) => s.status ?? "open");
    phase.status = computeStatusFromChildren(stepStatuses, "complete");
  }
  const phaseStatuses = (plan.phases ?? []).map((p) => p.status);
  plan.status = computeStatusFromChildren(phaseStatuses, "open");
}

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

// FR-PLAN-0015 / FR-PLAN-0017 — phases and each phase's steps must be an array, absent, or null,
// and every element of those arrays must be an object (not null, not an array); else invalid_data.
export function validateArrayShapes(plan: Plan): string | null {
  const phases = plan.phases as unknown;
  if (phases === undefined || phases === null) return null;
  if (!Array.isArray(phases)) return "invalid_data: phases must be an array";
  for (const [i, phase] of (phases as unknown[]).entries()) {
    if (!isPlainObject(phase)) return `invalid_data: phases[${i}] must be an object`;
    const err = validateStepsShape(phase["steps"], phase["id"]);
    if (err) return err;
  }
  return null;
}

// FR-PLAN-0015 — a phase's steps must be an array, absent, or null, and each step an object
export function validateStepsShape(steps: unknown, phaseId: unknown): string | null {
  if (steps === undefined || steps === null) return null;
  if (!Array.isArray(steps)) return `invalid_data: steps of ${String(phaseId)} must be an array`;
  for (const [j, step] of steps.entries()) {
    if (!isPlainObject(step)) return `invalid_data: steps[${j}] of ${String(phaseId)} must be an object`;
  }
  return null;
}

// FR-PLAN-0017 — every check a structural write runs on the resulting plan. Returns the error, or
// null when valid. Reads and update_status do not call it, so a stored plan that breaks the schema
// stays usable. The field checks run last, so the earlier checks keep their codes.
export function validatePlan(plan: Plan): string | null {
  return (
    validateArrayShapes(plan) ??
    // before validateDependencies, which iterates depends_on
    validateDependsOnArrays(plan) ??
    validateUniqueIds(plan) ??
    validateDependencies(plan) ??
    validateSizeLimits(plan) ??
    validateFields(plan)
  );
}

type Item = Record<string, unknown>;

/** Phases and steps in plan order, each with its id, or its position when the id is not usable. */
function itemsOf(plan: Plan): Array<{ item: Item; label: string; position: string; isStep: boolean }> {
  const entry = (item: Item, position: string, isStep: boolean) => {
    const id = item["id"];
    return { item, label: typeof id === "string" && id ? id : position, position, isStep };
  };
  return ((plan.phases ?? []) as unknown as Item[]).flatMap((phase, i) => {
    const owner = entry(phase, `phases[${i}]`, false);
    const steps = (phase["steps"] ?? []) as Item[];
    return [owner, ...steps.map((step, j) => entry(step, `steps[${j}] of ${owner.label}`, true))];
  });
}

export function validateDependsOnArrays(plan: Plan): string | null {
  for (const { item, label } of itemsOf(plan)) {
    const deps = item["depends_on"];
    if (deps !== undefined && !Array.isArray(deps)) return `invalid_data: depends_on of ${label} must be an array`;
  }
  return null;
}

function validateFields(plan: Plan): string | null {
  const description = plan.description as unknown;
  if (description !== undefined && typeof description !== "string") {
    return "invalid_data: description must be a string";
  }
  for (const { item, label, position, isStep } of itemsOf(plan)) {
    const id = item["id"];
    if (id === undefined || id === null || id === "") return "missing_id";
    if (typeof id !== "string") return `invalid_data: id of ${position} must be a string`;

    const required = isStep ? ["name", "prompt"] : ["name"];
    const optional = isStep ? ["subagent", "role", "model"] : ["description", "subagent", "role", "model"];
    const badField =
      required.find((f) => typeof item[f] !== "string") ??
      optional.find((f) => item[f] !== undefined && typeof item[f] !== "string");
    if (badField) return `invalid_data: ${badField} of ${label} must be a string`;

    const status = item["status"];
    if (isStep && status !== undefined && !(VALID_STATUSES as readonly unknown[]).includes(status)) {
      return `invalid_status: ${typeof status === "string" ? status : JSON.stringify(status)}`;
    }

    const deps = (item["depends_on"] ?? []) as unknown[];
    if (deps.some((d) => typeof d !== "string")) {
      return `invalid_data: depends_on of ${label} must be an array of strings`;
    }
  }
  return null;
}

// FR-PLAN-0003 / FR-PLAN-0017 — an absent or null phases array becomes [], then phase and plan
// statuses are derived from the stored steps. Used after every read and at the start of every
// write, so a stale stored status never drives behavior. A phase's absent steps are read as []
// through stepsOf() and are not added to the stored phase. Returns invalid_data for a phases or
// steps value that is neither an array, absent, nor null (nothing is derived then).
export function normalizePlan(plan: Plan): string | null {
  const shapeErr = validateArrayShapes(plan);
  if (shapeErr) return shapeErr;
  if (!Array.isArray(plan.phases)) plan.phases = [];
  propagateStatuses(plan);
  return null;
}

// FR-PLAN-0003 — a phase with steps absent (or null) is read as a phase with no steps
export function stepsOf(phase: Phase): Step[] {
  return phase.steps ?? [];
}

export function findPhase(plan: Plan, id: string): Phase | undefined {
  return plan.phases.find((p) => p.id === id);
}

export function findStep(
  plan: Plan,
  id: string,
): { phase: Phase; step: Step } | undefined {
  for (const phase of plan.phases) {
    const step = (phase.steps ?? []).find((s) => s.id === id);
    if (step) return { phase, step };
  }
  return undefined;
}

export function buildStepStatusMap(plan: Plan): Map<string, Status> {
  const m = new Map<string, Status>();
  for (const phase of plan.phases ?? []) {
    for (const step of phase.steps ?? []) {
      if (step.id) m.set(step.id, step.status ?? "open");
    }
  }
  return m;
}

export function buildPhaseStatusMap(plan: Plan): Map<string, Status> {
  const m = new Map<string, Status>();
  for (const phase of plan.phases ?? []) {
    if (phase.id) m.set(phase.id, phase.status ?? "open");
  }
  return m;
}

export function depsSatisfied(
  item: { depends_on: string[] },
  statusMap: Map<string, Status>,
): boolean {
  // FR-PLAN-0004 — a dependency is satisfied when it is done (complete or removed)
  return (item.depends_on ?? []).every((d) => isDone(statusMap.get(d)));
}

// ---------------------------------------------------------------------------
// Validation Functions
// ---------------------------------------------------------------------------

export function validatePlanName(name: unknown): string | null {
  if (typeof name !== "string" || !name.trim()) return "size_limit_exceeded";
  if (name.length > PLAN_MAX_NAME_LENGTH) return "size_limit_exceeded";
  return null;
}

export function validateNonNegativeLimit(limit: number): string | null {
  if (limit < 0) return "invalid_limit";
  return null;
}

export function validateImmutableId(
  patchId: string | undefined,
  targetId: string,
): string | null {
  if (patchId !== undefined && patchId !== targetId) return "immutable_id";
  return null;
}

export function validateUniqueIds(plan: Plan): string | null {
  const seen = new Set<string>();
  for (const phase of plan.phases ?? []) {
    if (phase.id) {
      if (seen.has(phase.id)) return "duplicate_id";
      seen.add(phase.id);
    }
    for (const step of phase.steps ?? []) {
      if (step.id) {
        if (seen.has(step.id)) return "duplicate_id";
        seen.add(step.id);
      }
    }
  }
  return null;
}

export function validateDependencies(plan: Plan): string | null {
  const phaseIds = new Set<string>();
  const stepIds = new Set<string>();
  for (const phase of plan.phases ?? []) {
    if (phase.id) phaseIds.add(phase.id);
    for (const step of phase.steps ?? []) {
      if (step.id) stepIds.add(step.id);
    }
  }

  // Build phase graph
  const phaseGraph = new Map<string, string[]>();
  for (const phase of plan.phases ?? []) {
    if (!phase.id) continue;
    phaseGraph.set(phase.id, []);
    for (const dep of phase.depends_on ?? []) {
      if (!phaseIds.has(dep)) return "unknown_dependency";
      phaseGraph.get(phase.id)!.push(dep);
    }
  }

  const phaseCycle = detectCycle(phaseGraph);
  if (phaseCycle) return phaseCycle;

  // Build step graph
  const stepGraph = new Map<string, string[]>();
  for (const phase of plan.phases ?? []) {
    for (const step of phase.steps ?? []) {
      if (!step.id) continue;
      stepGraph.set(step.id, []);
      for (const dep of step.depends_on ?? []) {
        if (!stepIds.has(dep)) return "unknown_dependency";
        stepGraph.get(step.id)!.push(dep);
      }
    }
  }

  return detectCycle(stepGraph);
}

export function validateSizeLimits(plan: Plan): string | null {
  if ((plan.phases ?? []).length > PLAN_MAX_PHASES) return "size_limit_exceeded";

  const nameErr = validatePlanName(plan.name);
  if (nameErr) return nameErr;

  function checkStringLength(value: unknown): boolean {
    if (typeof value === "string" && value.length > PLAN_MAX_STRING_LENGTH)
      return false;
    return true;
  }

  function checkObj(obj: unknown): string | null {
    if (typeof obj !== "object" || obj === null) {
      if (!checkStringLength(obj)) return "size_limit_exceeded";
      return null;
    }
    if (Array.isArray(obj)) {
      for (const item of obj) {
        const r = checkObj(item);
        if (r) return r;
      }
      return null;
    }
    for (const [key, val] of Object.entries(obj as Record<string, unknown>)) {
      if (!checkStringLength(key)) return "size_limit_exceeded";
      const r = checkObj(val);
      if (r) return r;
    }
    return null;
  }

  for (const phase of plan.phases ?? []) {
    if ((phase.steps ?? []).length > PLAN_MAX_STEPS_PER_PHASE)
      return "size_limit_exceeded";
    if ((phase.depends_on ?? []).length > PLAN_MAX_DEPENDENCIES_PER_ITEM)
      return "size_limit_exceeded";

    const phaseCheck = checkObj(phase);
    if (phaseCheck) return phaseCheck;

    for (const step of phase.steps ?? []) {
      if ((step.depends_on ?? []).length > PLAN_MAX_DEPENDENCIES_PER_ITEM)
        return "size_limit_exceeded";
      const stepCheck = checkObj(step);
      if (stepCheck) return stepCheck;
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// File I/O
// ---------------------------------------------------------------------------

export function loadPlan(file: string): Plan | null {
  if (!fs.existsSync(file)) return null;
  const raw = JSON.parse(fs.readFileSync(file, "utf8")) as Plan;
  // FR-PLAN-0017 — back-compat: inject previous_version:null for legacy plans missing the field
  if (!("previous_version" in raw)) {
    (raw as Record<string, unknown>)["previous_version"] = null;
  }
  return raw;
}

export function savePlan(file: string, plan: Plan): void {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  plan.updated_at = new Date().toISOString();
  fs.writeFileSync(file, JSON.stringify(plan, null, 2));
}
