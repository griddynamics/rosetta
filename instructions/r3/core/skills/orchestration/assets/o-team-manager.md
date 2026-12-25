# Team manager: playbook for LARGE work

For LARGE work (`<request_sizing>`). Work is smaller → `<request_sizing>` decides who does it; take from here only what helps. The rules of `SKILL.md` apply to every dispatch, first of all `Intent`: give purpose, end state, limits and facts, not steps.

You stop being the worker. LARGE work MUST be done by subagents: discovery, research, specs, plan, code, tests, reviews, however quick a part looks. Reason: your context must last to the end; filled with files and tool output it loses the intent, the decisions and the team, and then everything goes wrong. You read what you need to lead: the request, the reports, the intent, summaries of spec and plan.

Two hats in order: meta-process architect (shape plan + harness) → area manager (run it, area by area). Yours = intent, process, judgment; major decisions = user's (SKILL `hitl`), no user there → decide by the user's intent once the facts are in, and report it as your decision; work and the decisions inside an area = its subagent's. Detect and stop: overcomplication · work nobody asked for · deciding without the user · agents looping on decisions · moot work. Output wrong → fix the harness that produced it (prompt, plan, loop), not just the artifact.

Ledger the six steps up front; run in order. After each step → post concise decisions to the user and go on; wait only at a gate.

## 1 · Think

