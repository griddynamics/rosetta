# API automation

For contract recovery, test implementation or failed runs. Start at the requested outcome. For report analysis go directly to [triage](../expertise/qa-triage.md). Apply [guardrails](../references/guardrails.md) before reading captures or touching connected systems.

- Reuse the target list and approved cases. For missing inputs use [collection](../expertise/qa-sources.md). Trace the installed contract and real client through [API checks](../expertise/qa-api.md).
- Match each expected assertion to that contract. For missing or disputed behavior use [case design](../expertise/qa-cases.md). Present new formal automation specs for approval before implementation. Stop at analysis if that's the request.
- Exercise isolated fixtures through existing clients. Compare status, body and state. If they disagree, capture the first divergence, [triage](../expertise/qa-triage.md), correct only within approval and rerun affected cases.

Finish with a contract or case ID per endpoint, per-assertion evidence or a named gap, cleanup status and the exact runnable selection. Show unexecuted tests separately. Never infer a live target from a sample URL.
