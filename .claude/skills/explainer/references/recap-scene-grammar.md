# Scene grammar: the Recap storyboard

A common grammar that works: a fixed sequence of short, reusable scene *types*, each a slot a data row fills. Adapt it to the data and the person; once it settles, only the data and palette change each year, which is why one template scales to millions of personalized videos.

## The crescendo

Order scenes so personal stakes rise toward a climax, then resolve on a still share card:

1. **Context first** — small, framing facts ("you shipped on 187 days").
2. **Build** — top-X lists, languages, time patterns.
3. **Climax** — the single most personal/impressive stat (the percentile, the hero number), held longest and largest.
4. **Resolve** — outro share card, motion settles to a clean freeze.

Never open on the biggest number; there is nowhere to go after it. Never end on motion; the last frame must be a clean, screenshot-ready card.

## A full 7-scene storyboard (23 s @ 30 fps = 690 frames)

| # | Scene | Frames | Sec | Beat |
|---|---|---|---|---|
| 1 | Intro: "{name}, your {year} recap" | 0–90 | 0–3 | Brand + palette set |
| 2 | Big number: pull requests merged | 90–210 | 3–7 | First count-up, hero scale |
| 3 | Top-5 repositories, staggered | 210–330 | 7–11 | Ranked list builds 1→5 |
| 4 | Top language / persona card | 330–420 | 11–14 | "You are a Steady Shipper" |
| 5 | Percentile: "more than {x}% of contributors" | 420–540 | 14–18 | Bar fills, climax stat |
| 6 | Peak month / heatmap | 540–600 | 18–20 | "March was your month" |
| 7 | Closing card: entrance in the first second, then still | 600–690 | 20–23 | Name + hero stat + one line, frozen for about 2 s or more |

Scale by stretching/trimming the montage scenes (3–6), never the intro or the count-up payoffs. For 15s, drop scenes 4 and 6. For 45 s, add a second list and a comparison scene.

## Scene-type recipes

**Intro.** Big name + year, palette wash. One line of motion: name slides/fades up over a gradient using the per-user `accent`. Sets the visual identity for the whole film.

**Big-number reveal.** One number, oversized (for example 180–240px), counts up with a spring, label below. Nothing else on screen. This is the most-shared scene type — give it room.

**Top-X list.** Ranks 1→5 enter staggered (rank 1 first), each `{rank, label, value}`. Rank number small and accent-colored, label bold white, value muted. The stagger *is* the animation; keep each row's motion identical.

**Superlative / persona.** Map data to a named archetype ("Steady Shipper", "Night Owl", "Reviewer-in-Chief"). Compute the label from thresholds so it personalizes automatically. Big label, one supporting line.

**Comparison / percentile.** "More than 92% of contributors." A horizontal bar fills to `percentile`, number counts up alongside. Strongest dopamine scene — usually the climax.

**Time / peak.** "Your busiest month was March." A simple 12-bar mini-chart with the peak bar in accent, others muted. Reads instantly even frozen.

**Outro share card.** Holds **completely still**, about 2 s or more. Name, @handle, product logo, short CTA/URL. No competing motion. This frame is the share asset — design it as a poster.

## Copywriting patterns (data → words)

Generate headline copy from the data, not hand-written per user:

- **Superlative tiers:** `percentile >= 99 ? "More than 99 % of contributors" : percentile >= 90 ? "More than 90 % of contributors" : "..."` (`percentile` is the share of peers the row exceeds; higher is better).
- **Persona from dominant dimension:** pick the archetype whose threshold the row clears (language share, late-night ratio, repositories touched).
- **Comparison framing:** always "more than X% of {peers}" — concrete peer group beats abstract numbers.
- **Second person, present, short.** "You reviewed 412 pull requests." Not "The user reviewed..." Each line about 7 words or fewer, so it fits one bold frame.

## 9:16 safe-area map

Render 1080×1920 for phone sharing, 1920×1080 for screens, decided with the person. In 9:16, Story/Reels/TikTok UI overlays the edges and the platform may crop.

| Zone | Region | Rule |
|---|---|---|
| Top 12% | 0–230px | Avoid type; platform clock/handle/close-button sit here |
| Bottom 18% | 1575–1920px | Avoid type/CTA; like/share/caption UI sits here |
| Center 80% h | ~230–1575px | All numbers, names, lists, the share CTA |
| Horizontal | center 90% w | Keep big type off the left/right 5% |

Place the single most important element at vertical center (~960px) — it survives every crop and is where the eye lands. Test by overlaying a TikTok/Reels UI mock and confirming no number is occluded.

## Motion language

Keep one motion vocabulary across all scenes so the film reads as one piece: same spring config for entrances, same fade for exits, accent color used consistently for "the number that matters." Consistency makes speed feel like confidence rather than chaos. Per-scene component code is in `recap-remotion-recipes.md`.
