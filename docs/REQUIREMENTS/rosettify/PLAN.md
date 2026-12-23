# FR-PLAN — Plan Command

Requirements for the plan command, reverse-engineered from plan_manager.js, plan_manager.py, plan_manager.test.js, SKILL.md, and pm-schema.md. plan_manager.js is absorbed into rosettify as the plan command module. Python implementation (plan_manager.py) provides additional validations adopted here.

Note: All "Output:" references in this file describe the `result` field contents of the common output envelope (FR-ARCH-0011). Envelope wrapping ({ok, result, error, include_help}) is handled by common functionality (FR-ARCH-0011, FR-ARCH-0012). Run delegates never touch stdin/stdout/stderr (FR-ARCH-0008).

## Data Model

### FR-PLAN-0001 Two-Level Hierarchy

<req id="FR-PLAN-0001" type="FR" level="System">
  <title>Plan data model: phases contain steps</title>
  <statement>A plan SHALL have two levels: a plan contains phases, each phase contains steps. Plan fields: name (string, required, non-empty), description (string, default ""), status (derived), created_at (ISO8601), updated_at (ISO8601), phases (array). Phase fields: id (string, required, unique across entire plan), name (string, required), description (string, default ""), status (derived), depends_on (phase-id array, default []), subagent (string, optional), role (string, optional), model (string, optional), steps (array). Step fields: id (string, required, unique across entire plan), name (string, required), prompt (string, required), status (string, default "open"), depends_on (step-id array, default [], cross-phase allowed), subagent (string, optional), role (string, optional), model (string, optional). If any operation results in duplicate IDs, the operation SHALL be rejected with `duplicate_id`.</statement>
  <rationale>Core data model from pm-schema.md. Duplicate ID validation from plan_manager.py.</rationale>
  <source>Sources</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: a plan created with phases and steps. When: queried. Then: all fields match the schema. IDs are unique across the entire plan. Given: upsert that introduces a duplicate ID. Then: {error: "duplicate_id"}.</criteria>
  </acceptance>
</req>

### FR-PLAN-0002 Status Enum

<req id="FR-PLAN-0002" type="FR" level="System">
  <title>Six-value status enum</title>
  <statement>Valid statuses SHALL be: open, in_progress, complete, blocked, failed, removed. Any other value SHALL be rejected with an invalid_status error. complete and removed are the done statuses: a step with either status needs no further work. removed marks a step dropped from the plan; the step stays in the plan file with all its fields (FR-PLAN-0046).</statement>
  <rationale>From plan_manager.js:cmdUpdateStatus line 158.</rationale>
  <source>Sources</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: an update_status call with status "done". When: executed. Then: returns {error: "invalid_status: done"}. Given: an update_status call setting an open step to "removed". When: executed. Then: accepted; the step is stored with status removed and keeps its id, name, prompt, and depends_on.</criteria>
  </acceptance>
</req>

### FR-PLAN-0003 Bottom-Up Status Propagation

<req id="FR-PLAN-0003" type="FR" level="System">
  <title>Status propagates bottom-up: steps to phases to plan</title>
  <statement>Phase status SHALL be derived from its steps. Plan status SHALL be derived from its phases. In derivation a removed child SHALL count as complete. Derivation rules: all complete = complete; any failed = failed; any blocked = blocked; any in_progress or complete (mixed) = in_progress; otherwise = open. A derived status is therefore never removed. A phase with no steps (steps [] or absent) SHALL derive complete. A plan with no phases (phases [] or absent) SHALL derive open. Phase and plan statuses SHALL be derived again on every write, including when a phase has no steps or the plan has no phases, so no stored phase or plan status outlives the children it was derived from. Read subcommands (next, show_status, query) SHALL report and act on phase and plan statuses derived from the stored steps at read time, so a plan file whose stored phase or plan status disagrees with its steps is read as if derived; a read does not write the file. Plan root status SHALL never be set directly.</statement>
  <rationale>From computeStatus and propagateStatuses in both JS and Python implementations.</rationale>
  <source>Sources</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: a phase with steps [complete, complete]. When: status propagates. Then: phase=complete. Given: steps [complete, failed]. Then: phase=failed. Given: steps [open, blocked]. Then: phase=blocked. Given: steps [complete, open]. Then: phase=in_progress. Given: steps [open, open]. Then: phase=open. Given: steps [complete, removed]. Then: phase=complete. Given: steps [removed, removed]. Then: phase=complete. Given: steps [removed, open]. Then: phase=in_progress. Given: steps [removed, failed]. Then: phase=failed. Given: empty steps []. Then: phase=complete. Given: a phase stored as in_progress whose steps are then emptied by a write. When: the write completes. Then: phase=complete. Given: phase p1 with steps [complete] and phase p2 with steps [removed]. Then: p2=complete and plan=complete. Given: a plan with no phases. Then: plan=open. Given: a plan file holding a phase with steps [] stored as open. When: next, show_status, or query reads it. Then: that phase is reported as complete and the file is not written.</criteria>
  </acceptance>
</req>

### FR-PLAN-0004 Dependency Resolution

<req id="FR-PLAN-0004" type="FR" level="System">
  <title>Dependency-based eligibility with validation</title>
  <statement>Phases SHALL depend on other phases (depends_on: phase-id[]). Steps SHALL depend on other steps (depends_on: step-id[], cross-phase allowed). A step/phase is eligible for execution only when every item in its depends_on has a done status (complete or removed, FR-PLAN-0002). A depends_on entry referencing a non-existent ID SHALL be rejected with `unknown_dependency`. A dependency graph containing a cycle SHALL be rejected with `dependency_cycle`.</statement>
  <rationale>Eligibility logic from JS. Validation from plan_manager.py (_validate_dependencies, _detect_cycle).</rationale>
  <source>Sources</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: step-1b depends_on [step-1a], step-1a status=open. When: next is called. Then: step-1b is not in ready list. When: step-1a status=complete. Then: step-1b appears in ready list. When: step-1a status=removed. Then: step-1b appears in ready list. Given: phase-2 depends_on [phase-1], phase-1 not complete. Then: no steps from phase-2 appear in next. Given: depends_on referencing non-existent ID. Then: {error: "unknown_dependency"}. Given: A depends_on B, B depends_on A. Then: {error: "dependency_cycle"}.</criteria>
  </acceptance>
</req>

### FR-PLAN-0005 Constants

<req id="FR-PLAN-0005" type="FR" level="System">
  <title>Plan size constants with runtime enforcement</title>
  <statement>The system SHALL enforce: max 100 phases per plan, max 100 steps per phase, max 50 dependencies per item, max 20000 characters per string field, max 256 characters per name field. Violations SHALL be rejected with `size_limit_exceeded`.</statement>
  <rationale>From pm-schema.md Constants table. Runtime enforcement from plan_manager.py (_validate_size_limits).</rationale>
  <source>Documentation</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: a plan with 101 phases. When: created. Then: {error: "size_limit_exceeded"}. Given: a step name of 257 characters. Then: {error: "size_limit_exceeded"}.</criteria>
  </acceptance>
</req>

## Subcommands

### FR-PLAN-0010 create

<req id="FR-PLAN-0010" type="FR" level="System">
  <title>plan create subcommand</title>
  <statement>plan create SHALL accept a plan JSON object and a file path. It SHALL create the plan file with: status defaults (open for all steps; phase and plan statuses derived per FR-PLAN-0003), depends_on defaults ([]), timestamps (created_at, updated_at set to current ISO8601), default name "Unnamed Plan" when not provided, and previous_version set to null. It SHALL NOT replace an existing file: when a file already exists at the path, valid or not, it SHALL fail with `plan_already_exists`, write nothing, and make no backup; there is no overwrite option. The existence check and the write SHALL run under the FR-PLAN-0024 mutex, so concurrent creates cannot both succeed. It SHALL create parent directories if they don't exist. An absent or null `phases`, or a phase's absent or null `steps`, SHALL be treated as []; any other non-array value SHALL be rejected with `invalid_data` and no file is written. Every element of `phases` and of each `steps` SHALL be an object (not null, not an array); any other element SHALL be rejected with `invalid_data: phases[<i>] must be an object` or `invalid_data: steps[<i>] of <phase-id> must be an object` and no file is written. All validations (unique IDs, dependencies, size limits, cycles) SHALL run before writing. The result SHALL conform to the PlanWriteResult shape defined in FR-PLAN-0040.</statement>
  <rationale>PlanWriteResult output gives AI agents an immediate post-write snapshot without a follow-up query.</rationale>
  <source>Sources</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: no file exists at the path and create with {name: "My Plan", phases: []}. When: executed. Then: file exists with status=open, created_at and updated_at set, and the plan document's previous_version=null; the result matches the PlanWriteResult shape from FR-PLAN-0040 with result.plan.previous_version=null. Given: no name provided. Then: name="Unnamed Plan". Given: create with one phase that has steps and one phase with no steps. Then: the steps are open, the phase with steps is open, and the phase with no steps is complete. Given: an existing plan file, valid or corrupted. When: create is executed. Then: {error: "plan_already_exists"}, the file is byte-identical, and no backup is created. Given: N concurrent creates (N ≥ 10) on a path with no file. When: all complete. Then: exactly one succeeds and the rest return {error: "plan_already_exists"}; the file holds the plan of the one that succeeded. Given: nested path that doesn't exist. Then: parent dirs are created. Given: create with phases an object, or a phase whose steps is a string. Then: {error: "invalid_data: ..."} and no file is created. Given: create with phases [null] or [5], or a phase p1 whose steps is [null]. Then: {error: "invalid_data: phases[0] must be an object"} or {error: "invalid_data: steps[0] of p1 must be an object"} and no file is created.</criteria>
  </acceptance>
</req>

### FR-PLAN-0011 next

<req id="FR-PLAN-0011" type="FR" level="System">
  <title>plan next subcommand</title>
  <statement>plan next SHALL return the steps that are actionable now plus scope-wide status counts, respecting sequential phase ordering. Phases are sequential: steps from a later phase SHALL NOT appear in next results until ALL steps in all earlier phases are done (status complete or removed, FR-PLAN-0002), except as stated next for phase dependencies. The active phase is the earliest phase, in phases-array order, whose derived status (FR-PLAN-0003) is not complete and whose phase dependencies (FR-PLAN-0004) are all done; a phase whose steps are all done, or that has no steps, is never the active phase. A phase whose depends_on names a later phase is skipped until that phase is done, so an explicit phase dependency takes precedence over array order and next never stalls while an eligible phase exists. A phase whose phase dependencies are not all done SHALL contribute no steps from any group. next operates on the active phase only, unless target_id overrides this. When target_id names a phase whose phase dependencies are not all done, next SHALL return an empty `next` array and count 0, with `parent` (its derived status) and the `Overall*` counts of that phase as usual; the phase waits.

The `next` array SHALL contain steps in priority order, then truncated to the limit: (1) in_progress steps — interrupted work to continue; (2) open steps whose step dependencies and parent-phase dependencies are all satisfied — new work; (3) blocked steps; (4) failed steps — surfaced so the caller can reason about them. Complete and removed steps SHALL never appear in `next`. Each returned step carries its own `status` (in_progress, open, blocked, or failed), which the caller reads to decide what to do. Because groups (1) and (2) come first, when there is enough actionable work to fill the limit the blocked and failed groups are truncated and do not appear in that call; the `Overall*` count fields still report that they exist. To list all blocked/failed/in_progress steps regardless of the limit, the caller uses show_status (which lists every step with its status and is not bounded by limit), then query for a single step's full detail. Each returned step SHALL be the named exported type `PlanNextStep` carrying id, name, prompt, status, depends_on, phase_id, phase_name, and any set subagent, role, and model. `PlanNextStep` SHALL be the declared `items` type of the `next` array per the recursive naming rule (FR-HELP-0002).

The result SHALL be the named type `PlanNextResult` with fields:

