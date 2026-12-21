# Prove stateful behavior

Design around an observable transition. State the initial data, action, expected result and forbidden effects. In a complex test give a brief scenario comment or sequence diagram linking actors and expected order. Example for retries:

    client → service → ledger commits → reply lost
    client retries same ID → service returns original result
    assert one ledger change and one notification intent
    repeat with another ID → expect a second change

Use real internal collaborators. Substitute external HTTP, database and queue boundaries in unit tests. Deny network access explicitly. A timeout alone cannot prevent an external call. Control time, seeds and mutable state. Default to a one-second unit timeout where supported. Separate integration and end-to-end runs.

Follow the affected chain from storage through API to actual UI. Confirm the working directory and local target. Start only needed test services with bounded readiness probes, unique ports and tracked process IDs. Inspect safe local logs. Never terminate unrelated listeners. Clean up owned resources even on failure. Rerun from clean state and check independence from run order.

Measure meaningful branches, including empty input, denied writes, rollback, duplicate delivery and partial failure. Follow project thresholds, otherwise aim for at least 80% of affected functionality. Name the denominator and gaps. High line coverage cannot demonstrate an assertion was effective. Where feasible prove sensitivity using a known bad fixture.
