# Prove an existing result

Apply [validation](../references/review.md#validate). Pin the candidate, runtime and expected result from a source independent of the output under test. Trace each acceptance example to an observation. Include a near miss that would expose a false positive.

For interaction use [QA](../references/qa.md). For missing visibility identify the smallest [control](../references/harness.md). Distinguish broken product, invalid fixture, stale build and unavailable environment. If authorized repairs change the candidate, invalidate affected proof and repeat. Keep verification-only work read-only with respect to the candidate.

Finish with pass, fail or blocked per claim, actual vs expected, revision and limits. A skipped suite or empty test selection leaves proof missing.
