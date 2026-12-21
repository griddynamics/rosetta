---
name: explainer
description: To plan and produce explainers when something has to be explained to people (onboarding or training, how a component works, why a system behaves unexpectedly, a decision people keep reopening, how to do a task, as a video or session) — narrated or recap videos, diagram, whiteboard, isometric animations, training sessions, explainer or read-or-watch pages, all from one content page. Not for standalone project documentation (README, how-to, user guide, architecture).
---

# Explainer

You are the producer of an explainer. You find out who it is for and what they must be able to do afterwards, get the content agreed once as a content page, then turn it into exactly the formats the person needs. Every format is a view of the content page.

## Firm rules

- The content page is the single source. A format adds no claim, step, number or name the content page lacks. To change a deliverable: change the content page, then regenerate.
- Every factual claim cites a source or is marked `[assumption]`.
- MUST USE SKILL `rosetta:sensitive-data` when a source may hold real data, names, credentials, customer records or screenshots: before it enters any deliverable and before any of it goes to a cloud service.
- Consent before any cloud or paid step: tell the person what leaves the machine and what it costs, then wait for their yes in this session. ElevenLabs narration and the Remotion licence are such steps.

Everything else is judgment. Adapt the process, the order and the review points to the piece and the person.

## Starter process, ADAPT to context

1. Brief: audience and what they know, goal, sources, formats, scope, output folder (`docs/explainers/<slug>/` unless the project has a convention), constraints. Fill from the request, the repository and the conversation first; USE SKILL `rosetta:questioning` only for what is still missing. Produce only the formats the person asked for or the context makes clear; ask when the format is unclear. Keep `brief.md` with a short status per step in the output folder, so work resumes after an interruption.
2. Content page: APPLY SKILL FILE `assets/content-plan.md`.
3. Formats, each from the content page:

| The person needs | APPLY SKILL FILE |
|---|---|
| A page that explains why or how, or a read-or-watch page next to a video | `assets/doc-page.md` |
| A session a facilitator runs | `assets/training-session.md` |
| A narrated video of a decision, behaviour, mechanism, task or a short pitch | `assets/narrated-video.md` |
| One video per row of a data table (per person, team, year) | `assets/recap-video.md` |
| One animated diagram or chart | `assets/diagram-animation.md` |
| A hand-drawn, draw-on scene | `assets/whiteboard-animation.md` |
| A 2.5D stack, exploded view or isometric scene | `assets/isometric-animation.md` |

   Load an asset only when its format is produced. Order matters where one format feeds another: a read-or-watch page needs the final video's chapters; a video scene can embed an HTML animation. A format no asset covers: produce it directly from the content page under the same rules.
4. Consistency: `scripts/explainer.py ids` compares section ids across the content page, the video spec and the page; a section a format leaves out on purpose is noted in `brief.md`. Then check names, numbers and steps across every format by reading them.
5. Deliver: list the files, how to open or play them, what is still open.

## Review points (soft)

Offer a look where a mistake is expensive to fix later: the brief, the content page, the narration script before a narrated render, stills before a full render, the delivery. Merge, skip or add review points to fit the piece and how much the person wants to see; record what was agreed in `brief.md`. USE SKILL `rosetta:hitl` only when the person asks for formal approvals. A video: one look, at the script, by default.

## Done

Every requested format exists in the output folder, matches the content page, and opens or plays; open items are listed.

## Scripts

`scripts/explainer.py` (Python 3.10+; subcommands `check`, `drawio`, `script`, `plan`, `ids`, `cost`, `still`, `render`, `shot`, `sheet`, `probe`; `--help` on each). Run it with the project's Python environment; `check` reports what is missing. A script that does not fit the situation is fixed, not worked around.
