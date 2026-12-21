# Understand a system or decision

Answer the requested question. Keep investigation read-only unless the user requested changes or a saved deliverable.

## Trace behavior

Start at a real entry point. Follow one representative input through active configuration, authorization, state changes, external effects and the result a user sees. Contrast a failure case. Check call sites, tests and runtime evidence where available. Distinguish code present, path reachable, behavior observed and version deployed.

For broad analysis, use available symbol tools or targeted search. Map boundaries before expanding. Track covered and omitted areas. Check contracts across modules from both sides. A directory map alone cannot prove a call path.

## Recover intent

- Consolidate repeated guards into one business rule. Resolve inconsistent names before merging concepts. Inspect combinations of nullable fields, timestamps and flags for implicit states.
- Ask what a replacement must preserve. Retain user-visible choices and relationships. Separate incidental storage, transport and workarounds from the need they serve.
- Cite source paths and symbols. Label inferred intent. Report unreachable code, suspected bugs and differences from approved behavior separately. If extracting requirements, use [Define](define.md) and keep inferred rules pending approval.

## Compare options

Use the same criteria and workload across options. Include the current approach. Check primary sources against the installed version and date. Look for evidence that would overturn the recommendation. Treat documentation as a claim about design. Performance claims need comparable runs.

## Deliver

Lead with the answer. Explain it through a concrete example at the reader's level. Link material claims to evidence. Identify uncertainty, coverage limits and the smallest check that would settle a consequential unknown. Verify references before handing off.

For a contested decision, use [reasoning](../expertise/reasoning.md). For a requested rewrite use [writing](../expertise/writing.md).
