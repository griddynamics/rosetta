# Defensive coverage record

After [readiness](../references/security.md), identify the authorized revision, assets, actors, entry points, data classifications, trust boundaries and operational constraints. For each in-scope boundary record the expected control, approved evidence source, actual observation, limitations and responsible owner if known. Include explicit reasons for exclusions. Reconcile requested scope with the evidence set.

Select the relevant dimensions. Use existing design records, configuration, approved local check results and synthetic control tests within scope.

- Application and interfaces — identity lifecycle, server-side authorization, tenant separation, request validation, error disclosure and audit events. Distinguish a gateway policy from the controls applied by the service.
- Dependencies and release — manifests versus resolved versions, build provenance, package integrity, change approvals, artifact identity and least privilege for pipeline jobs. Keep direct and transitive paths to the same component distinct.
- Infrastructure and workloads — declared access, workload identities, network policy, secret references, encryption, image provenance, runtime restrictions and recovery. Configuration intent alone cannot establish deployed state. Use authorized sanitized records for the latter.
- AI features — instruction boundaries, retrieved content provenance, allowed tools and arguments, human approval points, provider routing, retention and logging. Document which controls the host enforces independently of model behavior.
- Operations — account lifecycle, monitoring, retention, recovery evidence, exceptions and review dates. Distinguish a defined procedure from evidence of its last successful use.

A tool's unsupported target, skipped files, missing configuration or stale snapshot leaves a coverage gap. Record the smallest safe additional evidence needed. Never broaden access to fill a gap.
