# Isolate intermittent and distributed faults

Create a local minimal reproduction with synthetic input. Pin runtime, dependency resolution, seed, clock and resource limits where relevant. Compare a working case with the same environment. Check the full reference pattern, including initialization and cleanup.

For each boundary predict the sent and received shape, state version and ordering. Collect only safe metadata such as synthetic correlation IDs, counts and transition names. Keep probes local, bounded and removable. Compare both ends of a handoff before blaming the consumer. Narrow the first divergence by probing midway through a long chain.

For concurrency sketch lanes per actor and order events by causal relations such as enqueue, dequeue, commit and acknowledgment. Different process clocks can disagree. A late retry after a successful commit can look like duplicate input. Force the suspected interleaving with barriers or a fake clock in a test. Replay both event orders and assert durable state, emitted effects and the response. A longer sleep can mask the race.

For flaky suites compare isolated and reordered runs. Check shared fixtures, caches, ports, random order, time zone and cleanup. Bound repetitions. A passing retry alone says nothing about cause. If the probe changes the failure rate, reduce instrumentation and rerun without it. Preserve an exact safe reproduction and evidence of unresolved alternatives.
