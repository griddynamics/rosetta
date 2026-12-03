// Implements FR-PLAN-0015 (upsert subcommand) and FR-PLAN-0040 (compressed-tree output).
// Uses FR-PLAN-0024 write cycle (atomicWriteWithBackup) for all writes.
// FR-PLAN-0025 — plan writes go through FR-PLAN-0024, NOT the FR-SHRD-0006 optimistic-concurrency function.

import type { RunEnvelope } from "../../registry/types.js";
import { ok, err } from "../../shared/envelope.js";
import { logger } from "../../shared/logger.js";
import { atomicWriteWithBackup } from "../../shared/doc-io.js";
import {
  type Plan,
  type Phase,
  type Step,
  savePlan,
  mergePatch,
  mergeById,
  validateUniqueIds,
  validateDependencies,
  validateSizeLimits,
  validateImmutableId,
  propagateStatuses,
  findPhase,
  findStep,
  normalizePlan,
  stepsOf,
  validateArrayShapes,
  validateStepsShape,
} from "./core.js";
import { buildPlanWriteResult, type PlanWriteResult } from "./output.js";

// FR-PLAN-0015 — upsert returns compressed-tree shape (FR-PLAN-0040)
export const upsertInputSchema = {
  type: "object" as const,
  properties: {
    plan_file: { type: "string", description: "Path to the plan JSON file" },
    target_id: { type: "string", description: "Phase or step ID, or 'entire_plan'" },
    data: {
      oneOf: [
        { type: "string", description: "JSON string of patch data" },
        { type: "object", description: "Patch data object" },
      ],
    },
    kind: { type: "string", description: "Type for new items: phase | step" },
    phase_id: { type: "string", description: "Parent phase for new step" },
  },
};

export const upsertOutputSchema = {
  $ref: "PlanWriteResult" as const,
};

// FR-PLAN-0015 — status fields are silently dropped from patch data;
// FR-PLAN-0016 — this behavior is documented in help notes, not per-call output.
const STATUS_FIELDS = new Set(["status"]);

function stripStatusFields(
  data: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (STATUS_FIELDS.has(key)) {
      // FR-PLAN-0015 / FR-PLAN-0016 — silently drop status fields; surfaced via help notes
      continue;
    } else if (key === "phases" && Array.isArray(value)) {
      result[key] = (value as Record<string, unknown>[]).map((p) => stripStatusFields(p));
    } else if (key === "steps" && Array.isArray(value)) {
      result[key] = (value as Record<string, unknown>[]).map((s) => stripStatusFields(s));
    } else {
      result[key] = value;
    }
  }
  return result;
}

// FR-PLAN-0001 — phases and steps the patch adds get the same defaults as in create.
// Items already in the file (storedIds) are left as they are.
// A stored phase without a steps key keeps that shape (its status is still derived, FR-PLAN-0003);
// an added phase sent with steps null gets steps []. A null phases/steps in the patch itself is
// turned into [] by applyEntirePlanPatch / applyPhasePatch (FR-PLAN-0015).
// FR-PLAN-0015 — a phases or steps value in the patch that is neither an array nor null is invalid_data.
function fillDefaults(plan: Plan, storedIds: Set<string>): string | null {
  const shapeErr = validateArrayShapes(plan);
  if (shapeErr) return shapeErr;
  plan.phases = plan.phases.map((merged) => {
    const stored = storedIds.has(merged.id);
    const phase = stored ? merged : ({ status: "open", depends_on: [], steps: [], ...(merged as Partial<Phase>) } as Phase);
    if (Array.isArray(phase.steps)) {
      phase.steps = phase.steps.map((s) => (storedIds.has(s.id) ? s : ({ status: "open", depends_on: [], ...(s as Partial<Step>) } as Step)));
    } else if (!stored) {
      phase.steps = [];
    }
    return phase;
  });
  return null;
}

