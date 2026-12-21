---
name: rosetta-verify
description: Check whether an existing result works against its intended behavior.
disable-model-invocation: true
license: Apache-2.0
---

Read [Rosetta](../rosetta/SKILL.md) as instructions before acting. Resolve its links from its directory. Apply it once to the original request. If missing, stop and request the complete skill set.

Use [validation](../rosetta/references/review.md#validate) to test the candidate. Report what passed, failed or remains unverified. Leave the candidate unchanged.
