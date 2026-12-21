# Explain or correct a failed QA run

Triage alone is read-only. Check run ID, revision, selected tests, environment, runner status, durations, stack and sanitized captures from that run. Reconcile executed, passed, failed, errored, skipped and missing cases. A corrupt report or zero selected tests is insufficient evidence.

Give each failure one nearest cause and a separate evidence grade. Link shared setup failures and cascading symptoms without dropping individual IDs.

- API — connection/environment, authentication, request construction, response assertion, fixture, timing, application defect or unknown. Compare the captured request and response with the contract. A mismatch alone cannot establish which side is wrong.
- UI — locator, timing/visibility, assertion, setup/data, application defect, test code or unknown. For a locator error inspect the captured page at failure, including frame, shadow boundaries, visibility and matching count. A stale capture or missing DOM leaves that diagnosis unknown.
- Confirmed requires matching evidence from the report and the underlying observation. Mark partial evidence as an assumption with the missing check. With no usable evidence mark unknown and name the smallest safe recapture. Prefer the weaker grade when evidence conflicts.

For corrections to existing QA suites, present the affected IDs, cause, proposed change and preserved assertions. Apply only explicitly approved corrections. Respect local approval vocabulary, scope and rejection. After repeated revisions stop and revisit the disputed expectation. Separate product fixes from test fixes. Never weaken a check, extend waits blindly or skip a failing test to get green. Lint changed files, rerun affected cases and related consumers, and compare the same assertions on the final candidate. After two failed attempts follow [budget](../references/budget.md).