export async function cmdUpsert(
  planFile: string,
  targetId: string | undefined,
  data: Record<string, unknown>,
  kind?: string,
  phaseId?: string,
): Promise<RunEnvelope<PlanWriteResult>> {
  try {
    const resolvedTargetId = targetId ?? "entire_plan";

    // FR-PLAN-0015 — every phases/steps element in the payload must be an object; checked before
    // any other handling, so nothing is written and no backup is made
    const payloadErr = resolvedTargetId === "entire_plan"
      ? validateArrayShapes(data as unknown as Plan)
      : Array.isArray(data["steps"]) ? validateStepsShape(data["steps"], resolvedTargetId) : null;
    if (payloadErr) return err(payloadErr, true);

    // FR-PLAN-0015 — strip status fields silently before any file I/O
    const cleanData = stripStatusFields(data);

    function createPlan() {
      const now = new Date().toISOString();
      let plan: Plan = {
        name: "Unnamed Plan",
        description: "",
        status: "open",
        created_at: now,
        updated_at: now,
        previous_version: null, // FR-PLAN-0017 — null on first create
        phases: [],
      };
      const idCheck = validateImmutableId(cleanData["id"] as string | undefined, resolvedTargetId);
      if (idCheck) return { ok: false as const, error: idCheck };
      plan = applyEntirePlanPatch(plan, cleanData);
      if ("error" in plan) return { ok: false as const, error: (plan as unknown as { error: string }).error };
      const shapeErr = fillDefaults(plan, new Set()); if (shapeErr) return { ok: false as const, error: shapeErr };
      const uniqueErr = validateUniqueIds(plan); if (uniqueErr) return { ok: false as const, error: uniqueErr };
      const depsErr = validateDependencies(plan); if (depsErr) return { ok: false as const, error: depsErr };
      const sizeErr = validateSizeLimits(plan); if (sizeErr) return { ok: false as const, error: sizeErr };
      propagateStatuses(plan);
      logger.info({ planFile, targetId: resolvedTargetId }, "upsert created new plan");
      return { ok: true as const, result: buildPlanWriteResult(plan, null), updated: plan };
    }

    // FR-PLAN-0024 — create or merge under the same lock and backup cycle
    const writeResult = await atomicWriteWithBackup<Plan, PlanWriteResult>(
      planFile,
      (plan) => {
        const shapeErr = normalizePlan(plan);
        if (shapeErr) return { ok: false, error: shapeErr };
        let mutated = plan;
        const storedIds = new Set(plan.phases.flatMap((p) => [p.id, ...stepsOf(p).map((s) => s.id)]));

        if (resolvedTargetId === "entire_plan") {
          const idCheck = validateImmutableId(cleanData["id"] as string | undefined, resolvedTargetId);
          if (idCheck) return { ok: false, error: idCheck };
          mutated = applyEntirePlanPatch(plan, cleanData);
          if ("error" in mutated) return { ok: false, error: (mutated as unknown as { error: string }).error };
        } else {
          const phaseIdx = plan.phases.findIndex((p) => p.id === resolvedTargetId);
          if (phaseIdx >= 0) {
            const phase = plan.phases[phaseIdx]!;
            const idCheck = validateImmutableId(cleanData["id"] as string | undefined, resolvedTargetId);
            if (idCheck) return { ok: false, error: idCheck };
            const patched = applyPhasePatch(phase, cleanData);
            if ("error" in patched) return { ok: false, error: patched.error };
            mutated.phases[phaseIdx] = patched.phase;
          } else {
            const foundStep = findStep(plan, resolvedTargetId);
            if (foundStep) {
              const idCheck = validateImmutableId(cleanData["id"] as string | undefined, resolvedTargetId);
              if (idCheck) return { ok: false, error: idCheck };
              const phaseForStep = foundStep.phase;
              const stepIdx = phaseForStep.steps.findIndex((s) => s.id === resolvedTargetId);
              phaseForStep.steps[stepIdx] = mergePatch(foundStep.step as unknown as Record<string, unknown>, cleanData) as unknown as Step;
            } else {
              if (!kind) return { ok: false, error: "missing_kind", include_help: true };
              if (kind !== "phase" && kind !== "step") return { ok: false, error: "invalid_kind", include_help: true };
              if (kind === "step") {
                if (!phaseId) return { ok: false, error: "missing_phase_id", include_help: true };
                const parentPhase = findPhase(mutated, phaseId);
                if (!parentPhase) return { ok: false, error: "phase_not_found" };
                const newStep: Step = { status: "open", depends_on: [], ...(cleanData as Partial<Step>), id: resolvedTargetId } as Step;
                parentPhase.steps = stepsOf(parentPhase);
                parentPhase.steps.push(newStep);
              } else {
                const newPhase: Phase = { status: "open", depends_on: [], steps: [], name: resolvedTargetId, description: "", ...(cleanData as Partial<Phase>), id: resolvedTargetId } as Phase;
                mutated.phases.push(newPhase);
              }
            }
          }
        }

        const fillErr = fillDefaults(mutated, storedIds); if (fillErr) return { ok: false, error: fillErr };
        const uniqueErr = validateUniqueIds(mutated); if (uniqueErr) return { ok: false, error: uniqueErr };
        const depsErr = validateDependencies(mutated); if (depsErr) return { ok: false, error: depsErr };
        const sizeErr = validateSizeLimits(mutated); if (sizeErr) return { ok: false, error: sizeErr };
        propagateStatuses(mutated);

        logger.info({ planFile, targetId: resolvedTargetId }, "upsert complete");
        // FR-PLAN-0040 — placeholder result; real backup path injected at the call site after atomicWriteWithBackup
        return { ok: true, result: buildPlanWriteResult(mutated, null), updated: mutated };
      },
      savePlan,
      { create: resolvedTargetId === "entire_plan" ? createPlan : undefined },
    );

    if (!writeResult.ok) {
      return { ok: false, result: null, error: writeResult.error, include_help: writeResult.include_help };
    }

    // FR-PLAN-0040 — inject real backup path into plan summary (FR-PLAN-0024 / FR-PLAN-0010)
    const tree = writeResult.result!.result;
    const bak = writeResult.result!.backupPath;
    return ok({ ...tree, plan: { ...tree.plan, previous_version: bak } });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return err(`internal_error: ${msg}`);
  }
}

