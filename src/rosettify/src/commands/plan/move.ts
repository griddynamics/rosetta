// Implements FR-PLAN-0045 (move subcommand): reposition one step or one phase before or after an
// anchor item of the same kind. Changes array order only (and, for a step, the phase that holds it).
// Uses FR-PLAN-0024 write cycle (atomicWriteWithBackup); FR-PLAN-0025 — not the optimistic function.

import type { RunEnvelope } from "../../registry/types.js";
import { ok, err } from "../../shared/envelope.js";
import { logger } from "../../shared/logger.js";
import { atomicWriteWithBackup } from "../../shared/doc-io.js";
import {
  type Plan,
  savePlan,
  findPhase,
  findStep,
  normalizePlan,
  stepsOf,
  buildStepStatusMap,
  propagateStatuses,
  validateUniqueIds,
  validateDependencies,
  validateSizeLimits,
} from "./core.js";
import { buildPlanWriteResult, type PlanWriteResult } from "./output.js";
import {
  ERR_ANCHOR_NOT_FOUND,
  ERR_CANNOT_MOVE_IN_PROGRESS,
  ERR_CONFLICTING_ANCHORS,
  ERR_INVALID_ANCHOR,
  ERR_KIND_MISMATCH,
  ERR_MISSING_ANCHOR,
  ERR_DEPENDENCY_ORDER,
} from "./errors.js";

export const moveInputSchema = {
  type: "object" as const,
  properties: {
    plan_file: { type: "string", description: "Path to the plan JSON file" },
    target_id: { type: "string", description: "ID of the step or phase to move" },
    before: { type: "string", description: "Anchor ID: place the item immediately before it (give before or after, not both)" },
    after: { type: "string", description: "Anchor ID: place the item immediately after it (give before or after, not both)" },
  },
};

export const moveOutputSchema = {
  $ref: "PlanWriteResult" as const,
};

type MoveOutcome = { ok: true; movedPhaseId?: string; movedStepIds: Set<string> } | { ok: false; error: string };

/** Returns the index of the anchor in the array, shifted by one when placing after it. */
function insertIndex<T extends { id: string }>(items: T[], anchorId: string, placeAfter: boolean): number {
  const idx = items.findIndex((i) => i.id === anchorId);
  return placeAfter ? idx + 1 : idx;
}

/**
 * Applies the move in memory. Validation order: invalid_target, missing_anchor, conflicting_anchors,
 * target_not_found, invalid_anchor, anchor_not_found, kind_mismatch, cannot_move_in_progress
 * (dependency_order is checked by the caller on the moved plan).
 */
function applyMove(plan: Plan, targetId: string, before?: string, after?: string): MoveOutcome {
  if (targetId === "entire_plan") return { ok: false, error: "invalid_target" };
  const hasBefore = !!before;
  const hasAfter = !!after;
  if (!hasBefore && !hasAfter) return { ok: false, error: ERR_MISSING_ANCHOR };
  if (hasBefore && hasAfter) return { ok: false, error: ERR_CONFLICTING_ANCHORS };
  const anchorId = (before || after) as string;

  const phase = findPhase(plan, targetId);
  const step = phase ? undefined : findStep(plan, targetId);
  if (!phase && !step) return { ok: false, error: "target_not_found" };
  if (anchorId === targetId || anchorId === "entire_plan") return { ok: false, error: ERR_INVALID_ANCHOR };

  const anchorPhase = findPhase(plan, anchorId);
  const anchorStep = anchorPhase ? undefined : findStep(plan, anchorId);
  if (!anchorPhase && !anchorStep) return { ok: false, error: ERR_ANCHOR_NOT_FOUND };
  if (!!phase !== !!anchorPhase) return { ok: false, error: ERR_KIND_MISMATCH };

  if (phase) {
    // A phase moves with all its steps, whatever their statuses (FR-PLAN-0045)
    plan.phases.splice(plan.phases.indexOf(phase), 1);
    plan.phases.splice(insertIndex(plan.phases, anchorId, hasAfter), 0, phase);
    return { ok: true, movedPhaseId: phase.id, movedStepIds: new Set(stepsOf(phase).map((s) => s.id)) };
  }

  const { phase: from, step: item } = step!;
  if (item.status === "in_progress") return { ok: false, error: ERR_CANNOT_MOVE_IN_PROGRESS };
  // Remove first, then locate the anchor in the post-removal array (same-phase moves stay exact)
  from.steps.splice(from.steps.indexOf(item), 1);
  const to = anchorStep!.phase;
  to.steps.splice(insertIndex(to.steps, anchorId, hasAfter), 0, item);
  return { ok: true, movedStepIds: new Set([item.id]) };
}

