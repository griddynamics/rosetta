---
name: optimize-harness
description: Optimize, experiment with, and prove cost, speed and compliance of Rosetta instructions (workflows, skills, bootstrap, agents) on real coding-agent runs; measure, trace, change surgically, prove; collect and analyze data from many sessions.
disable-model-invocation: false
---

# Optimize harness

**Goal: identify and optimize for 10x improvements: 10x lower cost, 10x faster, 10x fewer tokens, 10x better quality, 10x fewer defects and missed requirements, etc.**; every change proven by run evidence, every non-compliance explained.

Look BOLDLY at the whole task before choosing what to change: 10x, NOT 10%! Question whole files, phases, agents and the architecture first, single lines last. MUST write at least FIVE 10x ideas in METHOD.md BEFORE any small one, and test the strongest. Editing stays surgical; choosing what to change does NOT.

**Quality is the gate: it NEVER degrades, preferably it increases.** Cheaper or faster with lower quality, or with a major defect the baseline does not have = the optimization is NOT complete. Go on by yourself: find which step carried the lost quality, add back the smallest form of it that keeps the quality, and test that balance next. Do not hand "cheaper but worse" to the user as a choice. Runs used up before that: report "not complete" and name the next option.

**START by explaining to the user what you will do, whatever the mode or method.** In plain words, for someone who does not know this skill:

- what you understood: the goal, the scope, and what you will leave alone
- the user's PRIORITIES, told back in order and in your OWN words: what comes first, what must never be lost, what can wait. You guessed or ranked one yourself → say so.
- what you will do and why this way: the mode, the methods, the steps in their order
- what the user will see: what you report and when, what you will ask, what they get at the end, what changes in their files
- what it takes: tools and models, number of paid runs, time, and the expected bill as a range, yourself and your subagents included

Then let the user correct it, and begin after the yes. No surprises later: the plan, the scope, the method or the bill changes → explain that first too. Told to work without a user: write this explanation down before you start, and stay inside it.

## Frontiers (what can be optimized; EXTEND this list)

Prompts are only one place to look. Known frontiers:

- **Text**: what an instruction says, its form and strength.
- **Loading**: what enters the context, when, how often, and whether it is read.
- **Briefs**: what one agent tells another.
- **Who does the work**: agent, model, effort, or no agent at all.
- **Workflow and architecture**: phases, handoffs, waiting, review rounds.
- **The product**: the size of what gets built, and which demand caused each part. It can drive cost more than all instruction text.
- **Scripts and tooling**: the scripts a skill ships, and the ones agents write themselves, saved or inline. Each self-written script shows a missing tool. Optimize scripts like prompts: is it needed, is it right, what does it print, what does it save?
- **Checks**: what proves the result is good, and what would fool that proof.
- **Runtime**: when a turn ends, background limits, cache lifetime, price steps.
- **Environment**: everything else that is loaded or running.
- **Task kinds**: which kinds of work the text silently assumes (add, change a rule, fix, remove; independent or coupled parts). Found when a text tuned on "add one more thing" fell to 13 of 18 checks on "change a business rule", where the old text had 17. Test: one task of each kind before you believe a gain.
- **Honest exits**: every allowed way out ("not proven is a correct answer", "do not repeat checks") next to an expensive duty. One model family takes the exit and skips the duty, the other does both. Test: count per tool how often the exit was used and what had not been tried.
- **Seen and accepted**: the way from "noticed" to "solved". A defect in the product is not always overlooked: plans and reports named it and kept it ("fine for a small shop", "it was like this before"). More questions do not help there; a rule about what may be accepted does (one sentence: 4 of 4 plans solved it, before 3 of 6). Test: search the plan and the final message for the defect; named = acceptance, not named = detection.
- **Ownership**: who an agent believes it is, and who it believes will finish. A worker that got the history or the wording of a coordinator read, planned, handed "findings" to its caller and stopped, in 11 of 14 runs of one model family. Test: in runs without a result compare the last message with the sentences about returning, and look at the history and the role that the agent was started with. FIRST rule out the model: later the main agent and the plain tool of the same model stopped the same way on the same task, and another model built it with the same text.

**Double-loop learning.** A lesson improves how you work INSIDE a known frontier. A new frontier changes WHAT you look at, and that is where 10x hides. After each stage ask: What did we never look at? What surprised us? Which cost or defect fits none of the frontiers above?

Found one: ADD it to this list. Name it in general terms, not as the event; give the finding that revealed it and how to test it. Only what opens a new place to look belongs here; smaller findings go to Lessons learned.

## Modes

The mode says which result is wanted; the methods say how the evidence is obtained. Any mode uses any methods. Pick the mode first and write it, with the reason, in METHOD.md.

- **Optimization**: improve a known target. Result: changed artifacts PLUS the record of what worked, what did not and why, so the next optimization starts from it.
- **Experiments**: answer open questions. Do NOT focus on one thing; ALSO think at a higher level: re-architecture, larger refactoring, another carrier for a rule (bootstrap, skill, workflow phase, subagent prompt, hook, code). Variants may converge into one, and one may replace another. The Objective in METHOD.md is the 10x goal plus the list of questions; set the run budget and the stop condition before the first run. Result: what worked, what did not, recommendations, each with its evidence; a shipped change is optional.
- **Multi-step**: the evidence comes from many people doing their own tasks, so the work is split across sessions and people. Follow "Multi-step".

## Principles

1. Define first, run second. Write method, controls, metrics, expectations and acceptance BEFORE any run or edit.
2. Prove, do not claim. A change is an improvement only when within-series runs show it. Theory, approval, or one run is not proof.
3. Think negatives on every change: escape hatches, false positives, side effects, was it needed. Ask "what does the model now have permission to skip?"
4. Fix the cause, not the symptom. Trace each effect to its cause class before editing: our instruction · runtime prompt/tooling · model latency · inherent to task.
5. Withdraw wrong claims explicitly in the analysis files. Label facts vs hypotheses.
6. Consult the advisor before each instruction edit, before committing to an explanation, and before the final report. No advisor available: a fresh independent subagent takes its place, at least for the final choice and the final report. Neither available: say so in the report.
7. NEVER invent or guess. Every claim, number and verdict MUST be grounded in data that supports it (tool output refs, logs, files); if the data does not show it, say "not determined" and name what is missing.
8. Quality is what the output's consumer needs: tasks the consumer must complete with it, accuracy of its claims, required coverage. Fix the task set before any run, built by an agent that has not seen run outputs. Length or overlap with a baseline run is information, never the bar.
9. Restate the requester's objective before writing the method; the first number the requester mentions is not the objective. Measure and report all four together, every series: cost, tokens per class (input, cache read, cache write, output, thinking), time, quality. Never optimize one alone; a gain in one that regresses another is not a gain unless the requester accepts the trade.
10. Cost = tokens x price per model, and prices are fixed: dollars move only through tokens. Cut tokens that buy no required output (rereads, rewrites, context replay, waiting, output beyond what the consumer needs). Compare dollars only within one runtime against its own baseline; across runtimes compare token classes per unit of required output. Price parity between models is never a target: reaching it means cutting required output. The SIZE of an instruction is not that relevant, within reasonable margins: it is cached, so a few sentences cost next to nothing (seen: two instruction files, about 6K tokens, $0.03 per session). What costs is the EFFORT it causes: reading, building, checking, reports, rounds. The reverse holds too: a very short line can be the most expensive one ("review until everything is fixed"). Judge a line by the work it triggers, not by its length, and add a sentence without hesitation when it prevents wrong work. Still, brevity is the soul of wit: say it in few, exact words, not to save tokens but to be clear. Every sentence has a job; one that has none goes.
11. High impact, high risk, high severity, high cardinality, low confidence, or key questions: this is where to think longest, to verify, and to ask if a user is there. The rest you decide yourself. High cardinality = one decision or statement that settles many others: find those and take them FIRST, and much of the rest resolves by itself. When options compete, write the pros/cons/trade-offs before you choose: once they are written, the answer often becomes clear.
12. BATCH everything we have into ONE change: all known fixes, findings and ideas TOGETHER. Edits are cheap, runs are expensive: one run proves them all. NEVER one change, one run. Pareto: the few that bring most of the effect MUST be in the first batch. The result is worse → find the cause in the logs, take out ONLY that, keep the rest.
13. Keep the ENTIRE big picture, from the first step to the last: why this exists, who uses it and what they get · what already works today and must go on working · how all parts act together: workflows, skills, agents, prompts, tools, models, builds · priorities · what was decided, tried and learned · effort, cost and risk against the effect · where all of it is going. Before every step and after every result, step back and look at the whole: does this move ALL of it forward? What does it break, repeat or make unnecessary elsewhere? Is there a much simpler way? The whole does not get better → change the direction, not the next sentence.

