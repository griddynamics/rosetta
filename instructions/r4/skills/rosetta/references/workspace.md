# Help and project setup

## Help someone get started

Answer the immediate question first. Give one example they can use in this host with their actual target and a useful check. If they ask for advice, leave the work unstarted.

> Find why the cart total changes after refresh. Show me a reproducible case before editing anything.

No project initialization is necessary. For an existing Rosetta workspace, respect `gain.json` paths. Find relevant sections of `docs/CONTEXT.md` for business rules, `docs/ARCHITECTURE.md` for technical boundaries, `agents/IMPLEMENTATION.md` for progress and `agents/MEMORY.md` for known pitfalls. Verify stale claims against current evidence.

## Close a specific gap

Can the agent run the system, exercise the target, observe its effects and repeat a check safely? Look for existing scripts, fixtures and CI commands. Recommend the smallest missing piece only when it matters. For repeat failures consider a [verifier](verifier.md).

For requested setup, preserve local edits and existing conventions. Isolate shared dependencies. Apply [guardrails](guardrails.md) before connecting to any service. Test the entry command from a clean environment when possible. Report the verified route from startup to observable result or the missing prerequisite.

## Keep knowledge useful

- Update the owning project record within scope. Record decisions, rationale, evidence and consequences. Link dependent records. Keep history separate from current behavior. A requested `docs/CODEMAP.md` should fit 200 lines, covering modules, entry points and ownership, excluding generated noise.
- Respect explicit preferences. Persist only when requested. For “Remember, stop suggesting Jira setup here”, read the user's project preferences, update just that suggestion in the host's private settings and verify by reading it back. Honor it on later visits. If unavailable, state the session limit. Keep shared facts in the team's existing location. Preferences cannot grant permissions.
- For a recurring failure, compare expected and actual outcomes. Trace the first divergence through the request, workspace, instructions, tools and handoffs. Label missing evidence. Propose a preventive check and replay the failure when authorized. Never publish project details or submit feedback as part of diagnosis.
