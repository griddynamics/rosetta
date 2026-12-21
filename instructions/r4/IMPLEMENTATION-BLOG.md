# Building rosetta-air

Local experiment on top of r3 `4df64f66`. The [strategic review](../../docs/reviews/R4-STRATEGIC-REVIEW.md) records the original proposal. Here is what changed while implementing it.

## I tried to delete the first meeting

R3's router committed the user to a whole workflow before knowing whether the workflow would help. Even a small task could inherit orchestration, three design alternatives and an approval sentence.

I gave [the entry skill](skills/rosetta/SKILL.md) permission to finish the job itself. The six other commands are shortcuts. Keep just the main folder if you want to test the smallest menu.

The first entry file was 623 words. Its seven skills and fourteen references totaled 5,456 words, including Markdown and metadata. For comparison, ten r3 files on one light coding path through design totaled 7,417 words. These are source counts. An agent may spend much more on reading the project, tools and retries. The experiment has to measure that separately.

## A missing finish line is usually our problem

Quick has no discovery phase to catch a vague request. It gets one explicit check. Can we tell whether the result worked? A test, a real example or an existing contract often answers this without involving the user.

When evidence runs out, offer a concrete choice and explain its consequence. A user who asks to fix a confusing page can choose what it should do. They shouldn't have to design a test suite. An answer can keep the task on Quick.

Standard and Thorough do this inside discovery. Carry the answer forward. A plan describes future proof. A verification request needs actual proof. Confusing the two would turn a planning request into unauthorized implementation.

## Some rules have to arrive before the first tool call

A hidden security preflight is useless if the agent has already read the target. The entry skill names the situations where the [guardrails](skills/rosetta/references/guardrails.md) and [security review](skills/rosetta/references/security.md) apply. R3's blanket restriction on direct access to higher environments survives, including read-only requests. Security review requires a clean scan for its scope. This package supplies no scanner.

Human approval stays attached to consequences and existing governance. Editing an isolated file within scope can proceed. Publishing the same file, changing an approved requirement or touching shared data is a separate decision. A preference cannot grant authority.

## Thorough can still be cheap

A prior contract test can challenge a change independently. A second model reading the first model's verdict can inherit the same mistake. Where a genuinely independent reviewer is required, the result stays pending until one is available.

I chose experimental defaults of zero helpers on Quick, at most one bounded helper on other routes without an expanded allowance, and a pause to diagnose after two failed attempts. Host permissions still apply. The counts cover the entire task. The [budget rules](skills/rosetta/references/budget.md) cannot meter a subscription or force a host to change models.

## Where the r3 rules went

| Concern | What survived |
|---|---|
| Questioning, HITL, deviation | Check evidence first. Ask about material choices. Hold the affected action. Preserve explicit approvals and scope. |
| Orchestration, personas, checklist | One writer per file, bounded briefs, unprimed independent review, evidence per outcome, recovery after interruption. |
| Coding, debugging, testing | Reproduction, cause before fix, isolated tests, external-only mocks, flag states, baseline evidence, validation on the affected surface. Project thresholds take precedence over default test targets. |
| Requirements, backlog, reverse engineering | Stable IDs, approval history, traceability, inferred rules separated from accepted ones. |
| QA, modernization, dependencies | Assertion-level gaps, real selectors, safe export retries, parity on identical fixtures, rollback and version checks. |
| Workspace, knowledge, self-improvement | Respect existing records. Save preferences on request where supported. Turn repeated mistakes into checks with failing and passing controls. |

I left out automatic setup, fixed staffing, template catalogs, vendor-specific procedures and the full Solr example library. R3 remains intact. The rosetta-air instructions run independently of r3. If an omitted detail causes a failure, capture the case before adding the smallest relevant rule.

## First trials

I gave fresh agents explicit skill paths and temporary projects. The first fixed shipping at exactly $50 on Quick. It used the entry file and three project files. Five boundary checks passed. I separately checked all 10,000 integer-cent amounts from 0 through 9,999.

The second used the creator shortcut to build a project verifier. It rejected duplicate IDs, accepted equal amounts with distinct IDs and treated missing, empty, malformed and invalid-ID inputs as incomplete. I reran all six checks successfully.

Four conversations were simulated. The agent asked one material question about expired invites, reused an existing 200-basket parity check, offered a smaller premium review and refused direct staging access. I clarified the planning boundary and retry rule during editing.

These trials exercised selected instructions. They did not test native skill discovery, model switching, real billing or the entire r3 catalog. [Trial prompts](TRIALS.md) cover the next comparisons.

## Terminal-town exposed a routing gap

