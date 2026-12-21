# Technical specification

Trace the active implementation and consumers before specifying a delta. Resolve conflicts with [approved criteria](product-contracts.md). Use version-matched sources and installed schemas. Surface any premise that cannot be checked.

Describe only relevant target contracts. Link the plan and governing rules. Keep sequencing in the plan. For a substantial spec start with a short summary of scope, exclusions and affected services.

- Name owners, component boundaries and interface signatures. Trace multi-actor exchanges, retries and failure replies in order. For each endpoint specify method, path, authentication, authorization, request, response, error shape and side effects.
- State types, limits, default values, missing versus null, identity, uniqueness, lifecycle, concurrent updates and compatibility. Explain flag defaults and old-client behavior. Include asymmetric cases and why they must survive.
- Identify trust boundaries, abuse cases, mitigations and residual risk. Define what operators can observe without exposing sensitive data. State capacity assumptions and recovery targets with their sources.
- Give concrete synthetic examples with expected responses and resulting state. Include boundaries, malformed data, denied access, replay and partial failure when relevant. For performance specify workload and concurrency.

Independently walk the examples through schemas, consumer expectations and acceptance criteria. Reconcile plan links and dependencies after a contract change. Report unanswered decisions that still prevent implementation.
