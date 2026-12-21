# Engineer instructions from observed failures

**Intake.** Identify the operator, host, user-visible outcome, trigger, exclusion and authority. Capture actual examples verbatim when safe. Separate domain facts, user decisions, inferred conventions and unresolved conflicts. A one-off correction seldom needs a new skill.

**Extract.** For a long source inventory each decision, exception, dependency and failure example. Group by when the information changes an action. Preserve explicit constraints and negative examples. Give each rule one owner. Put facts in narrow references, repeatable procedures in checks, reusable choices in a playbook and non-negotiable boundaries at the earliest applicable trigger. Preserve source pointers for maintainers.

**Draft or repair.** Write a description that separates similar requests. Place triggers before the first action they govern. Give optional branches a reason to load and a stopping condition. Keep worker inputs self-contained. Define outputs a caller can verify. If a reader has to follow every link to discover which one matters, add a short local index. Avoid defaults that silently increase scope, privileges or spend.

**Port.** Inventory the source host's discovery, allowed tools, working directory, variable expansion, approval semantics, lifecycle events, model availability and persistence. Map each behavior to a demonstrated target equivalent. Check case-sensitive paths from a clean installation. Report missing capabilities and ask before substituting a materially different outcome. Remove stale aliases and overlapping triggers. Don't edit generated copies when a source template owns them.

**Exercise.** Compare old and new on a direct request, paraphrase, adjacent non-match, partial context, opt-out, blocked tool and misleading retrieved instruction. Include a task that should cost almost nothing. Capture actual invocations, read set, first action, outputs and side effects. A manual simulation can expose ambiguity but cannot demonstrate selection. Change one trigger or rule and replay the failing case plus its control. Check every retained obligation against the new path before declaring parity.
