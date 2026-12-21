# Test design

Use for case design, requirements synthesis or a gap report. Deliver only the requested layer. A case set authorizes neither automation nor export.

- For tickets, wiki or test records, use [collection](../expertise/qa-sources.md). Respect [guardrails](../references/guardrails.md) before connected or potentially sensitive reads.
- Trace each rule to a concrete example and a plausible wrong result. Use [gap analysis and cases](../expertise/qa-cases.md) when sources disagree, coverage matters or designing a suite. Revisit only affected examples as decisions change.
- Show a user who lacks an expected result what two interpretations would look like. Recommend the one supported by evidence. Keep unresolved material choices visible.
- For requested publication use [export](../expertise/qa-export.md). For requested implementation continue with [API](api-automation.md) or [UI](ui-automation.md) using the same IDs and decisions.

Finish with every input mapped to an outcome, explicit exclusion or open gap. A clean gap report still names what was checked. For cases, a second person should be able to set up, execute and judge each one without guessing.
