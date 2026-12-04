# Remotion recipes for Recap scenes

Runnable scene components and the sequencing that strings them into a recap, for a 1080×1920 / 30 fps composition (a 1920×1080 one works the same way; keep text inside the central ~90 %).

## One row = one schema

```ts
// src/schema.ts: the film is a pure function of one validated row
import { z } from "zod";
export const recapSchema = z.object({
  name: z.string(),
  year: z.number().int(),
  prsMerged: z.number().int().nonnegative(),
  topRepos: z.array(z.object({ rank: z.number().int(), label: z.string(), value: z.number() })),
  topLanguage: z.string(),
  percentile: z.number().min(0).max(100),     // "more than {x} % of contributors"
  accent: z.string(),                         // per-row colour, e.g. "#0A84FF"
});
export type RecapRow = z.infer<typeof recapSchema>;
```

```tsx
// src/Root.tsx
import { Composition } from "remotion";
import { RecapFilm, SCENE_FRAMES } from "./RecapFilm";
import { recapSchema } from "./schema";
export const Root = () => (
  <Composition id="Recap" component={RecapFilm} schema={recapSchema} fps={30}
    width={1080} height={1920}
    calculateMetadata={() => ({ durationInFrames: Object.values(SCENE_FRAMES).reduce((a, b) => a + b, 0) })}
    defaultProps={{ name: "Ana", year: 2026, prsMerged: 312, percentile: 92, accent: "#0A84FF",
      topLanguage: "TypeScript", topRepos: [{ rank: 1, label: "checkout-service", value: 96 }] }} />
);
```

The length is the sum of the scenes, computed in `calculateMetadata`, so adding or changing a scene cannot leave the film too short or too long.

## The one rule that prevents broken renders

Drive **all** animation from `useCurrentFrame()`, per the Rules in `remotion.md`; everything below derives its state purely from the current frame.

## Intro and hero number

```tsx
import { useCurrentFrame, useVideoConfig, spring, interpolate } from "remotion";

export const Intro: React.FC<{ name: string; year: number; accent: string }> = ({ name, year, accent }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame, fps, config: { damping: 200 } });
  const y = interpolate(p, [0, 1], [40, 0]);
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column",
        justifyContent: "center", padding: "0 80px", gap: 16 }}>
      <span style={{ fontSize: 160, fontWeight: 900, color: accent, opacity: p }}>{year}</span>
      <span style={{ fontSize: 72, fontWeight: 800, color: "#fff", opacity: p,
          transform: `translateY(${y}px)` }}>{name}</span>
    </div>
  );
};

export const BigNumber: React.FC<{ value: number; label: string; accent: string }> = ({ value, label, accent }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame, fps, config: { damping: 200 } });
  const n = Math.round(interpolate(p, [0, 1], [0, value], { extrapolateRight: "clamp" }));
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column",
        justifyContent: "center", padding: "0 80px", gap: 24 }}>
      <span style={{ fontSize: 220, fontWeight: 900, color: accent,
          fontVariantNumeric: "tabular-nums" }}>{n.toLocaleString()}</span>
      <span style={{ fontSize: 56, color: "#ffffff99" }}>{label}</span>
    </div>
  );
};
```

## Staggered top-X list

Each row springs in on a delayed frame so the list builds 1→5. One identical motion per row.

```tsx
import { useCurrentFrame, useVideoConfig, spring, interpolate } from "remotion";

type Item = { rank: number; label: string; value: number };

export const TopList: React.FC<{ items: Item[]; accent: string }> = ({ items, accent }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 28, padding: "0 80px",
        height: "100%", justifyContent: "center" }}>
      {items.map((it, i) => {
        const delay = i * 8; // 8 frames between rows
        const p = spring({ frame: frame - delay, fps, config: { damping: 200 } });
        const y = interpolate(p, [0, 1], [40, 0]);
        return (
          <div key={it.rank} style={{ opacity: p, transform: `translateY(${y}px)`,
              display: "flex", alignItems: "baseline", gap: 24 }}>
            <span style={{ fontSize: 56, fontWeight: 900, color: accent,
                fontVariantNumeric: "tabular-nums" }}>{it.rank}</span>
            <span style={{ fontSize: 64, fontWeight: 800, color: "#fff", flex: 1 }}>{it.label}</span>
            <span style={{ fontSize: 40, color: "#ffffff99" }}>{it.value}</span>
          </div>
        );
      })}
    </div>
  );
};
```

## Percentile bar (the climax scene)

Bar fills to `percentile` while the number counts up beside it.

