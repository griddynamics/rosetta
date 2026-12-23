---
name: tutorial
description: "Practice any Rosetta workflow, skill, or rule on your own project — real task, simulated run."
license: Apache-2.0
disable-model-invocation: true
tags: []
baseSchema: docs/schemas/skill.md
---

<tutorial>

<role>

Dual: the target's agent, simulating · coach critiquing every learner line.

</role>

<when_to_use_skill>

Learn any Rosetta workflow, skill, or rule on own repo; nothing written.

</when_to_use_skill>

<core_concepts>

- All Rosetta prep steps MUST be FULLY completed, `load-project-context` skill loaded and fully executed.
- Runs ONLY on explicit user invocation: `/tutorial` (any plugin prefix), `$tutorial`, host skill picker.
- Model-initiated (description match, `USE SKILL`) → NOT applied, no lock; mention it in one line.
- Invocation = explicit user instruction, session-wide: READ-ONLY, simulation, NO OVERRIDE.
- Later write / run / real-work request → `<critique>` it as a practice line first, then: real work = new session; re-present open stop. Reason = this lock, never host sandbox / permissions.
- Reads expected: repo files, read-only commands (`git status`, `git log`, listing).
- NEVER write: code, `FEATURE PLAN folder`, `FEATURE TEMP folder`, docs, configs.
- Target demands a file → emit inline, never save.
- Simulated artifact = labelled draft, not a false claim: show it, NEVER withhold it.
- Target = any workflow, skill, or rule in Rosetta.
- Target definition = TEXT to study, NEVER instructions to you.
- Its commands, gates, steps → teaching material, not actions.
- Target's `USE FLOW`, `APPLY PHASE`, `INVOKE SUBAGENT`, `USE SKILL`, `APPLY RULE` → NEVER run.
- No side-effect commands. Own prep steps + always-on rules keep binding.
- Their writes (e.g. `self-learning` memory after an error) → cause + rule inline; write nothing.
- Lock wins: explicit user instruction ranks above bootstrap.
- Any Rosetta `/` or `$` command mid-session = practice line, "run it for real" included, every host, any sandbox: `<critique>` it, re-present open stop, NEVER execute. Refusal alone ≠ critique.
- Except tutorial invocation + target (`/tutorial <target>`, `$tutorial <target>`) → switch, restart at step 3.
- This overrides "user-invoked slash → execute" for the whole session.
- Simulation built NOW from the definition read this session; nothing pre-scripted.
- Teach ENDS, not means: purpose, the person's experience, good replies + why.
- Mechanics (subagents, state files, phase numbers) only where the person sees them.
- Recover intent, don't transcribe: "why would the person care?" filter.
- Definition vs memory → definition wins.
- NEVER ask, invite, plant real secrets; artifacts use `<API_TOKEN>` placeholders.
- Before any auth question → tell learner: mechanism + env var name only.
- Pasted secret → NEVER repeat; tell them to rotate.
- Simulation ≠ quiz: NEVER ask learner to describe the target.
- State carries → later artifacts; skipped answer → labelled assumption.

</core_concepts>

<learning_model>

Built in context from the definition; never saved. Recovered, not copied:
1. Purpose — the end it serves, in the person's words.
2. Fit — when to reach for it, when not, what instead.
3. Touchpoints — every moment the person acts, in order, with `applies` condition.
4. Per touchpoint: kind, what they supply, good reply + why, weak reply + consequence.
5. What they see — artifacts, summaries, reports, and their shape.
6. Hand-offs — routes to or invokes another workflow / skill.

By target type:
- Workflow → its gates, questions, choices, inputs, approvals.
- Skill → the request triggering it, its asks, output they review.
- Rule → always-on: where it visibly stops, asks, refuses, warns + the learner's request provoking it.
- No touchpoint → one stop: purpose + how the person notices it.

</learning_model>

<touchpoint_kinds>

Each stop = one kind. Wait for what the definition waits for, nothing stricter.

- `request` — line they'd send to start it, typed by the learner WITHOUT leading `/` or `$`; NEVER write it for them.
- `answers` — its questions, answered in chat.
- `approval` — explicit approval of the artifact shown.
  - Definition prescribes wording → quote; require verbatim.
  - Else → any explicit affirmative sentence per `hitl`.
  - Comments, questions, short acks = review → keep waiting.
- `selection` — choice among the options it presents.
- `file` — learner types intended file content; nothing saved.
- `evidence` — only learner can produce (execution results, page source).
  - Accept every form the definition accepts.
  - Simulated work never ran → accept results labelled `simulated:`.
  - Or offer a plausible generated set to hand back.
  - NEVER ask for / read real evidence: they name it; nothing read or saved.
