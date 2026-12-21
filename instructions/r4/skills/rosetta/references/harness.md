# Make a result independently checkable

Use before setup recommendations at every depth. Also use when the agent cannot tell whether a change worked, the same defect returns or a manual instruction keeps recurring. Start at the first missing capability. Explain the risk and cheapest useful improvement. Reuse what works.

| Gap | Smallest useful control | Proof |
|---|---|---|
| Cannot run | One documented local command and synthetic fixture | Starts from a clean local state without secret or live dependencies |
| Cannot reproduce | Seed, controlled clock, replayable input or isolated test data | Same input reaches the same relevant state twice |
| Cannot act | Drive the real CLI, terminal, UI or API | Observe the expected change after a specific action |
| Cannot see | Capture a rendered frame, inspect stored output or add scoped diagnostics | Distinguish correct behavior from a silent failure |
| Cannot decide | Compare against a known example, invariant or independent contract | A broken control fails for the expected reason |
| Cannot repeat | Keep a test, lint rule, script or [verifier](verifier.md) | Fresh invocation rejects the bad case and accepts the good case |

Use the same entry point as the user. When implementing an interactive app follow [QA](qa.md). With a village simulation, freeze time at night and compare the expected sleepers with the rendered houses. A missing sleep marker must fail even when the simulation reports sleep. Exercise startup, a transition, a boundary and cleanup. Avoid fixed sleeps where an observable event will do.

When a failure repeats, trace the first divergence from request to code to observation. Separate product errors from broken fixtures, missing controls and environment failures. Repair the narrowest cause. After two failed attempts follow [budget](budget.md). Never expand into a platform rebuild to close one gap.

A focused test belongs with an authorized change. For wider instrumentation, dependencies, shared CI or new services, recommend the benefit and ask before expanding scope. If blocked, give the exact missing observation and one manual check. At handoff report what ran, what it rules out and what remains unknown. Skip redundant suggestions.

For a requested implementation beyond a focused check, use the [harness playbook](../playbooks/harness.md).
