// Implements FR-PLAN-0021 (known error codes for plan command).
// Centralizes new error codes introduced for atomic write, read resilience, and templates,
// so call sites cite the same canonical string. Existing legacy codes (plan_not_found,
// target_not_found, etc.) remain inline at their original sites.

/** FR-PLAN-0021 — plan file exists but cannot be parsed as valid JSON. */
export const ERR_PLAN_FILE_CORRUPTED = "plan_file_corrupted";

/** FR-PLAN-0021 / FR-PLAN-0010 — create targets a path where a file already exists. */
export const ERR_PLAN_ALREADY_EXISTS = "plan_already_exists";

/**
 * FR-PLAN-0021 / FR-PLAN-0024 — rename-as-guard write cycle exhausted retries.
 * Re-exported from shared/errors.ts (generic, not plan-specific) so existing plan import
 * sites keep resolving without change.
 */
export { ERR_BACKUP_CREATE_FAILED } from "../../shared/errors.js";

/** FR-PLAN-0021 / FR-PLAN-0030 / FR-PLAN-0031 — template name not found in the requested kind's collection. */
export const ERR_INVALID_TEMPLATE = "invalid_template";

/** FR-PLAN-0021 / FR-PLAN-0034 — declared placeholder has no value provided by the caller. */
export const ERR_MISSING_TEMPLATE_PARAM = "missing_template_param";

/** FR-PLAN-0021 / FR-PLAN-0034 — caller provided a value with no matching declared placeholder, or template contains a placeholder token not in its declared set. */
export const ERR_UNEXPECTED_TEMPLATE_PARAM = "unexpected_template_param";

/** FR-PLAN-0021 / FR-PLAN-0043 — phase-steps is present but is not valid JSON, or parses to a value that is not an array. */
export const ERR_INVALID_PHASE_STEPS = "invalid_phase_steps";

/** FR-PLAN-0021 / FR-PLAN-0046 — update_status removed would remove an in_progress step. */
export const ERR_CANNOT_REMOVE_IN_PROGRESS = "cannot_remove_in_progress";

/** FR-PLAN-0021 / FR-PLAN-0045 — move error codes. */
export const ERR_CANNOT_MOVE_IN_PROGRESS = "cannot_move_in_progress";
export const ERR_MISSING_ANCHOR = "missing_anchor";
export const ERR_CONFLICTING_ANCHORS = "conflicting_anchors";
export const ERR_ANCHOR_NOT_FOUND = "anchor_not_found";
export const ERR_KIND_MISMATCH = "kind_mismatch";
export const ERR_INVALID_ANCHOR = "invalid_anchor";
export const ERR_DEPENDENCY_ORDER = "dependency_order";
