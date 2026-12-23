# Recap video

One template × a data table → one short video per row: a team's year, a person's quarter, an account's results. The film is a pure function of one validated row. Built with Remotion: consent to its licence first (`references/remotion.md`); not covered → say so and offer what works without it (a narrated video of the overall picture, or a per-row page). No per-row data table → this is the wrong asset; use `assets/narrated-video.md`.

## What good looks like

- Data drives everything: every headline, number, name and accent colour comes from the row; a scene that cannot be filled from a row does not belong.
- About the viewer: their name early, second person ("You merged 312 pull requests"), lines short enough for one bold frame. A frame that would read the same for two rows is not pulling its weight.
- A crescendo: small framing facts first, rising stakes, the single most personal stat held largest and longest, then a still closing card worth a screenshot. Never open on the biggest number.
- Each frame is readable within about two seconds and looks right frozen: people pause and share stills.
- Every row validated against one schema before any render; an invalid row is skipped and logged, never half-filled.
- Personal data stays where it belongs: USE SKILL `rosetta:sensitive-data` before real people's numbers enter a template, a log or a shared folder. Build and check on synthetic rows; read only the header of the real table; validation messages name the row id and the field, never the value. Each video goes only to the people its row is about, unless agreed otherwise.
- Rankings can hurt: a low percentile shown to a team or a person is a message about them. Agree with the person which comparisons appear, for whom.
- Outputs and data live outside the repository unless agreed; hosting per-row links (object storage, signed URLs) is a cloud step: consent first.

## Scene types

| Type | Job | Data |
|---|---|---|
| Intro | name the moment, set the palette | name, period |
| Big number | one hero stat counting up | value, unit, label |
| Top list | ranked items entering 1 → N | `{rank, label, value}[]` |
| Persona | who they are, from thresholds | computed label |
| Comparison | "more than 92 % of contributors" | percentile or ratio |
| Peak | "your busiest month was March" | series and its peak |
| Closing card | restated hero stat, name, one line; holds still | name, handle |

Pick the few the data supports and order them as a crescendo. Storyboard, timings, copy patterns and the safe areas for 9:16: `references/recap-scene-grammar.md`.

## Starter process, ADAPT to context

1. Schema for one row (zod) and the composition registered with `schema` and `defaultProps`; size and frame rate decided with the person (1080 × 1920 for phone sharing, 1920 × 1080 for a screen).
2. Scenes as components driven only by `useCurrentFrame()` (rules: `references/remotion.md`; components: `references/recap-remotion-recipes.md`).
3. One representative row: stills at start, mid and end (`npx remotion still … --props`), `scripts/explainer.py sheet` them, read them: values exact, nothing in the platform's overlay zones.
4. Then the batch: bundle once, validate all rows first, render per row with stable file names (`references/recap-batch-pipeline.md`). Cloud rendering (Remotion Lambda) is a cloud and paid step: consent first.
5. `scripts/explainer.py probe --no-audio-ok` on a sample of outputs (a recap is usually silent); `scripts/explainer.py ids --content content.md --scenes <scene ids>` keeps the scene list in step with the content page.
