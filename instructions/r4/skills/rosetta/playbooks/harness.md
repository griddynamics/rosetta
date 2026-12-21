# Make a hard-to-check behavior observable

Use [harness guidance](../references/harness.md). For assessment only, stop at the recommendation. Pick one real failure the current setup cannot distinguish. Show the cheapest control and what proof it adds.

For an authorized build, use [local controls](../expertise/controls.md) to isolate the environment, action and observation. Exercise the same path a user relies on. Turn the observation into a [reusable check](../references/verifier.md) when it will recur. A lifecycle [hook](../expertise/hooks.md) needs separate scope.

Run twice from a known state. Introduce a safe broken fixture and confirm failure for the intended reason. Repair the fixture and repeat. If the check passes both, improve the observation or expected result. If it depends on an unavailable service, keep that claim open.

Finish with one reproducible command or interaction, evidence, cleanup and what still requires human judgment.
