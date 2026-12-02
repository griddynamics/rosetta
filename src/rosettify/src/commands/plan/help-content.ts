// Implements FR-PLAN-0016 (plan help content), FR-PLAN-0018 (limits/examples),
// FR-PLAN-0041 (schemas), FR-PLAN-0042 (notes), FR-HELP-0002.

import {
  PLAN_MAX_PHASES,
  PLAN_MAX_STEPS_PER_PHASE,
  PLAN_MAX_DEPENDENCIES_PER_ITEM,
  PLAN_MAX_STRING_LENGTH,
  PLAN_MAX_NAME_LENGTH,
} from "../../shared/constants.js";
import { planSchemasDict } from "./schemas.js";
import { buildTemplateCatalog } from "./templates/index.js";

// FR-PLAN-0042 — notes documenting behaviors that affect the caller upfront
export const planNotes: string[] = [
  // Silent-drop note (FR-PLAN-0015 / FR-PLAN-0016)
  "upsert silently drops status fields — use update_status to change status one-by-one after each task completion",
  // Write-cycle summary (FR-PLAN-0024)
  "write-cycle process (high level): read with retries → modify in memory → rename old file as backup → write new file",
  // Atomic rename + previous_version chain (FR-PLAN-0024)
  "every successful write atomically renames the plan file to <plan_file>.bakNNN before writing the new plan; the plan's previous_version field points to the immediately prior version (the backup captured at write time)",
  // Backup retention (FR-PLAN-0024)
  "backup retention is bounded; the oldest backups beyond the configured limit (default 5) are pruned",
  // Read resilience (FR-SHRD-0009)
  "if the plan file is missing but at least one backup exists, reads retry briefly before returning plan_not_found",
  // Template kind separation (FR-PLAN-0033)
  "templates have two kinds (create, upsert); a template of one kind cannot be used with the other kind",
  // Placeholder syntax (FR-PLAN-0034)
  "placeholder syntax in templates is [placeholder-name]; provided params and declared placeholders must match exactly",
  // Inline JSON-string arguments (FR-PLAN-0044)
  "the JSON-bearing arguments are inline JSON strings: the plan data for create, the patch for upsert, and phase-steps for create-with-template and upsert-with-template are each passed as the JSON value itself directly on the command line (for example '[{\"id\":\"s1\",\"name\":\"Step\",\"prompt\":\"do it\"}]')",
  // End-to-end usage (FR-PLAN-0042)
  "end-to-end usage — build the whole execution plan first, then execute. Build: (1) create the plan and its initial preparation phase with create-with-template, passing the actual phase-steps (the main body of work) to fill that first phase in one call; (2) add each subsequent phase (phase 1, phase 2, …) with upsert-with-template, every call passing the actual phase-steps so the phase arrives complete — the seeded subagent bootstrap steps plus the actual phase-steps; always add every follow-up phase with upsert-with-template (never plain upsert for a new phase); use plain upsert only for follow-up steps and patching existing items (rarely); change status only via update_status; (3) keep steps granular — each step is about 3–5 minutes of an AI coding agent's own work. Execute only after the whole execution plan is built: (4) hand each phase to its subagent, which loops — call next with --target <its phase id> for the next small batch, update_status <step_id> in_progress before starting a step and update_status <step_id> complete once it passes; (5) a phase is finished when next returns count 0 and parent.status is complete; if blocked or failed steps remain, recover them before finishing",
  // Phase-scoped next (FR-PLAN-0042)
  "phase-scoped next: when working a single phase always call next with --target <that phase id> so the batch and all the counts cover only that phase; --target may be passed with or without a limit",
  // What next returns (FR-PLAN-0042)
  "what next returns: next lists steps in priority order — in_progress, then ready open, then blocked, then failed — and cuts the list off at limit (default 3). Because in_progress and open steps come first, when there is enough work to do the blocked and failed steps get cut off and won't appear in that call. The Overall*Count fields are a headcount of every status in scope (open, in_progress, blocked, failed, complete, removed) — a reminder of what exists even when the limit hid some",
  // Three outcomes of a next call (FR-PLAN-0042)
  "three outcomes of a next call: if count is greater than 0, work the returned steps; if count is 0 and the scope is complete (parent.status complete under --target, otherwise plan_status complete), the scope is done; if count is 0 but blocked or failed steps remain, stop looping and recover them; under --target, count is also 0 while a phase in parent.depends_on is not done (complete or removed) — that phase waits, so stop and report",
  // Recover blocked/failed/stuck steps (FR-PLAN-0042)
  "recover blocked, failed, or stuck steps: when OverallBlockedCount or OverallFailedCount is non-zero, or OverallInProgressCount does not fall across calls (a stuck in_progress step), call show_status with --target <phase id> to list every step with its status — it has no limit, so it scales to any number of steps — then for each blocked, failed, or stuck step call query <step_id> for full detail, re-review and re-verify the work, and retry it by resetting its status with update_status <step_id> open (or in_progress) so next surfaces it again; do not finish the phase while any blocked or failed step remains; an in_progress step in a phase that waits on its phase depends_on is counted in OverallInProgressCount but not returned by next — it is waiting, not stuck: do not reset it, finish the dependency phase first",
  // Remove work (FR-PLAN-0042 / FR-PLAN-0046)
  "remove work that is no longer needed: update_status <step_id> removed drops one step; update_status <phase_id> removed sets removed on every step of that phase that is not complete; complete steps stay complete. Removed steps stay in the file, never appear in next, satisfy any depends_on that names them, and count as complete for phase and plan status. An in_progress step cannot be removed — finish it or set it to another status first. A removed step returns to work with update_status <step_id> open",
  // Reorder (FR-PLAN-0042 / FR-PLAN-0045)
  "reorder with move <id> --before <anchor_id> or move <id> --after <anchor_id>: a step moves next to another step, in the same or another phase; a phase moves, with its steps, next to another phase. Phase order is the order next works through. An in_progress step cannot be moved",
  // Move and depends_on (FR-PLAN-0042 / FR-PLAN-0045)
  "move and depends_on: a move is rejected with dependency_order when it puts the moved step or phase ahead of a dependency in another phase, or after an item in another phase that depends on it — whatever the dependency's status, removed included; a move inside one phase is also rejected when the moved step already has a dependency in a later phase — move the whole phase instead. Inside one phase order is not checked: a step moved ahead of a same-phase dependency waits — next holds it until that dependency is complete or removed",
  // Move into an empty phase (FR-PLAN-0042)
  "move needs an anchor step, so it cannot put a step into a phase with no steps. upsert can add NEW steps there; to relocate an existing step, first add a step to that phase, then move next to it",
  // Cross-phase move changes the phase-owner (FR-PLAN-0042)
  "moving a step to another phase changes which phase-owner runs it; move only steps not yet dispatched, or re-dispatch",
  // Removal needs approval (FR-PLAN-0042)
  "removing failed or blocked work so a phase can finish needs the user's approval; never use removed to hide failures",
  // Empty phase is done (FR-PLAN-0042)
  "a phase with no steps counts as done; add its steps before relying on phase or plan status",
];

