Placeholder: `evaluators/judge.mjs` overwrites this file with the §6 step 2 first message
(SCORE-DIFFS.md, the run to rate, the baseline DELTA reference, paths, "Already checked"
and "Agent was directed with") for the specific run being judged, right before it starts
this nested Curiocity case. Required by Curiocity's case discovery (docs/architecture.md
section 8) so `curiocity validate`/dry checks can see a complete case even before a real
run has generated the per-run content.
