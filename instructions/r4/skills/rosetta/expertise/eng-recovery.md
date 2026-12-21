# Recover domain intent

Bound the system, non-goals and governing policies. Locate active triggers, actors, domain models, integrations and ownership before extracting rules. Use [mapping](eng-codemap.md) for unfamiliar structures.

- Ask what a replacement must preserve. A provider displayed as a sign-in choice matters to the user. An interchangeable internal transport may disappear. Multiple implementations can signal a meaningful choice. Keep promised technical constraints and preserve integration contracts separately.
- Convert foreign keys into named relationships. Describe who must be identified without recording tokens or secrets. Reconcile synonyms by checking lifecycles and cardinality before merging terms. A pending order and a completed purchase may have different identities.
- Combine route guards, validators and persistence checks into one rule per operation. Separate preconditions from invariants that must hold after every transition. Include defaults, outputs, failure recovery, time zone and boundary inclusivity.
- Build a small state table for combinations of optional fields. A reminder timestamp with no completion suggests a reminded state. Check whether completion without a reminder is valid. Trace writes, retries, expiry and cancellation before naming transitions.
- Investigate workarounds for the underlying need. Separate dead paths, unexplained exceptions and suspected bugs from intended behavior. Inspect actual registration, tests and available history.

For each proposed rule cite a source symbol and a discriminating case. Validate two separate questions. Does the implementation do this? Does an authorized source say it should? Mark inferred intent pending confirmation. Never promote current bugs, recommendations or absent evidence into approved requirements.
