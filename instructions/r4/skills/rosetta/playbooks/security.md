# Defensive security review

Apply [security readiness](../references/security.md) and [guardrails](../references/guardrails.md) before target content. Reuse a verified result only for the same scope and revision. A scope change reopens readiness and authorization.

- After the secret gate, run required local lifecycle checks first. On error or high severity follow the stop rules. A provisional handoff can describe why work stopped.
- For broader assessment use [coverage](../expertise/security-coverage.md). Reconcile applicable controls with evidence and exclusions. Narrow a claim when evidence is unavailable.
- Use [findings and handoff](../expertise/security-evidence.md) to correlate results and challenge unsupported conclusions. Apply [budget](../references/budget.md) before arranging independent review.

Finish with bounded, sanitized findings, gaps and residual risk. Full sign-off requires independent review. A blocked or provisional result is a valid stopping point. End before remediation.
