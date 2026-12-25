---
name: coding-flow
description: "Workflow for all coding: features, fixes, refactors, unit tests, etc.; scales small to large."
tags: ["workflow"]
baseSchema: docs/schemas/workflow.md
---

<coding_flow>

1. MUST USE SKILL `orchestration` first; it sizes the request. Already loaded → size again now, as a `coding-flow` request. `size=SMALL|MEDIUM|LARGE` given by the user wins.
2. SMALL → its `<relay>` is the whole workflow.
3. MEDIUM or LARGE → APPLY SKILL FILE `phases/coding-flow-phases.md`.
4. SMALL, but `orchestration` sends you to `assets/o-general.md` → 3 as well, column SMALL.

</coding_flow>
