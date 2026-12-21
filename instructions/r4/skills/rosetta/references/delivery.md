# Deliver consequential work

## Discovery

Find the controlling request, contracts, relevant project decisions, non-goals and actual entry points. Reuse the user's success check. Where missing, derive a concrete example and a failure case from evidence. Resolve only material choices with the user, including conflicts with accepted behavior. See [define](define.md) for requirements.

Before implementation, identify what could falsify the proposed approach. Check it cheaply. Compare alternatives where the choice matters. Explain the chosen approach, consequences and recovery. Stay inside the [budget](budget.md).

## Keep track

Maintain one short plan with dependencies, milestones, integration points, verification and rollback. Use the existing work item or session unless durable handoff is needed and allowed. Do not initialize a workspace.

Track acceptance separately from tasks. For each outcome record its source, decisive check, status and evidence. Keep constraints and negative cases. A completed step can still leave an outcome unproven. Preserve failed checks and the reason for any scope change.

Work in independently verifiable slices. Respect required project gates. Check changed interfaces from both sides. Surface material deviations while alternatives remain open. On interruption, preserve the current revision, decisions, remaining work, spend, approvals and next check. On resume, compare with the current tree. Invalidate stale evidence.

## Close

Revisit the original request and any agreed changes. Look for an omitted requirement and a plausible failing example. Verify the integrated candidate against independent evidence, such as a prior contract test or a reference implementation. When independent human or agent review is required, a self-check cannot substitute. If unavailable, state what remains pending.

Resolve in-scope defects and recheck affected paths. For a handoff give the next owner the decision, reason, evidence, remaining risks and safe next action. Sharing, release and final acceptance remain separate decisions.

For large contexts or resuming interrupted work use [checkpoint recovery](../expertise/recovery.md). For formal approval or disputed scope use [human decisions](../policies/decisions.md).
