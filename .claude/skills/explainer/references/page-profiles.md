# Page profiles

Reader situations and what usually serves them. Start from the closest; combine or adapt.

## User guide

The reader wants to use a product or feature well, over several sessions.
- What it is for and who it is for, in a sentence or two.
- Getting started: access, setup, first success.
- Tasks grouped by what the reader wants to do, not by menu structure.
- Concepts introduced where they are first needed.
- Troubleshooting and where to get help.

## How-to

The reader wants one task done now, page open next to the work.
- Outcome and prerequisites at the top.
- Numbered steps, one action each, starting with a verb; what they should see when it is not obvious.
- How to confirm it worked; failures with symptom and fix.
- The why stays short; link the explainer for it.

## Project documentation

A contributor, reviewer or operator who needs the system or a decision. Follow the project's own conventions when it has them.
- README: what it is, how to run it, how to contribute, where to find more.
- Architecture overview: parts, connections, main flows, key decisions with reasons, limits.
- Decision record: context, options, decision, consequences, what would change it.
- Runbook: symptoms, checks, actions, escalation.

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

Chapter times come from `<video>.chapters.json` next to the MP4: `{"video", "timing", "chapters": [{"id", "title", "start", "end"}]}`. `"timing": "estimated"` means a silent render: times are word-count estimates; say so on the page or re-render with a voice first. `intro` and `outro` have no section; list them or leave them out.
