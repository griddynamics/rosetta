# Diagram animation

Structure and data revealed over time, one idea per step: architecture, flow and sequence diagrams that build up, connectors that show data moving, charts whose bars grow, lines draw and numbers count up. The deliverable follows `references/html-animation.md`.

## What good looks like

- Progressive disclosure: regions (faint) → nodes → edges between visible nodes → labels on settled nodes. Nothing dumps in at once.
- The active element is highlighted, the rest dimmed (about 35 % opacity), so the eye knows where to look; the end frame brings everything back to full strength.
- Each step holds long enough to read; under narration, a step lands with the sentence that names it, not on a timer.
- Colour means one thing for the whole piece.
- Counters land on the exact value; charts are true to the data.
- A chart's colours, axes and stat tiles → USE SKILL `dataviz` when installed; otherwise follow this asset.

## Mechanisms

| Goal | Mechanism | Easing |
|---|---|---|
| node appears | scale 0.8 → 1 + opacity, origin centre | `back.out(1.5)` |
| edge connects | `stroke-dashoffset` 1 → 0 with `pathLength="1"` | `power1.inOut`, ~0.5 s |
| data flows | looping dash offset + a dot on `offset-path` | linear, looped (stops under reduced motion) |
| bar grows | `scaleY` 0 → 1 from the baseline, staggered | `easeOut` |
| line draws | path dash offset length → 0 | `easeInOut` |
| count-up | value interpolated with an eased `t`, `tabular-nums` | `easeOutCubic` |
| focus | active full opacity, others dimmed | ~0.3 s |

A loop in a deliverable is a finite number of cycles on the master timeline (`repeat: n`), so `?t=` and `__seek` still work; infinite only on a decorative page that is never seeked.

```js
gsap.set(".edge", { strokeDasharray: 1, strokeDashoffset: 1 });      // edges have pathLength="1"
const tl = gsap.timeline({ defaults: { ease: "power2.out" } })
  .to(".region", { opacity: 1, duration: .4 })
  .fromTo(".node", { opacity: 0, scale: .85 }, { opacity: 1, scale: 1, transformOrigin: "center",
          duration: .45, stagger: .3, ease: "back.out(1.5)" })
  .to(".edge",  { strokeDashoffset: 0, duration: .5, stagger: .25 }, "-=0.3")
  .to(".label", { opacity: 1, duration: .3, stagger: .12 }, "-=0.3");
```

Runnable recipes (sequence diagram, flowing connector, bar, line, count-up, D3, Framer Motion, Remotion): `references/diagram-and-chart-recipes.md`.

## Choosing the tool

- Inline SVG + GSAP or CSS: bespoke diagrams, full control, one file.
- D3: data-bound charts.
- Framer Motion: inside a React app.
- Mermaid or Excalidraw: draft the structure fast, export SVG, then animate it.
- A narrated video of a diagram: the built-in draw.io reveal in `assets/narrated-video.md` usually suffices; this asset is for motion it cannot draw.

## Check on the sheet

Reveal order right at each frame, connectors meet the right nodes, counters exact at the end, no label clipped.