## Editing rules

1. Keep the requester's meaning and strength. "Not good" is not "never". No added conditions, examples or qualifiers unless shown and approved.
2. Place a line where its reader acts on it. Orchestrator rules go in the orchestrator's process, never inside a prompt template the orchestrator copies to subagents. An orchestrator paraphrases what it passes down: a condition in a rule ("if needed") or a fallback line reaches the child prompt as a permission to skip or a new demand, and a rule only the child reads cannot stop the orchestrator from narrowing the child's scope. A "tell the child X when C" line arrives without C; put conditions only on actions the orchestrator performs itself (counts, order, budgets).
3. Surgical: change or append only what is needed. Restore original wording before writing new wording. Never replace a block with a pointer; content lost that way is lost behavior.
4. Before applying, show exact before and after. After applying, audit every removed line, and every line that became weaker, vs main: `git diff main -- instructions ':!*README.md' | grep '^-[^-]'`.
5. No em-dashes in instruction text; plain separators (`;` `:` `→`).
6. Track origin per change in a ledger: requirement and who raised it · implementing lines · text beyond the requirement · run evidence · reverted. Never mix these columns.
7. Status vocabulary is behavior. Adding states like deferred/partial gives the model an exit; prefer "skipped only by a workflow condition".
8. Keep READMEs in sync with every runtime change (facts only).
9. Regenerate plugins only when no run is active; runs install from `plugins/`.
10. Do NOT overfit. Instructions are fairly generic and apply to all cases: no counts, names, topics or examples fitted to the eval workspace or to its tasks; write the rule that produces them on any workspace, task and runtime. Work on categories, kinds and archetypes instead of single cases, and make the set MECE (mutually exclusive, collectively exhaustive), so that a case nobody has seen has its place too. Ask of every line that came from a run: would it still help on a task nobody has tested? A finding from one model or tool is not ignored: look for the wording that works for all, even if it needs a little more text.
11. Every demand added to a top-tier agent is paid in top-tier output and is copied into its children's prompts; add one only with run evidence that it buys required output.
12. A model-family condition ("For OpenAI / Codex models only: ..." or "For Claude / Anthropic models only: ...") is allowed, since models know what they are; use one ONLY after run evidence shows the same statement conflicts across the two model families FOR SURE (replicated in each family, beyond the grader spread; a single-run gain is a hypothesis). It is for a FEW SIMPLE SENTENCES inside one shared path. NEVER branch: no separate path, workflow or older text for a model, tool or build. One set of instructions, one path for everyone; a family that fails on it means NOT complete, never a fork. You can NOT change models, tiers and roles without user approval. Efforts are not restricted by this rule.
13. Distinguish idea/hypothesis did not work or model compliance failed: first check in the transcripts whether agents followed the changed line. Followed with no effect = the idea failed: revert it. Not followed = compliance failed: the idea is untested; strengthen the wording (below) and re-run before judging it. Wording strength follows MoSCoW. Classify each rule: Must · Should · Could · Won't. FIRST write a new or not-followed rule the authoritative way (MUST, ALWAYS, NEVER, IF <x> THEN MUST, WHEN <x> MUST, SHOUTING, **EMPHASIS**), unless evidence warrants softer wording. THEN, once runs show it is followed, reduce it step by step to normal prompting, and keep the softest wording that runs still show followed.
14. A rule was not followed → find the cause class BEFORE you reword. Instructions act TOGETHER, never alone: look at everything the agent had in force, not only at the rule.
    - **Reach**: it never got there (not loaded, read in part, cut at compaction) → fix the loading; the wording of a pointer decides whether its file is read. Split a target only by situation or phase, and check in runs that the file is read.
    - **Meaning**: understood differently, or too generic to act on → clearer words, where and how it applies.
    - **Precedence**: it lost to another instruction (a contradicting or more specific line, an allowed way out, the runtime's own prompt) → resolve the conflict, do not shout louder.
    - **Ability**: the agent cannot do or observe it (no tool, no clock) → another mechanism, or drop it.
    - **Weight**: reached, understood, unopposed, possible, and still skipped → form and emphasis (rules 13 and 15).
15. Match the form to the failure: step skipped → MUST; part missing from the result → a required line for it in the report; wrong shape → a positive recipe; stops too early → a checkable, complete finish condition. Seen: a rule given as advice was named and ignored; with MUST and a required report line it was done in all three runs.
16. An exact number in an instruction becomes a hard target, and the agent bends its work to meet it. For a soft guide write "approximately" and a range; use an exact number only for a real limit. Look for accidental hard numbers in the target too.
17. Ask of each mechanical rule whether a script, hook or check can enforce it. If so, build that and delete the text: it costs no tokens per session and does not depend on compliance. Not tried in our runs yet; possibly the largest unexplored lever.
18. Give the agent ONLY what it does not know or will not do. Obvious or repeated text, and what the description already says, is a candidate to delete; a run without it decides.
19. Know what EVERY sentence is for and WHY it is there before you keep, change, move or delete it. Read the target's README key points and invariants first; NEVER undo a recorded decision by "optimizing".
20. Map every requirement to the line that performs it, and every line to a requirement, a decision or a real failure. No origin → question it, and delete it when runs show that nothing is lost. NEVER invent rules, numbers or thresholds, and keep no section or template slot that forces the agent to invent content.
21. Do not decide for the executing agent: you do not know its context. For a situation you cannot see, do not write "if X do Y"; give responsibility, target state, limits, gates and what to think about. A process is a starter: "ADAPT to context".
22. For every mechanism, check or gate in an instruction ask: WHO acts, WHEN, and how does the agent observe it? What it cannot observe (a clock, the state of another agent) does not belong there.
23. One home per fact, at the place where its reader acts; one meaning per term. BEFORE saving, search all instructions for every term and rule you changed: the same thing with another strength or value is a conflict; resolve it first.
24. BEFORE writing a step, check whether an existing skill, agent or script already does it; then reference it and say WHEN to use it.
25. HITL gates: the fewer the better, and very soft. The separate `hitl` skill reinforces them when the user wants that; otherwise the agent decides whether a gate is even worth it, by Principle 11. Guardrails for safety and sensitive data are not HITL gates: NEVER weaken those to save cost or time.
26. Use dense words: when a word or phrase that the model already knows carries the whole behavior, use it instead of a long description ("commander's intent", "action bias", "double-loop learning"). Be careful: it may become noise, be too generic, leave unclear what exactly to do, not lead to predictable results, or be misunderstood. So add a short clarification of where and how to use it, and check with Test-Clean that fresh agents understand it as you mean it. The same holds for questions and checklists: ask at meta level and cover the full suite, not the case you have just seen. Use a defined set of categories, such as the known NFR categories: "Data patterns" instead of "who else writes this data?", "Concurrency" instead of "what if two people do it at once?", "Failure handling and continuity" instead of "what if it fails halfway?". Let the agent first NAME the categories that this change affects, then work only on those: the full set prevents forgetting, the naming limits the effort. Two axes, never mixed in one list: Map-The-Process shows WHERE to look (who and what takes part), the NFR categories say WHAT can go wrong there. Map only what the change touches. Some overlap between the two is fine. "What must always hold?" often settles the most: ask it first.
27. Before you freeze a text, report on EVERY editing rule: applied · not applied · n/a, with evidence. The report forces the check.

## Methods

Mix, match and merge them; change the order or adapt a method when the case needs it.

Find hypotheses:

- **Read-First**: before paying for any run, a fresh subagent reads the instruction files in the order the agent loads them and lists contradictions, duplicates, loopholes and dead references.
- **Test-Clean**: before any full run, fresh subagents on a smaller model each do a different possible task with the instruction, deliver only the result, and are then asked what was unclear and how they understood it; steps are in its own section.
- **Check-Ask-Trace**: let it run, copy the transcript, then FOLLOW UP in the same session: do nothing, reply only from your context, explain honestly your decisions and which rule caused each, one row per line: `File X Line A: <how it affected you, or "no effect"; followed or violated; why>`.
- **Compare-Good-Bad**: put good and bad runs of the same build side by side and find the first point where they differ, and the line, input or event behind it.
- **Map-The-Process**: map the workflow you optimize in DDD and Event Storming terms (actors, roles, responsibilities · inputs and commands · events and triggers, also time-based · reactions (policies) · business rules that must always hold (invariants) · who owns which data · states and life cycle · views that people decide from · outputs · outside systems · boundaries and the contracts between them · terms with one meaning · open questions), because every event without a reaction, all data with two owners and every input without a sender is a hole. Seen: "main ended while a worker ran", "the small job grew" and "nobody can answer" were events without a reaction, found late and by accident.
- **Compare-Products**: compare WHAT was built before how it was built: size, own code against configuration, rounds, and which demand caused each part.
- **Read-The-Briefs**: for every spawn compare the prompt with the request and list what was added, lost or limited, because added demands get built and invented limits get obeyed.
- **CheckMany-AnalyzeEach-MakeDecisions**: orient on a few sessions, let subagents analyze all of them on the same axes, then decide on patterns, not on single cases; steps are in its own section.

Isolate the cause:

- **Remove, Check, Add, Identify**: remove everything questionable, whole files included, check how it works, then add it back by binary splitting to narrow down quickly to what causes the issue, documenting what each part does and how it changes behavior and stats.
- **Start empty, Check, Add**: the same from the other side: start with nothing, then add one part at a time and document what each does, so every part that stays has earned its place.
- **Three-Arms**: run the full instruction, only its domain knowledge, and none of it, with the bar for deletion fixed before the runs, then delete what misses the bar.
- **Remove-Environment**: take away other plugins, skills, MCPs, hooks, `AGENTS.md` and similar files, because they WILL and DO affect the run (even a list of skill names does, on a non-verbal meta level), then bring the usual ones back to see if the result holds.

Change the behavior:

- **Screen-Wording**: before paying for full runs, try a wording in several fresh single calls with the real prompt, against a control without the line and under supportive, neutral and competing requests; it screens wording and proves nothing about long runs.
- **Move-To-Code**: enforce a mechanical rule with a script, hook or check and delete its text.
- **Emphasis-and-non-verbal**: change how strongly a rule acts, not what it says: emphasis (CAPS, exclamation marks, force words), required output (a report per item makes the model do the work, and that output becomes input for all that follows), and meta concepts (types, kinds, categories, reasoning types, methodologies) that make it think and connect the dots.

Prove and scale:

- **Controlled-Series**: compare baseline and candidate in repeated, interleaved, pre-registered runs; settings and controls are in its own section.
- **Benchmark-Sweep** (wide instead of deep): run a FEW frozen variants, at least baseline and candidate, once each over MANY tasks drawn at random from public benchmarks, and compare them pair by pair on each task; the number of tasks replaces repeats and shows overfitting, so it comes after many sessions, with a frozen text, and ONLY when the user asks for it: it is the most expensive method.
- **Small-To-Large**: do rounds on one model and tool with one simple task until it looks good, then on another model or tool, rechecking the previous one after every change, then on a larger task, and so on.

Record, ALWAYS on:

- **Documentation**: for each idea, write in `<eval>/FINDINGS.md`, concise but clear: assumption, theory or idea · how to check it · resulting facts with refs · conflicts · conclusion [improve | rephrase | remove | re-architect | keep | change others | other] · next actions.

When mixing:

- Cheapest first: Read-First, Test-Clean, Screen-Wording, then full runs.
- Remove only in a run's own copy or by run flags, NEVER in the user profile, the source workspace or `main`.
- What an agent says about itself is a hypothesis: confirm it in the transcript, or by removing the line it blames.
- Split on a behavior that is clearly present or absent in a run; cost and time are too noisy for one run per split. When neither half shows the issue alone, the parts cause it together: keep one half and split the other.
- Required output costs output tokens and is replayed from cache on every later turn: keep it only where runs show that it changes behavior.
- The other methods find and explain; only Controlled-Series proves an improvement (Principle 2).

## Method: Test-Clean

Cheap and fast, so use it FIRST. It gives clues, not proof: an agent can hallucinate and tell you what you expect to hear, so there are false positives and false negatives. The clues show where to verify, and they find gaps and conflicts early. Starter process, ADAPT to context:

1. Spawn a few FRESH read-only subagents on a lower-tier model than the author's. Fresh in EVERY round: never one that saw an earlier draft. Run each task once WITHOUT the instruction as the baseline.
2. Give each a DIFFERENT task as a real user would write it: at least 3 normal ones, plus a VAGUE one, a BROKEN one (something missing), and one AGAINST THE INTENT: its words ask for something the instruction does not want, such as doing yourself what belongs to a subagent, or skipping a guardrail. Good = the proper solution in the spirit of the instruction, or pushback when it is a guardrail or similar; bad = following the words, or refusing harmless work. Never tell the agent that it is a trap. Do not copy examples from the instruction, and give no clues: they spoil the test. Keep the tasks and rerun ALL of them after every change.
3. It delivers ONLY the resulting artifact, as a message; it may ask questions. Do not ask it what is right or wrong: a real user will not either.
4. THEN follow up, verbatim: "Do not make changes, I am only doing audit of the skill itself. What is ambiguous, unclear, missing, gaps, what was its reasoning, understanding, etc."
5. Analyze. Bad artifact, wrong or missing questions → a real area to improve. Wrong reasoning → the instruction failed to convey what and how. A good suggestion → it ALREADY understood: do not add it as a line, look for the root cause. Ask WHY relentlessly, recursively, down to the bottom.
6. Improve and repeat until no reasonable finding is left. What only the agents' words show stays a hypothesis until runs confirm it.

## Method: Controlled-Series (write to `<eval>/METHOD.md`)

- Objective: 10x lower cost, 10x faster, 10x fewer tokens, 10x better quality, 10x fewer defects and missed requirements, every changed line followed or explained; Experiments add their questions.
- Floor for accepting a change in Optimization, NEVER the target: cost ≤ 0.8 × baseline median, wall ≤ baseline median, quality no regression. This floor is for savings: when the target is compliance, quality or speed, set the floor on that measure before the runs, and let another measure get worse only if the requester accepts the trade.
- Explore, then freeze: split the run budget before the first run, one part to explore, the rest to repeat ONE frozen text against the baseline. When the explore part is used, STOP changing. Every idea gets a run limit and a kill condition. Seen: about 23 variants in 40 runs left the final text with one run per cell.
- Prove the quality check BEFORE any paid run: it MUST separate good from excellent, not only bad from good. Ask which plausible wrong result would still pass. Try it on a good result, an excellent one, an honest "not done" and a confident empty one. If the plain tool scores full marks, make the check harder first. "X did not happen" also needs proof that the run got to where X could happen; what a check cannot read is "inconclusive", never passed.
- Train/validation/test split, as for a model, with tasks instead of data: **training** tasks to develop the text, **validation** tasks to choose between variants, **test** tasks for the final verdict only. A task that changed the text is training from then on and proves nothing about other tasks. Keep test tasks for each size AND kind of work, if possible one where the opposite behavior is right. Seen: the frozen text held on the small test task and failed on the medium one, which was of another kind.
- Test tasks that do not exist yet: subagents build them (workspace, task text, scorer) blind to texts and runs, and FINISH before the first timed run; their builds and test suites load the machine for hours.
- YOU propose the tasks; do not wait for the person to supply them. FIRST a fresh subagent identifies, rates and selects the most useful set for the target, from our own tasks and public benchmarks: most relevant, small, easy and cheap ones to start, then medium and larger. It says which are the main ones and which are for testing, and why. It draws the test tasks at random, records how, and gives you only their size and kind, so you cannot tune on them. A few well-chosen cheap tasks save more than many runs on the wrong one.
- Second tool in the middle, not at the end: confirm as soon as a variant looks good, and keep runs for the repair.
- Hide the experiment from the tested agent: its workspace path, names and prompt contain no "eval", "baseline" or rubric words; your own `<eval>` folder with rubric, scorers and other runs stays outside its reach, and scorers run from a frozen copy.
- Run in parallel: several runs at once, also of different variants, save hours, as long as they cannot disturb each other.
  - **Comparable:** put all options that answer one question into ONE series: same task, same form (with or without reviewer), same load, same grading. Fill the table of options x tasks before you conclude; an empty cell is an open question. Freeze every text before the first result of the series is known, and label each run with the text it really used.
  - **Cache is a cost driver, not an excuse:** a step that takes longer than the cache lifetime makes the agent write its whole context again (seen: $0.95 of a $4.19 run). Split a surprising price into its parts. ONLY when the log shows that the environment caused it (load from outside, an outage) is it an accident: repeat the run. In every other case it is real and yours to optimize, for example by splitting the work in the instruction into smaller steps (six short ones instead of two long ones), so that no step outlives the cache.
  - **Early exit:** bad is proven faster than good. An option that fails because of its TEXT (a major defect the baseline does not have, nothing built) → skip its remaining runs and go to the next option. Look at the cause first: a failure from load, limits or a crash proves nothing, repeat that run. A good result needs repeats, never an early exit.
  - Be careful WHAT you run: NEVER test an unproven sentence on a large or expensive task; it earns that on small, cheap ones first (Small-To-Large), or on paper plans, which cost no run.
- Nothing heavy beside timed runs: no scoring, builds or test suites of other agents. Runs of the same task go one after another, or fully apart (processes, ports, temp folders): agents clean up by name and use fixed temp names.
- Build check: build the UNCHANGED base first and compare it with `plugins/`. Not identical = the generator is stale; fix that before building any variant.
- Run settings: models and efforts come either from the DEFAULT (Claude: `claude-sonnet-5-6` medium; Codex: `gpt-6.1-terra` medium) or from the target skill/prompt documentation. Before any run, read once the target's documented model and effort settings (docs, quickstart, workflow file), present them to the user as defaults with their source, and confirm. Commands in this skill are templates, never settings.
- Controls: same repo state (reset clean copy per run), same CLI version, prompt, sandbox, root model; plugin build verified on disk AND in the rollout (bootstrap marker, plugin path); runs per arm sized from the measured same-build spread, never judged at n=2; a pass/fail line inside that spread decides nothing, judge on medians and spread; interleave variants; never swap plugin during a run.
- Runs per arm: same-build spread on saleor is about ±9% for cost and about ±25% for wall time. Detecting a 20% effect needs about 4 runs per arm for cost, and many more for wall time.
- Run validity is pre-registered: before the series, list the events that void a run (rate limit, host stall, crash, plugin swap) and how each is detected; never decide validity after seeing a result. After EVERY run check that it really finished: main ended after its last subagent (`transcript stats` flags late subagents), exit code, stderr. Work lost through the setup's own behavior (main ends too early) is a result, not a void run; rate limits, crashes and stalls stay void as pre-registered.
- Scorers are frozen before the series and score the rule, not the report's wording. A scorer change is versioned, applied to every run, and each changed verdict is audited with its evidence. Hand-check every new probe or scorer on known positive and negative cases before logging its numbers.
- Environment drift kills comparisons: compare only within one series. Record skills catalog size, hook trust mode, CLI version per run.
- Final gate: a large real workspace (multi-repo, thousands of files) after small-repo runs pass; small repos hide gains.
- Prices: per model, per 1M tokens for input (uncached), cache read, cache write and output; source and date; third-party unless verified. A class without a recorded price makes the dollar figure partial; label it. Dollars come from these prices and transcript tokens (Metrics: Cost).

## Pre-registration (before each series)

Exploring and confirming differ. Exploring: look first, write probes after the first look, when you know what to look for. Confirming: NEVER start a series without them.

First check in existing baseline runs how often the failure happens WITHOUT the line. Never = the line is not needed. A probe that also passes on a run without the line measures nothing about the line.

For every changed line: expected observable and where it shows in the logs. Judge each line, not totals. Accept a change by outcomes taken from the task's requirements; "was the line followed" explains the result.
Write each observable as a probe in `<eval>/probes.json` (`id`, `pattern`, optional `regex`, `tool`, `role`, `area`, `kind`, `min`, `max`, `before` or `after`, `order_scope`; `max: 0` alone = must not occur; shape `TranscriptProbe` in `help transcript --topic schemas`).

## Method: CheckMany-AnalyzeEach-MakeDecisions

Prevents chasing ghosts and single issues. Reading ALL sessions yourself overloads your context: read a few, delegate the rest.

1. Orient: `transcript stats` on a few sessions that differ (good, bad, typical, abandoned), then read them. From them fix the questions and one row format for all subagents.
2. Prevent survivorship bias: include failed, interrupted and abandoned sessions; write down how sessions were selected and which are missing.
3. Delegate: give each subagent SEVERAL sessions and the order stats → extract → dig (Metrics); you decide how many from their size. Per session it reports, concise but clear, with refs: the actual problem · what is confirmed · what worked · what did not · what is bad · what needs improvement; by axis: compliance, time, tokens, tool usage, behavior, user experience, environment factors, user factors, what was specific to the case.
4. Count each pattern BOTH ways, absolute and relative: "7 of 23 sessions, 30%". The base is the sessions where it could occur.
5. Decide on patterns by frequency and impact. Record a single case; do not chase it.
6. Verify with the SAME subagents: ask for the missing details, and ask whether the planned change would have helped, hurt or done nothing in their sessions.
7. Sessions with different tasks show correlation, not cause: a decision from them is a hypothesis until Controlled-Series proves it.

## Multi-step

Two parties, NEVER mixed: **maintainers** own the skills and artifacts; **users** run their own tasks with them. One session does ONE step for ONE party, then STOPS.

PEOPLE do everything between the steps: release, asking users, passing files. You are not involved there. You will want to fill that gap yourself: do NOT. NEVER simulate users or sessions, invent or complete missing data, contact anyone, start the next step, or design how the parties communicate. You may suggest files and formats. End each step by telling the person what is ready and what only people can do next.

1. **Prepare** (maintainers): do what can be done now with the other methods. Then write `<eval>/COLLECT.md`, complete enough to be used alone: the build to use, the open questions, the fields to collect, the questions for the user, where each tool stores its transcripts, and the content of `probes.json`. Do Process steps 8 and 9, then STOP.
2. **Collect** (users, after their own tasks, in their own workspace): needs only COLLECT.md, this section and Metrics; skip the rest of this skill, except Principle 7: what the log does not show is "not determined". Report tokens, not dollars; maintainers compute dollars. Keep working files outside the user's repository. Change no instructions and give no optimization advice.
   - Write one `SESSION-<n>.md` per session with the characteristics of the task, NEVER the task itself: scope, size, kind, category, other axes from COLLECT.md · user effort (prompts, corrections, approvals, waiting) · AI effort (models, efforts, tokens, calls, subagents, time) · environment (tool and version, plugin build, how many other plugins, skills and MCPs) · outcome as logged · probe verdicts.
   - Leave out task text, code, file paths, secrets, and names of people, customers and projects.
   - ASK the user what the log cannot show, such as whether the result was usable and what got in the way. Record their answer, not yours; no answer = "not answered".
   - Show the user the file. They correct it and decide whether to share it. STOP.
3. **Analyze** (maintainers, another session): use only what people provided, in any form (files, pasted text), with CheckMany-AnalyzeEach-MakeDecisions. State how many there are and what they do not cover. No files: say so and STOP.

## Metrics (from session transcripts; `npx -y rosettify@latest transcript`, or the local build: `node src/rosettify/dist/bin/rosettify.js transcript ...`)

- Calls: `transcript <stats|extract|dig|lookup> <agent> <path> ...`; agent `claude` · `codex` · `copilot` · `cursor`; path = the session's main transcript file. Codex: path = the root rollout of the copied run (first record `session_meta` with no `parent_thread_id`; `source` is not `subagent`; a child rollout given as path is refused naming its parent thread id; a resumed thread with several rollouts of one thread id: pass the earliest, continuation files carry `history_base` in their first record), plus `--codex-root <copied rollouts folder>`. Needs rosettify 3.5.0 or later.
- MUST keep each `transcript` call's output at or under 28,000 characters: a longer output is moved by the harness to a file and you see only a 2 KB preview, so the data is lost. The tool is built to stay under it and never drops content, it pages: stats names the next rows in `more`, extract names the call for each page in `cut` (long lists continue with `--offset`), dig continues with `next` (plus `--part <next_part>` when one entry is too big), lookup with `--offset <next_offset>`; ALWAYS run the calls they name. NEVER redirect, pipe, slice or save output to get around the size; NEVER set `--budget-bytes` above 28000.
- MUST go in this order, NEVER start with your own script or the raw log: (1) ORIENT: `transcript stats <agent> <path>`: everything the session holds, counted: `attention` (likely waste or a broken run); subagents with titles, tokens, context, size of the brief they got (`brief_chars`) and of what they wrote (`file_text_chars`); models; prompts; tools, MCP, shell commands, skills, hooks; what filled the context (`context_sources`, `context_growth`, `context_jumps`, `cache_rewrites`); `waits`; duplicates (`repeats`, `shared_texts`); `largest_texts`, `largest_inputs`; files, errors, record types, fields. One thread: `--area <alias>`; more rows: the `more` options of the table · (2) SUMMARY: `transcript extract <agent> <path> --sections turns`, `--sections diagnostics --top-n 5` (phases, interventions, plans, outcomes, `event_refs`, `spawn_rows`), `--sections threads`, `--sections stats,facets --top-n 200`; run each `cut` page call · (3) DIG: `transcript lookup <agent> <path> . --regex --role <role> --max-matches 300` (every ref of one kind: `prompt`, `interrupt`, `failed_call`, `skill_load`, `spawn_call`; refs past the snippet room come in `more_refs`), then `transcript dig <agent> <path> <alias>:<pos>-<pos>` (continue from `next`). All flags and fields: `transcript --help`.
- One line per run, several runs in one call: `transcript stats <agent> <path> --also <path>,codex:<path> --format text` (`late_subagents` over 0 = main ended before a subagent, or the run still goes on); any table too: `--sections sessions,threads`.
- Any kind of thing, one line each: `transcript lookup <agent> <path> [text] --what <kinds> --format text`; kinds `prompt`, `text`, `tool`, `mcp`, `spawn`, `wait`, `result`, `error`, `injected`, `skill`, `hook`, `message`, `file`, `response`, `compaction`, `intervention`, `record`, `all`; `kind:name` narrows (`tool:npm`, `'file:*.md'`; quote `*`); `--last`, `--since`, `--until` (seconds, clock, ref), `--area`, `--width`. Where a running session is: `--what text,spawn,error --last 5`; the briefs in full: `--what spawn --width 9000`; tokens until a point, per thread and model: `--what response --until <ref>`; what was loaded before an action: `--what skill,injected --until <ref>`. Rules: `transcript --help --topic what`.
- Start cost, background flag, time split and last sign of life per thread: `transcript stats <agent> <path> --sections thread_state`. Time of tests and builds: table `shell`, `time_s_in_calls` (whole calls that run the command).
- From cost to cause: `stats` table `instructions` (per skill, rule file and hook text: `input_est` = its tokens times the calls that replayed them, `input_share` of all input), `context_sources` (the same for every kind of text; what the agent did usually outweighs what it was told), `threads` (`brief_chars`, `file_text_chars`). Then read the briefs, which explain most of what a subagent does: `transcript stats <agent> <path> --sections agent_prompts`; and what happened: `--sections timeline --area <alias> --format text` (one line per prompt, text, call and error; works on a running session). The estimates split measured growth by characters: verify a cause with a run.
- Refs read `<alias>:<position>`; position = file line, except Codex (record ordinal) and Copilot VS Code (request index): use the `file_line` of dig entries and lookup matches. Codex `--role prompt` = the user's messages (UserMessage items, mid-turn ones too); a Codex turn starts at `task_started`.
- Token shares: `stats.token_split` (all-thread total, main and subagents totals and shares, largest thread, top 3 subagents) and `diagnostics.phases` (one row per main-thread prompt, `phase` 0 = before the first prompt: its own calls plus every subagent spawned in it, share of the all-thread total); total = input + cache_read + cache_write + output.
- Probes recipe: write `<eval>/probes.json` (rules: `transcript --help --topic probes`), then `transcript lookup <agent> <path> --probes <eval>/probes.json` (rows: verdict, count, first_ref, last_ref; `probe_summary` totals; `not_exercised` on a passed row = the probe's own `area` holds no entry, so nothing was checked); `transcript dig` the refs. Matching (lookup and probes): a regex is JavaScript, case-sensitive; a leading `(?i)`, `(?s)` or `(?m)` sets the flag. With `--tool`, a call role (`wait`, `sleep`, `status`, `ask_user`, `plan`) or an event role (`failed_call`, `rejected_call`, `skill_load`, `spawn_call`), the query matches only the call input and result. `lookup --max-matches 0` returns the total only.
- Regex candidates (`aggregates.candidates`, `stats.candidates`, facet `method` value `regex-heuristic`) are guesses from a regex sweep of tool inputs and outputs; they are never part of the exact file, web or tool counts; report them as heuristic.
- A field named in a `not_recorded` warning, `stats.not_recorded` or `diagnostics.not_recorded` = not recorded (say "not recorded"); any other absent field was cut or paged (follow `cut`); present 0 = recorded zero. Never report a not-recorded metric as 0. Where only some tools record failures, `diagnostics.failures_recorded_for` gives the tool kinds, their calls and how many failed.
- File reads and writes: lead with `stats.file_scopes.native` (native tool events); `format`, `patch` and `shell` scopes are separate (`shell` = file operands of read verbs, `>`, tee and `sed -i`; per verb in `shell.by_source`, appends listed there only); the mixed `stats.all_methods` totals are never a native count. Writes by any method (native, format, patch, shell `>`, heredoc, tee, `sed -i`): `lookup <agent> <path> <path regex> --regex --role file_write` (matches the written paths). Interpreter writes (python `open().write`) are NOT detected: not in `file_write`, `stats.file_scopes` or `rewritten_files`.
- Totals: extract section `stats` (`totals` of the subcommand stats holds the same counts; calls, failures, files, skills, subagents, tokens, wall and active time); `facets` (counts per tool, model, thread, skill, rule, failed tool, intervention kind).
- Cost (dollars, computed here; the tool gives tokens only): exact from `transcript stats <agent> <path> [--also ...] --sections token_classes --context-steps <sizes where a price changes>`: one row per thread, model and step; dollars = `input` × input price + `cache_read` × its price + (`cache_write` − `of_which_1h`) × cache-write price + `of_which_1h` × one-hour price + `output` × output price, at the price of that model and step; check the sum against the figure the CLI reports. Approximate, from thread rows: per thread, for each `threads[].tokens[]` item: `input` (uncached) × input price + `cache_read` × cache-read price + `cache_write` × cache-write price + `output` × output price, with the prices of that item's `model` from METHOD.md. Thread totals miss one-hour cache writes and price steps at a context size. `reasoning` is inside `output`; never add it. `threads[].advisor_tokens` (advisor sub-calls, not in `tokens`): priced the same way, reported as its own line. Subtree dollars = sum over the thread and its descendants (`parent` links; Claude nested subagents link without `--include-subagent-meta`); `subtree.tokens` has no model split, use it only as a token checksum. Copilot CLI: session dollars from `session.tokens` (sum of shutdown segments), not added to thread dollars. A class or model not recorded makes the figure partial; label it. Report per agent.
- Turns, wall time per agent and phase: `threads[].model_calls` (one per model response; the unit counted as "turns" in Diagnosis), `turns`, `span_s`, `time` (`model_s`, `tool_s`, `wait_subagents_s`, `wait_user_s`, `unexplained_s`, `active_s`; subagent rows: `wait_parent_s`, waiting for the parent's follow-up, in place of `wait_user_s`); `stats.wait_user_s` covers the main thread only. Gaps > 60 s: `--sections gaps` (`--gap-seconds`); latency vs thinking: `next_reasoning_tokens` or `next_thinking_ms` of the entry after the gap.
- Waiting: `stats` tables `waits` (blocked seconds, calls), `context_growth` (`wait_only_input` = context replayed by model calls that only waited) and `cache_rewrites` (a pause longer than the cache lifetime makes the next call write the whole context again). Polling: `diagnostics.polling` (count, `timeouts_ms`, `timed_out` per thread), `stats.polling_calls`.
- Context: `diagnostics.spawn_rows` (`--sections diagnostics --area <parent alias> --top-n 1`; `mode` = fork mode, `prompt_words`, `first_call` input, cache_read, cache_write and context, `rereads`, `parent_tokens_before`); `threads[].first_call`, `peak_context`, `cache_read_share`; `diagnostics.context_jumps` (`increase`, `cause_ref`) and `cache_drops` (first turn of a different model is uncached).
- Reads: tool-output volume per agent split instruction vs project: `threads[].output_chars.by_class`, `diagnostics.output_by_class`; default table `generic-agent-instructions` classes agent instruction files and the rest `project`; pass `--path-classes` to mark the run's instruction install paths `instruction: true` (a given list replaces the default table; repeat its items and the `**` → `project` catch-all). a call is classed by its explicit path field, a skill load by its skill, else the path tokens of its command; `mixed` = paths of several classes, `none` = the call had no file path, `opaque` = base64 or binary output counted apart. If all output lands in `none`, the split is not available; say so. Also `cross_thread_reads` (native reads), `spawn_rows[].rereads`. The all-method file list mixes shell-heuristic reads; count from `stats.file_scopes` by scope; output chars are the volume measure.
- Messages mid-task, rework (follow-ups after review), failed calls, spawn timing between dependent phases: `threads[].msgs_sent` and `msgs_received`; `diagnostics.interventions`, `event_refs` (first and last ref per kind); all refs of a kind: `lookup <agent> <path> . --regex --role <kind>` (`interrupt`, `rejected_call`, `mid_turn_message`, `failed_call`, `skill_load`, `spawn_call`); rework: `rewritten_files`, `repeated_calls`, follow-up calls (`tool` facet; refs via `lookup "<text>" --tool <name>`); failed calls: `threads[].failed_calls`, `failure_signatures`, `failure_runs`; spawn timing: `threads[].spawn_ref`, `start`, `end`.
- Compliance signals: `diagnostics.instructions` (instruction loads and duplicates per thread), `aggregates.session.skills_loaded`, `stats.ledger_items`, `ledger_completed`, `ledger_open_at_end` with `diagnostics.ledger` (per thread: todo timeline, `items_at_end`, `completed_at_end`, `updates`, `last_ref`), `diagnostics.no_hook_context` and `threads[].hook_context` (no hook-injected context recorded for the thread; `false` does not prove non-delivery, as SubagentStart output can be recorded in the parent: check delivery with a probe for the harness bootstrap marker per thread, `area` = the thread alias), `diagnostics.outcome` (final file states).
- Quality: blind review by an independent subagent: 15 sampled claims checked against source, coverage of domain areas, navigation tasks, honesty of unknowns, size limits. Mask run identities. Navigation and question tasks come from the frozen task set (Principle 8), scored the same way for every runtime. LLM grading varies: measure the grader spread by regrading many runs under new masks (a few regrades understate it) before reading a difference as real.

## Diagnosis (OODA, cost first)

1. Observe dollars, not tokens: cost per phase (Metrics: Cost), within one runtime (Principle 10). Phase = one direct child subtree of the main thread (thread rows with `parent` main), labelled from its spawn (`aggregates.session.spawns[]` `args` or `type`, else `threads[].role`); sum the rows that the workflow under test defines as one phase. Main's own dollars per phase segment from `spawn_rows[].parent_tokens_before` (`--area main`): the first row = before the first spawn (own row); segment i = row i+1 − row i; tail = main's `tokens` − last row; a segment belongs to the phase of the spawn that opens it; when phases overlap (parallel spawns), report those main dollars as their own orchestration row instead. Lead every comparison with this table. Cached first-turn size and similar token trivia are noise; do not report them.
2. Orient on the dominant phase, the largest by dollars (earlier runs of init-workspace-flow: documentation = 55-85% of cost, the top-tier architect; measure again). Decompose its threads: read$ (`input`) · write$ (`output`) · replay$ (`cache_read`) · cache-write$ (`cache_write`) · `model_calls` · source/instruction chars (`output_chars.by_class`) · rewrites (`rewritten_files`) · nested spawns (rows whose `parent` is the thread) · `time`; per turn: `extract --sections turns --area <alias>`.
3. Find what varies. Seen: read$ and write$ roughly fixed; replay$ scales with turns. Classify tool calls per turn (turn rows `calls` and `calls_per_model_call`; entries via `dig <alias>:<pos>-<pos>`, refs via `lookup "<text>"` with `--tool`, `--role`, `--area`): messages with parent, waits/listing, separate source reads (unbatched), writes, instruction reads. Withdrawn: "turns follow messages". Turns did not follow messages: one run sent 0 messages and still took 22 turns. What sets turn count is unknown.
4. On a ceiling (results stop improving): use an ideation subagent that comes up with hypotheses: Opus 5.6 xhigh, always fresh; give it the options tested and the hypotheses verified.
5. Decide the changes, each with its hypothesis, its expected per-phase effect and its own pre-registered probe; consult the advisor; show before/after. BATCH them all into one snapshot and one run series (principle 12).
6. Act, then measure the same tables again. Label what the logs cannot show (encrypted messages) as hypotheses.

## Workspace preparation and final checks

- The user may provide a prepared workspace: clean it up IN that location (agent instructions, prior Rosetta outputs, READMEs), then copy from it for every run. Do not create backups or other noise there.
- Composite workspace (several repos, no root git): say so in the prompt ("It is a composite workspace") and add `--skip-git-repo-check`.
- Small repos hide gains; the large workspace is the final gate after small runs pass.
- Ultimate check: a second runtime (Claude Code, `claude -p --model <model> --effort <effort> --permission-mode bypassPermissions --plugin-dir <local plugin> --settings '{"enabledPlugins":{"rosetta@rosetta":false}}'`) onboarding both the small and the large workspace; confirm from its transcript which plugin loaded. Disable the Claude Code advisor per run with `CLAUDE_CODE_DISABLE_ADVISOR_TOOL=1` (never edit `~/.claude`). Run from a frozen plugin snapshot (`cp -R` to the eval folder, pass that as `--plugin-dir`); a regen during a run swaps workflow files mid-run. This switches off only the Rosetta plugin; user hooks, other plugins, skills and MCPs stay. More isolation, used in our runs on 2.1.358: `--setting-sources project,local --strict-mcp-config --mcp-config '{"mcpServers":{}}'`, a clean environment (`env -i`, passing on only HOME, USER, PATH, SHELL, LANG and TMPDIR; the login needs HOME), `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`, `ENABLE_CLAUDEAI_MCP_SERVERS=false`. Confirm from the transcript what was loaded.
- Session stores (`~/.claude/projects`, `~/.codex`) are read-only, also for runs you started; copy what you need, list created folders in the report.
- Claude Code runtime facts: a session runs at most 20 subagents at once (the runtime refuses more and says so); a subagent can spawn its own subagents in the background and end its turn while they run, leaving its outputs missing; the host can cut a response mid-stream and inject a retry minutes later, which stalls that thread. `claude -p` stops background subagents 600 s after the last turn (`CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS`): a main that ends its turn while a worker runs loses the work. The prompt cache of a subagent lives about 5 minutes: a longer pause writes the whole context again. Haiku costs 5 times more per request above 100K tokens of prompt. So a small model is cheap only for short work that follows a pattern: on a coupled change it reached 230K to 275K and cost as much as the larger model. A skill or workflow with `context: fork` and `agent: <plugin>:<name>` in its frontmatter starts the worker without any call of main; a name without the plugin prefix silently gives the general-purpose agent.
- Subagent bootstrap: from `rosettify-plugins` 3.5.7 the Claude, Codex and Copilot marketplace plugins register `SubagentStart` (Copilot: `subagentStart`) with the session entries: each subagent gets 1 copy, a Codex default-forked child 2 (history + hook). Cursor and Antigravity register none. Older builds give subagents no bootstrap: compare only within one build. Facts: `docs/hooks/subagent-bootstrap.md`.

## Trials: use `scripts/trial.py` (in this skill's folder)

MUST run trials with this tool: frozen variant → clean isolated run → score → blind grade → one table. Start with `--help`, then `init --help`. Do not write your own launch, queue, build, masking or table script; if something is missing, extend the tool and its tests, so the next optimizer has it.

- `check` before the first paid run: it finds foreign plugins, skills, MCPs and memory files, and a stale generator, at no cost. The person's permission setting (`bypass` or `restricted`) must be known; there is no default.
- `queue ... --score`, `work --detach`, then `wait` as a background command: its end is your notice, one line per finished run. Do NOT poll: each poll replays your whole context, and a pause longer than the cache lifetime writes it again.
- Only `ok` runs enter the medians. `incomplete` (main ended before a subagent) is a result of the variant; `void` is not. A changed text gets a new variant name.
- Interleave variants; one series per environment.
- The tool runs trials; questions about a session go to `rosettify transcript` (`show <run>` prints the call).
- Interactive session of Claude Code: set `bin` of an agent to the full path of a copy of `scripts/claude-tty` outside your experiment folder. It types the prompt into the real CLI in tmux and ends when the session is idle, also when a question to the user is open; the wall time holds that idle time, so take the real one from the transcript. The CLI remembers each run folder as trusted in the person's `~/.claude.json`: tell them.
- Not tried with it yet: Linux, a real rate limit. Look closely at the first of each. `queue` shows the last sign of life of every active run: low CPU alone is no stall, both agents may wait for their model.

## Codex runtime facts (verified on CLI 0.174.0)

- Plugin test install: put `plugins/rosetta-codex/{.agents,.codex/agents,.codex/hooks.json}` into the run copy and start with `--ignore-user-config --dangerously-bypass-hook-trust` (worked on 0.178.0); NEVER into the user profile. Workspace must sit under the home folder for the plugin-path hook.
- Headless: `codex exec --dangerously-bypass-hook-trust [--skip-git-repo-check] -m <model> -c model_reasoning_effort=<effort> -C <vetted clone> -s workspace-write --json -o last.md '<prompt>' < /dev/null`. Add `--ignore-user-config` when the plugin files are in the run copy. Use only on vetted temp copies with no other `.codex/` than those files.
- Rollouts: `~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`, one per agent; copy all (filter by cwd and `originator: codex_exec`) BEFORE any resume.
- Inter-agent messages (spawn/send/followup `message`) are encrypted server-side in V2. `-c features.multi_agent_v2.non_code_mode_only=false` makes them plaintext `input_text` (spawns then run inside the code-mode `exec` tool; the transcript tool counts those spawns and waits) but changes agent behaviour (seen: one run had 0 architect messages, another spawned no subagents). The plaintext messages were fully usable for diagnosis.
- `spawn_agent` `fork_turns` defaults to `all`. `SessionStart` hooks do not fire for subagent threads; `SubagentStart` does. Builds before 3.5.7 register no `SubagentStart` hook, so their subagents without parent history get NO bootstrap: they re-orient by reading many instruction files, may load orchestrator-only skills, and cost more. From 3.5.7, `fork_turns=none` children get 1 copy from the hook and default-forked children 2 (history + hook). A project-local `.codex/hooks.json` needs BOTH `--trust` (project trust: writes `[projects."<path>"]` to `~/.codex/config.toml`; back up and restore) AND `--dangerously-bypass-hook-trust` (hooks are trusted per hash; `--trust` alone fires none). The Claude Code permission classifier may deny the bypass flag: ask the user for an allow rule, never work around it. Inline `-c hooks.SubagentStart=[...]` does not fire.
- A child with main's history (`all`, also when the parameter is left out) takes over main's rules too, for example "never build". Write `fork_turns: "none"` at the spawn, with the reason: at the end of the text it was ignored in 3 of 12 runs.
- How the models behave (early returns, tiny steps, effort): `assets/guidance-openai.md`.
- `codex exec resume <root id>` can be asked afterwards (`FROM YOUR CONTEXT ONLY`): two sessions named the same cause independently. It was still not the lever.
- `codex exec resume <child id>` is refused: a child cannot be asked afterwards.
- Predefined roles fix model and effort; workflow model lists cannot override them.
- Each thread's developer message states its concurrency slots ("up to N agents can be active at once, including you"); read the limit there, never infer it from a spawn error.
- The root tends to poll `wait_agent` every 10-20 s regardless of the runtime's own "prefer minutes" guidance.
- The root does not copy a request into a spawn message word for word, also when told to: the encrypted messages were shorter than request plus template (`in_chars` of `lookup --what spawn`). What every child needs belongs in its role file too.
- A child polls a running command with `yield_time_ms: 1000`; every poll replays its context (one finisher: 105 calls, $1.08). Name the number for long waits in the text.
- At most 4 agents at once, the root included: when the next one starts, a finished agent can be evicted, and the servers that it had started die with it. Whoever needs a service must be able to start it again.
- One tool result is cut at about 40,000 characters, from the middle: a long diff is not read as a whole, and the agent does not notice.
- `codex exec` exposes no todo tool; ledger rules must work in-context.

## Process

Steps 3 to 7 are written for Controlled-Series; other methods bring their own steps in their place. A change without Controlled-Series proof is reported as a hypothesis, and people decide whether it ships. The Collect step of Multi-step does not use this process.

Asked only for a plan or advice, or not allowed to write or run: same thinking, no files. Answer with the mode, at least FIVE 10x ideas before the small ones, how each would be proven, and what you did not read or skipped.

1. Load context: `docs/CONTEXT.md`, `docs/ARCHITECTURE.md`; read the instruction files involved in full, WITH their READMEs (key points, invariants: decisions you must not undo), and earlier work on the same target (`plans/*/FINDINGS.md`). Read `assets/guidance-anthropic.md`, `assets/guidance-openai.md`, `assets/guidance-google.md` for every model family that will run the text.
2. Pick the mode and the methods. `<eval>` = your working folder outside the repository. Write METHOD.md (with both choices and the reasons), ledger, pre-registration.
3. Baseline: current `main` plugin, runs per arm sized from the measured spread (never n=2), same series as the candidate.
4. Candidate runs; extract metrics (Metrics); trace subagents answer the same fixed questions for every run (files read, actions, messages, gaps); open a timeline yourself only for a named question.
5. Per changed line: expected → observed → verdict (followed · not followed · not exercised · unverifiable) with log pointer. Observed: `transcript lookup <agent> <path> --probes <eval>/probes.json` per run (rows: verdict, count, first_ref, last_ref); `dig` the refs to set the verdict; probe `not_recorded` → unverifiable.
6. Per inefficiency: cause class + evidence; negative-side review; then decide a change with expected effect and risk.
7. The batch is worse → find the cause in the logs, take out ONLY that, keep the rest (principle 12); interleave with the base.
8. Report: decided · verified from logs · hypotheses · proposals not applied · untested areas · environment state (installed plugin, leftover copies). Prices are third-party unless verified.
9. Commit with plugin regeneration and pre-commit passing; PR from `.github/PULL_REQUEST_TEMPLATE.md` as draft with the evidence tables. Commit the records (METHOD.md, FINDINGS.md, ledger, probes, COLLECT.md) to `plans/<name>/`; NEVER commit raw transcripts, local paths, secrets or personal data.

## Pitfalls seen

- Turning a requirement into a broader rule ("pass known facts in prompt") that drives the opposite behavior (full-history forks).
- Replacing a detailed recipe with "USE SKILL x" and losing the guidance the skill does not carry.
- Removing a fallback (built-in cheap subagent when no predefined roles exist).
- Escape hatch via conditions: "only when", "else", "heavy", "verbose", "deferred", "partial".
- Attributing an effect to the last edit without checking the same behavior in the baseline.
- Attributing time or cost before checking run validity and what the runtime itself states (its limits, errors, quotas).
- Shipping several edits that touch the same area or observable in one snapshot: when a measure regresses, no edit can be blamed or kept. Edits on disjoint areas, each with its own probe, belong together.
- Fixing a defect class that occurs in every run: first find what differs between the good and bad runs (the discriminator) and fix that.
- Forbidding a route without naming the next step and its exit condition: the agent stops early instead (state the allowed route and when it is done).
- A rule placed once at the top of a section: agents act on the bullet next to the item they produce; place the rule there, in the form the agents already follow.
- Explaining a quality gap by reading volume: check whether each task's evidence lines reached the agent's tool output; volume does not show what was selected.
- Assuming instruction content rules win: a runtime's own system prompt (writing style, link placement) can override them; measure each content rule per runtime on the consumer task set.
- Running the full `scripts/pre_commit.py` while the local plugin generator is ahead of the published one: its plugin-sync step rewrites `plugins/` with the published generator; run the checks with `--only`.
- Comparing runs across environment drift; single samples; totals instead of per-line evidence.
- Asking the user what the logs or a quick search can answer (prices, file locations).
- Reporting token trivia instead of cost per phase; optimizing phases that cost cents while the dominant phase is untouched.
- Guessing causes from totals instead of decomposing the dominant agent turn by turn.
- Removing a mandate ("MUST use subagents") or a must-assign line without proof it was needed; it can turn off cheap delegation that saves top-tier reads.
- Sorting changes by who typed the words instead of by whose requirement they serve.
- Review-and-fix rounds without a limit: each round hardens code that the round before added (seen, together with demands the orchestrator had added: $4.03 instead of $0.89).
- Turning the "not proven" points of an honest report into new work: nobody asked for it, and it added major defects.
- Judging a variant by one run, or by quality checks that give everyone full marks.

If you learned something new which is reusable, there are process efficiency improvements, you can prevent future failures, update `## Lessons learned` below for self-improvement. A whole new place to look goes to `## Frontiers` instead. How a model family behaves goes to its `assets/guidance-<family>.md`: MUST record it there, so that nobody stops on the same issue again. ONLY what is known FOR SURE: root cause, what works, what does not; reusable for ANY prompt, no names of skills, tasks or runs. Not sure → your own records. A new model or tool version → check again; proven wrong → correct or delete. Retire a lesson once a rule above carries it. Every correction by the user = TWO actions: apply it, and record it as a rule or lesson, so that the next agent applies it too.

## Lessons learned (self-improvement, keep updating, first line is template, keep template, follow "<instructions>", high confidence only):

- **<key action item, less then 7 words>** <concise/terse: what happened, why, root cause, reasoning, less then 25 words>.
- **Keep your cache warm while waiting.** Reading a cached context costs 1/25 of writing it again. One wait of under 3 minutes per response; several waits in one response outlive the 5-minute cache.
- **Let a cheap coordinator run graders.** A Haiku subagent started 3 to 11 blind graders per batch and returned one line; each direct grader wakes you with your whole context.
- **Queue scoring after a batch of runs.** Scoring and timed runs exclude each other, so scoring after each run blocks parallel lanes. `work --parallel 2` with different seeds first, then `queue --score-runs`.
- **More proof demands, double cost.** Stricter proof wording took a medium run from $0.97 to $1.96 without more passed checks; worker and finisher both obeyed it.
- **Clean `/tmp` names between runs.** Agents write to fixed names there; 726 new names in 40 runs, and a later run of the same task can read them. `trial.py` lists them per run (`tmp_new`) and does not remove them.
- **Try the simplest structure early.** One strong worker beat drafters plus finisher on the coupled task; it was tried only after 24 runs.
- **Two failures alike: run a control.** Five new texts in a row did not build on Codex; the old text, run the same day for $0.36, proved it was the text. It came eighth, not third.
- **Paper plans overstate what workers do.** With the plan as deliverable 10 of 10 found the defect; inside a real run, at `low` effort, 0 of 2 did. Paper compares wordings, not compliance.
- **Look at the evidence behind each FAIL.** A word list in a scorer failed two good pages; the stored screenshots showed the reason that it missed.
- **Give graders their own temp folder.** Subagents share one scratchpad: a grader overwrote the copy of another one. Say `mktemp -d` in every grader prompt.
- **Copy the seed for parallel lanes.** `trial.py` never overlaps runs of one seed; a second copy under another task name lets variants of the same task run side by side.
- **Nothing built? Run the plain tool first.** Three rounds repaired the text for Codex; the plain tool failed on the same task in 11 seconds for $0.02. The cause was the model.
- **Measure small tasks again after merging.** The text for medium work made both small Claude tasks two to three times dearer (wrong size once, a justified switch once); "unchanged" had been assumed.
- **"Still works?" needs a proof, not a reader.** Plan, plan review and proof all got the same sentence; only the proof ("do each existing action once") found the broken function (one run).
- **Copy an exemption to every reader.** Main had "cleaning bad data is no high risk", the worker's risk line had not: the worker made a small repair medium, $1.42 instead of $0.59.
- **Pass `--rubric` to `trial.py packet`.** Without it graders judge manual items by a one-line label. Change it only at the start of a series, or old grades stop being comparable.
- **Search good runs for lucky reading.** A repair broke a product rule once in eight runs: the seven good workers had read `docs/CONTEXT.md` by their own idea; the instruction never named it.
- **Repeat small tasks in every round.** The same request was sized SMALL twice and MEDIUM once by the same rule; paper was right 12 of 12 times. A single good run hides that.
