# Infrastructure change controls

Apply [guardrails](../references/guardrails.md) before any connected inspection. Use permitted read-only inventory or approved sanitized exports. No direct access to higher environments. Never retrieve credential values. Treat state and previews as potentially sensitive.

- Confirm account, region, environment, operation, existing ownership and company policies. Check quotas, zones, naming conflicts, CIDR overlaps, routing and public exposure. If evidence or required policy is missing, hold affected planning and ask for the specific missing fact.
- Check approved module source and pinned version, then approved templates. Compare provider compatibility, defaults and upgrades against actual interfaces. Get agreement before bypassing a required catalog. Parameterize environment values. Separate inputs, implementation and outputs.
- Validate format, syntax, lint, provider provenance, secrets and applicable policies. For deployment readiness require two independent infrastructure scanners. Report unavailable checks as gaps. Use sanitized findings. Never expose raw plans or scan logs.
- Review a safe preview for replacements, cascading deletion, data retention, exposure, privilege expansion and recurring costs. A preview may contact providers or lock state. Confirm effects and permissions first. Trace dependencies and describe recovery. After a correction repeat affected checks.

Use cloud and infrastructure CLIs for read-only inspection. Never apply as a test. Require explicit approval for every deletion or destructive replacement, even in development. Approval cannot override environment restrictions.
