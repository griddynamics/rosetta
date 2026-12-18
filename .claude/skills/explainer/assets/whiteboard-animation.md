# Whiteboard animation

The hand-drawn look: illustrations and handwriting draw themselves onto a board stroke by stroke while a marker hand follows the tip, in narration order. The deliverable follows `references/html-animation.md`.

## What good looks like

- Single open strokes in the order a hand would draw them; nothing appears fully formed. Fills come in after their outline.
- The hand's nib sits exactly on the growing tip, never ahead, behind or floating; it lifts between strokes instead of sliding over blank board.
- One element at a time, in narration order; a short hold after each; the hand never idles on a finished board while the voice goes on.
- One erase grammar for the whole piece (always wipe the same direction), before the board clutters.
- A drawn label finishes as its word is spoken. Under the built-in narration, write one beat per drawing.

## The mechanic

`stroke-dashoffset` from the path length to 0 exposes the stroke start → tip; `getPointAtLength` at the same progress gives the tip, where the nib goes. One progress value drives both, on the master clock.

```js
const NIB = { x: 6, y: 4 };                    // nib offset inside the hand art, measured once
function drawOn(path, hand, k) {               // k: 0..1 progress from the master timeline
  const len = path.getTotalLength();
  path.style.strokeDasharray = len;
  path.style.strokeDashoffset = len * (1 - k);
  const p = path.getPointAtLength(len * k);
  hand.setAttribute("transform", `translate(${p.x - NIB.x} ${p.y - NIB.y})`);
}
```

On the master timeline, one tween and one progress object per stroke (a shared object would already be at 1 when the second stroke starts): `const s = { k: 0 }; tl.to(s, { k: 1, duration: 1.2, ease: "none", onUpdate: () => drawOn(path, hand, s.k) })`; a `tl.set(hand, { opacity: 0 })` where the pen lifts and a `tl.set(hand, { opacity: 1 })` at the start of the next stroke. Every path starts hidden: call `drawOn(path, hand, 0)` for all paths while building the timeline, so a seek before a stroke shows nothing of it. A handwriting wipe gets its own object the same way. Linear progress reads as a steady hand; ease-in-out on a long stroke makes the nib lurch.

No hand art supplied: draw a simple marker in SVG with its tip at the origin (`NIB = {x: 0, y: 0}`), or ask for the asset.

## References

- `references/draw-on-recipes.md`: multi-stroke ordering, lifting the hand, GSAP DrawSVG and MotionPath variants, handwriting, fill after outline, wipes and reverse draws, the Remotion port.
- `references/whiteboard-pipeline.md`: art to single-stroke SVG, draw order, handwriting fonts, the hand asset and nib calibration, pacing to the voice, storyboard to board.

## Check on the sheet

Include times in the middle of strokes: the nib on the tip, the path drawn only up to it. At the end: every stroke complete, no gaps, no leftover dash, fills behind their outlines.
