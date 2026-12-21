# Publish approved test cases

Use [guardrails](../references/guardrails.md). Confirm provider, source revision, target project, suite and existing destination section. Verify required fields, permissions and instance-specific mappings using read-only metadata. Do not infer IDs, create missing sections or switch providers silently.

- Preserve case references and parameter counts. Map priority and type against the target configuration. For TestRail use paired content/expected steps and put test data before preconditions. If the destination accepts only plain text, preview the conversion and retain each pair.
- Re-scan all fields for sensitive values. Check existing IDs and exact title overlaps across all target pages. A title alone cannot prove identity. If inventory fails or is incomplete, hold writes and offer a local case set.
- Preview target, count, duplicates and any updates. Obtain explicit selection of all including duplicates, only nonmatches or cancel. Reuse valid approval for that exact preview. Approval to add cases does not permit updates or deletions.
- Respect rate limits. Record per-case source ID, returned remote ID, status and sanitized error. Read back the stored result. On timeout, reconcile before retrying. Never repeat an uncertain create. Stop on changed target, authorization or schema.

Report created, updated, failed, skipped and unresolved totals against the approved set. Never call a partial export complete. Retain the ID mapping in the approved handoff location or return it directly.
