# Isometric animation

2.5D scenes that feel built: stacked layers, extruded blocks, exploded views, isometric grids, a slow camera drift. Depth comes from consistent axes and per-face shading; motion reveals structure one layer at a time. The deliverable follows `references/html-animation.md`.

## Projection: decide first, never mix

| Convention | Ground axes on screen | CSS plane | Use |
|---|---|---|---|
| True isometric | ±30° | `rotateX(54.7356deg) rotateZ(45deg)` (54.7356° = arccos(tan 30°)) | CSS 3D, SVG, Three.js |
| 2:1 dimetric | ±26.57° (atan ½) | `rotateX(60deg) rotateZ(45deg)` | tile, pixel-art and map scenes |

```css
.scene     { perspective: none; transform-style: preserve-3d; }   /* parallel projection */
.iso-plane { transform-style: preserve-3d; transform: rotateX(54.7356deg) rotateZ(45deg); }
.lift      { transform: translateZ(calc(var(--z) * 1px)); }        /* height = Z, never scale */
```

Any flat SVG or DOM on `.iso-plane` becomes an iso surface; children rise with `translateZ`. A label that must face the camera gets the inverse rotation (`rotateZ(-45deg) rotateX(-54.7356deg)`).

## What good looks like

- No perspective shrink: far objects keep their size (no small `perspective`, `OrthographicCamera` in Three.js).
- Every block shaded from one fixed light: top lightest, one side mid, the other darkest.
- Builds stagger by physical position (bottom layer first), not DOM order.
- Height by `translateZ`, never by scaling.
- Camera drift tiny and slow (a few degrees); a large move exposes the flat plane.
- No z-fighting or wrong occlusion; with many small blocks, SVG polygons painted back to front avoid both.
- Labels stay readable: a label on a lower layer's top face is hidden once the layers above land; put it on the camera-facing margin of its layer, or billboard it beside the stack.

## Choosing the tool

- CSS 3D: a handful of blocks or layers with crisp text on faces.
- SVG polygons: grids, infographics, dozens of blocks.
- Three.js with `OrthographicCamera`: real occlusion, shadows, rotation.

Runnable recipes (projection maths, block faces in CSS and SVG, stacks, exploded views, grid, drift, parallax, Three.js scene with a seekable progress value): `references/isometric-recipes.md`.

## Check on the sheet

Axes at the intended angle, verticals vertical, layers in Z order, no flicker between coincident faces, the mid frame partly built in physical order, the end frame fully seated.
