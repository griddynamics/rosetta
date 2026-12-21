# Define or check behavior

Start with the decision the reader needs. For a rough idea use [one example and a plausible wrong result](../references/define.md). A short story may be enough. Keep questions to differences that change the outcome.

- Walk one actor through success, a boundary and a failure. Compare against source records and the nearest existing rule. Where evidence conflicts, explain the consequence and propose a resolution. Retest the example when the rule changes.
- For sprint readiness or human work breakdown use [backlog](../expertise/product-backlog.md). For a formal set, changes to accepted behavior or delivery from IDs use [requirement contracts](../expertise/product-contracts.md). For Grid Dynamics SpecFlow use [remote handoff](../expertise/product-specflow.md) only on request.
- To recover behavior use [system analysis](../references/understand.md). Could another team reproduce the observed behavior from these rules alone? Preserve awkward edge cases, mark suspected defects and keep inferred intent separate.

Finish with testable scope, exclusions, source, status and any decision still blocking acceptance. A review ends with findings. A draft grants no authority to implement or post it.

For explicitly requested SpecKit interoperability verify memory/constitution.md and specs/ together, read the constitution and locate the matching feature. Let an invoked SpecKit command drive its stages. Reuse its spec, plan, tasks, research and contracts without parallel copies. Honor local safety rules, synchronize relevant context and implementation records within scope, and flag conflicts before continuing.
