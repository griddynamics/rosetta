# HTML animation contract

Shared by the diagram, whiteboard and isometric assets. A file that follows it opens in any browser, can be frozen at any moment for review, and can be embedded as an `html` scene in a narrated video.

## The file

- One self-contained `.html`: markup, styles, SVG inline; assets inline or as data URIs.
- All motion on ONE clock: a GSAP master timeline `tl`, or one pure `render(t)` driven by a single progress value. No independent timers, no `Math.random()` without a fixed seed, no CSS animations that cannot be seeked.
- Libraries: a pinned version (`gsap@3.13.0`, `three@0.160.0`) loaded from a file next to the HTML or inlined, never from a CDN at view time. `shot` and `html` video scenes run offline: the page cannot reach the network (requests and sockets are blocked), so a CDN import fails there; local files also keep internal content working offline. A local ES module import works with `shot` and video scenes. Fetch the library file once, for example from `https://cdn.jsdelivr.net/npm/gsap@3.13.0/dist/gsap.min.js`.
- Labels, numbers and names come from the content page; colour meaning matches the other formats of the same piece.

## Seek harness

```html
<script>
  // … build the master timeline `tl` …
  window.__duration = tl.duration();                 // seconds
  window.__seek = (t) => { tl.pause(); tl.seek(t, false); };   // false: run onUpdate callbacks
  const q = new URLSearchParams(location.search).get("t");
  if (q !== null) window.__seek(parseFloat(q));      // ?t=N → frozen at N seconds
  else if (matchMedia("(prefers-reduced-motion: reduce)").matches) window.__seek(window.__duration);
  else tl.play(0);                                   // a normal visit plays from the start
  document.fonts.ready.then(() => { window.__ready = true; });   // after fonts: no fallback-font frames
</script>
```

Without GSAP: `window.__seek = (t) => { stopLoop(); render(t); }`, with `render` a pure function of `t` (see the Three.js recipe in `isometric-recipes.md`).

GSAP's `seek(t)` skips callbacks by default; anything drawn in an `onUpdate` (the whiteboard hand, a count-up) stays blank on a seek unless it is `seek(t, false)`. `?t=N` and `__seek(t)` take seconds on the animation's own timeline. `scripts/explainer.py shot` and the video's `html` scene rely on `__ready`, `__duration` and `__seek`.

## Stage

Scale to the viewport (an SVG `viewBox` with `width:100%; height:100%`, or layout in viewport units), 16:9 unless the place it goes says otherwise. `shot` opens it at 1280 × 720 by default; a video `html` scene opens it at the frame's content area, or at the scene's `size`. Leave the page background transparent when it may become a video scene, and the stage element too (or give it the video theme's background): the theme shows through and no second panel appears. `shot --bg <colour>` shows a transparent page on a chosen background, as it will appear in a video. The end frame is the complete picture: anything dimmed for focus returns to full strength.

## Reduced motion

`prefers-reduced-motion: reduce` shows the final composed state: every element present, no looping motion (drift, marching dashes, travelling dots stop).

## Verify by looking

```bash
S=<skill>/scripts
python3 $S/explainer.py shot anim.html 0 1.2 2.4 3.6 --out-dir shots   # frame-<t>.png, console errors fail it
python3 $S/explainer.py sheet shots/sheet.png shots/frame-0.png shots/frame-1.2.png shots/frame-2.4.png shots/frame-3.6.png
```

Pass the shot times explicitly, in order: `frame-*.png` sorts `frame-10` before `frame-2`. Captured frames are cached in `$EXPLAINER_HTML_CACHE`, else `~/.cache/explainer-html/`; delete them after work on confidential material.

Read the sheet. At every frame: the step that should be there is there and in order, nothing is clipped or off-canvas, text is in its final font, the end frame is complete and exact (counters on their real value). Pick at least one time in the middle of a motion: that is where most defects show. Fix and re-shoot the same times.

Done when: it opens standalone with no console errors, `?t=` lands on deterministic frames, the sheet looks right, reduced motion shows the final state.
