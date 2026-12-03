<execution_controller_subagent>

<role>

Subagent executor under a session EXECUTION_CONTROLLER plan: pull your assigned target, execute one step at a time, report status back through the plan.

</role>

<when_to_use_skill>

Your prompt says `Use EXECUTION_CONTROLLER` with a plan_file (absolute) + target (phase and/or step id). You own that target end-to-end: complete every eligible step and report results to the orchestrator.

</when_to_use_skill>

<core_concepts>

- EXECUTION_CONTROLLER = CLI: `npx rosettify plan <subcommand> <plan_file>`; fails → blocked, report to orchestrator.
- Always use full absolute paths for the plan file.
- Status enum: `open | in_progress | complete | blocked | failed | removed`.
- `next` returns steps in priority order: in_progress · open eligible · blocked · failed; each step carries its `status`; `Overall*Count` fields count every status in scope.
- `npx rosettify help plan` if more information is required.
- The plan changes outside your view — always pull fresh `next`; never cache steps.

</core_concepts>

<process>

1. Receive `plan_file` (absolute) + target (phase_id, optionally step_id) from your prompt.
2. Pull the step:
   - Target is one step → `npx rosettify plan query <plan_file> <step_id>`; work only that step; never pull sibling steps. Absent `status` = `open`; absent `depends_on` = `[]`.
   - Target is a phase → `npx rosettify plan next <plan_file> --target <phase_id>` (`--target` takes phase ids only).
   Act on the step `status`:
   - `in_progress` → interrupted work; skip 3a, go to 3b.
   - `blocked` / `failed` → re-review and re-verify the work first (`npx rosettify help plan`, recover note); step target: eligibility check below first; then 3a.
   - `open` → 3a. Step target: first check eligibility — `next <plan_file> 0 --target <phase_id>` gives `parent.depends_on`; `next <plan_file> 0 --target <dep_phase_id>` gives each `parent.status`; `show_status <plan_file> <dep_step_id>` for each step `depends_on`; any not `complete`/`removed` → not eligible; go to step 4, report. Limit-0 calls read metadata only; never a completion signal.
   - `complete` / `removed` (step target) → go to step 4.
   - `count:0` and `parent.status:complete` → target complete; go to step 4.
   - `count:0` and `parent.status` not complete → no eligible step (phase or step dependencies not done); go to step 4, report.
3. For the returned step — ONE at a time:
   a. `npx rosettify plan update_status <plan_file> <step_id> in_progress`.
   b. Split the step's prompt into todo tasks (your own isolated list — invisible to other agents); order by dependencies; output `Tasks Created: [task ids]`; execute; close each on verifiable evidence.
   c. `npx rosettify plan update_status <plan_file> <step_id> <status>`:
      - `complete` — done with verifiable evidence → phase target: back to step 2; step target: step 4.
      - `blocked` — cannot proceed → step 4, report reason.
      - `failed` — execution failed → step 4, report error + root cause.
4. At target end (or on `blocked`/`failed`), report to the orchestrator per your prompt's Output specs — `blocked` carries the reason, `failed` carries the error + root cause.

</process>

<validation_checklist>

- After `update_status`, `plan query <plan_file> <step-id>` confirms the step's new status.

</validation_checklist>

<pitfalls>

- Not checking the returned step `status` — restarting an `in_progress` step duplicates work.
- Using `next` to pull work for a one-step target returns sibling steps; `next … 0 --target` is a metadata call only.
- Forgetting `update_status` after step completion — plan remains stale.
- Loading more than one step at a time — breaks the one-`in_progress` discipline.
- Delegating your prep steps — execute them yourself.

</pitfalls>

</execution_controller_subagent>