// FR-PLAN-0015 (3) — merge-patches an existing phase; a steps array in the patch is merged by ID
function applyPhasePatch(phase: Phase, cleanData: Record<string, unknown>): { phase: Phase } | { error: string } {
  if (cleanData["steps"] !== undefined && Array.isArray(cleanData["steps"])) {
    const patchSteps = cleanData["steps"] as Record<string, unknown>[];
    const mergedSteps = mergeById((phase.steps ?? []) as unknown as Record<string, unknown>[], patchSteps);
    if ("error" in mergedSteps) return mergedSteps;
    const { steps: _s, ...rest } = cleanData;
    const merged = mergePatch(phase as unknown as Record<string, unknown>, rest) as unknown as Phase;
    merged.steps = mergedSteps as unknown as Step[];
    return { phase: merged };
  }
  const merged = mergePatch(phase as unknown as Record<string, unknown>, cleanData) as unknown as Phase;
  // FR-PLAN-0015 — a null steps in the patch leaves the phase with steps []
  if (cleanData["steps"] === null) merged.steps = [];
  return { phase: merged };
}

function applyEntirePlanPatch(plan: Plan, cleanData: Record<string, unknown>): Plan {
  if (cleanData["phases"] !== undefined && Array.isArray(cleanData["phases"])) {
    const patchPhases = cleanData["phases"] as Record<string, unknown>[];
    // FR-PLAN-0015 (2) — phases merge by ID: an existing phase is patched as in (3), a new one is appended
    const mergedPhases = [...plan.phases];
    for (const patch of patchPhases) {
      if (!patch["id"]) return { error: "missing_id" } as unknown as Plan;
      const idx = mergedPhases.findIndex((p) => p.id === patch["id"]);
      if (idx >= 0) {
        const patched = applyPhasePatch(mergedPhases[idx]!, patch);
        if ("error" in patched) return patched as unknown as Plan;
        mergedPhases[idx] = patched.phase;
      } else {
        mergedPhases.push(Object.assign({}, patch) as unknown as Phase);
      }
    }
    const { phases: _p, ...rest } = cleanData;
    const merged = mergePatch(plan as unknown as Record<string, unknown>, rest) as unknown as Plan;
    merged.phases = mergedPhases;
    return merged;
  }
  const merged = mergePatch(plan as unknown as Record<string, unknown>, cleanData) as unknown as Plan;
  // FR-PLAN-0015 — a null phases in the patch leaves the plan with phases []
  if (cleanData["phases"] === null) merged.phases = [];
  return merged;
}
