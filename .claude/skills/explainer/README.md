# explainer

Plans and produces explainers from one agreed content page: explainer and read-or-watch pages, training sessions, narrated videos, per-row recap videos, and animated diagrams, whiteboard and isometric scenes. A repository skill for Rosetta contributors (`.claude/skills/explainer`), not shipped in the Rosetta plugins.

## When to use it, what it provides

Use it when something has to be explained to people: a design decision people keep reopening, how a component works, why a system behaves unexpectedly, how to do a task, onboarding or training.

Conflicts: other skills and plugins that cover the same formats (documentation pages, training sessions, explainer videos) can be invoked instead of this one; which one runs depends on what is installed.

It provides:
- a producer flow: brief → content page → the requested formats → consistency check → delivery, with soft review points;
- a content page format that every other format is made from (`references/content-page.md`);
- one asset per format, loaded only when that format is produced (`assets/`);
- a video pipeline (`scripts/explainer.py`): draw.io diagrams that build themselves beat by beat in step with narration, images, code, cards, embedded HTML animations; captions, chapters and a timeline file; local or cloud voice or none;
- a contract for seekable HTML animations and tools to screenshot and check them.

## Inputs and outputs

In: the request, the repository and the conversation; sources the person names. Out, in `docs/explainers/<slug>/` by default (a project convention wins): `brief.md`, `content.md`, and only the formats requested, for example `page.md`, a training folder, `video/<name>.mp4` with `.srt`, `.vtt`, `.chapters.json`, `.timeline.json`, the spec and the drawings, or `anim.html`.

## Intended behaviour

- Reads context before asking; asks only for real gaps, each with a recommended answer.
- Writes the content page first; every format is a view of it and adds nothing.
- Offers review where a mistake is expensive (brief, content page, narration script, stills, delivery); never forces approval gates.
- Video: one look, at the script, by default.
- Lays videos out silently first, then adds a voice.
- Verifies by looking: stills, contact sheets, probes.

## Examples

| Request | What happens |
|---|---|
| "Explain to new contributors how a skill reaches the IDE, as a video" | brief → `content.md` → spec + draw.io → silent stills → `say` render → MP4 with captions and chapters (`examples/`) |
| "An explainer page on why skills load on demand" | brief → `content.md` → `page.md` (explainer profile) |
| "The same explainer as a page people can read or watch" | video first, then a read-or-watch page that links each chapter's time |
| "A 45-minute onboarding session" | brief → `content.md` → facilitator guide, handout, checks; optional video segment |
| "Animate the bootstrap flow for the website" | `content.md` (short) → one seekable HTML file → `explainer.py shot` + `sheet` |
| "Year-in-review videos per team from this table" | schema + Remotion template after licence consent → one representative row checked → batch |

Try the video pipeline:

```bash
S=.claude/skills/explainer/scripts
venv/bin/python $S/explainer.py check
venv/bin/python $S/explainer.py plan .claude/skills/explainer/examples/spec.json
venv/bin/python $S/explainer.py render .claude/skills/explainer/examples/spec.json --tts say --out /tmp/explainer-example/plugin-delivery.mp4
```

## Key decisions (keep them)

- One content page is the single source; formats add no claims. Change it first, then regenerate.
- Firm rules are only four: consent before cloud or paid steps (ElevenLabs, Remotion licence, cloud rendering); the sensitive-data check; every claim sourced or marked as an assumption; the content page as single source. Everything else is guidance and judgment; no fixed numbers or closed lists that decide for the executing agent.
- Review points are soft. `rosetta:hitl` only when the person asks for formal approvals.
- Only the requested formats are produced; the format comes from the request, the context or the brief.
- Voices: `none` by default, macOS `say`, `elevenlabs` only from the command line after consent; a spec cannot select it.
- Engines: the built-in Pillow + ffmpeg engine by default; Remotion only on request, after licence consent, reading the same `.timeline.json`. Recap videos are Remotion-only (as in the iart.ai source): without licence cover the asset offers a narrated video or a per-row page instead.
- The spec's `say` text is the only copy of the narration; `explainer.py script` renders it for review.
- Scripts are fixed rather than worked around in instructions (files may live anywhere; compressed draw.io pages are decoded).
- Animation material comes from iart.ai explainer-video-skills (MIT, see the root `NOTICE`), corrected and rewritten; the video pipeline and the content approach are this repository's own.

## Dependencies

- Skills: `rosetta:questioning`, `rosetta:discovery`, `rosetta:sensitive-data`, `rosetta:hitl` (on request), `dataviz` (charts), `anthropic-skills:pptx` (slides).
- Video: Python 3.10+, Pillow, numpy, ffmpeg; macOS `say` for the local voice; Playwright with Chromium for `html` scenes and `shot`; an ElevenLabs key only for cloud narration.
- Tests: `venv/bin/python -m pytest .claude/skills/explainer/tests`.
