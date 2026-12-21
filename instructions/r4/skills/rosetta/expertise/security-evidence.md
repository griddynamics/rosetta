# Findings, independent review and handoff

Keep sanitized records even when grouping findings. Never include secret values or raw logs. Preserve original IDs, rule, severity, safe location and evidence pointers per source. Describe any withheld fields. Correlate by component version, control, cause and affected data flow. Different tools reporting the same underlying source are not independent corroboration.

- Run — approved scope, revision, exclusions, operator, tool version, settings, sanitized invocation, timestamp, exit status, coverage and evidence references.
- Finding — original records plus normalized severity, confidence, applicability, reachability, environment, impact, compensating controls and priority rationale. Explain every adjustment. High or critical claims need independent corroboration. A provisional high result still triggers the lifecycle stop.
- Disposition — confirmed, unverified, false positive, accepted risk, suppressed or fixed. Record reason, actor, authority, time and review or expiry. Suppression and risk acceptance do not establish a fix. Require fresh evidence for closure.

A reviewer independent of the producers compares approved scope with evidence, checks exclusions and sanitized records, questions severity changes and verifies residual risks. Material objections return to the producer for correction and fresh independent review. Stop on nonconvergence and report the open decision. Self-review leaves sign-off pending.

With approved storage use report.md, findings.json and run.json in the agreed run folder. For requested remediation inputs propose tasks/INDEX.md grouped by shared cause and fix. After grouping approval, give each task its IDs, scope, expected control, evidence, constraints and acceptance check. Leave implementation, publication and commits to separate decisions.
