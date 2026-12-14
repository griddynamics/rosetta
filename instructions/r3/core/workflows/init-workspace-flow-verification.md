---
name: init-workspace-flow-verification
description: "Phase 7 Verification of init-workspace-flow"
tags: ["init", "workspace", "verification", "phase"]
disable-model-invocation: true
user-invocable: false
baseSchema: docs/schemas/phase.md
---

<init_workspace_flow_verification>

<description_and_purpose>
Without a final verification pass, incomplete or inconsistent documentation ships silently. Phase 7 runs a centralized checklist, ensures nothing was missed, and enforces new-chat requirement.
</description_and_purpose>

<workflow_context>
- Phase 7 of 7 in init-workspace-flow (final phase)
- Prerequisite: Phases 1-6 complete
- Output: verification report, next steps, new-chat enforcement
</workflow_context>

<phase_steps>
1. Read state file and confirm prerequisites
2. Execute verification checklist
3. Suggest next steps
4. Enforce new chat and mark COMPLETE
</phase_steps>

<read_state step="7.1">
1. Read `agents/init-workspace-flow-state.md`
2. Confirm Phases 1-6 each completed or skipped
3. Collect unresolved gaps from Phase 6
</read_state>

<execute_verification step="7.2" subagent="reviewer" role="Workspace initialization auditor" subagent_recommended_model="claude-sonnet-5-5,gpt-6.1-terra,gpt-6-luna-high">

Act as a senior workspace initialization auditor. This is the final phase of workspace initialization. Consolidates all init-phase outputs into a single completeness audit, runs catch-up for gaps, and revalidates assumptions.

<core_concepts>

- All Rosetta prep steps MUST be FULLY completed, load-project-context skill loaded and fully executed

</core_concepts>

<verification_process>

Run every checkpoint. Each must pass or have documented justification. MUST report every checkpoint 1-23 by number as pass, fail, or N/A, no other status; checks the orchestrator adds are extra, never a replacement.
Checkpoints 16-18 apply only if shells phase 2 ran, checkpoint 23 only if questions phase 6 ran; else mark N/A.
Run independent checks together (one script or parallel tool calls per group of checkpoints), not one check per call.
Include new untracked files (`git diff --check` skips them). Report separately: link checks · sampled fact checks · runtime validation.

FILE EXISTENCE (non-empty, correct scope):

1. TECHSTACK.md — detected technologies, frameworks, build tools
2. CODEMAP.md — markdown headers, 3-4 levels, recursive children counts, ≤200 lines
3. DEPENDENCIES.md — direct dependencies only (project, package, version); sampled versions match manifests
4. CONTEXT.md — business context only, no technical details
5. ARCHITECTURE.md — technical architecture, references CODEMAP.md, no business context
6. IMPLEMENTATION.md — Baseline (current state), DRY references
7. ASSUMPTIONS.md — unknowns with forward references
8. AGENT MEMORY.md — self-defined purpose and initial entries
9. TODO.md — entries with "priority when what where" headers, or template
10. README.md — in workspace and each repository root; README that `git status` shows deleted stays deleted
11. gain.json — in each repository root; no placeholder or guess where sources or docs hold the value
12. Each document includes self-definition (purpose, content type, style)

INIT INTEGRITY:

13. Init mode: exactly one of install, upgrade, plugin
14. Composite workspace: each top-level doc links every sub-repo's matching doc (markdown link, not a plain path); top-level TECHSTACK and DEPENDENCIES link and summarise the sub-repo docs instead of copying every version row
15. File inventory built before creation/update decisions
16. Shell files: frontmatter + single ACQUIRE, zero inline logic
17. load-project-context shell and bootstrap rule installed
18. Shells match schema — no structural deviations, no absolute paths

CROSS-FILE CONSISTENCY:

19. TECHSTACK frameworks appear in ARCHITECTURE
20. CONTEXT, ARCHITECTURE, IMPLEMENTATION complement — no duplication
21. skill `coding` loaded and used as file creation reference
22. greppable headers used in all files

QUESTIONS:

23. HIGH priority gaps addressed via targeted questions

---

CATCH-UP: For failed checkpoints — identify owning skill, execute, re-verify.

ASSUMPTIONS REVALIDATION:

- Resolved entries: mark with evidence
- Duplicates: keep most detailed
- Forward references: verify target files exist
- New assumptions: track any discovered during verification

</verification_process>

</execute_verification>

<next_steps step="7.3">
1. If verification found failed checkpoints: list specific remediation actions
2. Suggest next steps based on workspace state:
   - Run coding workflow for first feature
   - Review and customize generated docs
   - Add project-specific patterns
</next_steps>

<enforce_new_chat step="7.4">
1. EMPHASIZE: MUST start a new chat session after init completes
2. Current session context is polluted with init-specific state
3. Mark state as COMPLETE in `agents/init-workspace-flow-state.md`
</enforce_new_chat>

<validation_checklist>
- Verification skill ran and reported pass/fail per checkpoint
- Failed checkpoints have documented remediation
- State file shows COMPLETE status
</validation_checklist>

</init_workspace_flow_verification>
