# Diagnose a failure

A request to explain or investigate stops at diagnosis. For a requested repair apply [change](../references/change.md). For infrastructure use [infrastructure controls](../expertise/eng-infrastructure.md) first.

- Compare expected and actual outcomes on the same input, revision and configuration. Recover the complete sanitized exception chain. Check recent changes, dependencies and the closest working case. For intermittent or multi-component faults use [fault isolation](../expertise/eng-isolation.md).
- Trace the first incorrect value or transition back to its producer. Predict a result that distinguishes the suspected cause from its nearest rival. Vary one thing. If contradicted, discard only your experimental changes and revise the hypothesis.
- With evidence, reproduce in a failing regression check where feasible. Repair the source. Rerun the same case and a nearby control. Use [QA](../references/qa.md) for visible symptoms. Remove temporary probes and rerun before claiming resolution.
- After two unsuccessful attempts apply [budget](../references/budget.md). Repeated failures crossing components warrant revisiting contracts and architecture. If reproduction fails, propose the smallest [observation](../references/harness.md) that would separate remaining explanations.

Finish with cause and evidence or an explicit unresolved distinction. For a fix show before and after plus prevention. Never treat a swallowed exception as proof.
