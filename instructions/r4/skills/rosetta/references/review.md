# Review or validate

Honor the requested mode. Review inspects. Validation runs checks. Do both when requested. Leave the candidate untouched unless fixes were requested. Never publish findings on someone else's behalf without authorization.

## Review

Identify the exact candidate, comparison base and intended behavior. Include relevant staged, unstaged and new files for a working-tree review. Resolve ambiguous targets before attributing changes.

Trace the diff through callers and consumers. Compare affected contracts, defaults, permissions, data integrity, side effects and failure paths. Inspect the tests too. Would a broken implementation still pass? Check integrations, generated outputs and upgrade paths when affected. Distinguish an introduced regression from a surrounding issue.

Challenge each concern against reachable inputs and counterevidence. Drop style preferences and speculative breakage. Lead with actionable findings by consequence. For each, cite the file and line, triggering condition, observed or expected failure, affected user or system and minimal remedy. Separate open questions. If clear, say what was covered and where risk remains.

## Validate

Map each acceptance criterion to an observable result. Verify the running target uses this candidate. Prefer a local, isolated environment with synthetic data. Follow the affected path from dependencies outward, such as a stored value through an API to a rendered screen. Try a negative case. Inspect relevant logs and side effects. Keep captured evidence sanitized.

Record the command or interaction, expected and actual result, and pass, fail or blocked for each check. A build proves compilation. An isolated test cannot prove a deployed integration. If blocked, identify the missing access, fixture or observation. Clean up only resources created for this run.

Recheck affected evidence after fixes. If independent verification was required, identify who checked which revision. A self-check must stay labeled as such.
