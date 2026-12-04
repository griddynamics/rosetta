# Remotion

## Licence first (firm)

Remotion is not open source. Its licence is free for individuals and small organisations; larger companies need a paid company licence. Before creating any Remotion project, tell the person this, point to https://www.remotion.dev/license for the current terms, and wait for them to confirm their organisation is covered. Cloud rendering (Remotion Lambda) is also a cloud and paid step: separate consent.

A recap video needs only the licence section above and the frame-driven Rules below; its recipes are in `recap-*.md`.

## Same script, same timing

Do the script, narration and timing with the built-in pipeline, then let Remotion draw:

```bash
S=<skill>/scripts
python3 $S/explainer.py render SPEC --tts say --audio-only    # <stem>.m4a + .srt .vtt .chapters.json .timeline.json
```

The composition reads `<stem>.timeline.json` and plays `<stem>.m4a`, so voice, captions and chapters cannot drift from the built-in render:

| Field | Use |
|---|---|
| `total`, `video{width, height, fps, theme}` | `durationInFrames = ceil(total * fps)` in `calculateMetadata`; composition size |
| `segments[]` `{kind, role, start, end, scene, label, title, subtitle, badge, lines, bullet, source, beats}` | contiguous; a `<Sequence from={Math.round(start*fps)} durationInFrames={Math.round(end*fps) - Math.round(start*fps)}>` per segment (frame numbers are integers); `kind` card or the source type, `role` intro/chapter/statement/checklist/outro/scene |
| `beats[]` `{start, end, say, caption, speech_start, speech_end, reveal[{id, at, dur}], focus, show, lit, highlight, play}` | what changes inside a scene and when; `reveal` gives draw.io element ids with absolute start and duration |
| `speech[]` `{start, end, text, caption, scene}` | where each line is in the audio |
| `cues[]` `{start, end, text}` | captions; `text` holds at most two lines joined by `\n`: render with `white-space: pre-line` |
| `chapters[]` `{id, title, start, end}` | chapter marks, the same as `.chapters.json` |
| `timing` | `measured` or `estimated`; render from a voiced timeline |

```jsx
import { useCurrentFrame, useVideoConfig } from "remotion";
export const Captions = ({ cues }) => {
  const t = useCurrentFrame() / useVideoConfig().fps;
  const cue = cues.find((c) => t >= c.start && t < c.end);
  return cue ? <div className="caption" style={{ whiteSpace: "pre-line" }}>{cue.text}</div> : null;
};
```

Rules: all motion from `useCurrentFrame()` (no timers or `setState`, no `Date.now()`, no unseeded `Math.random()`, no CSS transitions or `@keyframes`), because the renderer snapshots discrete frames and wall-clock motion flickers or freezes; audio with `<Audio src={staticFile(...)}>`; durations computed in `calculateMetadata`, never by hand; the timeline passed as props validated by a zod `schema`.

## Verify: stills, then encode

```bash
npx remotion compositions                                    # durationInFrames, fps
npx remotion still Explainer out/f0.png --frame=0 --props=props.json
npx remotion still Explainer out/fm.png --frame=N --props=props.json    # inside each scene
python3 $S/explainer.py sheet out/sheet.png out/f0.png out/fm.png …
npx remotion render Explainer out/explainer.mp4 --props=props.json
python3 $S/explainer.py probe out/explainer.mp4 --expect 1920x1080 --fps 24    # the timeline's fps
```

Render stills with the props you ship, not only `defaultProps`. In each sampled scene the caption matches the line being spoken, nothing is clipped, fonts and assets loaded. Hand back the MP4, the project, and the built-in sidecars.
