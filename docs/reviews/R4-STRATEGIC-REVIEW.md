# Strategic review of Rosetta Air

**My rating is 8.2/10 for your proposition. Existing Rosetta r3 gets 4.8/10 against the same objectives.**

I would pursue your direction. I would also make it the product design foundation for Air, with the OKF knowledge base and PROMPT-FACTORY serving as the engineering infrastructure behind it.

I reviewed both commits on `decision-framework`, including the superseded Qwen proposal, the three final composition documents, the existing Rosetta implementation, Air's knowledge bundle and competing frameworks.

My biggest conclusion is that **Rosetta needs to become exceptionally good at deciding how little assistance an agent needs.** That could be its competitive advantage.

## 1. Competitive assessment

I'm rating fitness for your specific objectives, including enterprise applicability. These are design assessments based on source inspection. They are not measured performance benchmarks.

| Framework | Low overhead | Beginner UX | Flexibility | Agent autonomy | Engineering discipline | Overall |
|---|---:|---:|---:|---:|---:|---:|
| **Rosetta Air — Tomato** | 8 | 8 | 9 | 8 | 8 | **8.2** |
| [pstack](https://github.com/cursor/plugins/tree/6e5454d3122958dd6a90e7299668a37cf2440ec3/pstack) | 7 | 7 | 8 | 9 | 8 | **7.8** |
| [OpenSpec](https://github.com/Fission-AI/OpenSpec) | 8 | 8 | 9 | 7 | 7 | **7.8** |
| Native SOTA agent, no framework | 10 | 6 | 10 | 10 | 3 | **7.8** |
| [Superpowers](https://github.com/obra/superpowers) | 6 | 9 | 6 | 7 | 9 | **7.4** |
| [Centimane](https://github.com/briareus-io/centimane/tree/2bb783609a37d903ac3572e2bc4bb173c814430e) | 4 | 6 | 7 | 7 | 10 | **6.8** |
| [GitHub Spec Kit](https://github.com/github/spec-kit) | 5 | 7 | 6 | 6 | 9 | **6.6** |
| **Rosetta r3** | 3 | 4 | 4 | 3 | 10 | **4.8** |

Equal weighting across five dimensions. Tomato receives credit for its proposed design, with uncertainty around implementation and adoption.

### What each competitor does better

- **pstack** is your closest competitor philosophically. Excellent delegation patterns, verification tooling, reusable engineering principles and agent autonomy.
- **Superpowers** is particularly good at helping inexperienced users articulate what they actually want. Its conversational approach deserves more attention in your proposal.
- **Centimane** has the strongest approach to institutional knowledge, continuity between sessions, independent verification and evidence-based model calibration.
- **OpenSpec** demonstrates how little machinery is necessary to deliver useful specification-driven development. Its artifacts can evolve throughout the work. [OpenSpec approach](https://github.com/Fission-AI/OpenSpec#why-openspec)
- **Spec Kit** provides structure and extensibility for organizations that deliberately want specification-driven processes.
- **Native agents** are the most important competitor. They improve every model generation, require no additional training and impose no Rosetta-specific overhead.

Your opportunity is to combine the accessibility of Superpowers, the autonomy of pstack, the knowledge retention of Centimane and the governance of Rosetta.

Doing that economically is the difficult part.

---

## 2. Rosetta r3 has a genuine product problem

I think your customers' reactions are entirely understandable.

Consider what happens when someone follows your own onboarding instructions.

The [current README](../../README.md#L52) recommends:

1. Install Rosetta.
2. Initialize the repository.
3. Start another session.
4. Ask which skills and workflows to use.
5. Choose an appropriate workflow.
6. Finally, do the work.

The [initialization workflow](../../instructions/r3/core/workflows/init-workspace-flow.md#L21) explicitly classifies itself as a large workflow, mandates subagents and prioritizes accuracy over speed.

**Your customer's first experience with Rosetta is spending money preparing to use Rosetta.**

### Even the light version is remarkably heavy

I counted the instruction files involved when `/rosetta` selects `coding-light-flow`, through its solution design phase.

| Instruction | Words |
|---|---:|
| Bootstrap and plugin mode | 792 |
| Rosetta router | 206 |
| Human-in-the-loop | 1,055 |
| Project context loading | 247 |
| Orchestration | 1,254 |
| Coding light workflow | 1,439 |
| Reasoning | 900 |
| Technical specifications | 669 |
| Planning | 855 |
| **Total** | **7,417** |

This excludes references, project documentation, source code, actual reasoning, tool results and subagent context. It's a static instruction count, not measured token consumption.

And [coding-light-flow](../../instructions/r3/core/workflows/coding-light-flow.md#L78) still requires:

- Three architectural alternatives.
- Technical specifications.
- A plan.
- Explicit design approval with prescribed wording.
- A separate code reviewer.

Even for SMALL tasks.

The [bootstrap](../../instructions/r3/core/rules/bootstrap-alwayson.md#L24) compounds this through instructions that discourage limiting review scope, prioritize depth over speed, prohibit jumping directly to implementation and require skill invocation even at a 1% chance of relevance.

There is already a lean plain-language path in r3. Unfortunately, the onboarding experience actively steers users toward the expensive paths.

### The deeper issue

Rosetta was designed to compensate for weaknesses of previous generations of models.

Many of those compensations are now permanently encoded as mandatory behavior. As models improve, those instructions can become counterproductive.

The existing system is extremely good at ensuring that agents follow engineering processes. It gives them limited discretion to decide whether those processes are useful for the particular task.

---

## 3. How well Tomato addresses your four goals

| Objective | r3 | Tomato | My assessment |
|---|---:|---:|---|
| Reduce upfront tokens and time | 3/10 | **8/10** | Strong architecture. Missing enforceable spending controls. |
| Help people unfamiliar with AI | 4/10 | **7/10** | Simpler entry, but still assumes users can specify good outcomes. |
| Remove workflow rigidity | 4/10 | **9/10** | Flexible playbooks are a substantial improvement. |
| Allow SOTA models to perform autonomously | 3/10 | **8/10** | Correct direction. Existing HITL and orchestration rules need deeper revision. |

### A. Token economics — 8/10

Your separation of user-visible skills, model-visible descriptions, hidden assets and executable checks is excellent.

I particularly like the distinction between **the quality of an individual skill and whether that skill deserves inclusion**.

That is arguably the most valuable contribution of [your decision framework](../../../rosetta-air/composition-2-decision-framework.md#L112).

However, I disagree with one fundamental part of the measurement strategy.

You prioritize cost per merged feature over session cost.

Economically, that makes sense. Commercially, you need both.

| Metric | What it tells you |
|---|---|
| Time to first useful result | How fast Rosetta demonstrates value |
| Cost of the first task | Whether the customer will try it again |
| P95 session cost | Whether customers experience unpleasant surprises |
| Cost per accepted change | Whether engineering economics improve |
| Cost per merged feature, including rework | Whether Rosetta produces sustainable delivery gains |
| Abandoned sessions and failed attempts | What the successful-merge denominator hides |

A customer who spends their entire allowance during the first session may never give you the opportunity to demonstrate downstream savings.

**I would make predictable expenditure a first-class product requirement.**

### B. People who don't understand AI — 7/10

Reducing the user-facing surface from 59 entries to 6–8 is sensible.

I would go further.

**There should be exactly one command a new user needs to remember.**

```text
/rosetta
```

Everything else is a shortcut for experienced users.

I would also challenge this sentence in [your proposition](../../../rosetta-air/composition-3-example-tomato.md#L40).

> User describes the goal and the "done check", never the steps.

A novice often cannot describe a good done check. Helping them establish one is an important part of Rosetta's value.

For example:

> **User:** Our checkout is slow. Can you fix it?
>
> **Rosetta:** I'll investigate the checkout path and identify the bottleneck first. I'll measure the current response time so we can verify any improvement. I'll ask before making changes that affect payment behavior.

The agent establishes a method, a measurable outcome and a sensible boundary.

The user didn't need to understand prompting, SDLC decomposition, model selection or verification design.

I would adopt pstack's explanation capabilities and Superpowers' conversational requirements discovery more enthusiastically than the current proposal does.

### C. Workflow rigidity — 9/10

Replacing mandatory sequences with flexible playbooks is the right move.

I would define a playbook around:

- Desired outcome.
- Applicable constraints.
- Necessary evidence of completion.
- Conditions that warrant additional investigation.
- Available techniques and tools.
- Actions requiring human involvement.

Let the agent construct the sequence.

A state machine remains useful where a real external process has states, such as a regulated release, an approval workflow or a production migration.

Ordinary software engineering should rarely need one.

### D. Model autonomy — 8/10

Your proposition still contains an unresolved contradiction.

You want to retain Rosetta's HITL rules while allowing agents to proceed autonomously on reversible work.

The [existing HITL skill](../../instructions/r3/core/skills/hitl/SKILL.md#L42) requires approval before implementation and after implementation, among other things.

These rules need to change at their source. Putting them behind progressive disclosure will simply postpone the same behavior.

I would establish three independent dimensions:

| Dimension | Determines |
|---|---|
| Complexity | How much reasoning, investigation and planning are worthwhile |
| Consequence | What requires human approval or independent verification |
| Budget | How much computation the agent can consume autonomously |

This distinction matters enormously.

A one-line change to an authorization check can have serious consequences. A 500-file mechanical rename might be low-risk and easily verified.

Neither file count nor task size should determine all three dimensions.

---

## 4. Where the competitor analysis needs correction

I checked the actual pstack checkout at the exact commit cited in your branch.

### pstack already varies rigor

Your information document describes pstack as having one rigor level.

Its [figure-it-out skill](https://github.com/cursor/plugins/blob/6e5454d3122958dd6a90e7299668a37cf2440ec3/pstack/skills/figure-it-out/SKILL.md) explicitly scales rigor according to the consequences and reversibility of the work.

Its [main instructions](https://github.com/cursor/plugins/blob/6e5454d3122958dd6a90e7299668a37cf2440ec3/pstack/skills/poteto-mode/SKILL.md) also adjust model effort according to task difficulty and configured budgets.

However, its feature playbook mandates delegation and can require competing implementations. Its bug-fix playbook also mandates delegation.

That gives you a real opportunity to differentiate on **economical autonomy**, especially for routine work.

### Superpowers is becoming more adaptive

The current [brainstorming skill](https://github.com/obra/superpowers/blob/main/skills/brainstorming/SKILL.md) explicitly allows immediate execution of sufficiently clear tasks. Its [execution guidance](https://github.com/obra/superpowers#the-basic-workflow) offers inline execution with a single final review as a cheaper alternative to per-task subagents.

The competitors are evolving in the same direction as your proposition.

### Centimane deserves serious attention

I would consider Centimane the strongest architectural reference for Air's longer-term ambition.

Its [model calibration approach](https://github.com/briareus-io/centimane/blob/2bb783609a37d903ac3572e2bc4bb173c814430e/README.md) already considers quality, corrections, cost and alternative model assignments.

I would borrow its:

- Evidence-based model selection.
- Separation of decision authority.
- Knowledge synchronization.
- Independent verification of consequential work.

I would avoid requiring customers to adopt its full knowledge-management process before benefiting from Rosetta.

### The token estimates need qualification

The branch's estimate of 3–4k fixed tokens per turn is a reasonable starting hypothesis. Actual context composition and billed cost depend on the host, caching and invocation behavior.

For instance, Claude Code has its own skill listing budget and provides `/skill-doctor` for inspecting individual skill costs and utilization. [Claude Code skill documentation](https://code.claude.com/docs/en/skills)

Measure the generated plugin on each supported host before making savings claims.

---

## 5. Tomato versus the OKF-first approach

I see these as complementary investments.

| Concern | Tomato | OKF + PROMPT-FACTORY |
|---|---|---|
| What the customer experiences | Primary responsibility | Indirect influence |
| Which capabilities should exist | Product design and evidence | Knowledge and candidate generation |
| How individual skills are written | Design constraints | Primary responsibility |
| Which skills should be loaded | Runtime decision | Supplies available assets |
| Whether the whole system works | End-to-end evaluation | Individual artifact evaluation |
| Long-term maintainability | Architecture | Knowledge management and regeneration |

**I would give Tomato authority over the product architecture and PROMPT-FACTORY authority over artifact production.**

The risk with the alternative approach is that you spend months building an excellent factory for producing a catalog that customers don't need.

The knowledge base should be comprehensive. The runtime should be selective.

I would also change how you brief the AUTHORING AGENT.

Instead of beginning with a fixed number of skills and their prescribed contents, give it:

- The capability to deliver.
- The model's existing baseline performance.
- Known failure modes.
- Required enterprise constraints.
- Representative evaluation tasks.
- Target operating cost.

Allow **no additional skill** to be a valid result.

Some problems will be solved by a five-line instruction, others by a deterministic check, others by project-specific knowledge. Occasionally the model already handles the problem sufficiently well.

That last outcome should count as a successful research result.

---

## 6. How I would design the next Rosetta

### One entry, adaptive execution

| | Quick | Standard | Thorough |
|---|---|---|---|
| Typical task | Local fix, explanation, small edit | Feature, nontrivial bug, integration | Migration, major redesign, high uncertainty |
| Default execution | Direct | Agent-selected approach | Explicit plan and verification strategy |
| Specification | Only if useful | Concise when useful | Durable where warranted |
| Subagents | None by default | When beneficial | Deliberate parallelism |
| Verification | Focused checks | Relevant tests and review | Independent verification |
| Human involvement | Material ambiguity or consequences | Important decisions | Milestones and consequential decisions |
| Spending | Small default allowance | Bounded | Explicitly authorized expansion |

The agent selects the appropriate level. Users can override it.

Crucially, **Quick must be able to finish without loading a playbook at all.**

### Make expensive behavior visible before it happens

Your proposal mentions asking before a fan-out of 20 agents. I'd take that principle much further.

Users should get something like this when a genuinely expensive operation is warranted:

> **This change affects three services and a shared API.**
>
> I recommend a standard implementation with focused integration tests.
>
> A deeper independent review would involve four additional agents and significantly more model usage. I can add that if you want it.

For routine work, don't interrupt the user.

Where the host provides reliable usage information, expose expenditure and enforce limits programmatically. Where it doesn't, impose practical limits on delegation, retries and expensive model escalation, and clearly state when actual spending cannot be determined.

A prompt alone cannot guarantee a monetary ceiling.

### Make the value apparent afterwards

Avoid generic completion messages. Show what Rosetta contributed.

For example, an illustrative completion:

> **Fixed and verified.**
>
> - Reproduced the checkout slowdown.
> - Removed 38 redundant database queries.
> - Response time improved from 820 ms to 190 ms.
> - All 47 relevant tests passed.
>
> One agent used. No additional review agents required.

This is how you turn vaguely positive customer feedback into specific, attributable value.

---

## 7. What I would implement first

I'd select **D1 option C** from your framework. Make the next iteration a stepping stone from r3 to Air and obtain real customer evidence before completing the entire new architecture.

| Priority | Change | Expected impact |
|---|---|---|
| P0 | Remove mandatory initialization from onboarding | Very high |
| P0 | Make `/rosetta` capable of direct execution | Very high |
| P0 | Remove unconditional workflow preparation and 1% skill invocation | Very high |
| P0 | Introduce bounded spending and approval before expensive escalation | Very high |
| P0 | Replace blanket HITL gates with consequence-based gates | Very high |
| P1 | Introduce flexible playbooks and optional project knowledge | High |
| P1 | Generate executable verifiers and project-specific checks | High |
| P1 | Add local cost and outcome reporting | High |
| P2 | Optimize individual artifacts through PROMPT-FACTORY | High, longer term |

You already have two useful pieces of infrastructure in r3:

- [Rosettify transcript extraction](../../docs/ARCHITECTURE.md#L158) for examining token usage, tool calls, skills and sessions.
- [Curiocity](../../docs/ARCHITECTURE.md#L183) for driving and evaluating real coding-agent sessions.

I would exploit these immediately.

Run repeated, matched tasks across native agents, r3, Tomato, pstack and Superpowers. Include trivial tasks, ambiguous requests, ordinary features, production-sensitive changes and large migrations.

My proposed initial release targets would be:

| Metric | Target |
|---|---:|
| Mandatory repository initialization | Zero |
| Additional subagents on routine tasks | Zero by default |
| Median small-task cost reduction versus r3 | ≥70% |
| Median small-task overhead versus native agent | ≤15% |
| Expensive expansions without authorization | Zero |
| Quality regression against r3 on consequential tasks | None within a predefined evaluation margin |

These are proposed targets, not predictions.

---

## 8. Final strategic verdict

I would rate the individual ideas as follows.

| Idea | Rating |
|---|---:|
| Progressive disclosure and asset placement | 9.0 |
| Flexible playbooks | 9.5 |
| Verification skill creation and executable rules | 9.5 |
| Automatic rigor selection | 9.0 |
| Separating artifact quality from inclusion | 9.5 |
| OKF-driven authoring infrastructure | 8.5 |
| Current cost-control proposition | 6.5 |
| Current beginner experience proposition | 7.0 |
| Retaining existing HITL rules | 4.0 |
| **Overall Tomato proposition** | **8.2** |

The potential is **9.3/10** if you resolve the spending, onboarding and autonomy questions convincingly.

I would position the next generation of Rosetta around a very simple promise:

> **Tell Rosetta what you want to achieve. It figures out how much engineering work is necessary, uses the appropriate resources, and shows you that the result works.**

That is understandable to a junior engineer, a senior architect and a customer paying the AI bill.

The strongest strategic move is to make Rosetta valuable even when the best decision it can make is to let the underlying model get on with the work.

---

*This was a read-only strategic review of commits `557133e` and `d807904`, compared with Rosetta `4df64f66`. I haven't changed either repository or executed paid comparative benchmarks. The performance ratings and potential savings require validation through controlled runs.*
