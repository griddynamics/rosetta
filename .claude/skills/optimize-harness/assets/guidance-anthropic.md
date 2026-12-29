# Guidance: Anthropic models

Entry: **what happens** · Root cause · Works · Does not work · Seen (model and effort, how often, date).

## Key points

- **Skips a step and reports it as done.** Root cause: the step left nothing behind, the same work was asked for twice, and the report offered the answer ("none found"). Works: ask once, for something written that only the work can produce, BEFORE the next step; never offer the answer. It was written then, still with gaps: check it. Seen: Sonnet `low`, step skipped or incomplete in 2 of 2 runs, one false "none found"; asked for in writing, 1 run: done, with gaps and one false line (2026-12).
- **A sentence that is not followed is not saved by a better wording.** Root cause: not found. Works: take it out and get the result another way. Seen: Sonnet `low`, one required test, 3 wordings, 3 runs, never written (2026-12).
- **Leaves out part of a block that it has to copy.** Root cause: "the request with all its limits" makes it judge what a limit is. Works: not known for sure yet. Seen: Sonnet `low`, the task always whole, the working conditions in 1 of 7 runs (2026-12).
- **Works in few, large steps.** Do not bring over what is needed against tiny steps, polls or progress messages. Seen: Sonnet `low`, 23 to 58 calls of about 1,000 to 3,000 output tokens for work that took Terra 93 to 193 (2026-12).
- **Larger contexts multiplies the cost of the token for Haiku 5.** Anthropic 5x cost for contexts larger 100K input tokens, including cached input.
