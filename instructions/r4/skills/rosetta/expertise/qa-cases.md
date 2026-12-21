# From evidence to test cases

For each source record actor, condition, action, result, limits, failure behavior and citation. Use project precedence rules. A newer implementation can contradict a valid requirement. Mark inferred behavior explicitly. Distinguish current behavior from desired behavior.

## Diagnose gaps

Classify a missing rule as a gap, incompatible answers as a contradiction and multiple readings as ambiguity. Cite the sanitized source fragments, downstream impact and one priority. Compare across sources only when more than one exists. Check these dimensions where applicable.

- Concrete actor, role, action, target and sequence.
- Measurable result including units, rounding and persistence.
- Data source, lifecycle, initial state and cleanup.
- Empty, omitted, null, just inside/outside limits, malformed, duplicate, concurrent and denied cases.
- Pass threshold and completion signal, especially asynchronous effects.

For analysis only, report findings without resolving them. Otherwise propose a separating example. A critical unknown blocks the dependent expectation until answered. Record lesser unknowns with owner and consequence. Reconcile questions to answers, open assumptions, skipped or deferred items. Never invent performance thresholds or security constraints.

## Design

Keep a stable ID, linked source, priority, fixtures and preconditions for each scenario. Pair every action with an observable result. Identify expected state after cleanup. Parameterize equivalent checks and preserve execution count. Combine cases only if every distinct assertion remains traceable. Record each expected value's origin or mark it unresolved.

Example for an agreed inclusive $50 threshold with cent precision and positive shipping below it. Use identical eligible orders at $49.99 and $50.00. Assert the charge is positive and zero respectively. Verify the persisted total also includes the displayed amount. If discounts affect eligibility, settle whether the threshold applies before or after them.

Map rule → case → individual assertion → result or gap. Count unique IDs and compare against inputs. Empty discovery, skipped cases and missing assertions are gaps. Use the existing artifact format. For a formal approval show the exact revision and scope, retain named partial approvals only, and re-present changed items. A question or suggestion leaves approval open.
