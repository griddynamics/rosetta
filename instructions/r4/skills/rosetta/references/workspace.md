# Help and project setup

## Help someone get started

Answer the immediate question first. Give one example they can use in this host with their actual target and a useful check. If they ask for advice, leave the work unstarted.

> Find why the cart total changes after refresh. Show me a reproducible case before editing anything.

No project initialization is necessary. For an existing Rosetta workspace, respect `gain.json` paths. Find relevant sections of `docs/CONTEXT.md` for business rules, `docs/ARCHITECTURE.md` for technical boundaries, `agents/IMPLEMENTATION.md` for progress and `agents/MEMORY.md` for known pitfalls. Verify stale claims against current evidence.

## New project or readiness check

Use one local inspection. Reuse [preferences](preferences.md) and existing project conventions. Determine what is present, missing or unknown. A hidden file or inaccessible integration proves nothing.

- **Git and tracking.** Check the worktree and local evidence of an issue tracker (project docs, ticket links, templates or saved team choice). A Git remote alone proves no tracker. If missing, offer Git and a tracker option once. For a toy project, recommend deferring the tracker or using a local list. Never initialize, connect, create issues or send notifications from this check.
- **Harness.** Find how to start, drive, observe, assert and reset the real application. Check for an existing project verifier and its prerequisites. Use it when applicable. Recommend the smallest missing control, such as a fixed clock, sample data, captured frame or safe replay command. For repeatable rules prefer executable tests, lint or a [verifier](verifier.md).
- **Scope.** Recommend a short spec if behavior is disputed or shared. Suggest a plan for dependencies or handoffs. An inline example and two steps usually suffice for a prototype. Create separate documents only when needed or requested.

Bundle useful offers into one update. Avoid menus and repeated reminders. Keep coding unless a material decision blocks it. A small regression test belongs with the change. Installing tools or adopting a tracker is a separate choice.

> Standard, solo. I’ll check that the village shows gathering, a campfire visit and sleep over one day. I’ll add a repeatable day simulation and inspect terminal frames. I found no Git or tracker setup. I suggest Git for rollback and leaving tickets until this grows.

For help alone, report evidence and the next useful improvement. Do not start setup. For an explicit setup request, confirm scope and verify the resulting command works.

## Close a specific gap

Can the agent run the system, exercise the target, observe its effects and repeat a check safely? Look for existing scripts, fixtures and CI commands. Recommend the smallest missing piece only when it matters. For repeat failures consider a [verifier](verifier.md).

For requested setup, preserve local edits and existing conventions. Isolate shared dependencies. Apply [guardrails](guardrails.md) before connecting to any service. Test the entry command from a clean environment when possible. Report the verified route from startup to observable result or the missing prerequisite.

## Keep knowledge useful

- Update the owning project record within scope. Record decisions, rationale, evidence and consequences. Link dependent records. Keep history separate from current behavior. A requested `docs/CODEMAP.md` should fit 200 lines, covering modules, entry points and ownership, excluding generated noise.
- Respect [personal preferences and team facts](preferences.md). A saved preference cannot grant permissions.
- For a recurring failure, compare expected and actual outcomes. Trace the first divergence through the request, workspace, instructions, tools and handoffs. Label missing evidence. Propose a preventive check and replay the failure when authorized. Never publish project details or submit feedback as part of diagnosis.
