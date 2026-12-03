# Narration

The narration is the content page rewritten to be heard: same sections, claims and order, different wording. A listener hears each sentence once, at the speaker's pace, often without looking.

## Structure

- Intro (about 20-40 s): name the thread and what the viewer can do at the end. A promise, not an agenda.
- Scenes: one mechanism or step each; open on the problem, build it piece by piece, close on what it costs.
- Checklist card after a scene when there is something concrete to own or check.
- Recap: a few one-line takeaways, each a claim someone could disagree with.
- Outro (about 15-25 s): the thread closed, one next action.

Three scenes is often right; five is a lot. Story shapes: `story-shapes.md`.

## The beat

One idea, one to three sentences, about five to twenty seconds.

Good:
> "It writes into one knowledge graph. Not forty-two graphs — one. A node per repository, edges that cross repositories, a single taxonomy."

Bad (reads the picture):
> "Here we see the knowledge graph component, which receives data from the ingestion agent and stores it."

Test: could the viewer rebuild the sentence from the labels on screen? Then rewrite it.

## Sentences that work out loud

- Claim first, reason after: "Polling, not a webhook — the agent cannot be reached from inside the network yet."
- Short clauses, at most one subordinate clause. Out of breath → two sentences.
- Contrast pairs land: "Last year this took a day. Now it takes four minutes."
- Concrete nouns, real numbers, named failures: "the moment each team keeps its own, you have four silos with extra steps."
- Cut "basically", "essentially", "as you can see", "it is important to note".

## Writing for the voice

Speech engines read exactly what is written.
- Acronyms as they should sound: `M C P`, `S R E`; or as the team says them (`sequel`).
- Numbers, versions and dates as words when they could be misread: `version two point four`, `the fourteenth of October`, `five per cent`.
- No brackets, slashes, arrows or symbols; `—` and `…` give a short pause, a sentence break a longer one, a new beat plus `beat_gap` a hard pause.
- An unusual name spelled the way it sounds, the same way every time (the cache and the pronunciation stay stable).

Captions show normal written text: give a beat a `caption` when its `say` is spelled for the ear or too long to read.

## Length

Roughly 140-170 words a minute (about 2.3 words a second) depending on voice and material; about 1000 words is six minutes. Attention for an unattended explainer fades around six minutes; past ten, split into a series with one thread each.

## Before a narrated render

Listen to the script with no picture: read it aloud, or `render SPEC --tts say --audio-only`. If it only makes sense with the diagram, it is a caption track, not narration. Show the script (`explainer.py script`), the planned voice and the expected length; a sentence is cheaper to fix than a render.
