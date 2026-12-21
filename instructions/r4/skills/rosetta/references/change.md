# Change code

Trace the requested behavior from an entry point to its effects. Check callers, active configuration, contracts, relevant tests and local conventions. Capture the baseline for any failure or performance claim.

## Choose the work that fits

- **Feature.** Reuse an existing path. Connect the smallest complete change through the real entry point. Check defaults, both states of affected flags, error handling and compatibility. Keep mocks and fixture data out of runtime paths.
- **Bug.** Reproduce the symptom. Compare a working case, recent diffs and configuration. Follow the bad value upstream through component boundaries. Trace event order for races. Use temporary, sanitized diagnostics if necessary. Test one cause at a time. Discard disproved edits. After two failed fixes, revisit assumptions and [budget](budget.md). If reproduction fails, report what would distinguish the remaining causes.
- **Refactor.** Capture behavior first. Preserve public interfaces, side effects and failure semantics. Separate intentional behavior changes. For cross-project moves see [migration](migration.md).
- **Infrastructure.** Check actual resources, region, exposure, names and network conflicts. Prefer approved modules, then templates. Use read-only inspection, validation, policy checks and a safe preview. Identify replacements and deletions even in development. Hold affected work if inventory is unavailable. Never apply a plan as a test.

## Prove the result

For a fix, show a failing regression check before the edit and the same check passing afterward where feasible. For performance, compare like workloads. Include meaningful edge and failure paths.

Use the project harness. Keep unit tests fast, isolated and repeatable. Instantiate real internal collaborators. Mock external boundaries and block live network calls. Honor project thresholds. Otherwise target one second per unit test and at least 80% coverage of affected functionality where measurable. Check critical branches separately.

Inspect the final diff. Build and run relevant checks, widening with impact. Exercise the actual affected surface. Remove temporary diagnostics and clean up only your own resources. Keep affected contracts, docs and requirement links current.

Fix regressions in scope. Only call a failure pre-existing with baseline evidence. Report remaining failures and untested behavior explicitly.