- `parent` (the named exported type `PlanPhaseContext`, present ONLY when target_id is provided): the scalar fields of the targeted phase — id, name, description, status, depends_on, and any set subagent/role/model — and SHALL NOT include the phase's steps. It gives the caller the context of the steps it is working on. Its `status` is the phase-scoped completion signal: under target_id the phase is finished when `count` is 0 and `parent.status` is complete; without target_id the caller relies on `plan_status` instead. `PlanPhaseContext` SHALL be a named exported type per the recursive naming rule (FR-HELP-0002).
- `next` (array of `PlanNextStep`): the steps described above, in priority order and truncated to the limit.
- `count` (integer): the number of steps returned in `next` (the array length after any limit is applied), not the total actionable count.
- `plan_status` (StatusEnum): the derived status of the whole plan.
- `OverallOpenCount`, `OverallInProgressCount`, `OverallBlockedCount`, `OverallFailedCount`, `OverallCompleteCount`, `OverallRemovedCount` (integers): the number of steps in each status within the current scope. Every step in scope SHALL be counted in exactly one of these fields.

The optional target_id parameter acts as a filter. When provided: results and all `Overall*` counts are scoped to that phase only, and the `parent` block is included. When omitted: next selects the active phase per sequential ordering, the `Overall*` counts cover the entire plan, and the `parent` block is absent.

next SHALL accept an optional limit parameter (default 3) bounding the number of steps in the `next` array; callers MAY pass a larger explicit limit, and when no limit is supplied by any means the default 3 SHALL apply on every frontend. On the CLI the limit is supplied as a positional argument, which is the only documented form. For compatibility with callers that reflexively pass a flag, the CLI SHALL ALSO accept the limit via a `--limit <n>` option; this option is an undocumented compatibility alias ONLY and SHALL NOT appear in help, schemas, usage strings, examples, notes, or any emitted output. When both the positional limit and the `--limit` alias are supplied, the positional value SHALL take precedence. A negative limit SHALL be rejected with `invalid_limit`. Errors: plan_not_found (file missing), target_not_found (target_id references a nonexistent phase).</statement>
  <rationale>Phases are sequential by design: an AI agent must not start later-phase work until earlier phases are fully done. The `Overall*` counts give the AI a recovery signal that is independent of the limit: a non-zero blocked/failed count, or an in_progress count that does not fall across calls (a stuck step), tells the agent to look — and because the limit can truncate the blocked/failed groups out of a given call, show_status is the reliable way to list them all. target_id remains a filter (not globally required) so the same command serves whole-plan orchestration and phase-scoped subagent execution; the `parent` block lets a filtered subagent see its phase context without a second call. Default limit 3 matches the intended small-batch subagent cadence while remaining overridable. The undocumented `--limit` alias absorbs the common reflex of passing a flag — a model that types `--limit` should not hit an error — without advertising a second way to do the same thing; the positional form stays the single documented surface and wins on conflict, so the documented form remains authoritative. Diverges from both JS and Python sources, which do not enforce sequential phase ordering, scope counts, or a parent block.</rationale>
  <source>User</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: phase-1 steps [complete, complete], phase-2 steps [open, open]. When: next called (no target_id). Then: next contains phase-2 open steps; parent absent; Overall* counts cover the whole plan. Given: phase-1 steps [complete, open], phase-2 steps [open]. When: next called. Then: only phase-1 actionable steps returned (phase-1 not fully complete). Given: active phase has s1 in_progress, s2 open, s3 blocked, s4 failed, limit=10. When: next called. Then: next=[s1, s2, s3, s4] in that order, each carrying its own status. OverallInProgressCount≥1, OverallBlockedCount≥1, OverallFailedCount≥1. Given: the same four steps with limit=3. When: next called. Then: next=[s1, s2, s3] and s4 is truncated, but OverallFailedCount still reports it. Given: target_id=phase-2. Then: next scoped to phase-2; parent present with phase-2 id/name/description/status/depends_on and no steps array; Overall* counts cover phase-2 only. Given: no target_id. Then: parent absent and Overall* counts cover the entire plan. Given: limit omitted, 5 actionable steps. Then: at most 3 returned. Given: limit=5, 6 actionable. Then: 5 returned. Given: limit=-1. Then: {error: "invalid_limit"}. Given: file missing. Then: {error: "plan_not_found"}. Given: target_id referencing nonexistent phase. Then: {error: "target_not_found"}. Given: 6 actionable steps and limit=3. When: next called. Then: next.length=3 and count=3 (count is the returned array length, not the total actionable). Given: active phase has 2 blocked steps and no open or in_progress steps, limit=3. When: next called. Then: next=[the 2 blocked steps], count=2, OverallBlockedCount=2, OverallOpenCount=0, OverallInProgressCount=0, plan_status reflects the derived status, and no error is returned. Given: active phase has s1 removed and s2 open, limit=3. When: next called. Then: next=[s2] and OverallRemovedCount=1. Given: phase-1 steps [complete, removed], phase-2 steps [open]. When: next called (no target_id). Then: next contains the phase-2 step. Given: phase-1 steps [removed, removed], phase-2 steps [open]. When: next called (no target_id). Then: next contains the phase-2 step. Given: phase-1 with no steps, phase-2 steps [open]. When: next called (no target_id). Then: next contains the phase-2 step. Given: target_id=phase-2 whose 3 steps are all removed. When: next called. Then: count=0, parent.status=complete, OverallRemovedCount=3, and the other five Overall* fields are 0. Given: any successful result. Then: it is PlanNextResult with count == next.length, all six Overall* fields present, and their sum equal to the number of steps in scope, and every element of next is the named type PlanNextStep carrying id, name, prompt, status, depends_on, phase_id, and phase_name. Given: a result with target_id provided. Then: parent is the named type PlanPhaseContext (phase scalar fields, no steps). Given: target_id=phase-2 and all of phase-2's steps complete. When: next called. Then: count=0 and parent.status=complete (the phase-scoped completion signal). Given: the CLI invocation `plan next <file> --target <phase-id>` with no limit argument. Then: it parses without error, applies the default limit (3), and returns the phase-scoped result (the limit is not required alongside --target). Given: the CLI invocation `plan next <file>` with no limit and 5 actionable steps. Then: the default 3 is applied (not 10). Given: the CLI invocation `plan next <file> --limit 5`. Then: it parses without error and applies limit 5. Given: the CLI invocation `plan next <file> 2 --limit 5` (both forms). Then: the positional value 2 takes precedence. Given: the full emitted help payload and schemas are scanned. Then: no `--limit` token appears anywhere — the alias is not advertised. Given: phase-2 depends_on [phase-1], phase-1 steps [open], target_id=phase-2. When: next called. Then: count=0, next=[], parent.status=open, and the Overall* counts cover phase-2. Given: phases in order [phase-2, phase-1], phase-2 depends_on [phase-1], both with open steps. When: next called (no target_id). Then: next contains the phase-1 step and no phase-2 step. Given: phase-2 depends_on [phase-1] and phase-1 steps all removed. When: next called, with or without target_id=phase-2. Then: next contains the phase-2 steps.</criteria>
  </acceptance>
</req>

### FR-PLAN-0012 update_status

<req id="FR-PLAN-0012" type="FR" level="System">
  <title>plan update_status subcommand</title>
  <statement>plan update_status SHALL set the status of a step by ID, then propagate statuses bottom-up. Setting removed, on a step ID or a phase ID, follows FR-PLAN-0046. A phase ID SHALL be accepted only with status removed; any other status on a phase ID SHALL be rejected — phase status is always derived from steps. If target_id is "entire_plan", the operation SHALL be rejected. Result: the named type `PlanUpdateStatusResult` = {id, status, plan_status}, where status is the status the call set (removed for a phase ID). Errors: {error: "invalid_status: <value>"} for invalid status, {error: "target_not_found"} for unknown ID, {error: "plan_not_found"} for missing file, {error: "phase_status_is_derived"} when targeting a phase ID with a status other than removed, {error: "invalid_target"} when targeting entire_plan, {error: "missing_new_status"} when status parameter is absent, {error: "cannot_remove_in_progress: <step-ids>"} with the step ids in plan order separated by a comma and one space, per FR-PLAN-0046.</statement>
  <rationale>Step-only status updates enforce that phase status is always derived. Diverges from both JS and Python which allow phase status updates. Result named PlanUpdateStatusResult per the SRP+DRY type rule (FR-HELP-0002).</rationale>
  <source>User</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: update_status step-1a complete. When: executed. Then: step-1a=complete, phase propagates, result has plan_status. Given: update_status phase-1 complete. Then: {error: "phase_status_is_derived"}. Given: update_status phase-1 removed and no step of phase-1 is in_progress. Then: accepted per FR-PLAN-0046; result is {id: "phase-1", status: "removed", plan_status}. Given: update_status entire_plan complete. Then: {error: "invalid_target"}. Given: unknown ID. Then: {error: "target_not_found"}. Given: status "done". Then: {error: "invalid_status: done"}. Given: no status provided. Then: {error: "missing_new_status"}.</criteria>
  </acceptance>
</req>

### FR-PLAN-0046 Soft removal through update_status

<req id="FR-PLAN-0046" type="FR" level="System">
  <title>update_status removed marks steps and phases removed without deleting them</title>
  <statement>plan update_status with status removed SHALL mark plan items removed while keeping them in the plan file.

- For a step ID: the step's status SHALL be set to removed.
- For a phase ID: the status of every step of that phase that is not complete SHALL be set to removed, whatever its current status other than in_progress (open, blocked, failed, or removed). A complete step SHALL stay complete; complete already counts as done. The phase's own status stays derived (FR-PLAN-0003). A phase with no steps SHALL be accepted with no step changed.

A step whose current status is in_progress SHALL NOT be set to removed. When the call would set any in_progress step to removed — the step ID itself, or any step of the phase ID — the whole call SHALL be rejected with `cannot_remove_in_progress: <step-ids>`, where `<step-ids>` lists every such step id in plan order, separated by a comma and one space (e.g. `cannot_remove_in_progress: s2, s3`). A rejected call SHALL change no step, leave the plan file byte-identical, and create no backup.