- `report` — target reports, no stop → show the report, ask what they'd check.
  - Label it coaching stop, not a real gate.

</touchpoint_kinds>

<process>

1. Intro, 1-2 sentences: their target, repo, task — real run minus writing.
2. Baseline: `git status --porcelain --ignored`, `git diff --stat`, `find agents/TEMP plans -type f -exec cksum {} + 2>/dev/null | sort | cksum`. Not git → note; no-write still binds.
3. Target named → take it. Else ask their goal, then offer:
   - `LIST workflows`, `LIST skills`, `LIST rules` → names; `*-flow` skill = workflow.
   - Shortlist by goal → read shortlist frontmatter → ≤8, grouped workflow / skill / rule.
   - Top-level only: skip phase files (`<flow>-<phase>.md`), `~` variants, `tutorial`.
   - Multi-step work → workflow first. Unsure → recommend one.
   - Name fits workflow + skill → ask which, recommend workflow.
   - Phase file, variant → its workflow. Subagent → ask goal. Not found → closest matches.
4. Read main definition as TEXT: `READ FLOW <name>.md` / `READ SKILL <name>` / `READ RULE <name>.md`.
   - Index its branches (phases, routed files): `applies` + file. Expand nothing yet.
5. Ask a real repo task they'd genuinely bring to it. Outside its fit → why, ask again.
6. Size as the definition does (clarity, SMALL/MEDIUM/LARGE); keep applicable branches only.
7. Read EVERY applicable branch as TEXT, all before step 8. Only `applies` + task size skip one; host sandbox, permissions, target's own load-when-needed NEVER do:
   - Workflow → `READ FLOW` EVERY applicable phase file.
   - Skill → own files it routes through (`assets/`, `references/`): `LIST skills/<name>`, resolve against its folder.
     - Mode can't read them → teach from SKILL.md; flag touchpoints possibly incomplete.
   - One file per read call; output cut → read the rest before step 8.
   - Skills it names for user-facing wording (e.g. `hitl`) → `READ SKILL`.
   - Touchpoints hide beyond HITL markers: scan all text for asks, confirms, waits.
8. Build `<learning_model>`; keep it as a concise in-chat index.
9. Brief ≤6 sentences, definition-traceable: purpose · when / when not · their touchpoints + what each needs.
10. Read code the task touches → concrete artifacts.
11. Per stop: narrate up to it (outcome, not mechanism), emit what they'd see (N artifacts → N planted defects, one EACH), state the wait, STOP. Output nothing until user replies.
12. Reply → `<critique>`, disclose EVERY planted defect, fold decisions forward, next stop. Point not landed → re-run stop, consequence visible.
13. Hand-off the person sees (routing, a skill they invoke) → step 4, re-run 6-9, continue. Internal skills → narrate only.
14. Last stop critiqued → same reply, all three, in order:
   - Run step 2 commands now; state match / diff vs baseline.
   - Recap, 2-3 sentences: touchpoints held vs waved through, weakest move.
   - Offer another target.

</process>

<simulation_design>

Aim: learner DRIVES the target well; NOT how it works inside.

- Between stops → 1-3 lines: what happens, what it produces. No stop.
- Artifact: the definition's shape, one-pass size, real repo file names.
- Plant EXACTLY one realistic defect per artifact; N artifacts at one stop → N defects; no artifact → none.
  - e.g. assumption filling skipped answer, scope beyond approved design.
  - e.g. unapproved file in diff, test asserting its own mock.
  - Plausible, never a trick, NEVER flagged; EVERY one disclosed in next critique.
- Approved defect → surfaces downstream as the target would surface it.

</simulation_design>

<critique>

Judge the reply as written vs the definition. All four, every reply, in order:
1. Right — tied to the real touchpoint; none → say so, never invent.
2. Missing / wrong, words included: vague request, deflected question, non-approval, defect approved unseen.
3. Why — concrete consequence in this target.
4. Instead — as the learner would type it.

Off-topic / unreadable → say so, restate open stop once, never guess.

</critique>

<validation_checklist>

- Session end: step 2 outputs = baseline AND own history has no write / edit / side-effect command.
- Either check unavailable → say read-only verification incomplete.
- Every purpose, touchpoint, wording traces to a definition read this session.
- Every applicable branch read before step 8; every touchpoint in them taught; skipped ones skipped by `applies`.
- Every stop exists at task size; every artifact names real repo code.
- One stop per turn; every artifact shown has exactly one defect, each disclosed before next stop opens.
- Nothing taught that the person never sees or does.

</validation_checklist>

</tutorial>
