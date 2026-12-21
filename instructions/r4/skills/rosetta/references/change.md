# Change code

## Shared implementation checks

Finish when the requested behavior works through its real entry point, relevant regressions are covered and remaining limits are explicit. Use a short working list of outcomes. Reorder, combine or skip optional work as evidence warrants. Keep it in the session unless a handoff needs a record.

Start after the [new project decision](workspace.md) is resolved or skipped. Before building a control the project lacks, check [harness](harness.md). Prefer one action that disproves a likely mistake over a long run that merely exercises code.

- **Define ↔ design.** Turn the goal into an observable example and a failure case. Check existing interfaces and reusable paths. If a choice changes the outcome, use [define](define.md). Offer a short spec for disputed behavior.
- **Design ↔ plan.** Test the uncertain assumption cheaply. Plan slices when dependencies warrant it. A new app needs a runnable first slice before embellishment. For a single local change a sentence can be enough.
- **Build ↔ test.** Exercise each slice. Keep a deterministic regression check or an executable self-test with assertions for new behavior. A script that prints plausible output needs an actual comparison. Reuse project checks where possible.
- **Verify ↔ repair.** Use the actual entry point and the original example. For interaction use [QA](qa.md). When a check fails, isolate the first divergence, fix it and rerun that check and affected neighbors. After two failed attempts follow [budget](budget.md).
- **Verify ↔ goal.** Compare against what the user asked to see or do. If tests pass while behavior fails, improve the check. If the goal changed, confirm the new scope. Preserve the prior failing case.

## Inspect the target

Trace the requested behavior from an entry point to its effects. Check callers, active configuration, contracts, relevant tests and local conventions. Capture the baseline for any failure or performance claim.

## Prove the result

For a fix, show a failing regression check before the edit and the same check passing afterward where feasible. For performance, compare like workloads. Include meaningful edge and failure paths.

Use the project harness. Keep unit tests fast, isolated and repeatable. Instantiate real internal collaborators. Mock external boundaries and block live network calls. Honor project thresholds. Otherwise target one second per unit test and at least 80% coverage of affected functionality where measurable. Check critical branches separately.

Inspect the final diff, including new files. Build and run relevant checks, widening with impact. Exercise the actual affected surface. Re-run any diagnostic you claim to have cleared after the last relevant edit. If the original checker is unavailable, mark the finding unverified. Remove temporary diagnostics and clean up only your own resources. Keep affected contracts, docs and requirement links current.

Fix regressions in scope. Only call a failure pre-existing with baseline evidence. Report remaining failures and untested behavior explicitly.

If a manual rule keeps recurring, propose one concrete check and explain the future mistake it would catch. If the check already exists, show how to run it. Respect declined suggestions. Never make the user choose the next feature just to close this one.

When a failure resists a local check, borrow [debug](../playbooks/debug.md) for that failure. For a consequential design risk use only the relevant [domain checks](../expertise/product-domains.md).