Removal SHALL keep every field of the removed step, including its id, position, prompt, and depends_on. A depends_on entry in another item that names a removed step stays valid and is satisfied (FR-PLAN-0004). Setting removed on a step that is already removed SHALL succeed with no change to that step. A removed step MAY be set to any other valid status (FR-PLAN-0002) with update_status on its step ID. The write SHALL use the FR-PLAN-0024 cycle, and statuses SHALL be propagated after the change. The result is `PlanUpdateStatusResult` (FR-PLAN-0012).</statement>
  <rationale>Soft removal keeps the plan's history and every id other items depend on, so dropping work never breaks a dependency or loses a record. Counting removed as done lets phases and the plan finish without the dropped work. Rejecting in_progress protects work an agent is executing right now, and rejecting the whole phase call keeps the cascade all-or-nothing, so a phase is never left partly removed.</rationale>
  <source>User</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: step-1a open. When: update_status step-1a removed. Then: step-1a is stored with status removed and its name, prompt, and depends_on unchanged; the result is {id: "step-1a", status: "removed", plan_status}. Given: step-1a complete. When: update_status step-1a removed. Then: accepted; step-1a is removed. Given: step-1a in_progress. When: update_status step-1a removed. Then: {error: "cannot_remove_in_progress: step-1a"}, the plan file is byte-identical, and no new backup file exists. Given: phase-1 steps [complete, failed, open]. When: update_status phase-1 removed. Then: the complete step stays complete, the failed and open steps are removed, phase-1 derives complete, and the result is {id: "phase-1", status: "removed", plan_status}. Given: p1 steps [a complete, b open]. When: update_status p1 removed. Then: a stays complete and b is removed. Given: phase-1 steps [s1 open, s2 in_progress, s3 in_progress]. When: update_status phase-1 removed. Then: {error: "cannot_remove_in_progress: s2, s3"}, s1 stays open, the plan file is byte-identical, and no new backup file exists. Given: phase-1 with steps []. When: update_status phase-1 removed. Then: accepted with no step changed and phase-1 complete. Given: step-1a already removed. When: update_status step-1a removed. Then: accepted with step-1a unchanged. Given: step-2a open with depends_on [step-1a]. When: step-1a is removed and next is called on step-2a's phase. Then: step-2a is in the ready list. Given: step-1a removed. When: update_status step-1a open. Then: step-1a is open and is returned by next again when eligible. Given: update_status phase-1 open. Then: {error: "phase_status_is_derived"} (FR-PLAN-0012).</criteria>
  </acceptance>
  <depends>FR-PLAN-0002, FR-PLAN-0003, FR-PLAN-0004, FR-PLAN-0012, FR-PLAN-0024</depends>
  <implementation>[Status: Implemented] [Additional Notes: update-status.ts cascades removed over a phase's non-complete steps after collecting in_progress ids (whole call rejected inside the write callback, so no write and no backup); core.ts normalizePlan/propagateStatuses derive removed as complete; error code in errors.ts]</implementation>
</req>

### FR-PLAN-0013 show_status

<req id="FR-PLAN-0013" type="FR" level="System">
  <title>plan show_status subcommand</title>
  <statement>plan show_status SHALL return a status summary as the named result type `PlanShowStatusResult`, whose shape depends on the target:

- For entire_plan (default): {name, status, phases: `PlanStatusTotals`, steps: `PlanStatusTotals`, phase_summary: array of `PlanPhaseSummary`}.
- For a phase ID: a `PlanPhaseSummary` ({id, name, status, steps: array of `PlanStepSummary`}).
- For a step ID: the named type `PlanStepDetail` ({id, name, status, depends_on, and any set subagent/role/model}).

`PlanStatusTotals` SHALL be {open, in_progress, complete, blocked, failed, removed, total, progress_pct}. `total` is the count of all items in scope regardless of status (including blocked, failed, and removed); progress_pct = round((complete + removed) / total * 1000) / 10, i.e. the percentage of in-scope items that are done (FR-PLAN-0002), to one decimal place, and 0 when total is 0. `PlanPhaseSummary` ({id, name, status, steps: array of `PlanStepSummary`}) and `PlanStepSummary` ({id, name, status}) SHALL be named exported types reused wherever the same phase/step status summary appears (e.g. PlanWriteResult), per the recursive naming and SRP+DRY rules (FR-HELP-0002). `PlanStepDetail` SHALL likewise be a named exported type; it is distinct from `PlanStepSummary` (it adds depends_on and the optional subagent fields) and from the full `Step` (it omits prompt). No nested shape in PlanShowStatusResult SHALL be anonymous. Errors: target_not_found, plan_not_found.</statement>
  <rationale>Base structure from JS cmdShowStatus. Step-level detail enriched from Python (depends_on, optional subagent fields). Result named PlanShowStatusResult per the SRP+DRY type rule (FR-HELP-0002); the reusable totals and phase/step summary shapes are named once and shared so a caller resolves every field without encountering an anonymous shape. Stating the progress_pct denominator removes ambiguity about whether blocked/failed steps count toward the total.</rationale>
  <source>Sources</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: 3 steps, 1 complete. When: show_status entire_plan. Then: steps.total=3, steps.complete=1, progress_pct between 33 and 34. Given: 4 steps, 1 complete and 1 failed and 1 blocked and 1 open. When: show_status entire_plan. Then: steps.total=4 (blocked and failed counted in total) and progress_pct=25. Given: 4 steps, 1 complete and 1 removed and 2 open. When: show_status entire_plan. Then: steps.total=4, steps.removed=1, steps.complete=1, and progress_pct=50. Given: all steps removed. Then: steps.removed=total and progress_pct=100. Given: all complete. Then: progress_pct=100. Given: show_status step-1a. Then: result is the named type PlanStepDetail including id, name, status, depends_on. Given: the totals, phase-summary, step-summary, and step-detail shapes in the result. Then: each is the named type PlanStatusTotals, PlanPhaseSummary, PlanStepSummary, or PlanStepDetail respectively, with no anonymous nested shape.</criteria>
  </acceptance>
</req>

### FR-PLAN-0014 query

<req id="FR-PLAN-0014" type="FR" level="System">
  <title>plan query subcommand</title>
  <statement>plan query SHALL return full JSON of the target. For entire_plan or no target: returns full plan object. For phase ID: returns full phase with steps. For step ID: returns full step. The result type SHALL be named `PlanQueryResult` (the full JSON of the target: a Plan, Phase, or Step). Errors: target_not_found, plan_not_found.</statement>
  <rationale>From cmdQuery in JS. Result named PlanQueryResult per the SRP+DRY type rule (FR-HELP-0002).</rationale>
  <source>Sources</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: query entire_plan. Then: full plan with all phases and steps. Given: query step-1b. Then: {id: "step-1b", prompt: "Do 1B", ...}. Given: query no-such-id. Then: {error: "target_not_found"}.</criteria>
  </acceptance>
</req>

### FR-PLAN-0015 upsert

<req id="FR-PLAN-0015" type="FR" level="System">
  <title>plan upsert subcommand</title>
  <statement>plan upsert SHALL create or merge-patch plan, phase, or step by ID. Behaviors: (1) entire_plan with missing file: creates new plan with defaults. (2) entire_plan with existing file: merges top-level fields; merges phases array by ID (an existing phase is patched as in (3), so a steps array in its patch is merged by ID; a new phase is appended). (3) Existing phase/step ID: merge-patches that item; if patch contains steps array, merges steps by ID. (4) New ID with kind=phase: appends new phase. (5) New ID with kind=step + phase_id: appends step to that phase. (6) New ID without kind: rejected with `missing_kind`. (6a) New ID with kind other than "phase" or "step": rejected with `invalid_kind`. (7) Patch data with id field differing from target_id: rejected with `immutable_id`. (8) Missing or invalid data payload: rejected with `invalid_data` or `missing_data`. (9) Missing phase_id for new step: rejected with `missing_phase_id`. (10) Missing ID in phases array: rejected with `missing_id`. (11) Nonexistent phase_id for new step: rejected with `phase_not_found`. Merge follows RFC 7396: null removes keys, nested objects are merged not replaced, scalars are replaced. A null `phases` in an entire_plan patch, or a null `steps` for a phase (phase target, or a phase inside an entire_plan patch), SHALL leave that array empty ([]) in the stored plan, so the file keeps the FR-PLAN-0017 shape; the affected statuses are then derived per FR-PLAN-0003. Only an absent or null `phases` or `steps` is treated as []; any other non-array value, in the patch or in the stored plan, SHALL be rejected with `invalid_data` with no write and no backup. Read subcommands (next, show_status, query) and the other write subcommands SHALL likewise return `invalid_data` for a stored plan whose `phases` or a phase's `steps` is neither an array, absent, nor null. Every element of `phases` and of each `steps`, in the patch or in the stored plan, SHALL be an object (not null, not an array); every subcommand SHALL reject any other element with `invalid_data: phases[<i>] must be an object` or `invalid_data: steps[<i>] of <phase-id> must be an object`, with no write and no backup. Status fields in patch data SHALL be silently dropped — status is only modifiable via update_status (one step at a time after each task completion). Phases and steps that an upsert adds — through (1), (2), (3) with a steps array, (4), (5), or upsert-with-template (FR-PLAN-0031) — SHALL be stored with the FR-PLAN-0001 defaults for the fields the patch does not set: status open and depends_on [] on a step; depends_on [] and steps [] on a phase, whose status is derived from its steps (FR-PLAN-0003). Phases and steps already in the file get no defaults; steps already in the file keep their stored fields, including status; phase and plan statuses are derived (FR-PLAN-0003). The silent-drop behavior SHALL be documented in plan help (FR-PLAN-0016). All validations (unique IDs, dependencies, cycles, size limits) SHALL run after merge and before writing. Statuses are propagated after every upsert. updated_at is set on every save. The result SHALL conform to the PlanWriteResult shape defined in FR-PLAN-0040.</statement>
  <rationale>PlanWriteResult output gives AI agents an immediate post-write snapshot. Silent-drop is surfaced via help instead of per-call output so commands have a uniform result shape.</rationale>
  <source>Sources</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: upsert entire_plan on missing file. Then: file created with defaults; result matches FR-PLAN-0040. Given: upsert step-1a {name: "Renamed"}. Then: name updated, prompt preserved, status preserved, result matches FR-PLAN-0040. Given: upsert step-1a {status: "complete", name: "X"}. Then: status field silently dropped, name updated, result matches FR-PLAN-0040 without any per-call note about the drop. Given: upsert with null value. Then: key removed. Given: upsert phase array item without id. Then: {error: "missing_id"}. Given: upsert new step with phase_id pointing to nonexistent phase. Then: {error: "phase_not_found"}. Given: new ID without kind. Then: {error: "missing_kind"}. Given: patch with different id than target. Then: {error: "immutable_id"}. Given: malformed data. Then: {error: "invalid_data"}. Given: data parameter absent. Then: {error: "missing_data"}. Given: kind="unknown". Then: {error: "invalid_kind"}. Given: phase p1 with s1 complete and s2 open, and upsert entire_plan {phases: [{id: "p1", steps: [{id: "s1", name: "Renamed"}, {id: "s3", name: "S3", prompt: "x"}]}]}. Then: p1 holds s1 (renamed, prompt kept, still complete), s2 unchanged, and s3 appended; the stored phase equals the result of upsert p1 with the same steps patch. Given: upsert-with-template adding a new phase, or an upsert (entire_plan, phase target with a steps array, new phase, new step) that adds steps. Then: each added step is stored with status open and depends_on [] (a depends_on sent in the patch is kept; a status sent in the patch is dropped), each added phase with depends_on [] and steps [] when the patch sets none, and status open when its steps are all open or complete when it has no steps, and the result lists each added step with status open. Given: an entire_plan patch for an existing phase that names a stored complete step and adds a new step without status. Then: the new step is stored as open and the stored step stays complete. Given: upsert entire_plan {phases: null} on a plan with phases. Then: the upsert succeeds, the stored plan has phases [] and status open, and later next, show_status, query, and upsert calls on the file succeed. Given: upsert entire_plan {phases: "p1"}, or upsert p1 {steps: {id: "a"}}. Then: {error: "invalid_data: ..."}, the plan file is byte-identical, and no new backup file exists. Given: a stored plan whose phases is an object or whose phase steps is a string. When: next, show_status, query, update_status, move, or upsert runs. Then: {error: "invalid_data: ..."} and the file is not written. Given: upsert p1 {steps: null} on a phase stored as in_progress. Then: the stored p1 has steps [] and status complete, and the plan status is derived again from its phases. Given: a stored plan whose phases is [5] or [null], or whose phase p1 has steps [null]. When: next, show_status, query, update_status, move, or upsert runs. Then: {error: "invalid_data: phases[0] must be an object"} or {error: "invalid_data: steps[0] of p1 must be an object"}, no write, and no backup. Given: upsert entire_plan {phases: [null]}, or upsert p1 {steps: [null]}. Then: the same error, no write, no backup, and no file is created when none existed.</criteria>
  </acceptance>
</req>

### FR-PLAN-0030 create-with-template

<req id="FR-PLAN-0030" type="FR" level="System">
  <title>plan create-with-template subcommand</title>
  <statement>plan create-with-template SHALL accept five required inputs, named uniformly across frontends:

| Position (CLI) | Parameter name (CLI flag / MCP field / placeholder) |
|---|---|
| 1 | `plan_file` |
| 2 | `template` |
| 3 | `plan-name` |
| 4 | `plan-description` |
| 5 | `phase-steps` |

Parameters 3 and 4 are template placeholder values and SHALL be passed under the kebab-case names shown (FR-PLAN-0034). CLI accepts them positionally in the order above. MCP receives them as named fields on the plan tool's input object under the same names.

Parameter 5 `phase-steps` is a JSON array of additional steps injected into the seeded phase per FR-PLAN-0043; it is not a placeholder value and is not subject to FR-PLAN-0034 matching.

The subcommand SHALL look up `template` in the create-kind template collection (FR-PLAN-0033); a name not found in that collection SHALL be rejected with `invalid_template`. It SHALL render the template via FR-PLAN-0034 with `[plan-name]` and `[plan-description]` as the only allowed placeholders, then invoke the same logic as plan create (FR-PLAN-0010) on the rendered plan JSON. All validations, write semantics (FR-PLAN-0024), and result shape (FR-PLAN-0040) SHALL be identical to plan create.</statement>
  <rationale>A wrapper over create keeps semantics consistent and avoids duplicate write paths. Uniform parameter naming across CLI and MCP makes the binding to placeholder names self-evident.</rationale>
  <source>User</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: CLI `rosettify plan create-with-template plans/x.json for-orchestrator "My Plan" "Do Y" '[{"id":"ph-prep-s-impl","name":"Implement","prompt":"Implement Y"}]'`. Then: the plan file is created with name="My Plan" and `[plan-description]` substituted, with the injected step appended to the ph-prep phase; the result matches FR-PLAN-0040. Given: MCP `CallTool "plan" {subcommand:"create-with-template", plan_file:"plans/x.json", template:"for-orchestrator", "plan-name":"My Plan", "plan-description":"Do Y", "phase-steps":"[{...}]"}`. Then: identical effect to the CLI invocation. Given: a file already exists at plan_file. Then: {error: "plan_already_exists"} and the file is unchanged, as for plan create (FR-PLAN-0010). Given: an unknown template name. Then: {error: "invalid_template"}. Given: a template that is registered only as an upsert template. Then: {error: "invalid_template"}. Given: phase-steps omitted. Then: treated as an empty array (FR-PLAN-0043); the plan is created with only the seeded ph-prep steps. Given: any required placeholder parameter is missing. Then: rejected with `missing_template_param`.</criteria>
  </acceptance>
</req>

### FR-PLAN-0031 upsert-with-template

<req id="FR-PLAN-0031" type="FR" level="System">
  <title>plan upsert-with-template subcommand</title>
  <statement>plan upsert-with-template SHALL accept six required inputs, named uniformly across frontends:

| Position (CLI) | Parameter name (CLI flag / MCP field / placeholder) |
|---|---|
| 1 | `plan_file` |
| 2 | `phase-id` |
| 3 | `template` |
| 4 | `phase-name` |
| 5 | `phase-description` |
| 6 | `phase-steps` |

Parameters 2, 4, and 5 are template placeholder values and SHALL be passed under the kebab-case names shown (FR-PLAN-0034). CLI accepts them positionally in the order above. MCP receives them as named fields on the plan tool's input object under the same names.

Parameter 6 `phase-steps` is a JSON array of additional steps injected into the seeded phase per FR-PLAN-0043; it is not a placeholder value and is not subject to FR-PLAN-0034 matching.

The subcommand SHALL look up `template` in the upsert-kind template collection (FR-PLAN-0033); a name not found in that collection SHALL be rejected with `invalid_template`. It SHALL render the template via FR-PLAN-0034 with `[phase-id]`, `[phase-name]`, and `[phase-description]` as the only allowed placeholders, then invoke the same logic as plan upsert (FR-PLAN-0015) targeting `phase-id` with the rendered phase JSON as the patch data. All upsert merge semantics, validations, write semantics (FR-PLAN-0024), and result shape (FR-PLAN-0040) SHALL be identical to plan upsert.</statement>
  <rationale>A wrapper over upsert keeps merge and write semantics consistent. Exposing `phase-id` as a placeholder-bound input lets the same template apply to any phase in any plan and keeps step IDs unique under repeated use.</rationale>
  <source>User</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: CLI `rosettify plan upsert-with-template plans/x.json ph-impl for-subagent "Implementation" "Implement the API endpoint" '[{"id":"ph-impl-s-verify","name":"Verify","prompt":"Verify implementation"}]'`. Then: a phase with id="ph-impl" is upserted from the rendered template content with the injected step appended; the result matches FR-PLAN-0040. Given: MCP `CallTool "plan" {subcommand:"upsert-with-template", plan_file:"plans/x.json", "phase-id":"ph-impl", template:"for-subagent", "phase-name":"Implementation", "phase-description":"Implement the API endpoint", "phase-steps":"[{...}]"}`. Then: identical effect to the CLI invocation. Given: an unknown template name. Then: {error: "invalid_template"}. Given: a template that is registered only as a create template. Then: {error: "invalid_template"}. Given: phase-steps omitted. Then: treated as an empty array (FR-PLAN-0043); the phase is upserted with only its seeded steps. Given: any required placeholder parameter is missing. Then: rejected with `missing_template_param`. Given: the target phase already exists. Then: standard upsert merge semantics apply (FR-PLAN-0015).</criteria>
  </acceptance>
</req>

### FR-PLAN-0032 list-templates

<req id="FR-PLAN-0032" type="FR" level="System">
  <title>plan list-templates subcommand</title>
  <statement>plan list-templates SHALL return the catalog of registered templates grouped by kind, as the named result type `PlanTemplateCatalog`. The result SHALL be:

```
{
  "create": [ PlanTemplateCatalogEntry ],
  "upsert": [ PlanTemplateCatalogEntry ]
}
```

Each entry SHALL be the named exported type `PlanTemplateCatalogEntry` = { name: <string>, brief: <string>, placeholders: [ <string> ], produces: <string> }, where `name` is the template's registered name, `brief` is a one-line summary authored alongside the template, `placeholders` is the exact set of declared placeholder names the template consumes, and `produces` is a short one-line description of the structure the template generates when rendered (e.g. how many phases/steps and their purpose). `PlanTemplateCatalogEntry` SHALL be the declared `items` type of both arrays per the recursive naming rule (FR-HELP-0002). The same catalog content SHALL also appear in the plan help content (FR-PLAN-0016) under the `templates` section.</statement>
  <rationale>Programmatic discovery lets callers (especially AI agents) inspect available templates and their parameter requirements before invoking create-with-template or upsert-with-template, avoiding trial-and-error and `missing_template_param` errors. The `produces` summary lets a caller judge whether a template fits its need before rendering it, without a separate dry-run.</rationale>
  <source>User</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: list-templates invoked. Then: returns {create: [...], upsert: [...]} where each entry is a PlanTemplateCatalogEntry with name, brief, placeholders, and a non-empty produces string. Given: a template registered with declared placeholders [plan-name, plan-description]. Then: its entry's placeholders array equals exactly those names. Given: rosettify help plan. Then: the templates section in help contains the same catalog, including produces.</criteria>
  </acceptance>
</req>

### FR-PLAN-0045 move

<req id="FR-PLAN-0045" type="FR" level="System">
  <title>plan move subcommand</title>
  <statement>plan move SHALL reposition one step or one phase, named by id, immediately before or after an anchor item of the same kind. CLI: `plan move <plan_file> <id> --before <anchor-id>` or `plan move <plan_file> <id> --after <anchor-id>`. MCP: the plan tool fields `target_id` (the item to move) and `before` or `after` (the anchor id); the plan tool input schema SHALL declare `before` and `after`. Exactly one of `before` and `after` SHALL be given.

- A step SHALL move to the position immediately before or after the anchor step, inside the anchor step's phase; the anchor MAY be in the same phase or in another phase.
- A phase SHALL move, with all its steps, to the position immediately before or after the anchor phase in the plan's phases array. Phase order is the sequential order that next follows (FR-PLAN-0011).

move SHALL change no stored step field except the step's position and, for a step moved to another phase, the phase that holds it; it SHALL NOT change any id, status, depends_on, or other stored field. Derived phase and plan statuses SHALL be recomputed (FR-PLAN-0003).

move SHALL NOT contradict dependency order across phases. A move SHALL be rejected with `dependency_order: <ids>` when, after the move: (a) the moved step sits in an earlier phase than a step in its depends_on, or in a later phase than a step whose depends_on lists it; (b) the moved phase sits before a phase in its own depends_on, or after a phase whose depends_on lists it; (c) a step of the moved phase sits in an earlier phase than a step in its depends_on, or in a later phase than a step whose depends_on lists it (the rule of (a) applied to every step of the moved phase). The rule applies whatever the status of either side, removed included, so setting a removed step back to open never re-creates a stalled order. Order inside one phase is not checked: a step moved ahead of a same-phase dependency waits in next until that dependency is done. Because only the relative phase positions are compared, a move inside one phase is also rejected when the moved step already has a dependency in a later phase (or a dependent in an earlier phase); the caller moves the whole phase instead. `<ids>` lists the ids on the other side of each violated dependency (the depends_on target or the dependent item), deduplicated, in plan order after the move, separated by a comma and one space. A step with status in_progress SHALL NOT be moved. A phase MAY be moved whatever the statuses of its steps, including in_progress. Removed steps MAY be moved and MAY serve as anchors. A move that leaves the item where it already is SHALL succeed with the order unchanged. After the move all validations (FR-PLAN-0001, FR-PLAN-0004, FR-PLAN-0005) SHALL run and statuses SHALL be propagated (FR-PLAN-0003). The write SHALL use the FR-PLAN-0024 cycle. The result SHALL be `PlanWriteResult` (FR-PLAN-0040).

Errors, each leaving the plan file unchanged with no backup: plan_not_found (file missing); invalid_target (id is entire_plan); target_not_found (id matches no step or phase); missing_anchor (neither before nor after given); conflicting_anchors (both given); anchor_not_found (anchor id matches no step or phase); kind_mismatch (item and anchor are not both steps or both phases); invalid_anchor (anchor is the item itself or entire_plan); cannot_move_in_progress (item is a step with status in_progress); dependency_order (the move contradicts dependency order across phases, see above); size_limit_exceeded (the destination phase would exceed the FR-PLAN-0005 step limit).</statement>
  <rationale>New steps and phases are appended, so a plan built in stages needs a way to put work in the order it must run; phase order drives next. Moving by id relative to an anchor works the same in CLI and MCP and needs no index arithmetic from the caller. Keeping move to order only, with no field changes, leaves status and dependencies to their own subcommands. Blocking an in_progress step keeps an executing agent's step where its phase context says it is.</rationale>
  <source>User</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: phase p1 steps [a, b, c]. When: move c --before a. Then: p1 steps are [c, a, b], every step keeps its status and depends_on, and the result matches PlanWriteResult (FR-PLAN-0040). Given: p1 steps [a, b, c]. When: move a --after c. Then: p1 steps are [b, c, a]. Given: p1 steps [a, b] and p2 steps [x]. When: move a --after x. Then: p1 steps are [b], p2 steps are [x, a], and a keeps its status and depends_on. Given: p1 steps [a] and p2 steps [x]. When: move a --before x. Then: p1 has steps [] and derives complete. Given: phases [p1, p2, p3]. When: move p3 --before p1. Then: phases are [p3, p1, p2], each with its own steps, and next without target_id takes p3 as the active phase when p3 is not complete. Given: p1 steps [a, b]. When: move a --before b. Then: success with order [a, b]. Given: move a --before a. Then: {error: "invalid_anchor"}. Given: move a --before entire_plan. Then: {error: "invalid_anchor"}. Given: move entire_plan --before a. Then: {error: "invalid_target"}. Given: step a and phase p2. When: move a --before p2. Then: {error: "kind_mismatch"}. When: move p2 --after a. Then: {error: "kind_mismatch"}. Given: move zz --before a with no item zz. Then: {error: "target_not_found"}. Given: move a --before zz with no item zz. Then: {error: "anchor_not_found"}. Given: move a with neither --before nor --after. Then: {error: "missing_anchor"}. Given: move a --before b --after c. Then: {error: "conflicting_anchors"}. Given: step a in_progress. When: move a --before b. Then: {error: "cannot_move_in_progress"}, the plan file is byte-identical, and no new backup file exists. Given: phase p2 holding an in_progress step. When: move p2 --before p1. Then: success; the step stays in_progress inside p2. Given: step a removed. When: move a --after c. Then: success; a stays removed. Given: phase p2 holding 100 steps. When: a step from p1 is moved before a step of p2. Then: {error: "size_limit_exceeded"}. Given: p1 steps [a complete] and p2 steps [s1 open, s2 open with depends_on [s1]]. When: move s2 --after a. Then: {error: "dependency_order: s1"}, the plan file is byte-identical, and no new backup file exists. Given: p1 steps [a], p2 steps [b] with depends_on [a], p3 steps [c]. When: move a --after c. Then: {error: "dependency_order: b"}. Given: the same plan with a removed. When: move a --after c. Then: {error: "dependency_order: b"} (a removed dependency follows the same rule). Given: p1 steps [a, b] where a depends_on [x] and p2 steps [x]. When: move a --after b. Then: {error: "dependency_order: x"}. Given: phases [p1, p2] with p2 depends_on [p1]. When: move p2 --before p1. Then: {error: "dependency_order: p1"} and the file is unchanged. When: move p1 --after p2. Then: {error: "dependency_order: p2"}. Given: phases [p1, p2, p3] where a step of p3 depends_on a step x of p2. When: move p3 --before p2. Then: {error: "dependency_order: x"}. Given: p1 steps [a, b] with b depends_on [a]. When: move b --before a. Then: success with order [b, a]; next returns a and holds b until a is done. Given: MCP CallTool "plan" {subcommand: "move", plan_file, target_id: "c", before: "a"}. Then: identical effect to the CLI invocation `plan move <plan_file> c --before a`.</criteria>
  </acceptance>
  <depends>FR-PLAN-0001, FR-PLAN-0003, FR-PLAN-0004, FR-PLAN-0005, FR-PLAN-0011, FR-PLAN-0024, FR-PLAN-0040</depends>
  <implementation>[Status: Implemented] [Additional Notes: move.ts (cmdMove); error precedence invalid_target, missing_anchor, conflicting_anchors, target_not_found, invalid_anchor, anchor_not_found, kind_mismatch, cannot_move_in_progress, dependency_order, then validations (size_limit_exceeded); plan_not_found/plan_file_corrupted come first from the write cycle; an empty-string anchor counts as absent; CLI --before/--after both pass through to the run delegate]</implementation>
</req>

### FR-PLAN-0016 Plan Help Content

<req id="FR-PLAN-0016" type="FR" level="System">
  <title>Help content registered for the plan command</title>
  <statement>The plan command SHALL register help content in the tool registry that the help system (FR-HELP-0002) returns when queried. The content SHALL include:

- plan_file convention
- core concepts (hierarchy, statuses, depends_on, status_propagation). The statuses concept SHALL list all six statuses and state that removed is set only on steps and stays in the file. The status_propagation concept SHALL state the derivation precedence: a removed child counts as complete; a parent is complete only when all children are complete, or when it is a phase with no steps; a plan with no phases is open; otherwise failed outranks blocked, blocked outranks in_progress, and in_progress outranks open (FR-PLAN-0003)
- subagent_fields (subagent, role, model on phases and steps)
- subcommands: one entry per registered subcommand (create, next, update_status, show_status, query, upsert, create-with-template, upsert-with-template, list-templates, move), each with name, brief, usage, args, description, an examples block, and a statement of which inputs are required. Required-ness SHALL be expressed per subcommand rather than as a single global required set; where it is conditional, the condition SHALL be stated — in particular, for upsert `kind` is required only when the target id does not already exist, and `phase_id` is required only when `kind` is `step`; for move exactly one of `before` and `after` is required. Every examples block SHALL contain at least two example invocations for the subcommand:
  - a **tip example** using bracketed self-explanatory hints in place of each argument. The bracketed hints describe what each argument represents in plain words and SHALL NOT be confused with template placeholder names (which match JSON field names per FR-PLAN-0034). Where a placeholder name is already self-explanatory it may be reused as-is (e.g. `[plan-name]`); where it is too generic it SHALL be expanded into a longer human hint (e.g. `[user-request-description-one-sentence]` rather than `[plan-description]`).
  - a **real example** using concrete quoted values that would produce a working invocation.

Concrete illustration for `create-with-template`:

```
Tip form:
  rosettify plan create-with-template plans/feature-x/plan.json for-orchestrator [plan-name] [user-request-description-one-sentence] [phase-steps-json-string]

Real form:
  rosettify plan create-with-template plans/feature-x/plan.json for-orchestrator "Feature X" "User wants to add Y to Z" '[{"id":"ph-prep-s-impl","name":"Implement","prompt":"Implement Y"}]'
```

The two forms together teach the caller what each argument is for AND show a runnable instance
- schemas: the schema dictionary defined in FR-PLAN-0041
- limits per FR-PLAN-0005
- templates: the catalog returned by list-templates (FR-PLAN-0032), grouped by kind
- notes: the notes array defined in FR-PLAN-0042
- plan_authoring_guidance: "the last step in each phase should verify all work in that phase was actually completed; the last phase should verify all work across the entire plan was completed"
- next_steps_for_ai: directive guidance covering the three outcomes of a next call — work the returned steps when count is greater than 0; treat the scope as done when count is 0 and the scope is complete (parent.status under --target, otherwise plan_status); and stop looping and recover when count is 0 but blocked or failed steps remain, by re-reviewing, re-verifying, and retrying those steps with a status reset (show_status to find them, query for detail, update_status to reset); under --target, count is also 0 while a phase in parent.depends_on is not done — that phase waits, so stop and report, do not recover its steps; an in_progress step in such a phase is waiting, not stuck: do not reset it, finish the dependency phase first
</statement>
  <rationale>AI agents need a single self-describing help payload that conveys behavior, structure, examples, and surprising rules upfront, so they can construct correct invocations without trial and error. The payload must teach the caller what to do without leaking the authoring artifacts (requirement IDs, internal paths, rationale) that produced it.</rationale>
  <source>User</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: rosettify help plan. When: the help run delegate executes. Then: the returned content contains plan_file, concepts, subagent_fields, subcommands (one per registered subcommand with at least one example each and a statement of required inputs), schemas (per FR-PLAN-0041), limits, templates catalog, notes (per FR-PLAN-0042), plan_authoring_guidance, and next_steps_for_ai. Given: the upsert subcommand entry. Then: it states that kind is required only for a new target id and phase_id only when kind is step. Given: the move subcommand entry. Then: it states that exactly one of before and after is required, and its examples block has a tip-form and a real-form example. Given: the statuses concept. Then: it lists open, in_progress, complete, blocked, failed, and removed. Given: the status_propagation concept. Then: it states the precedence (removed counts as complete; all-complete or a phase with no steps is complete; a plan with no phases is open; otherwise failed > blocked > in_progress > open). Given: next_steps_for_ai. Then: it distinguishes all three outcomes of a next call — (a) count greater than 0 → work the returned steps, (b) count 0 and scope complete (parent.status under --target, else plan_status) → done, (c) count 0 with blocked or failed steps remaining → stop and recover — and it names show_status, query, and update_status as the recovery path that resets status to retry. Given: the full emitted help payload is scanned. Then: no key, description, example, or note contains a requirement identifier, internal path, or internal module name. Given: any note. Then: it reads as standalone directive guidance with no authoring rationale.</criteria>
  </acceptance>
</req>

### FR-PLAN-0041 Plan Help Schemas Content

<req id="FR-PLAN-0041" type="FR" level="System">
  <title>Schema dictionary content for plan help</title>
  <statement>The plan command's help content SHALL include a `schemas` dictionary, keyed by exported type name per FR-HELP-0002: one entry per distinct named type. The dictionary SHALL contain the input type and the result type of every subcommand (including `PlanNextResult`, `PlanUpdateStatusResult`, `PlanShowStatusResult`, `PlanQueryResult`, `PlanTemplateCatalog`, and the shared write-result type `PlanWriteResult`), plus the shared reusable shapes. The shared reusable shapes SHALL include at least `Plan`, `Phase`, `Step`, the plan summary `PlanSummary`, the next-step item type `PlanNextStep`, the next-phase context `PlanPhaseContext`, the status-summary shapes `PlanStatusTotals`, `PlanPhaseSummary`, and `PlanStepSummary`, the step-detail shape `PlanStepDetail`, and the template-catalog entry type `PlanTemplateCatalogEntry`. Per the recursive naming rule (FR-HELP-0002), every array `items` shape and every nested object property shape exposed anywhere in `schemas` SHALL itself be one of these named entries, referenced by name; no shape at any depth SHALL be anonymous. Types that are identical in shape and purpose SHALL be defined once and reused (SRP+DRY), so the dictionary contains no two entries with an identical shape and purpose. Each value SHALL be sourced from the code's named type declaration, never a hand-authored duplicate. No schema key or description SHALL contain a requirement identifier or other internal reference (FR-ARCH-0016).</statement>
  <rationale>Splitting the schema obligation out of the help-content manifest makes it independently testable and gives the SRP+DRY type rule a single home. Type-name keys make each schema self-identifying and locatable in code. Naming the nested item and summary shapes lets a caller resolve every field of next, show_status, the write result, and the template catalog without meeting an anonymous shape.</rationale>
  <source>User</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: rosettify help plan. When: the help run delegate executes. Then: result.schemas is a flat dictionary keyed by exported type name with one entry per distinct type, including PlanWriteResult, Plan, Phase, Step, PlanSummary, PlanNextStep, PlanPhaseContext, PlanStatusTotals, PlanPhaseSummary, PlanStepSummary, PlanStepDetail, PlanTemplateCatalogEntry, and the per-subcommand input and result types (PlanNextResult, PlanUpdateStatusResult, PlanShowStatusResult, PlanQueryResult, PlanTemplateCatalog, and the input types), each sourced from a code type declaration. Given: the schemas dictionary is walked to any depth. Then: every array `items` and every nested object property references a named entry present in the dictionary, and no shape at any depth is anonymous. Given: two subcommands returning a shape identical in structure and purpose. Then: a single shared entry is reused with no duplicate. Given: any schema key or description. Then: it contains no requirement identifier or internal reference.</criteria>
  </acceptance>
</req>

### FR-PLAN-0042 Plan Help Notes Content

<req id="FR-PLAN-0042" type="FR" level="System">
  <title>Notes array content for plan help</title>
  <statement>The plan command's help content SHALL include a `notes` string array documenting behaviors that affect the caller upfront. The notes SHALL include at minimum:

- status fields in upsert patches are silently dropped — use update_status to change status one-by-one after each task completion
- write-cycle process (high level): read with retries → modify in memory → rename old file as backup → write new file
- every successful write atomically renames the plan file to `<plan_file>.bakNNN` before writing the new plan; the plan's `previous_version` field points to the immediately prior version (the backup captured at write time)
- backup retention is bounded; the oldest backups beyond the configured limit (default 5) are pruned
- if the plan file is missing but at least one backup exists, reads retry briefly before returning `plan_not_found`
- templates have two kinds (create, upsert); a template of one kind cannot be used with the other kind
- placeholder syntax in templates is `[placeholder-name]`; provided params and declared placeholders must match exactly
- end-to-end usage — build the whole execution plan first, then execute. Build: (1) create the plan and its initial preparation phase with create-with-template, passing the actual phase-steps (the main body of work) to fill that first phase in one call; (2) add each subsequent phase (phase 1, phase 2, …) with upsert-with-template, every call passing the actual phase-steps so the phase arrives complete — the seeded subagent bootstrap steps plus the actual phase-steps; always add every follow-up phase with upsert-with-template (never plain upsert for a new phase); use plain upsert only for follow-up steps and patching existing items (rarely); change status only via update_status; (3) keep steps granular — each step is about 3–5 minutes of an AI coding agent's own work. Execute only after the whole execution plan is built: (4) hand each phase to its subagent, which loops — call next with --target <its phase id> for the next small batch, update_status <step_id> in_progress before starting a step and update_status <step_id> complete once it passes; (5) a phase is finished when next returns count 0 and parent.status is complete; if blocked or failed steps remain, recover them before finishing
- phase-scoped next: when working a single phase always call next with --target <that phase id> so the batch and all the counts cover only that phase; --target may be passed with or without a limit
- what next returns: next lists steps in priority order — in_progress, then ready open, then blocked, then failed — and cuts the list off at limit (default 3). Because in_progress and open steps come first, when there is enough work to do the blocked and failed steps get cut off and won't appear in that call. The Overall*Count fields are a headcount of every status in scope (open, in_progress, blocked, failed, complete, removed) — a reminder of what exists even when the limit hid some
- three outcomes of a next call: if count is greater than 0, work the returned steps; if count is 0 and the scope is complete (parent.status complete under --target, otherwise plan_status complete), the scope is done; if count is 0 but blocked or failed steps remain, stop looping and recover them; under --target, count is also 0 while a phase in parent.depends_on is not done (complete or removed) — that phase waits, so stop and report
- recover blocked, failed, or stuck steps: when OverallBlockedCount or OverallFailedCount is non-zero, or OverallInProgressCount does not fall across calls (a stuck in_progress step), call show_status with --target <phase id> to list every step with its status — it has no limit, so it scales to any number of steps — then for each blocked, failed, or stuck step call query <step_id> for full detail, re-review and re-verify the work, and retry it by resetting its status with update_status <step_id> open (or in_progress) so next surfaces it again; do not finish the phase while any blocked or failed step remains; an in_progress step in a phase that waits on its phase depends_on is counted in OverallInProgressCount but not returned by next — it is waiting, not stuck: do not reset it, finish the dependency phase first
- remove work that is no longer needed: update_status <step_id> removed drops one step; update_status <phase_id> removed sets removed on every step of that phase that is not complete; complete steps stay complete. Removed steps stay in the file, never appear in next, satisfy any depends_on that names them, and count as complete for phase and plan status. An in_progress step cannot be removed — finish it or set it to another status first. A removed step returns to work with update_status <step_id> open
- reorder with move <id> --before <anchor_id> or move <id> --after <anchor_id>: a step moves next to another step, in the same or another phase; a phase moves, with its steps, next to another phase. Phase order is the order next works through. An in_progress step cannot be moved
- move and depends_on: a move is rejected with dependency_order when it puts the moved step or phase ahead of a dependency in another phase, or after an item in another phase that depends on it — whatever the dependency's status, removed included; a move inside one phase is also rejected when the moved step already has a dependency in a later phase — move the whole phase instead. Inside one phase order is not checked: a step moved ahead of a same-phase dependency waits — next holds it until that dependency is complete or removed
- move needs an anchor step, so it cannot put a step into a phase with no steps. upsert can add NEW steps there; to relocate an existing step, first add a step to that phase, then move next to it
- moving a step to another phase changes which phase-owner runs it; move only steps not yet dispatched, or re-dispatch
- removing failed or blocked work so a phase can finish needs the user's approval; never use removed to hide failures
- a phase with no steps counts as done; add its steps before relying on phase or plan status

Every note SHALL be standalone directive guidance for the caller and SHALL NOT contain requirement identifiers, internal paths, internal module names, or authoring rationale (FR-ARCH-0016).</statement>
  <rationale>Splitting the notes obligation out of the help-content manifest makes the note set independently testable and is the home for the caller-facing behavior the AI must understand: the end-to-end build-and-execute flow, what next returns, what the counts mean, the three outcomes of a next call, and how to recover blocked/failed/stuck steps by resetting their status at any scale.</rationale>
  <source>User</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: rosettify help plan. When: the help run delegate executes. Then: result.notes contains every behavior listed above, including the silent-drop note, the write-cycle/backup notes, the template notes, the end-to-end usage note covering all five steps, the phase-scoped-next note (including that --target works with or without a limit), the what-next-returns note, the three-outcomes note, and the recovery note that directs re-review, re-verification, and retry by resetting status via show_status/query/update_status, the removal note, the move note, the move-and-depends_on note (a move ahead of a cross-phase dependency or after a cross-phase dependent is rejected with dependency_order, removed included; a move inside a phase is rejected when the step already has a dependency in a later phase; inside one phase a moved step waits for its dependency), the empty-phase move note (move needs an anchor step; upsert adds new steps; relocate by adding a step first), the phase-owner note (a step moved to another phase changes which phase-owner runs it; move only undispatched steps or re-dispatch), the removal-approval note, and the empty-phase status note. Given: any note. Then: it is standalone directive guidance containing no requirement identifier, internal path, internal module name, or authoring rationale.</criteria>
  </acceptance>
</req>

### FR-PLAN-0017 Plan JSON Schema

<req id="FR-PLAN-0017" type="FR" level="System">
  <title>Plan JSON file schema</title>
  <statement>The plan JSON file SHALL conform to the following schema:

```
plan:
  name: str                    # required, non-empty
  description: str             # default: ""
  status: StatusEnum           # derived bottom-up, never set directly
  created_at: ISO8601          # set on create
  updated_at: ISO8601          # updated on every write
  previous_version: str|null   # default: null; path of the backup captured at write time (FR-PLAN-0024)
  phases[]:
    id: str                    # required, unique across entire plan
    name: str                  # required
    description: str           # default: ""
    status: StatusEnum         # derived from steps
    depends_on: [phase-id]     # default: []
    subagent: str              # optional
    role: str                  # optional
    model: str                 # optional
    steps[]:
      id: str                  # required, unique across entire plan
      name: str                # required
      prompt: str              # required
      status: StatusEnum       # default: open
      depends_on: [step-id]    # default: [], cross-phase allowed
      subagent: str            # optional
      role: str                # optional
      model: str               # optional

StatusEnum: open | in_progress | complete | blocked | failed | removed
```

This schema is the source of truth for plan file format, help content (FR-PLAN-0016), and validation.

Enforcement on structural writes (create, upsert, create-with-template, upsert-with-template, move):
- The data payload of create and upsert SHALL be an object, for every upsert target; an array, a number other than 0, a non-empty string or true SHALL be rejected with `invalid_data: data must be an object`. null, 0, false and "" SHALL be rejected with `missing_data`.
- The resulting plan (after the merge and the defaults, before anything is written) SHALL be validated against this schema. A rejected write SHALL leave an existing file byte-identical with no new backup, and SHALL create no file where none existed.
- Phase and step `id` and `name`, and step `prompt`, SHALL be strings. An `id` that is absent, null or empty SHALL give `missing_id`. An `id` of another type SHALL give `invalid_data: id of phases[<i>] must be a string` or `invalid_data: id of steps[<j>] of <phase-id> must be a string` (positions in the resulting plan; `phases[<i>]` stands for the phase id when that is not a non-empty string). A `name` or `prompt` that is absent or not a string SHALL give `invalid_data: <field> of <id> must be a string`. Empty names and prompts are allowed.
- A step `status`, when present, SHALL be a StatusEnum value (FR-PLAN-0002), else `invalid_status: <value>`. Phase and plan `status` are derived on every write, so a value sent for them is ignored. upsert drops `status` (FR-PLAN-0015).
- When present, `depends_on` SHALL be an array of strings (`invalid_data: depends_on of <id> must be an array`, or `... must be an array of strings`); the plan `description`, a phase `description`, and `subagent`, `role` and `model` of a phase or step SHALL be strings (`invalid_data: description must be a string` for the plan, else `invalid_data: <field> of <id> must be a string`). A null left in the resulting plan is rejected as a wrong type; a null in the patch of an existing item still removes the key (FR-PLAN-0015). Where an item's id is not a non-empty string, its position replaces `<id>`.
- Absent `steps` and `depends_on` SHALL default to [], an absent step `status` to open. The element, duplicate-id, dependency and size checks and the plan-name check keep their codes and run before these field checks; only a `depends_on` that is not an array is rejected before the dependency check. A non-string dependency that matches no id gives `unknown_dependency`.
- next, show_status, query and update_status SHALL NOT apply these field checks, also on a stored plan that breaks the schema.</statement>
  <rationale>Single authoritative schema definition referenced by data model, help, and validation requirements.</rationale>
  <source>Sources</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Draft</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: a plan file. When: parsed. Then: all fields conform to the schema above. Given: rosettify help plan. Then: schema displayed matches this definition. Given: a structural write whose resulting plan has a step without a prompt. Then: `invalid_data: prompt of <step-id> must be a string`, the file is unchanged and no backup is made. Given: create with a step status `done`. Then: `invalid_status: done` and no file is created. Given: create or upsert data `[1,2]`. Then: `invalid_data: data must be an object`. Given: a stored step without a prompt. When: upsert adds the prompt. Then: the write succeeds. When: next, show_status, query or update_status runs on such a plan. Then: it succeeds.</criteria>
  </acceptance>
</req>

### FR-PLAN-0018 Plan Limits and Examples Content

<req id="FR-PLAN-0018" type="FR" level="System">
  <title>Limits and dual-form examples registered for the plan command</title>
  <statement>The plan command's help content SHALL include constants/limits (max phases, max steps, max deps, max string length, max name length per FR-PLAN-0005) and usage examples for each subcommand. Per FR-PLAN-0016, every subcommand's examples block SHALL contain both a tip-form example (bracketed self-explanatory hints) and a real-form example (concrete quoted values producing a working invocation).

Concrete illustration for `create-with-template`:

```
Tip form:
  rosettify plan create-with-template plans/feature-x/plan.json for-orchestrator [plan-name] [user-request-description-one-sentence] [phase-steps-json-string]

Real form:
  rosettify plan create-with-template plans/feature-x/plan.json for-orchestrator "Feature X" "User wants to add Y to Z" '[{"id":"ph-prep-s-impl","name":"Implement","prompt":"Implement Y"}]'
```

The two forms together teach the caller what each argument is for AND show a runnable instance.</statement>
  <rationale>AI agents need limits to avoid validation errors. The dual-form examples teach intent and provide a runnable instance, eliminating guesswork.</rationale>
  <source>Documentation</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: rosettify help plan. When: help run delegate executes. Then: returned content includes limits matching FR-PLAN-0005 constants and, for every subcommand, an examples block containing one tip-form example and one real-form example as specified in FR-PLAN-0016.</criteria>
  </acceptance>
</req>

## Output Shapes

### FR-PLAN-0040 PlanWriteResult Output for Write Subcommands

<req id="FR-PLAN-0040" type="FR" level="System">
  <title>PlanWriteResult output shape shared by all write subcommands</title>
  <statement>All write subcommands (create, upsert, create-with-template, upsert-with-template, move) SHALL return the same named type `PlanWriteResult` — a single shared shape (per the SRP+DRY type rule in FR-HELP-0002), defined once and reused, that summarizes the plan after the write. There SHALL NOT be a separate per-subcommand write-result type. The shape SHALL be:

```
{
  "plan": { "name": <string>, "status": <StatusEnum>, "previous_version": <string | null> },
  "phases": [
    {
      "id": <string>,
      "name": <string>,
      "status": <StatusEnum>,
      "steps": [
        { "id": <string>, "name": <string>, "status": <StatusEnum> }
      ]
    }
  ]
}
```

The plan summary SHALL carry `previous_version`: the filesystem path of the backup captured at this write (FR-PLAN-0024), or `null` when the write produced the first version (no backup yet). It is surfaced inside the plan summary of every write result so a caller discovers the backup link directly from the output it already reads, without a follow-up query. The plan document's own `previous_version` field (FR-PLAN-0017, FR-PLAN-0024) remains the source of truth and the backwards-traversable recovery chain; the value in the write result equals the plan document's value for that write. The write result SHALL contain only `plan` and `phases` (with `steps`) and no other top-level properties. Each nested shape SHALL be a named exported type per the recursive naming rule in FR-HELP-0002: the plan summary is the named type `PlanSummary` ({name, status, previous_version}), each phase summary is `PlanPhaseSummary`, and each step summary is `PlanStepSummary`. Where these summaries are structurally identical to summaries returned by other subcommands (the phase/step status summaries in show_status), the same shared types SHALL be reused (SRP+DRY).</statement>
  <rationale>AI agents need a compact post-write snapshot to reason about plan state without re-reading the full plan, and they act on outputs rather than on documentation — so the backup link belongs in the write result where it is self-discoverable, not only on the plan file reachable via a separate query. Placing `previous_version` inside the plan summary keeps the plan's current state (name, status, prior-version link) cohesive in one object and consistent with the field name on the plan document. The plan document remains the canonical recovery chain. One shared PlanWriteResult type (SRP+DRY) avoids four structurally identical result types.</rationale>
  <source>User</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: any successful write subcommand. When: the result is inspected. Then: it matches the PlanWriteResult shape exactly — plan ({name, status, previous_version}) and phases (with steps) — and contains no other top-level properties. Given: a first create. Then: result.plan.previous_version is null. Given: any subsequent write on an existing file. Then: result.plan.previous_version is the just-created backup path and equals the plan document's previous_version read back from the file. Given: all five write subcommands. When: their result types are compared. Then: they are the one shared PlanWriteResult type, not five separate types. Given: the nested shapes in PlanWriteResult. Then: the plan summary is the named type PlanSummary ({name, status, previous_version}) and the phase/step summaries are the named types PlanPhaseSummary and PlanStepSummary; no nested shape is anonymous. Given: the phase and step summaries in PlanWriteResult. When: compared with the phase/step status summaries returned by show_status. Then: they are the same shared named types, not duplicates.</criteria>
  </acceptance>
</req>

### FR-PLAN-0043 phase-steps array injection

<req id="FR-PLAN-0043" type="FR" level="System" classification="technical">
  <title>phase-steps array injection for template subcommands</title>
  <statement>create-with-template (FR-PLAN-0030) and upsert-with-template (FR-PLAN-0031) SHALL accept a required `phase-steps` input: a JSON string that SHALL parse to an array of step objects. The parsed array SHALL be appended, in order, to the end of the seeded `steps` array of the template's phase — for create-with-template the plan's `ph-prep` phase, for upsert-with-template the upserted phase — after placeholder substitution (FR-PLAN-0034) completes. Injected step objects SHALL be inserted verbatim; their `id` values SHALL NOT be rewritten or prefixed. An empty array SHALL be valid and SHALL leave the seeded steps unchanged. Callers SHALL pass `phase-steps`, and usage and help present it as required; for backward compatibility, if `phase-steps` is omitted the subcommand SHALL treat it as an empty array (equivalent to `[]`) rather than reject the call. If `phase-steps` is present but is not valid JSON, or parses to a value that is not an array, the subcommand SHALL be rejected with `invalid_phase_steps`. Field-level validation of each injected step (required id/name/prompt, plan-wide id uniqueness per FR-PLAN-0001) SHALL be performed by the downstream create (FR-PLAN-0010) or upsert (FR-PLAN-0015) logic on the assembled plan, not by the injection. phase-steps SHALL NOT be a template placeholder and SHALL NOT participate in the strict bidirectional placeholder matching of FR-PLAN-0034.</statement>
  <rationale>A template seeds only the mandatory bootstrap steps; the caller completes the phase by supplying the remaining workflow steps in the same call, so a template subcommand emits a full, ready-to-run phase. Array injection is structurally distinct from string placeholder substitution: it splices objects into an array, which literal string replacement cannot express. Keeping IDs verbatim gives the caller full control and reuses the existing duplicate-id guard.</rationale>
  <source>User</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Draft</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: create-with-template with phase-steps a JSON array of two valid step objects. Then: the created ph-prep phase ends with the five seeded steps followed by the two injected steps in order, IDs unchanged; result matches FR-PLAN-0040. Given: upsert-with-template with phase-steps = []. Then: the upserted phase contains exactly the six seeded steps. Given: phase-steps omitted entirely. Then: the subcommand succeeds and the phase contains only its seeded steps (omission is treated as an empty array). Given: phase-steps = "not json". Then: {error: "invalid_phase_steps"}. Given: phase-steps a JSON object (not array). Then: {error: "invalid_phase_steps"}. Given: an injected step id duplicating a seeded step id. Then: downstream write rejected with duplicate_id (FR-PLAN-0001).</criteria>
  </acceptance>
  <depends>FR-PLAN-0001, FR-PLAN-0030, FR-PLAN-0031, FR-PLAN-0034</depends>
  <implementation>[Status: ToBeModified] [Additional Notes: command-layer splice of parsed array into seeded steps after render; new error invalid_phase_steps; phase-steps wired as an optional last positional CLI arg and MCP field — omitted is treated as [] for backward compatibility, defaulted at the command boundary; usage/help still present it as required]</implementation>
</req>

### FR-PLAN-0044 JSON-bearing arguments are inline JSON strings

<req id="FR-PLAN-0044" type="FR" level="System" classification="technical">
  <title>JSON-bearing command arguments are inline JSON strings</title>
  <statement>The JSON-bearing inputs of the plan command — the plan data of `create`, the patch of `upsert`, and `phase-steps` of `create-with-template` and `upsert-with-template` — SHALL be supplied as inline JSON strings passed directly as the command argument (CLI positional value or MCP field) and parsed in-process. The help content (FR-PLAN-0016, FR-PLAN-0018, FR-PLAN-0042) SHALL present each of these inputs with a hint that names it as a JSON string — `plan-json-string`, `patch-json-string`, and `phase-steps-json-string` — in the usage line and the tip-form example, and SHALL include a note stating that these arguments are passed as the JSON value itself on the command line, so a caller supplies the JSON content directly.</statement>
  <rationale>Callers, including AI agents, have supplied a path or filename where the JSON value was expected. Naming the hint as a JSON string at the point of use makes the expected inline input self-evident and removes the ambiguity.</rationale>
  <source>User</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Draft</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: rosettify help plan. Then: the create, upsert, create-with-template, and upsert-with-template entries name their JSON-bearing argument as a JSON string in the usage line and tip example (plan-json-string, patch-json-string, phase-steps-json-string), and the notes include the inline-JSON-string statement. Given: a create, upsert, or with-template invocation whose JSON-bearing argument is a valid inline JSON string. Then: it is parsed and applied. Given: a malformed value. Then: it is rejected with the subcommand's existing error (invalid_data for create/upsert, invalid_phase_steps for the with-template subcommands).</criteria>
  </acceptance>
  <depends>FR-PLAN-0016, FR-PLAN-0018, FR-PLAN-0042, FR-PLAN-0043</depends>
  <implementation>[Status: Implemented] [Additional Notes: help-content.ts usage/args/examples use *-json-string hints + inline-JSON-string note; data parsed in plan/index.ts; phase-steps parsed by parsePhaseSteps]</implementation>
</req>

## Templates

### FR-PLAN-0033 Template Registry

<req id="FR-PLAN-0033" type="FR" level="System">
  <title>Compiled-in template registry, two kinds, per-file modules</title>
  <statement>The plan command SHALL expose a template registry with exactly two kinds: `create` and `upsert`. Templates of one kind SHALL NOT be usable as templates of the other kind. The registry SHALL be assembled at build time from individual TypeScript modules located under `src/commands/plan/templates/create/` and `src/commands/plan/templates/upsert/`. Each template SHALL be a separate source file exporting a single template module. The two kind-scoped collections SHALL be assembled into a dictionary keyed by template name. Templates SHALL be compiled into the published npm package; the running command SHALL NOT read template files from the filesystem at runtime.</statement>
  <rationale>Co-located, per-file modules give clear authoring boundaries and reviewable diffs. Two strictly separated kinds prevent semantically invalid cross-use (a plan-shaped template cannot be applied as a phase, and vice versa). Build-time bundling eliminates runtime filesystem dependencies and keeps the npm package self-contained.</rationale>
  <source>User</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Inspection</verification>
  <acceptance>
    <criteria>Given: the source tree. When: inspected. Then: every template is a separate file under `src/commands/plan/templates/create/` or `src/commands/plan/templates/upsert/`. Given: the running command. When: a template is rendered. Then: no filesystem read of the template source occurs. Given: an attempt to look up a create template name in the upsert collection (or vice versa). Then: the template is not found in that collection.</criteria>
  </acceptance>
</req>

### FR-PLAN-0034 Template Placeholder Substitution

<req id="FR-PLAN-0034" type="FR" level="System">
  <title>Placeholder syntax, parameter naming, and strict bidirectional matching</title>
  <statement>Templates SHALL use the placeholder syntax `[placeholder-name]` where `placeholder-name` is a kebab-case identifier. Each template SHALL declare the exact set of placeholder names it consumes.

Parameter naming SHALL be uniform across CLI, MCP, and the template engine: the name of each input parameter SHALL be identical to its corresponding placeholder name (without the brackets). The canonical form is kebab-case.

The render operation SHALL build a parameter dictionary keyed by placeholder name and value-substitute every occurrence of each declared placeholder in the template's JSON content. Matching SHALL be strict and bidirectional:

- If the template declares a placeholder for which no value is provided by the caller, the render SHALL fail with `missing_template_param`.
- If the caller provides a value for which no matching declared placeholder exists in the template, the render SHALL fail with `unexpected_template_param`.
- If the template's JSON content contains a placeholder token that is not in its declared set, the render SHALL fail with `unexpected_template_param`.

All input parameters for the template-using subcommands (FR-PLAN-0030, FR-PLAN-0031) SHALL be required. Substitution SHALL be literal string replacement; values SHALL NOT be re-interpreted or escaped beyond what JSON syntax requires to keep the rendered template a valid JSON document. Injection of caller-supplied steps via `phase-steps` is governed by FR-PLAN-0043 and is not part of placeholder substitution.</statement>
  <rationale>A single canonical name spanning CLI positionals, MCP input fields, and template placeholders eliminates translation layers, prevents drift, and makes mistakes self-evident. Strict bidirectional matching catches both caller errors (forgot a param) and template authoring errors (template uses a placeholder caller cannot supply), eliminating silent template misuse.</rationale>
  <source>User</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: a template declaring placeholders `[plan-name]` and `[plan-description]`. When: rendered with both values provided under those exact names. Then: every occurrence of each token is replaced literally; the result is valid JSON. Given: only one of the two declared placeholders is provided. Then: render fails with `missing_template_param`. Given: a value provided under a name that is not declared by the template. Then: render fails with `unexpected_template_param`. Given: the template contains a placeholder token in its JSON text that is not in its declared set. Then: render fails with `unexpected_template_param`. Given: a parameter delivered as a CLI positional and the same parameter delivered as an MCP named field. Then: both arrive at the template engine under the same kebab-case key and produce identical rendered output.</criteria>
  </acceptance>
</req>

### FR-PLAN-0035 Seed Create Template: for-orchestrator

<req id="FR-PLAN-0035" type="FR" level="System">
  <title>Seed create template `for-orchestrator`</title>
  <statement>The create-kind template collection (FR-PLAN-0033) SHALL include a template registered under the name `for-orchestrator`. The template SHALL declare the placeholders `[plan-name]` and `[plan-description]`. The template's JSON content SHALL be byte-equivalent to the canonical asset stored at `assets/templates/create-for-orchestrator.json` (relative to this requirements directory). The rendered output SHALL be a complete plan whose single phase `ph-prep` encodes the Rosetta orchestrator preparation steps — loading the `load-project-context`, `orchestration`, and `hitl` skills, then incorporating the active workflow's phases if one was user-invoked (the `rosetta` router skill is user-invoked only and SHALL NOT be requested by any template step; subagent-only prep step content is excluded). The template SHALL declare a one-line `produces` summary (FR-PLAN-0032) describing this rendered output.</statement>
  <rationale>An orchestrator that needs a fresh plan can bootstrap a Rosetta-compliant preparation phase deterministically without hand-authoring repetitive boilerplate. The canonical asset file makes the byte-exact template content reviewable and version-controlled.</rationale>
  <source>User</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: list-templates. Then: the `create` array contains an entry with name="for-orchestrator", placeholders=["plan-name", "plan-description"], and a non-empty produces summary. Given: create-with-template invoked with this template and both required values. Then: the resulting plan contains exactly one phase with id="ph-prep" whose steps match the canonical asset content with placeholders replaced. Given: the template JSON content as registered in code. When: byte-compared with `assets/templates/create-for-orchestrator.json`. Then: the two are byte-equivalent.</criteria>
  </acceptance>
</req>

### FR-PLAN-0036 Seed Upsert Template: for-subagent

<req id="FR-PLAN-0036" type="FR" level="System">
  <title>Seed upsert template `for-subagent`</title>
  <statement>The upsert-kind template collection (FR-PLAN-0033) SHALL include a template registered under the name `for-subagent`. The template SHALL declare the placeholders `[phase-id]`, `[phase-name]`, and `[phase-description]`. The template's JSON content SHALL be byte-equivalent to the canonical asset stored at `assets/templates/upsert-for-subagent.json` (relative to this requirements directory). The rendered output SHALL be a single phase whose step IDs are prefixed by `[phase-id]-s-` (e.g. `[phase-id]-s-read-docs`) so that the template can be upserted to multiple phases in the same plan without producing duplicate step IDs. The template SHALL declare a one-line `produces` summary (FR-PLAN-0032) describing this rendered output.</statement>
  <rationale>A subagent's prep phase content is consistent across most tasks; a registered template lets an orchestrator inject a Rosetta-compliant prep phase under any phase id deterministically. Step-id prefixing with `[phase-id]` preserves the plan-wide unique-id invariant (FR-PLAN-0001) under repeated use of the template.</rationale>
  <source>User</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: list-templates. Then: the `upsert` array contains an entry with name="for-subagent", placeholders=["phase-id", "phase-name", "phase-description"], and a non-empty produces summary. Given: upsert-with-template invoked with this template and all required values targeting a new phase id. Then: the plan gains a phase with the provided id, name, and description, and steps whose IDs begin with the provided phase id followed by `-s-`. Given: upsert-with-template invoked twice with different phase ids in the same plan. Then: no duplicate-id error occurs. Given: the template JSON content as registered in code. When: byte-compared with `assets/templates/upsert-for-subagent.json`. Then: the two are byte-equivalent.</criteria>
  </acceptance>
</req>

## File I/O

### FR-PLAN-0020 Plan File Storage

<req id="FR-PLAN-0020" type="FR" level="System">
  <title>Plan stored as local JSON file</title>
  <statement>Plans SHALL be stored as local JSON files. The plan file path is provided by the caller. Parent directories SHALL be created automatically if they don't exist. updated_at SHALL be set to current ISO8601 on every write operation.</statement>
  <rationale>From savePlan/loadPlan in JS.</rationale>
  <source>Sources</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: a deeply nested path. When: create is called. Then: all parent directories are created and file is written. Given: any write. Then: updated_at is refreshed.</criteria>
  </acceptance>
</req>

### FR-PLAN-0026 Plan File On-Disk Formatting

<req id="FR-PLAN-0026" type="FR" level="System">
  <title>Plan file written pretty-formatted for human readability</title>
  <statement>The plan file written to the filesystem SHALL be pretty-formatted with indentation suitable for human readability. This applies to the plan file and its backup files (FR-PLAN-0024) and is independent of the command output payload formatting governed by FR-SHRD-0008.</statement>
  <rationale>Humans review and edit plan files manually; pretty formatting supports inspection, code review, and diff readability without affecting machine consumption (parsers are insensitive to whitespace).</rationale>
  <source>User</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: any successful write of a plan file. When: the file is read back as text. Then: the JSON is multi-line with indentation. Given: a backup file produced by the write cycle. Then: the same formatting applies.</criteria>
  </acceptance>
</req>

### FR-PLAN-0024 Atomic Write with Mutex, Backup Chain, and Bounded Retry

<req id="FR-PLAN-0024" type="FR" level="System">
  <title>Atomic plan write with cross-process mutex, backup chain, and bounded retry</title>
  <statement>Every successful plan-file mutation SHALL execute the following cycle under cross-process mutual exclusion:

0. Acquire a cross-process exclusive mutex over the plan file. The mutex SHALL be implemented as an atomic-create primitive (e.g. `mkdir(2)` on a `<plan_file>.lock` directory, or an equivalent `O_CREAT|O_EXCL` file marker) — NOT as a rename or hardlink, both of which do not provide cross-process mutual exclusion (see "Concurrency primitive constraints" below). On EEXIST the writer SHALL back off briefly (jittered ~20 ms) and retry. A mutex held longer than 30 seconds SHALL be considered stale and MAY be reclaimed by another writer.
1. Read the current plan from the plan file (subject to FR-SHRD-0009 read resilience). A first write (no file exists at the path) has nothing to read: steps 3 and 5 are skipped and previous_version is null. plan create only ever performs a first write; when a file exists it fails under the mutex before any step that changes the filesystem (FR-PLAN-0010).
2. Apply the requested mutation in memory.
3. Compute the next backup name as `<plan_file>.bakNNN` where NNN is the lowest non-negative 3-digit-zero-padded integer greater than the highest existing matching backup index in the same directory.
4. Set the in-memory plan's `previous_version` field to the computed backup path.
5. Rename the plan file to the computed backup name. Inside the mutex this rename is contention-free and unambiguous (no other writer is in the cycle).
6. Write the new plan content to the plan file path. The on-disk format SHALL follow FR-PLAN-0026.
7. Prune backup files in the same directory so that no more than the configured retention count (default 5) remain. The most recent backups SHALL be kept; the oldest SHALL be deleted.
8. Release the mutex.

The cycle SHALL be wrapped in a bounded retry loop. Any failure within the cycle — including but not limited to mutex acquisition contention, a write error, or a post-mutation validation failure caused by a re-read race — SHALL restart the cycle from step 0 with a fresh mutex attempt and a fresh read. The retry loop SHALL NOT skip steps or attempt partial recovery. The retry loop SHALL be bounded to 50 attempts; on exhaustion the cycle SHALL return `backup_create_failed`.

**Concurrency primitive constraints (lessons learned, MUST NOT regress):**

- `fs.renameSync` (POSIX `rename(2)`) **overwrites** an existing destination silently. Two concurrent writers that pick the same `bakNNN` slot would both succeed and clobber each other's backup AND each other's just-written plan — a real, reproducible lost-write under multi-process load.
- `fs.linkSync` (POSIX `link(2)`) is atomic and fails with EEXIST on a taken destination, so it serializes claims of a specific destination name. It does NOT serialize the read-mutate-write cycle as a whole: two writers can both successfully hardlink the same source inode to two different bak names before either unlinks the source, after which the second writer's `unlinkSync` destroys the first writer's freshly-written inode — also a real, reproducible lost-write under multi-process load.
- Only an atomic-create primitive (mkdir of a lock directory, or O_CREAT|O_EXCL of a lock file) provides cross-process mutex semantics on POSIX without requiring an external service.

Implementations SHALL NOT use plain rename or plain hardlink as the cycle's exclusion primitive. A regression to either pattern SHALL be treated as a contract violation.</statement>
  <rationale>Multi-process AI agents legitimately write the same plan file concurrently (parallel subagents, retried tool calls). The cycle's prior incarnations using rename or hardlink were both proven to lose writes under real multi-process tests at modest concurrency (1/10 with rename, 3/30 with hardlink). A mkdir-based mutex serializes the cycle correctly, has no extra dependencies, and recovers from crashed holders via a stale-lock timeout. The `previous_version` field continues to form a backwards-traversable history that AI agents can use for recovery.</rationale>
  <source>User</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: a successful write to an existing file. When: the filesystem is inspected. Then: a new `<plan_file>.bakNNN` file exists containing the pre-write plan, and the plan file contains the post-write plan with previous_version pointing to that backup. Given: 6 successive successful writes with retention=5. Then: exactly 5 backups remain; the oldest has been deleted. Given: N concurrent processes (N ≥ 10) each performing one upsert against the same plan file. When: all complete. Then: every process that reports success has its mutation present in the final plan (no lost writes); the final plan is valid JSON; the bak chain is well-formed; retention is enforced. Given: a writer crashes while holding the lock and a new writer attempts the cycle after the stale-lock timeout. Then: the new writer reclaims the lock and proceeds. Given: mutex contention exhausts 50 attempts. Then: returns `backup_create_failed`. Given: any write to an existing file succeeds. Then: the plan's `previous_version` equals the path of the just-created backup.</criteria>
  </acceptance>
</req>

### FR-PLAN-0025 Concurrent Write Safety

<req id="FR-PLAN-0025" type="FR" level="System">
  <title>Safe concurrent writes</title>
  <statement>Plan file writes SHALL be safe under concurrent invocation. The concurrency mechanism for plan writes is the FR-PLAN-0024 cycle, which serializes writers with a cross-process mutex and recovers via bounded restart. The shared optimistic-concurrency function (FR-SHRD-0006) SHALL NOT be used for plan writes; FR-PLAN-0024 supersedes it for this surface. On retry exhaustion the error code is `backup_create_failed` (FR-PLAN-0024), not `concurrent_write_conflict`.</statement>
  <rationale>Parallel subagents write to the same plan file simultaneously. FR-PLAN-0024 provides stronger guarantees (atomic guard + backup chain + crash-recovery resilience) than optimistic re-read; using one mechanism prevents drift and ambiguity about which error code surfaces when writes contend.</rationale>
  <source>User</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: two concurrent upserts to the same plan file. When: both complete. Then: file is valid JSON, no data corruption, both mutations applied (one via restart). Given: the FR-PLAN-0024 cycle exhausts 50 attempts under sustained contention. Then: {error: "backup_create_failed"}. Given: any plan-file write path. When: inspected in source. Then: it routes through the FR-PLAN-0024 write cycle and does not call the FR-SHRD-0006 optimistic-concurrency function.</criteria>
  </acceptance>
</req>

## Error Handling

### FR-PLAN-0021 Structured Error Responses

<req id="FR-PLAN-0021" type="FR" level="System">
  <title>Known error codes</title>
  <statement>All plan errors SHALL be returned via the common output envelope (FR-ARCH-0011). Known error codes: plan_not_found (file missing), plan_file_corrupted (plan file exists but cannot be parsed as valid JSON), plan_already_exists (create or create-with-template targets a path where a file already exists — FR-PLAN-0010), target_not_found (unknown ID), invalid_target (entire_plan in update_status or move), invalid_status (bad status value), missing_new_status (status parameter absent in update_status), missing_id (phase or step without a non-empty id), phase_not_found (step targeting nonexistent phase), phase_status_is_derived (update_status targeting a phase with a status other than removed), cannot_remove_in_progress (update_status removed would remove an in_progress step — FR-PLAN-0046), cannot_move_in_progress (move targets an in_progress step — FR-PLAN-0045), dependency_order (move would contradict dependency order across phases — FR-PLAN-0045), missing_anchor (move without before or after — FR-PLAN-0045), conflicting_anchors (move with both before and after — FR-PLAN-0045), anchor_not_found (move anchor matches no step or phase — FR-PLAN-0045), kind_mismatch (move item and anchor are not both steps or both phases — FR-PLAN-0045), invalid_anchor (move anchor is the moved item or entire_plan — FR-PLAN-0045), missing_phase_id (new step without phase_id), missing_kind (new item without kind), invalid_kind (wrong kind value), immutable_id (patch attempts to change id), duplicate_id (non-unique IDs after mutation), unknown_dependency (depends_on references non-existent ID), dependency_cycle (circular dependency detected), size_limit_exceeded (constants violated), invalid_data (malformed data payload, or a field that breaks the FR-PLAN-0017 schema), missing_data (absent data payload), invalid_limit (negative limit in next), concurrent_write_conflict (optimistic retry exhausted on concurrent access), backup_create_failed (write cycle exhausted retries per FR-PLAN-0024), invalid_template (template name not found in the requested kind's collection — FR-PLAN-0030, FR-PLAN-0031), missing_template_param (template declares a placeholder for which no value was provided — FR-PLAN-0034), unexpected_template_param (caller provided a value with no matching declared placeholder, or template contains a placeholder token not in its declared set — FR-PLAN-0034), invalid_phase_steps (phase-steps is present but is not valid JSON or parses to a non-array value — FR-PLAN-0043), unknown_command (unrecognized subcommand — include_help=true, includes list of valid commands: create, next, update_status, show_status, query, upsert, create-with-template, upsert-with-template, list-templates, move).</statement>
  <rationale>Error codes from JS, Python, rosettify behaviors, atomic write cycle, and template subcommands.</rationale>
  <source>Sources</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Draft</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: each error scenario. When: triggered. Then: common envelope returned with ok=false and error field containing the code. Given: unknown_command error. Then: include_help=true and the commands list includes create-with-template, upsert-with-template, list-templates, and move.</criteria>
  </acceptance>
</req>

## Defaults and No-Args Behavior

### FR-PLAN-0022 No-Args Shows Help

<req id="FR-PLAN-0022" type="FR" level="System">
  <title>No subcommand returns help</title>
  <statement>When the plan run delegate is called with no subcommand, it SHALL return the plan help content (FR-PLAN-0016, FR-PLAN-0017, FR-PLAN-0018).</statement>
  <rationale>From plan_manager.js no-args behavior.</rationale>
  <source>Sources</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: plan invoked with no subcommand. When: run delegate executes. Then: returns help content including subcommands list, schema, and plan authoring guidance per FR-PLAN-0016/0017/0018.</criteria>
  </acceptance>
</req>

### FR-PLAN-0023 Unknown Subcommand

<req id="FR-PLAN-0023" type="FR" level="System">
  <title>Unknown subcommand returns error with help enrichment</title>
  <statement>When an unknown subcommand is provided to plan, the run delegate SHALL return {ok: false, error: "unknown_command: <cmd> | valid: create, next, update_status, show_status, query, upsert, create-with-template, upsert-with-template, list-templates, move", include_help: true}.</statement>
  <rationale>From plan_manager.js unknown command behavior. include_help triggers help enrichment per FR-ARCH-0012.</rationale>
  <source>Sources</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Approved</status>
  <verification>Test</verification>
  <acceptance>
    <criteria>Given: plan invoked with subcommand "explode". When: run delegate executes. Then: returns {ok: false, error: "unknown_command: explode | valid: create, next, update_status, show_status, query, upsert, create-with-template, upsert-with-template, list-templates, move", include_help: true}.</criteria>
  </acceptance>
</req>
