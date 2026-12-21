# Challenge a candidate

Apply [review](../references/review.md). For a security review apply [security preflight](../references/security.md) before reading the target.

Start from the user-visible promise and exact comparison base. Look for an omitted consumer, a change in defaults or a failure path the new test cannot detect. Trace a realistic counterexample. Check whether existing validation or unreachable state defeats it. Downgrade unsupported claims to open questions.

For broad reviews split by risk and revisit the joins. Use [decision analysis](../expertise/reasoning.md) for contested tradeoffs. If proof needs execution, use [verify](verify.md) within authority. Findings alone authorize no fixes.

Finish with actionable findings ordered by impact, affected revision, coverage and unresolved risk. Keep a clean review distinct from release approval.
