# Storyboard and style

## Storyboard

A row per scene before building catches missing assets and two-idea scenes early.

```
SCENE   divergence            (content-page section id)
VO      "The report dated 5 March covers the fourth, in UTC…"
VISUAL  timeline; window bar; then the order dot lands outside it
REVEAL  axis, window | order, e1 | label-utc
CAPTION same as VO, numbers as digits
ASSETS  report-timeline.drawio#divergence
NOTES   window stays blue, the order orange: orange means "outside" in every scene
```

- One idea per scene; a scene with two ideas splits.
- Every spoken line maps to something visible at that moment.
- Note the transition and the word it lands on when it matters (a hard cut on the stressed word, a match cut between related scenes).

## Pitch timing

A 30-90 s pitch (story shape in `story-shapes.md`) is cut to the word budget before anything is built: at the pace in `narration.md` "Length", 30 s ≈ 70 words, 60 s ≈ 140, 90 s ≈ 210; technical or number-heavy lines run slower. A visual beat with no voice still needs about a second to register.

A 60 s example, about 140 words:

```
[PROBLEM ~12 s] Shipping a release still means a dozen manual steps.
                Someone forgets one, and the release breaks at 2 a.m.
[SOLUTION ~9 s] The release tool turns that checklist into one button.
                Push your code, and it takes over from there.
[HOW ~27 s]     First it runs your tests in parallel — green in seconds.
                Then it builds, signs and stages the release.
                You get a preview link before anything goes live.
                One approval, and it rolls out region by region, watching for errors.
[PAYOFF ~12 s]  No more 2 a.m. pages. No forgotten steps.
                Start with one service this week.
```

## Style lock

Decide once, before the second scene, and keep for the whole piece and the series:
- Type: one family, a few sizes.
- Colour means something (blue normal flow, orange risk, green done) and never changes meaning mid-piece.
- Motion: the same enter and exit everywhere; vary content, not grammar.
- Safe area: text inside the central ~90 % so crops and player controls do not cut it.

The built-in engine has fixed dark and light themes and lifts draw.io stroke colours to stay readable while keeping their hue, so colour meaning set in the diagram carries through. A Remotion or HTML build sets type, colour and easing itself:

```
TYPE    display Inter 700 / 56 px · caption Inter 500 / 28 px
COLOUR  bg #0B0F14 · primary #0A84FF · success #30D158 · warn #FF9F0A · text #F5F7FA
EASING  enter cubic-bezier(.22,1,.36,1) · exit cubic-bezier(.4,0,1,1)
TIMING  enter 0.4 s · hold ≥ 1 s · transition 0.25-0.4 s
```

## Captions

Muted playback is common, so captions ship with every video. Readable: at most two lines, about 42 characters a line, on screen at least a second, gone before the next starts, broken at clauses. The built-in engine chunks and times them from the narration; a Remotion or HTML build drives them from the same timing data as its scene cuts so they never drift.
