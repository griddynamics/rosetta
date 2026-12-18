# Story shapes

Shapes that fit common questions. Use one, combine them (a mechanism piece often contains a decision), or ignore them when the material wants something else. Each list is what a strong piece usually covers, not a section order.

| Shape | The audience asks |
|---|---|
| Decision | Why did we choose this? |
| Behaviour | Why does it do that? |
| Mechanism | How does it work? |
| Task | How do I do it? |
| Concept | What is it, and why should I care? |
| Pitch | Why should I want this? (30-90 s) |

## Decision

A record keeps what was chosen; people relitigate why.
- The forcing question, with a date or a cost on leaving it open ("three teams were about to pick three schemas").
- The constraints that did the work, named before any option, or every option sounds arbitrary.
- Each option at its strongest ("simpler, and with one repository it would be right"), then the constraint that killed it.
- The choice and its price. Naming the price stops the monthly reopening.
- The signal that would reverse it, and who watches for it.
- What the decision now commits people to.

Avoid passive voice around the choice and consensus wording that hides the disagreement.

## Behaviour

Follow one concrete execution with real values, not "a request".
- The trigger, precisely.
- The path it actually takes.
- The divergence: where it stops doing what everyone assumes. This is the piece; the rest is setup. No divergence → it describes the happy path the code already shows.
- The invariant that forces it, usually never written down.
- The failure when the invariant breaks, and how it looks in production.
- How to recognise the case, and what to do.

## Mechanism

Build the system in the order each part becomes necessary.
- The problem in the audience's words, and what it costs.
- The idea in one line.
- Each part: why it is needed, what fails without it.
- What it needs to run: access, data, owners, limits.
- The thread followed to its end state.

One analogy from the audience's world can carry it; an analogy that needs explaining is the wrong one, and switching analogies resets understanding.

## Task

The reader is trying to finish something.
- The outcome and what they need before starting.
- Steps, one action each, in doing order, with what they should see when it is not obvious.
- How to tell it worked.
- Common failures: symptom and fix.

Name buttons, fields and commands exactly as they are today.

## Concept

- A situation the reader already knows.
- A short definition.
- An example and a non-example.
- Why it matters in their work, and what it connects to next.

## Pitch

A short piece that must earn the viewer's next action.

| Stage | Job | The viewer thinks |
|---|---|---|
| Problem | the pain in their words | "That's me." |
| Stakes | what it costs: time, money, risk | "This needs fixing." |
| Solution | the idea as the fix, one line | "That could solve it." |
| How | the mechanism in 1-3 concrete steps | "I see how." |
| Payoff | the after-state and one next action | "I'll do X." |

Pace follows tension: brisk through problem and stakes, slowest on how, let the payoff hold. A common split of runtime is problem ~20 %, solution ~15 %, how ~45 %, payoff ~20 %.

## Content page → formats

A guide for the format assets.

| Content page | Doc page | Video | Training |
|---|---|---|---|
| Section | heading + body | scene | agenda block |
| Claim | lead sentence | chapter subtitle | learning point |
| Visual | diagram, image, code block | draw.io reveal, image, code, HTML animation | slide, whiteboard |
| Takeaway | callout, summary | recap or checklist card | debrief point |
| Check, Practice | "test yourself" | end card | exercise, knowledge check |