export const planHelpContent = {
  name: "plan",
  brief: "Manage execution plans (create, query, update, upsert, move)",
  description:
    "The plan command manages two-level execution plans stored as JSON files. " +
    "Plans contain phases, phases contain steps. Status propagates bottom-up automatically. " +
    "Write subcommands return a PlanWriteResult snapshot of the post-write plan.",

  // FR-PLAN-0016 — plan_file convention
  plan_file: {
    convention: "plans/<feature>/plan.json",
    note: "Plan file lives in the feature plan folder: plans/<feature>/",
  },

  // FR-PLAN-0016 — core concepts
  concepts: {
    hierarchy: "Two levels: phases contain steps. You assign string IDs.",
    statuses:
      "open | in_progress | complete | blocked | failed | removed. complete and removed are the done statuses. " +
      "removed is set only on steps (a phase id with removed sets it on every step of the phase that is not complete; complete steps stay complete) and the removed step stays in the file.",
    depends_on:
      "Phases reference phase IDs; steps reference step IDs (cross-phase allowed).",
    status_propagation:
      "Bottom-up: steps → phases → plan. A removed child counts as complete. " +
      "A parent is complete only when all children are complete, or when it is a phase with no steps; a plan with no phases is open. " +
      "Otherwise: failed outranks blocked, blocked outranks in_progress, in_progress outranks open. " +
      "Plan root status is always derived — never set manually.",
    target_id: '"entire_plan" | phase-id | step-id (default: entire_plan)',
  },

  // FR-PLAN-0016 — subagent_fields
  subagent_fields: {
    note: "Available on both phases and steps for delegation",
    subagent: "subagent name",
    role: "specialization to assume, brilliant and short",
    model: "comma-separated list of recommended models",
  },

  // FR-PLAN-0016 — subcommands with dual-form examples (FR-PLAN-0018) and required statements
  subcommands: [
    {
      name: "create",
      brief: "Create a new plan JSON file",
      usage: "rosettify plan create <plan_file> '<plan-json-string>'",
      args: { "plan-json-string": "inline JSON string with name, description?, phases[]" },
      required: "plan_file and data (an inline plan JSON string) are required",
      description:
        "Creates a new plan at plan_file. Defaults: name='Unnamed Plan', status='open', " +
        "depends_on=[], timestamps set. Validates unique IDs, dependencies, and size limits. " +
        "Returns PlanWriteResult: plan + phases summary. " +
        "Never replaces an existing file: if plan_file already exists the call fails with " +
        "plan_already_exists and changes nothing. To continue that plan use next, show_status, " +
        "or upsert; to start again, delete the file first.",
      examples: {
        tip: "rosettify plan create [plan_file] '[plan-json-string-with-name-and-phases]'",
        real: "rosettify plan create plans/feature-x/plan.json '{\"name\":\"Feature X\",\"phases\":[]}'",
      },
    },
    {
      name: "next",
      brief: "Return steps ready for execution",
      usage: "rosettify plan next <plan_file> [limit] [--target <phase_id>]",
      args: {
        limit: "max steps to return (default: 3)",
        "--target": "scope to a specific phase",
      },
      required: "plan_file is required; limit and --target are optional",
      description:
        "Returns steps in priority order: (1) in_progress, " +
        "(2) open with deps satisfied, (3) blocked, " +
        "(4) failed. Truncated to limit (default 3). Each step carries its status. " +
        "Completion is judged by parent.status when --target is used (otherwise plan_status); blocked or failed steps must be recovered, not ignored — see notes for the three outcomes. " +
        "Overall*Count fields report counts for all statuses in scope regardless of the limit.",
      examples: {
        tip: "rosettify plan next [plan_file] [limit] --target [phase-id]",
        real: "rosettify plan next plans/feature-x/plan.json 5 --target ph-impl",
      },
    },
    {
      name: "update_status",
      brief: "Set status on a step, or remove a whole phase; propagates upward to plan",
      usage: "rosettify plan update_status <plan_file> <step_id|phase_id> <status>",
      args: {
        step_id: "step ID to set any status on",
        phase_id: "phase ID, accepted only with status removed (sets removed on every step of the phase that is not complete; complete steps stay complete)",
        status: "open | in_progress | complete | blocked | failed | removed",
      },
      required: "plan_file, a step or phase id, and status are required",
      description:
        "Updates a single step status and propagates upward. " +
        "Phase status is always derived from child steps; a phase id is accepted only with removed. " +
        "removed keeps the step in the file; a call that would remove an in_progress step fails with " +
        "cannot_remove_in_progress and changes nothing.",
      examples: {
        tip: "rosettify plan update_status [plan_file] [step-id] [status]",
        real: "rosettify plan update_status plans/feature-x/plan.json ph-impl-s1 complete",
      },
    },
    {
      name: "show_status",
      brief: "Status summary with progress percentages and totals",
      usage: "rosettify plan show_status <plan_file> [target_id]",
      args: { target_id: "entire_plan | phase-id | step-id (default: entire_plan)" },
      required: "plan_file is required; target_id defaults to entire_plan",
      description:
        "Returns progress totals for plan, phase, or step. " +
        "progress_pct = round((complete + removed)/total * 1000) / 10",
      examples: {
        tip: "rosettify plan show_status [plan_file] [target-id-or-entire_plan]",
        real: "rosettify plan show_status plans/feature-x/plan.json entire_plan",
      },
    },
    {
      name: "query",
      brief: "Return full JSON of plan, phase, or step",
      usage: "rosettify plan query <plan_file> [target_id]",
      args: { target_id: "entire_plan | phase-id | step-id (default: entire_plan)" },
      required: "plan_file is required; target_id defaults to entire_plan",
      description: "Returns full JSON of the requested target.",
      examples: {
        tip: "rosettify plan query [plan_file] [target-id-or-entire_plan]",
        real: "rosettify plan query plans/feature-x/plan.json ph-impl",
      },
    },
    {
      name: "upsert",
      brief: "Create or merge-patch plan/phase/step by id",
      usage: "rosettify plan upsert <plan_file> <target_id> '<patch-json-string>' [--kind phase|step] [--phase_id <parent-id>]",
      args: {
        target_id: "entire_plan | phase-id | step-id",
        "patch-json-string": "inline JSON string; RFC 7396 patch object, null removes a key",
        "--kind": "required for new items: 'phase' or 'step'",
        "--phase_id": "required for new step: parent phase ID",
      },
      required: "plan_file, target_id, and data (an inline patch JSON string) are required",
      conditional_requirements: "--kind flag is required only when the target id does not already exist; --phase_id flag is required only when --kind is step",
      description:
        "Creates or merge-patches plan/phase/step. Status fields in patch are silently stripped. " +
        "Use update_status to change status after each task completion. Returns PlanWriteResult.",
      examples: {
        tip: "rosettify plan upsert [plan_file] [target-id] '[patch-json-string]' --kind [phase|step]",
        real: "rosettify plan upsert plans/feature-x/plan.json ph-review '{\"name\":\"Review\"}' --kind phase",
      },
    },
    {
      name: "create-with-template",
      brief: "Create a plan from a registered create-kind template",
      usage: "rosettify plan create-with-template <plan_file> <template> <plan-name> <plan-description> <phase-steps-json-string>",
      args: {
        template: "template name from create-kind collection",
        "plan-name": "value for [plan-name] placeholder",
        "plan-description": "value for [plan-description] placeholder",
        "phase-steps": "inline JSON string of a steps array appended to the seeded ph-prep phase (empty array [] allowed); not a placeholder",
      },
      required: "plan_file, template, plan-name, plan-description, and phase-steps are all required",
      description:
        "Renders the named create-kind template with the provided placeholder values, " +
        "appends the phase-steps JSON array to the seeded ph-prep phase, then creates the plan. " +
        "All validations and write semantics are identical to create, including the " +
        "plan_already_exists failure when plan_file already exists. Returns PlanWriteResult.",
      examples: {
        tip: "rosettify plan create-with-template plans/feature-x/plan.json for-orchestrator [plan-name] [user-request-description-one-sentence] [phase-steps-json-string]",
        real: "rosettify plan create-with-template plans/feature-x/plan.json for-orchestrator \"Feature X\" \"User wants to add Y to Z\" '[{\"id\":\"ph-prep-s-impl\",\"name\":\"Implement\",\"prompt\":\"Implement Y\"}]'",
      },
    },
    {
      name: "upsert-with-template",
      brief: "Upsert a phase into an existing plan using a registered upsert-kind template",
      usage: "rosettify plan upsert-with-template <plan_file> <phase-id> <template> <phase-name> <phase-description> <phase-steps-json-string>",
      args: {
        "phase-id": "target phase ID and value for [phase-id] placeholder",
        template: "template name from upsert-kind collection",
        "phase-name": "value for [phase-name] placeholder",
        "phase-description": "value for [phase-description] placeholder",
        "phase-steps": "inline JSON string of a steps array appended to the seeded phase (empty array [] allowed); not a placeholder",
      },
      required: "plan_file, phase-id, template, phase-name, phase-description, and phase-steps are all required",
      description:
        "Renders the named upsert-kind template with the provided placeholder values, " +
        "appends the phase-steps JSON array to the seeded phase, then upserts the rendered phase into the plan. " +
        "All upsert merge semantics apply. Returns PlanWriteResult.",
      examples: {
        tip: "rosettify plan upsert-with-template plans/feature-x/plan.json [phase-id] for-subagent [phase-name] [phase-description-one-sentence] [phase-steps-json-string]",
        real: "rosettify plan upsert-with-template plans/feature-x/plan.json ph-impl for-subagent \"Implementation\" \"Implement the API endpoint\" '[{\"id\":\"ph-impl-s-build\",\"name\":\"Build\",\"prompt\":\"Build the endpoint\"}]'",
      },
    },
    {
      name: "move",
      brief: "Move a step or phase before or after another item of the same kind",
      usage: "rosettify plan move <plan_file> <id> --before <anchor_id> | --after <anchor_id>",
      args: {
        id: "step or phase ID to move",
        "--before": "anchor ID: place the item immediately before it",
        "--after": "anchor ID: place the item immediately after it",
      },
      required: "plan_file and id are required; exactly one of --before and --after is required",
      description:
        "A step moves next to the anchor step, in the anchor's phase (same or another phase); " +
        "a phase moves with all its steps next to the anchor phase. Only order changes — ids, statuses, " +
        "and depends_on stay as they are. An in_progress step cannot be moved. A move that puts a step before " +
        "a step it depends on in another phase, or a phase before a phase it depends on, fails with dependency_order. " +
        "Returns PlanWriteResult.",
      examples: {
        tip: "rosettify plan move [plan_file] [step-or-phase-id-to-move] --before [anchor-id-of-same-kind]",
        real: "rosettify plan move plans/feature-x/plan.json ph-impl-s3 --after ph-impl-s1",
      },
    },
    {
      name: "list-templates",
      brief: "List all registered templates grouped by kind",
      usage: "rosettify plan list-templates",
      args: {},
      required: "no required inputs",
      description:
        "Returns the catalog of registered templates grouped by kind (create, upsert). " +
        "Each entry has name, brief, placeholders array, and produces (what the template generates).",
      examples: {
        tip: "rosettify plan list-templates",
        real: "rosettify plan list-templates",
      },
    },
  ],

  // FR-HELP-0002 — flat schemas dict sourced from per-subcommand declarations (not hand-authored)
  schemas: planSchemasDict,

  // FR-PLAN-0005 / FR-PLAN-0016 — limits
  limits: {
    max_phases: PLAN_MAX_PHASES,
    max_steps_per_phase: PLAN_MAX_STEPS_PER_PHASE,
    max_dependencies_per_item: PLAN_MAX_DEPENDENCIES_PER_ITEM,
    max_string_length: PLAN_MAX_STRING_LENGTH,
    max_name_length: PLAN_MAX_NAME_LENGTH,
  },

  // FR-PLAN-0032 / FR-PLAN-0016 — templates catalog (same as list-templates result)
  get templates() {
    return buildTemplateCatalog();
  },

  // FR-PLAN-0016 / FR-PLAN-0042 — notes array with all required behaviors
  notes: planNotes,

  // FR-PLAN-0016 — plan_authoring_guidance (verbatim from requirement)
  plan_authoring_guidance:
    "the last step in each phase should verify all work in that phase was actually completed; " +
    "the last phase should verify all work across the entire plan was completed",

  // FR-PLAN-0016 — next_steps_for_ai with three outcomes
  next_steps_for_ai:
    "Three outcomes of a next call: " +
    "(1) count > 0 — work the returned steps (call update_status in_progress before starting each step, " +
    "update_status complete once it passes, then call next again for the next batch). " +
    "(2) count = 0 and scope is complete (parent.status = complete under --target, otherwise plan_status = complete) — " +
    "the scope is done; move on. " +
    "(3) count = 0 but blocked or failed steps remain — stop looping and recover: call show_status --target <phase id> " +
    "to list every step with its status, call query <step_id> for full detail on each blocked or failed step, " +
    "re-review and re-verify the work, then reset status with update_status <step_id> open (or in_progress) " +
    "so next surfaces it again. " +
    "Under --target, count = 0 also while a phase in parent.depends_on is not done (complete or removed) — " +
    "that phase waits; stop and report, do not recover its steps. An in_progress step in such a phase is waiting, not stuck: " +
    "do not reset it; finish the dependency phase first.",
};