/**
 * FR-PLAN-0045 — after the move, finds dependencies the moved item(s) would contradict across
 * phases: a step in an earlier phase than a step it depends on, or a phase before a phase it
 * depends on. Only pairs with a moved side are checked; order inside one phase is not checked;
 * a removed dependency sets no order. Returns the ids on the other side of each violated
 * dependency, in plan order.
 */
function dependencyOrderViolations(plan: Plan, movedStepIds: Set<string>, movedPhaseId?: string): string[] {
  const phaseIdx = new Map<string, number>();
  const stepPhaseIdx = new Map<string, number>();
  plan.phases.forEach((p, i) => {
    phaseIdx.set(p.id, i);
    for (const s of stepsOf(p)) stepPhaseIdx.set(s.id, i);
  });
  const statusMap = buildStepStatusMap(plan);
  const others = new Set<string>();

  plan.phases.forEach((p, i) => {
    for (const s of stepsOf(p)) {
      for (const dep of s.depends_on ?? []) {
        if (statusMap.get(dep) === "removed") continue;
        if ((stepPhaseIdx.get(dep) ?? -1) <= i) continue;
        if (movedStepIds.has(s.id) && !movedStepIds.has(dep)) others.add(dep);
        else if (movedStepIds.has(dep) && !movedStepIds.has(s.id)) others.add(s.id);
      }
    }
  });

  if (movedPhaseId !== undefined) {
    const k = phaseIdx.get(movedPhaseId)!;
    for (const p of plan.phases) {
      const i = phaseIdx.get(p.id)!;
      if (p.id === movedPhaseId) {
        for (const dep of p.depends_on ?? []) if ((phaseIdx.get(dep) ?? -1) > k) others.add(dep);
      } else if ((p.depends_on ?? []).includes(movedPhaseId) && i < k) {
        others.add(p.id);
      }
    }
  }

  return plan.phases.flatMap((p) => [p.id, ...stepsOf(p).map((s) => s.id)]).filter((id) => others.has(id));
}

export async function cmdMove(
  planFile: string,
  targetId: string,
  before?: string,
  after?: string,
): Promise<RunEnvelope<PlanWriteResult>> {
  try {
    const writeResult = await atomicWriteWithBackup<Plan, PlanWriteResult>(
      planFile,
      (plan) => {
        normalizePlan(plan);
        const moved = applyMove(plan, targetId, before, after);
        if (!moved.ok) return { ok: false, error: moved.error };
        const violations = dependencyOrderViolations(plan, moved.movedStepIds, moved.movedPhaseId);
        if (violations.length) return { ok: false, error: `${ERR_DEPENDENCY_ORDER}: ${violations.join(", ")}` };

        const uniqueErr = validateUniqueIds(plan); if (uniqueErr) return { ok: false, error: uniqueErr };
        const depsErr = validateDependencies(plan); if (depsErr) return { ok: false, error: depsErr };
        const sizeErr = validateSizeLimits(plan); if (sizeErr) return { ok: false, error: sizeErr };
        propagateStatuses(plan);

        logger.info({ planFile, targetId, before, after }, "move complete");
        return { ok: true, result: buildPlanWriteResult(plan, null), updated: plan };
      },
      savePlan,
    );

    if (!writeResult.ok) {
      return { ok: false, result: null, error: writeResult.error, include_help: writeResult.include_help };
    }

    // FR-PLAN-0040 — inject the real backup path into the plan summary
    const tree = writeResult.result!.result;
    return ok({ ...tree, plan: { ...tree.plan, previous_version: writeResult.result!.backupPath } });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return err(`internal_error: ${msg}`);
  }
}
