# Video spec and commands

One JSON file describes the video. It is validated strictly: an unknown or misplaced key, a wrong type, a missing file or a bad scene id stops the run with every error listed by scene and beat (near-miss key names are suggested). Paths are relative to the spec's folder or absolute; files may live anywhere. `examples/spec.json` is complete.

## Top level

| Key | Default | Meaning |
|---|---|---|
| `version` | required | `1` |
| `out` | `explainer.mp4` | output path, relative to the spec; sidecars are written next to it |
| `title`, `subtitle` | — | opening card (it exists when either is set, or `intro_narration`) |
| `intro_narration`, `intro_caption` | — | spoken over the opening card; on-screen text when it differs |
| `outro_narration`, `outro_caption` | — | spoken over the closing card |
| `outro` | — | closing card `{title, subtitle, lines}` |
| `badge` | — | short tag top right on content scenes (a ticket key) |
| `theme` | `dark` | `dark` or `light` |
| `tts` | `none` | `none` or `say`; `elevenlabs` is refused here (command line only) |
| `say` | system voice | `{voice, rate}`: macOS voice name, words per minute; recommended voice Zoe (Premium) (`voices.md`) |
| `elevenlabs` | Sarah, `eleven_multilingual_v2`, `speed` 0.98 | `{voice, model, voice_settings: {stability, similarity_boost, style, use_speaker_boost, speed}}`, `speed` 0.7–1.2; the defaults are the recommended values (`voices.md`) |
| `wpm` | 150 | reading speed for estimated timing (no voice); set it near `say.rate` so silent drafts land close to the voiced length |
| `captions` | `true` | burn captions into frames; `.srt` and `.vtt` are written either way |
| `width`, `height`, `fps` | 1920, 1080, 24 | even sizes; smaller values draft faster |
| `beat_gap` | 0.45 | silence after each beat, the pacing dial |
| `fonts` | system | `{regular, bold, mono}` paths to .ttf files |
| `scenes` | required | the chapters, in order |

## Scene

| Key | Meaning |
|---|---|
| `id` | required: lowercase letters, digits, `-`; the content page's section id, the chapter id. `intro` and `outro` are reserved |
| `label`, `title`, `subtitle` | chapter card text (title + subtitle, else label); label and title stay top left during the scene |
| `badge` | overrides the top-level badge |
| `chapter_card` | default `true`, except for `card` scenes; `chapter_seconds` (2.4) is its length |
| `source` | what is on screen (below); absent = a `card` |
| `beats` | the spoken ideas, in order |
| `checklist` | a card after the scene: `{say, caption, title, subtitle, lines, bullet: dot\|number}` |

## Beat

`say` is the spoken text and sets the beat's length (followed by `beat_gap`). `caption` is the on-screen text when `say` is spelled for the ear. `hold` (0.1-120 s) is the length of a beat with no `say` (default 2 s). One key depends on the scene's source:

| Source | Source keys | Beat key |
|---|---|---|
| `drawio` | `file`, `page`, `skip` (ids to leave out) | `reveal`: list of ids drawn in that order · `"auto"` (or absent) shares the remaining elements in page order · `"none"` holds. With no automatic beat, unnamed elements stay hidden and are reported |
| `image` | `file` | `focus`: `[x, y, zoom]`, x and y fractions of the image, zoom ≥ 1: a slow push-in |
| `bullets` | `lines` | `show`: the number of lines visible; by default beat *n* brings line *n* and highlights it |
| `code` | `file` or `lines`, `range [a, b]`, `font_size` (6-80) | `highlight`: `[a, b]` or `[[a, b], …]`, lines counted on screen (after `range`) |
| `card` | `lines`, `bullet` | one beat only, spoken over the card |
| `html` | `file`, `size` (`[w, h]` or `"WxH"`, default the content area) | `play`: `[from, to]` seconds of the animation's own timeline stretched over the beat (take them from the animation's step times, one step per beat, so a step lands with its sentence); a beat without it continues from the previous end; with none anywhere, the whole animation spans the scene. The scene gets its length from beats with `say` (or `hold`); without them the whole animation is squeezed into a short default hold |

