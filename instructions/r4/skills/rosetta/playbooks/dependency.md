# Onboard a dependency

Use [migration](../references/migration.md) for external libraries. Keep private sources local. Separate learning how to use a package from installing or upgrading it.

- Confirm package identity, locked version, actual runtime and direct or transitive consumers. Reconcile aliases, overrides and multiple resolved versions. For conflicting documentation use [source evaluation](../expertise/eng-research.md).
- For reusable guidance or limited source access use [library indexing](../expertise/eng-library.md). Test symbol lookup against a real call site. Compare documented signatures with the installed interface.
- For requested integration apply [change](../references/change.md). Compile the smallest representative consumer. Check one success and one failure or incompatibility. If they disagree with documentation, revisit version resolution and enabled features before changing client code.

Finish with a version-specific usage example, search path, compatibility limits and evidence. Label unexecuted examples. An onboarding guide alone authorizes no dependency change.