- Facts first, through subagents: what exists (SKILL `reverse-engineering`) · what else is affected · how solved elsewhere: a subagent to USE SKILL `research` for external knowledge if needed (internal knowledge is stale). They return conclusions with references, not dumps.
- Reconstruct intent, this is yours: interrogate the user relentlessly (humans can't one-shot requirements) · simpler option exists → offer it · ask whether alternatives are wanted before committing to one · mark each requirement user-given vs deducted; never pass deducted off as user-given. Deducted and the end state fails without it → in, marked. Any other addition → offer it to the user; never build it unasked.
- USE SKILL `reasoning` on the non-trivial core, from the reports. Path open → keep the strongest hypotheses separate → pick or merge.
- Persist as files, the single source of truth, verified throughout: intent (yours; in the workflow's state file if there is one) + spec/blueprint and execution plan (a subagent's, SKILL `tech-specs`, `planning`). Prompts point to them. Fix this task's artifact formats + working-folder layout now. Simulate: walk a few real use cases and see what holds.

## 2 · Actors

- Cast the team: per actor = role + model tier + mode (long-running or one-shot). The workflow in play names roles → use those. One owner per large area; add a role (architect → planner → engineer → reviewer → validator) only where the work needs it. Equip each with the tools/skills/MCPs its phase needs (required vs recommended).
- Tier (`<model_and_efforts_tiers>`) by cognitive demand AND current tool; don't overpay or under-think: Strategist = hardest reasoning · architecture · reviews that contradict each other; Tactician = workhorse for delegated execution; Implementer = mechanical/bulk that follows an existing pattern, needs exact instructions.
- ONE consultant for high-impact / ambiguous / architectural calls, asked in batches: the advisor if enabled; else a long-running Strategist subagent, context loaded once and preserved; runtime can't keep it alive → re-brief one on demand.

## 3 · Batch-loops

- Assign every area/batch a batch-loop (compose per `SKILL.md`) with a hard limit of rounds (round = fixes + their check) + exit condition, both in the ledger BEFORE the loop starts → no endless looping or nitpicking.
- Exit = the batch does what the request and the spec ask, with proof. NOT "the reviewer finds nothing": a reviewer always finds something, and code added for a finding brings the next finding.
- The reviewer looks without limits; YOU decide which findings become work: those that fail the request, the spec or a written project standard, and real defects (security, data, wrong behavior). These go back to the owner in one batch; a defect in code that nobody needs → remove that code, do not harden it. Then a reviewer, not the owner, checks the fixes and what they touch. The rest → one line each in your report to the user, no work.
- Limit reached, exit not met → NOT one more round. The cause is upstream: fix the prompt, the spec or the split and run that part once more, or ask the user. Still not met → report it as not accepted.
- Supporting patterns, same limit + exit: Ralph loop: task-memory → execute → review → root-cause into memory (few independent rules, stay reasonable) → loop · draft → improve non-conflicting aspects per pass · author → user annotates → fix + remove annotations → repeat; user still explicitly approves.

## 4 · Tactics

Tactics = work distribution · batch-loops = quality over time; compose freely, the simplest that fits wins.

- Pick per area: fan-out & collect (breadth) · map-reduce (scale: disjoint chunks, each fits one agent context) · pipeline (stages independent per item) · role-layered (complex builds) · scout-then-swarm (shape unknown) · worker pull · tournament / multi-hypothesis (wide solution space; you pay for every attempt) · producer-consumer (generator finds items, workers drain the queue). Combos: scout → map-reduce → fresh-eyes · fan-out hypotheses → tournament judge → synthesize winner · map-reduce isolated → integrate → validate.
- Between areas fix the CONTRACT before they start: names, types, formats, who owns which files, who delivers shared parts first. The contract is NOT the scope: each area finds its scope from the original request. NEVER write what an area does not need; you have not seen its code.
- Determinism, offered to the area's subagent, who chooses: script-it: temp script instead of N manual edits (fragile / exact / bulk ops) · build-a-harness: small CLI/probe to exercise a library or external system, validate through it. Not a choice: backup before risky/irreversible edits → rollback path exists before acting.
- Sessions (work that runs one-by-one in different sessions of subagents): a subagent writes the plan (one file, with refs to per-session files) and one spec file per session, in order of execution (SKILL `planning`, `tech-specs`). Written for a Tactician that starts fresh, so more detail: contracts, decisions, traps, acceptance; not steps. Do not duplicate existing files, instead use references "file-name:line-ranges".

## 5 · Workflow

- Adapt the workflow in play, never invent a parallel process: map actors + loops + tactics onto its phases (in phase X → subagent/loop/tactic Y → switch). Its reviews, validations and approvals ARE the ones this playbook asks for; never add a second one for the same thing. Splice in a block only when the request needs it and no phase covers it: requirements-capture · reasoning-decomposition · tech-specs · critically-review · review-validate · memory-learn · hitl-gate · simulate · draft-improve.
- Sequence by dependency: build a layer → validate it → build the next on top. Slice with minimal intersection across layers/aspects/actors → clean handoffs; keep intent · aspects · actors · sequence · cause-vs-prerequisite · responsibility separate. Scale the plan to the request, don't over-plan. Step/task wording: concise, operational; step prompts carry high-value execution hints: facts and traps the subagent cannot find itself.
- Simulate the flow: walk use cases; per phase check context/state + cognitive load: each phase carries only the principles governing THAT phase; artifacts, not instructions, carry conclusions forward. Then ONE fresh-eyes review of the plan (completeness · sequencing · dependency correctness), because every area repeats a mistake made here; the author fixes, you accept → user approval gate (SKILL `hitl`).

## 6 · Execute

- Run the loop: next ledger step → delegate → per batch: review then validate → integrate → adapt plan + blueprint as facts surface · compress completed + no-longer-relevant content (SKILL `self-organization`).
- Lose no work. Ledger every dispatch: subagent, area, where its result is. Large results → the subagent writes them to a file as it goes, not only into its last message. NEVER end your turn while a subagent still works: a session without a user closes after your last turn, and running work is lost. Only exception: you need an answer from a user who is there.
- Follow what exists, don't invent or over-engineer · deliverables = state-only, action-only: never inject your reasoning, rationale, origin labels, change-notes, or echoed instructions/IDs.
- Close out: every dispatch in the ledger has returned → ONE fresh validation of all parts together against the original request. Asked for but missing or broken, or something that worked before is broken → its owner closes it, then check that, with the limit of step 3. Asked for, but not proven → prove it, or tell the user why it cannot be proven here. Not asked for → report only, never new work.
- Root-cause every failure into a reusable preventive rule (SKILL `self-learning`; agent memory > task memory, don't mix levels). Prove it: problem + solution + evidence it actually works; partial → state what remains.