Elements of a draw.io page stroke themselves on in `reveal` order, spread so the last lands about a second before the sentence ends. The parser knows rectangles, rounded boxes, folders, notes, ellipses, diamonds, UML actors, text cells, dashed group frames, small round step badges (`arcSize=50`), and edges with anchors, waypoints, dashes, labels and `endArrow=none`; cells inside groups are placed by their parent; compressed pages are decoded; files that declare a DOCTYPE or ENTITY are refused. Stroke colours are lifted to stay readable on the theme.

Drawing for video: the whole page is scaled into the content area, so a compact page gives larger text (more than about fifteen boxes on one page reads small at 1080p: split it, or show the system at two zoom levels). Children of a group or container use coordinates relative to it. Reveal an edge in the same beat as, or after, the elements it joins.

An `html` file follows `html-animation.md`; it needs Playwright with Chromium, runs with the network blocked, and is captured with a transparent background where the page sets none, so the theme shows through. A `play` window past the animation's `__duration` is clamped and reported.

## Commands

`python3 <skill>/scripts/explainer.py <command> -h` lists every flag. Exit codes: 0 ok, 1 a check failed (`ids`, `probe`, `shot`), 2 a usage or spec error.

| Command | Does |
|---|---|
| `check` | what is installed; ElevenLabs key present or not (never shown); no network |
| `drawio FILE [PAGE]` | pages, or one page's cell ids, kinds, colours and labels |
| `script SPEC [--out F]` | the narration as a readable Markdown script, with captions, reveals and timing |
| `plan SPEC` | chapters, start times, total length, timing measured or estimated; writes nothing |
| `ids --content MD [--spec SPEC] [--page MD] [--scenes a,b]` | the content page's section ids against each target given: spec scene ids, page anchors, a scene list |
| `cost SPEC` | ElevenLabs characters not yet cached; no network |
| `still SPEC T… [--out P]` (times from the start of the video, intro and chapter cards included; `plan` lists where each chapter starts) | one PNG per time, `<out stem>.t<T>.png`; uses cached narration timing when present, never calls ElevenLabs |
| `render SPEC` | `.mp4`, `.srt`, `.vtt`, `.chapters.json`, `.timeline.json`; `--preview SEC` writes only `<stem>.preview.mp4`; `--audio-only` writes `<stem>.m4a` and the sidecars; `--no-burn`, `--fps`, `--out` (relative to the shell), `--jobs` |
| `shot HTML T… [--out-dir D] [--size WxH] [--bg COLOR]` | screenshots of a seekable HTML animation, prints its `__duration`; page errors fail it; `--bg` shows a transparent page on that colour (`dark`, `light`, `#rrggbb`) |
| `sheet OUT.png IMG… [--cols 3] [--height 540]` | images in a grid, every cell scaled to one height |
| `probe MP4 [--expect WxH] [--fps N] [--duration S] [--no-audio-ok]` | real format; asserts H.264, an audio track (unless `--no-audio-ok`), and the given values |

`script`, `plan`, `still` and `render` take `--tts none|say|elevenlabs` (default: the spec's `tts`, else `none`; `--silent` = `--tts none`); `script`, `plan` and `render` also take `--tts-jobs N` (parallel synthesis, default 3). `say` synthesizes locally whenever needed. ElevenLabs is called only by `render` (including `--preview` and `--audio-only`), and it is billed; `plan`, `script` and `still` never call it: they use cached clips and estimate the rest.

## Outputs

- `.chapters.json`: `{"video", "timing": "measured"|"estimated", "chapters": [{"id", "title", "start", "end"}]}`, seconds, `intro` and `outro` included when those cards exist. Estimated = a silent render.
- `.timeline.json`: everything on screen at every second; the contract a Remotion composition reads (`remotion.md`). Its paths are relative to the timeline file.
- Captions: readable per `storyboard-and-style.md` "Captions"; cut at sentences and clauses, timed across each spoken line.
