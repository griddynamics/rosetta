# Modernize without losing behavior

Use [migration](../references/migration.md) for the parity and rollback rules. A mapping request ends at a verified map.

- Separate original, reusable reference and target. Use [contract mapping](../expertise/eng-parity.md) for target design, reuse and cross-project flows. Use [codemap](../expertise/eng-codemap.md) when inventory exceeds context.
- Capture original behavior and uncovered edge cases with [scenario tests](../expertise/eng-scenarios.md). Resolve conflicting expectations before changing affected semantics.
- For authorized implementation apply [change](../references/change.md) and for infrastructure [infrastructure controls](../expertise/eng-infrastructure.md). Move one small dependency-complete slice. Replay identical fixtures on both sides. A mismatch goes back to the mapping, fixture or implementation. Never silently redefine parity.
- Verify the integrated consumer. Rehearse recovery on isolated data before any authorized persistent migration.

Finish with the agreed deliverable, measured parity or named gaps, approved differences, remaining dependencies and a recoverable stopping point. Separate approval covers cutover, deletion and retirement.
