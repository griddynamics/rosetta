# Add behavior

Use for a requested change in what a user or caller can do. For a new app, resolve the router's setup choice before writing. Apply [change](../references/change.md) once across the implementation.

- Trace a real input to its visible result. If prior attempts or consumers are unclear, use [discovery](../expertise/eng-discovery.md). For infrastructure use [infrastructure controls](../expertise/eng-infrastructure.md) before planning or editing.
- Identify what should stay unchanged. Offer a short [contract](../references/define.md) if two reasonable interpretations would produce different behavior. For a risky premise, isolate a [prototype](prototype.md).
- Build a thin runnable path. Keep configuration out of code. Exercise defaults, both states of affected flags, error handling and existing callers before widening. Keep mocks and fixture data outside runtime paths. Feed failing examples back into the smallest responsible layer.
- Use [scenario tests](../expertise/eng-scenarios.md) for multi-step or service behavior and [QA](../references/qa.md) for interactions. If a necessary observation is impossible, propose one [harness improvement](../references/harness.md).

Finish with evidence for the agreed outcome, a failure case and neighboring behavior on the final revision. Identify any missing proof.
