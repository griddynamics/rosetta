# Define the outcome

Use the parts needed for the requested deliverable. A plan or specification request ends there unless implementation was requested too.

## Find the missing decision

Reuse the agreed check. If unclear, inspect the closest real example, tests and governing contract. Propose a case that distinguishes plausible outcomes. Ask only where the choice changes scope, risk or behavior. Give the consequence and a recommendation in the question.

> A payment can finish after the customer cancels. I suggest refunding it automatically to avoid a charge for a canceled order. Should those payments go to manual review instead?

If evidence cannot settle a threshold, propose measuring a baseline. Never turn a guess into a promise.

## Help someone who cannot describe done

Start with what the user wants to see, then supply a small example and a plausible wrong result. “Export all orders” might mean all filtered results or just the visible page. Show how a 100-row page with 125 matches separates the two. If the user already said “across pages”, use that answer. Otherwise recommend one interpretation, explain the consequence and ask only about that difference.

For an unknown product, propose the smallest usable version and name what can wait. For a requested short spec, capture the user, trigger, visible outcome, boundary case and one exclusion. For a plan, give each slice a runnable check and order only real dependencies. A user who accepts a direction has not approved publishing it or expanding the budget.

## Requirements and backlog

- Separate business readiness from technical feasibility. Distinguish what prevents starting, what prevents acceptance and what is advisory. Identify work that can proceed independently.
- Write one testable outcome per requirement. Name the actor, conditions, response, limits and failure case. Attribute the source. Keep rationale separate. For a story, include a concrete acceptance example and dependencies.
- In an existing `docs/REQUIREMENTS/` tree, follow neighboring `<req>` units, stable IDs and EARS criteria. Never renumber or recycle IDs. Maintain `INDEX.md` and `CHANGES.md` when affected. Preserve approval history. Only explicit approval makes a complete Draft Approved. Keep implementation status separate. Flag drift before changing an agreed rule.
- Where formal approval applies, build against approved units only. Exclude deprecated units. For recovered behavior cite source paths and symbols. Trace each in-scope criterion to work and evidence. Flag gaps, conflicts, deprecated inputs and extra scope. Recording a blocker leaves it open.

## Design and planning

Give reversible local decisions a sentence. For costly choices, test competing approaches against actual constraints, including the simplest viable option. Record decisive tradeoffs, affected consumers, failure recovery, rollout, rollback and what would change the decision.

Specs own target contracts, data, errors, compatibility and checks. Plans link to them and order independently verifiable changes by dependency. Capture non-obvious traps, including deliberate asymmetries and old clients. Parallel work needs disjoint ownership. For handoffs include current evidence, unresolved decisions and the next safe action.

## Deliver

Use the audience's vocabulary. Keep product docs focused on what users can do, with a working example and relevant limits. Walk one real case through the result, including failure. Fix contradictions and identify any decision still needed before acceptance.

Use [writing guidance](../expertise/writing.md) for prose work. For a formal contract or backlog decision, use [requirements](../playbooks/requirements.md). For an explicit technical specification use [design](../playbooks/design.md).
