// Implements FR-PLAN-0013 (show_status subcommand).
// Uses FR-SHRD-0009 (readDocWithRetry) for read resilience.

import type { RunEnvelope } from "../../registry/types.js";
import { ok, err } from "../../shared/envelope.js";
import { logger } from "../../shared/logger.js";
import { readDocWithRetry } from "../../shared/doc-io.js";
import { ERR_PLAN_FILE_CORRUPTED } from "./errors.js";
import {
  type Plan,
  type Status,
  type PlanStatusTotals,
  type ShowStatusPlanResult,
  type PlanPhaseSummary,
  type PlanStepDetail,
  findPhase,
  findStep,
  normalizePlan,
  stepsOf,
} from "./core.js";

export const showStatusInputSchema = {
  type: "object" as const,
  properties: {
    plan_file: { type: "string", description: "Path to the plan JSON file" },
    target_id: { type: "string", description: "entire_plan | phase-id | step-id (default: entire_plan)" },
  },
};

export const showStatusOutputSchema = {
  oneOf: [
    { $ref: "ShowStatusPlanResult" as const },
    { $ref: "PlanPhaseSummary" as const },
    { $ref: "PlanStepDetail" as const },
  ],
};

function computeTotals(statuses: Status[]): PlanStatusTotals {
  const t: PlanStatusTotals = {
    open: 0,
    in_progress: 0,
    complete: 0,
    blocked: 0,
    failed: 0,
    removed: 0,
    total: statuses.length,
    progress_pct: 0,
  };
  for (const s of statuses) {
    if (s in t) {
      (t as unknown as Record<string, number>)[s]++;
    }
  }
  // FR-PLAN-0013 — progress counts the done statuses (complete + removed)
  t.progress_pct =
    statuses.length > 0
      ? Math.round(((t.complete + t.removed) / statuses.length) * 1000) / 10
      : 0;
  return t;
}

export async function cmdShowStatus(
  planFile: string,
  targetId?: string,
): Promise<RunEnvelope<ShowStatusPlanResult | PlanPhaseSummary | PlanStepDetail>> {
  try {
    // FR-SHRD-0009 — read with resilience
    let plan: Plan | null;
    try {
      plan = await readDocWithRetry<Plan>(planFile);
    } catch {
      return err(ERR_PLAN_FILE_CORRUPTED);
    }
    if (!plan) return err("plan_not_found");
    // FR-PLAN-0003 — report statuses derived from the stored steps; the file is not written
    const shapeErr = normalizePlan(plan);
    if (shapeErr) return err(shapeErr);

    if (!targetId || targetId === "entire_plan") {
      const allStepStatuses = plan.phases.flatMap((p) =>
        stepsOf(p).map((s) => s.status ?? ("open" as Status)),
      );
      const phaseStatuses = plan.phases.map((p) => p.status);

      const result: ShowStatusPlanResult = {
        name: plan.name,
        status: plan.status,
        phases: computeTotals(phaseStatuses),
        steps: computeTotals(allStepStatuses),
        phase_summary: plan.phases.map((p) => ({
          id: p.id,
          name: p.name,
          status: p.status,
          steps: stepsOf(p).map((s) => ({
            id: s.id,
            name: s.name,
            status: s.status ?? "open",
          })),
        })),
      };
      logger.info({ planFile }, "show_status entire_plan");
      return ok(result);
    }

    const phase = findPhase(plan, targetId);
    if (phase) {
      // FR-PLAN-0013 — phase-target returns PlanPhaseSummary (DRY reuse)
      const result: PlanPhaseSummary = {
        id: phase.id,
        name: phase.name,
        status: phase.status,
        steps: stepsOf(phase).map((s) => ({
          id: s.id,
          name: s.name,
          status: s.status ?? "open",
        })),
      };
      logger.info({ planFile, targetId }, "show_status phase");
      return ok(result);
    }

    const found = findStep(plan, targetId);
    if (found) {
      const { step } = found;
      // FR-PLAN-0013 — step-target returns PlanStepDetail
      const result: PlanStepDetail = {
        id: step.id,
        name: step.name,
        status: step.status ?? "open",
        depends_on: step.depends_on ?? [],
      };
      if (step.subagent) result.subagent = step.subagent;
      if (step.role) result.role = step.role;
      if (step.model) result.model = step.model;
      logger.info({ planFile, targetId }, "show_status step");
      return ok(result);
    }

    return err("target_not_found");
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return err(`internal_error: ${msg}`);
  }
}
