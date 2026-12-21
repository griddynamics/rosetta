# From a visible interaction to a reliable test

Trace the nearest journey's runner, fixture lifecycle, page objects, shared widgets, navigation helpers and assertions. Reuse an existing mapped method and its name. For new UI work keep locator details in the project's page or component abstraction.

For each target record the action, page state, user role, frame and component boundary, verified locator, expected cardinality and owning method. Distinguish a visible label, a control value, checked state, enabled state, count and a navigation effect. Assert the property that answers the requirement.

- Inspect a real rendered state in an authorized isolated run. If unavailable, request only the missing sanitized capture. A static fragment alone cannot establish live visibility, accessibility name, enabled state or event behavior.
- Scope first to the active dialog, row or widget. Prefer stable roles and accessible names or existing test IDs. Verify uniqueness in the right frame or shadow root, including repeated rows and hidden copies. Reacquire elements after rerenders.
- A generated class, positional path or localized string can drift. Explain the risk and get approval before relying on fragile alternatives. Report unavailable targets and propose a separate instrumentation change when useful. Never modify production UI to force a pass.
- Wait for a meaningful transition. For example, after a save, check the selected row after reopening it. A toast alone may outlive a failed write. Avoid sleeps and retries that hide races.

If the core journey is absent, report the exact missing state and stop that branch. Keep remaining independent coverage and mark skipped assertions explicitly.
