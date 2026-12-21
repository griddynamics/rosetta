# Build or repair a reusable check

Start with the failure that escaped or the rule that keeps needing explanation. Find the existing project check or skill before creating another. Extend the smallest useful part.

## Make the check meaningful

- Name the invariant, input, independent source of truth and observable failure. Prefer an existing type, lint rule, test or executable assertion for deterministic facts. Reserve judgment for what those checks miss.
- Use an isolated fixture. Demonstrate that a known violation fails **for the intended reason** and a valid control passes. Simulate a missing prerequisite. An empty test selection, skipped check or unavailable environment must never count as a pass.
- Example for a duplicate-charge fix. Replay the same payment event twice in a local fixture. Assert one ledger entry and the original amount. Confirm the check rejects a ledger containing two entries. Use two different event IDs as a control against rejecting every second event.
- For formal verification, state properties, assumptions, bounds and exclusions. Check that the assumptions admit a real case. Preserve counterexamples and report timeouts as unknown.

## Package for reuse

For a requested skill, match the target agent's installed format. In a skill directory use `SKILL.md` with a matching `name` and a `description` that selects the right requests. Give one realistic invocation, inputs, working directory, exact checked commands, expected signals, safe cleanup and limits. Link optional fixtures or instructions by relative path. Keep secrets out of traces.

For other playbooks, define the outcome, local pitfalls, decision criteria, authority limits and finish evidence. Fix the order only where changing it would break correctness.

Connect the verifier to the existing task or test entry point within the requested scope. Name the trigger, exact command, pass signal, failure output and when to rerun after a repair. Keep opt-in CI changes separate. If the check needs interactive control, use [QA](qa.md). Confirm the next agent can find the check from the project's normal instructions.

## Prove and maintain

Exercise the normal case, a near miss that should bypass the skill and an unavailable dependency. Where possible confirm the host actually selected the new file in a fresh context. Separate execution evidence from a manual walkthrough. Report the invocation, results and any untested layer.

On drift, replay old failures and valid controls against the changed contract. Fix stale references and checks. Never relax the expected result merely to turn a failure green.