The user invoked the skill alone, then described the game. The agent reported long simulation runs, a repair and a brief terminal session. Those checks mattered. They left one important question unanswered. Could a viewer actually see settlers gather, sit by the fire and sleep? The transcript supplied no evidence of inspected frames or of a final lint rerun. Standard can use a self-check. A second agent would not automatically answer either question.

The agent said it read no references. The entry skill allowed that. The six other commands also excluded themselves from Claude’s automatic discovery. Adding more optional pages would leave both problems intact.

Version 0.2.0 gives each reference a trigger, makes all seven skills discoverable and keeps the bare command active for the next goal. One SessionStart reminder covers plain requests when the host permits it. The hook cannot force the model to follow the playbook. The [replay](TRIALS.md#terminal-town-replay) checks what actually happened.

For greenfield work, offer missing tools once, then proceed. A tracker is a choice. A repeatable test can be part of the change. The state helper keeps personal choices out of team records and rejects permission settings. The visualizer now shows the startup reminder, required early check and new assets so a reader can distinguish flexible steps from obligations.

## 0.3.0 · Give the user a real choice

The second game trial reached the references and still went straight to code. Version 0.2.0 explicitly allowed that. An offer made while writing the program gave the user little chance to choose how to work.

For a new app with open choices, the first deliverable is now a brief recommendation. State what the user will see, one risk they might miss, how to check it, and which setup can wait. Offer a lean alternative and stop. Once the user chooses, keep the implementation autonomous. A request to proceed immediately, settled choices or a saved opt-out skips this pause.

Readiness, depth and spend answer different questions. A missing screen check can matter even for a small fix. A detailed plan can stay in one session. The [harness guide](skills/rosetta/references/harness.md) helps find the cheapest missing control. The visualizer marks the new-app question separately because the existing Orders example should still move directly to work.

The startup reminder and preference helper reinforce the decision. Neither intercepts writes. The [repeat trial](TRIALS.md#terminal-town-replay) must verify that the agent actually waits.

## 0.4.0 · One lookup delivers both guides

The third terminal-town run paused as intended. It suggested real screen checks but skipped the harness guide and preference lookup. A relevant link alone was too easy to overlook.

The entry skill now selects a read-only assessment before setup advice at any depth. The installed helper loads the workspace playbook and harness guide in the same call that checks preferences. It reports personal and team lookup failures separately. A broken team file must not erase a personal opt-out. The helper only looks for local markers. It cannot prove a harness works or that a team uses a tracker.

The six assessments are required. The recommendations depend on evidence. Deferring a tracker is useful advice when the user can see what would make tracking worthwhile. A short evidence line makes skipped lookups easier to spot. Routine fixes do not pay for this bundle.

The visualizer keeps the same decision point. Only the version label changed. Tests prove what the command returns when invoked. The live replay still needs to show whether the agent chooses that command and uses the guidance.

## 0.5.0 · Keep expertise available without loading it all

A UI change used to share a QA file with instructions for reconciling tickets and recovering partial exports. I moved those decisions into the relevant specialist guides. The ordinary interactive check now concentrates on what the user sees. A real terminal capture still matters.

We kept seven commands. The [catalog](skills/rosetta/catalog.md) lists 23 playbooks. Their names are also in the router so a common request can open its guide directly. The menu is for browsing and uncertain matches. The new [migration matrix](migration-notes/README.md) lives outside the runtime instructions. It covers the inventory and rule families. Individual rules still need scenario testing.

The cost tradeoff is visible in the files. The router went from 1,119 to 1,131 whitespace-separated words. A representative interactive feature path through the router, shared implementation checks and QA, including the new Feature playbook, went from 2,381 to 2,111 words. This comparison excludes setup, specialist branches, project files and tool output. It estimates reading material only. A task needing several specialties can read more.

### Isolated trials during development

- Shipping at exactly $50. The agent reported reading only the router and two project files. It reproduced the failure, corrected the inclusive threshold and checked both neighbors. An independent sweep passed all 10,000 cent values from 0 through 9,999.
- Export across pages plus API tests. The agent used Feature and API automation together. It also read readiness, preference, change, guardrail, scenario, API and case guidance. Six HTTP tests passed on rerun, including 125 paid IDs, the excluded order, invalid filters and unchanged pagination. The local listener required permission. This was an API fixture, so it did not demonstrate the visualiser's browser button.
- Empty terminal-town folder. The first turn used the bundled readiness lookup, covered six decisions and stopped for one answer. The folder remained empty. This trial covered kickoff only.

These were isolated agent trials against the checkout during iteration. They do not measure metered savings or prove selection in either installed host. The next comparison needs equivalent tasks, model, cache, permissions and acceptance checks.
