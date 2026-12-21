# UI automation

For browser journeys, selector work or E2E failures. For terminal or other interactive app verification alone use [interactive checks](../references/qa.md). Apply [guardrails](../references/guardrails.md) before captures or connected runs.

- For failed runs begin with [triage](../expertise/qa-triage.md). Otherwise trace one representative existing test through setup, page objects and assertions. Reuse an approved plan or turn the user's journey into [observable cases](../expertise/qa-cases.md). For external inputs or durable QA plans use [collection and layout](../expertise/qa-sources.md).
- Present new formal plans for approval before automating. Resolve each target against a real rendered state using [selector checks](../expertise/qa-ui.md). An absent product control sends the affected assertion back to clarification.
- Exercise the journey in isolation. Compare the observed transitions to the approved plan. On mismatch [triage](../expertise/qa-triage.md) before changing tests. Recheck the corrected step and its consumers.

Finish when each assertion has a demonstrated result or an explicit blocker. Distinguish selector validation, test execution and visible product behavior. Include the rerun command and any cleanup still due.
