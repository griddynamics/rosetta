# Page profiles

Reader situations and what usually serves them. Start from the closest; combine or adapt.

Standalone project documentation (README, how-to, user guide, architecture) is not an explainer page: the `documentation` skill covers it.

## Explainer page

The reader wants to understand why or how.
- The question or problem first.
- The explanation built up in order, the thread carried through, diagrams where structure matters.
- The main points again at the end.

## Read-or-watch

One page, two ways in: read it, or watch the matching video. Both come from the same content page and cover the same sections in the same order.
- Near the top: a video version exists, its link and its length.
- A chapter list: each chapter links its start time in the video and its section on the page. Plain Markdown cannot seek a video, so show the time next to the link; where the host supports it, link the time (`video.mp4#t=95` in most browsers, or the platform's own form).
- Captions or a transcript link (`.vtt`, `.srt`).
- Complete without the video: every section the video covers is on the page.

Chapter times come from `<video>.chapters.json` next to the MP4 (format: `video-spec.md` Outputs). `"timing": "estimated"` means times are word-count estimates; say so on the page or re-render with a voice first. `intro` and `outro` have no section; list them or leave them out.
