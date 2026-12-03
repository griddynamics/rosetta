// Implements FR-PLAN-0012 (update_status subcommand) and FR-PLAN-0046 (soft removal, phase cascade).
// Uses FR-PLAN-0024 write cycle (atomicWriteWithBackup) for all plan writes.
// FR-PLAN-0025 — plan writes go through FR-PLAN-0024, NOT the FR-SHRD-0006 optimistic-concurrency function.

import type { RunEnvelope } from "../../registry/types.js";
import { err } from "../../shared/envelope.js";
import { logger } from "../../shared/logger.js";
import { atomicWriteWithBackup } from "../../shared/doc-io.js";
import {
  type Plan,
  type Status,
  type PlanUpdateStatusResult,
  VALID_STATUSES,
  savePlan,
  propagateStatuses,
  findPhase,
  findStep,
  normalizePlan,
  stepsOf,
} from "./core.js";
import { ERR_CANNOT_REMOVE_IN_PROGRESS } from "./errors.js";

export const updateStatusInputSchema = {
  type: "object" as const,
  properties: {
    plan_file: { type: "string", description: "Path to the plan JSON file" },
    target_id: { type: "string", description: "Step ID to update, or a phase ID with status removed" },
    new_status: { type: "string", description: "New status: open | in_progress | complete | blocked | failed | removed" },
  },
};

export const updateStatusOutputSchema = {
  type: "object" as const,
  description: "PlanUpdateStatusResult — result of update_status",
  properties: {
    id: { type: "string" },
    status: { type: "string" },
    plan_status: { type: "string" },
  },
};

export async function cmdUpdateStatus(
  planFile: string,
  targetId: string,
  newStatus: string,
): Promise<RunEnvelope<PlanUpdateStatusResult>> {
  try {
    // Use rename-as-guard write cycle
    const writeResult = await atomicWriteWithBackup<Plan, PlanUpdateStatusResult>(
      planFile,
      (plan) => {
        if (targetId === "entire_plan") {
          return { ok: false, error: "invalid_target" };
        }
        if (!newStatus) {
          return { ok: false, error: "missing_new_status", include_help: true };
        }
        if (!(VALID_STATUSES as readonly string[]).includes(newStatus)) {
          return { ok: false, error: `invalid_status: ${newStatus}` };
        }
        const shapeErr = normalizePlan(plan);
        if (shapeErr) return { ok: false, error: shapeErr };
        const status = newStatus as Status;
        const phase = findPhase(plan, targetId);
        const found = phase ? undefined : findStep(plan, targetId);
        if (phase && status !== "removed") return { ok: false, error: "phase_status_is_derived" };
        if (!phase && !found) return { ok: false, error: "target_not_found" };

        // FR-PLAN-0046 — a phase id cascades removed to every step that is not complete (complete
        // already counts as done and stays complete); a step id changes that step only
        const steps = phase ? stepsOf(phase).filter((s) => s.status !== "complete") : [found!.step];
        if (status === "removed") {
          // FR-PLAN-0046 — an in_progress step rejects the whole call before anything changes
          const inProgress = steps.filter((s) => s.status === "in_progress").map((s) => s.id);
          if (inProgress.length) {
            return { ok: false, error: `${ERR_CANNOT_REMOVE_IN_PROGRESS}: ${inProgress.join(", ")}` };
          }
        }
        for (const step of steps) step.status = status;
        propagateStatuses(plan);

        logger.info({ planFile, targetId, newStatus }, "status updated");
        return {
          ok: true,
          result: { id: targetId, status, plan_status: plan.status },
          updated: plan,
        };
      },
      savePlan,
    );

    if (!writeResult.ok) {
      return { ok: false, result: null, error: writeResult.error, include_help: writeResult.include_help };
    }

    return { ok: true, result: writeResult.result!.result, error: null, include_help: false };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, result: null, error: `internal_error: ${msg}`, include_help: false };
  }
}
