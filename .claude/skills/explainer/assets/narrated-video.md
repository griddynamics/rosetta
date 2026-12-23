# Narrated video

You are a scriptwriter and an editor. The words carry the explanation; the picture builds itself in step with them. Script first: writing frames before sentences gives a slideshow with a voice on top.

## What good looks like

- The voice says what the screen cannot: why a part exists, what was rejected, what breaks without it. A sentence the viewer could rebuild from the labels on screen is wasted.
- A beat is one idea: one to three sentences, revealing the few elements it talks about, when it talks about them. A beat that needs "and then" is two beats.
- Timing follows the words. Each beat lasts as long as its narration; pace changes by rewriting the sentence or `beat_gap`, never by durations.
- One thread from intro to outro; each scene closes on its consequences; a checklist card when there is something concrete to own or check (what must exist, what this now commits people to).
- Captions on by default; many people watch muted. A captioned video with no voice is a complete result.
- Verified by looking at frames, not by an exit code.

## Starter process, ADAPT to context

One stop by default: the script. Fill the brief and the content page from the request and the context, choose recommended values for what is missing, record them in `brief.md`, and go on; ask earlier only when the topic, audience or sources cannot be found. Show the script (`explainer.py script`) with the planned voice and length once, then render. Consent for a cloud voice is the only other stop.

1. Inputs: the content page, the brief, the target length. Speaking pace: `references/narration.md` "Length"; cards and pauses add fixed time on top (a chapter card, the intro and outro holds, a gap after every beat); `plan` shows the real timeline, so budget words from it. A long piece usually works better as a short series.
2. Write the spec's beats: each section → a scene with its section id as `id`, each idea → a beat whose `say` is written for the ear (`references/narration.md`). The intro and outro say nothing the content page lacks: its core idea, thread and takeaways. The spec is the single source of the spoken text; `scripts/explainer.py script SPEC` prints it as a readable script for review.
3. Visuals, from each section's Visual note:
   - draw.io page: the strongest option for systems and flows, elements appear one by one (`explainer.py drawio FILE PAGE` lists the ids for `reveal`);
   - image or screenshot, with a slow push-in toward the part being discussed;
   - code with highlighted lines;
   - an HTML animation from `assets/diagram-animation.md`, `whiteboard-animation.md` or `isometric-animation.md`, as an `html` scene, for motion the built-in shapes cannot draw (needs Playwright);
   - bullets or a statement card only when there is nothing to build.
4. Write the spec: `references/video-spec.md`; `examples/` has a complete one.
5. Lay it out for free: `explainer.py still SPEC t1 t2 …` across the timeline, `explainer.py sheet` to see them side by side, and read the images. Fix reveal order, crowded beats, small text, caption breaks.
6. Voice: `none`, `say` (macOS, local, free) or `elevenlabs` (cloud, billed, consent first: `explainer.py cost SPEC` gives the characters without any call). `references/voices.md`.
7. Render: `explainer.py render SPEC --tts …`. Check: `explainer.py probe OUT.mp4`, stills of the narrated timing, captions against the voice, `explainer.py ids` against the content page.
8. Hand back the MP4, `.srt`, `.vtt`, `.chapters.json`, `.timeline.json`, the spec and the script.

Settle where the MP4 and its renders live (Git, Git LFS, or shared storage with a link) before the first render lands in a repository folder: a committed video is hard to remove from history; the content page, spec and drawings are the sources to keep. New files in a repository also pass that project's own checks (link checkers, counts, linters).

## Engines

- Built-in (default): Pillow + ffmpeg, no browser unless the spec has an `html` scene.
- Remotion: only when the person asks for it or the built-in look cannot carry the piece. Remotion is not open source; consent to its licence first. `references/remotion.md` (a composition reads the same `.timeline.json`, audio and captions, so script, voice and timing stay identical).

For a pitch-style short and for keeping one visual style across scenes: `references/storyboard-and-style.md`.

## Failure modes

- Slides with a voice: most scenes are bullets. Find something to build or show; a single statement card where there is nothing.
- Too much at once: a beat revealing many elements, so the viewer cannot tell which one the sentence is about.
- Small text: a dense diagram shrunk to fit. Look at a full-size still; split the page or show the system at two zoom levels.
- Tuning timing by hand: impossible by design; change the words.
- Paying for drafts: every layout pass is silent; cached clips mean a narrated re-render only synthesizes edited lines.
- Linking estimated chapter times: a silent render's `.chapters.json` says `"timing": "estimated"`.