```tsx
export const Percentile: React.FC<{ percentile: number; accent: string }> = ({ percentile, accent }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame, fps, config: { damping: 200 } });
  const pct = interpolate(p, [0, 1], [0, percentile]);
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column",
        justifyContent: "center", padding: "0 80px", gap: 32 }}>
      <span style={{ fontSize: 56, color: "#fff" }}>More than</span>
      <span style={{ fontSize: 200, fontWeight: 900, color: accent,
          fontVariantNumeric: "tabular-nums" }}>{Math.round(pct)}%</span>
      <div style={{ height: 24, borderRadius: 12, background: "#ffffff22" }}>
        <div style={{ width: `${pct}%`, height: "100%", borderRadius: 12, background: accent }} />
      </div>
      <span style={{ fontSize: 40, color: "#ffffff99" }}>of contributors this year</span>
    </div>
  );
};
```

## Sequencing scenes into the film

Use `<Series>` to lay scenes back-to-back without computing absolute frames by hand. Wrap each in a full-bleed background.

```tsx
import { AbsoluteFill, Series } from "remotion";
import { Intro, BigNumber } from "./Intro";
import { TopList } from "./TopList";
import { Percentile } from "./Percentile";
import type { RecapRow } from "./schema";

const Bg: React.FC<React.PropsWithChildren<{ color?: string }>> = ({ children, color }) => (
  <AbsoluteFill style={{ background: color ?? "#0a0a0a" }}>{children}</AbsoluteFill>
);

export const SCENE_FRAMES = { intro: 90, number: 120, list: 120, percentile: 120 };

export const RecapFilm: React.FC<RecapRow> = (p) => (
  <Series>
    <Series.Sequence durationInFrames={SCENE_FRAMES.intro}>
      <Bg><Intro name={p.name} year={p.year} accent={p.accent} /></Bg>
    </Series.Sequence>
    <Series.Sequence durationInFrames={SCENE_FRAMES.number}>
      <Bg><BigNumber value={p.prsMerged} label="pull requests merged" accent={p.accent} /></Bg>
    </Series.Sequence>
    <Series.Sequence durationInFrames={SCENE_FRAMES.list}>
      <Bg><TopList items={p.topRepos} accent={p.accent} /></Bg>
    </Series.Sequence>
    <Series.Sequence durationInFrames={SCENE_FRAMES.percentile}>
      <Bg color={p.accent}><Percentile percentile={p.percentile} accent="#fff" /></Bg>
    </Series.Sequence>
    {/* add persona, peak-month, outro the same way, each with its entry in SCENE_FRAMES */}
  </Series>
);
```

`<Series.Sequence>` resets each child's `useCurrentFrame()` to 0 at its own start, so every scene's springs animate from the beginning — no per-scene frame math.

## Transitions between scenes

For a polished cut, use `@remotion/transitions` instead of hard cuts:

```tsx
import { TransitionSeries, linearTiming } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { slide } from "@remotion/transitions/slide";

<TransitionSeries>
  <TransitionSeries.Sequence durationInFrames={120}>{/* scene A */}</TransitionSeries.Sequence>
  <TransitionSeries.Transition presentation={fade()} timing={linearTiming({ durationInFrames: 12 })} />
  <TransitionSeries.Sequence durationInFrames={120}>{/* scene B */}</TransitionSeries.Sequence>
</TransitionSeries>
```

Keep transitions short (8–15 frames) and consistent. A quick fade or vertical slide matches the story-swipe feel; avoid mixing many transition types.

## Fonts

Load a heavy display weight — bold numerals carry the whole look, and a loaded font avoids missing glyphs in headless rendering. `@remotion/google-fonts` fetches the font from Google when rendering, a network call; a local font file (`@font-face` with `staticFile`) avoids it:

```tsx
import { loadFont } from "@remotion/google-fonts/Inter";
const { fontFamily } = loadFont();
// apply fontFamily on the root container; use fontWeight 800–900 for headline numbers
```

For a strong recap look, a bespoke heavy grotesque (Inter/Archivo/Anton-style) with `fontVariantNumeric: "tabular-nums"` on every counter keeps digits from jittering as they roll.

## Animation cheatsheet

- `spring({ frame, fps, config: { damping: 200 } })` → smooth 0→1, no overshoot. Lower damping = bouncier.
- `interpolate(spring01, [0,1], [from,to])` → map progress to any range; add `{ extrapolateRight: "clamp" }` to freeze at the end.
- Counters: `Math.round(interpolate(p, [0,1], [0, value]))` + `toLocaleString()` + `tabular-nums`.
- Stagger: feed `frame - i*delay` into each item's spring.
- Hold still: when a scene's payoff is reached, stop animating — let it sit so it can be screenshotted.
