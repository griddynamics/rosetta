---
name: coding-flow
description: "Workflow for all coding: features, fixes, refactors, unit tests, etc.; scales small to large."
tags: ["workflow"]
baseSchema: docs/schemas/workflow.md
---

<coding_flow>

1. MUST USE SKILL `orchestration` first; it sizes the request. Already loaded → size again now, as a `coding-flow` request. `size=SMALL|MEDIUM|LARGE` given by the user wins.
2. SMALL or MEDIUM → its `<relay>` is the whole workflow, except in 4.
3. LARGE → APPLY SKILL FILE `phases/coding-flow-phases.md`.
4. SMALL or MEDIUM, but `orchestration` sends you to `assets/o-general.md` → 3 as well, with the column of its size.
5. In the phases, a plan or tech spec that the user approved already IS the result of phases 2 to 6, as far as it goes: NEVER write it again or ask for its approval again.

</coding_flow>
