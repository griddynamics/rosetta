"""The built-in engine: draws the timeline's frames with Pillow and pipes them to ffmpeg.

A diagram is not shown, it is built: each element strokes itself on at the moment the narrator
mentions it. Scenes come from a .drawio page, an image, bullets, code, a card or an html
animation (captured by html_scene.py).

How a frame is made
  1. The renderer works out a small "state" for the time t: which segment, how far each reveal
     has progressed, which bullet is lit, which html animation time. The state is hashable and
     holds everything in the base frame and nothing per-frame.
  2. The base frame (the scene at 2x supersampling, reduced to 1x) is memoized by that state,
     so a held or static moment is drawn once.
  3. The progress bar and the burned caption are drawn per frame on a 1x copy: cheap.
Workers receive the timeline, spec and diagrams once (Pool initializer); tasks are frame
index ranges. Frames go to ffmpeg as raw RGB, a bounded number in flight.
"""
from __future__ import annotations

import colorsys
import math
import os
import re
import subprocess
import sys
from collections import OrderedDict, deque
from functools import lru_cache
from multiprocessing import Pool
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

import drawio as DX
import timeline as T
from spec import ExplainerError, parse_size

SS = 2                               # supersample factor: scenes are drawn at 2x, then reduced
MEMO_SIZE = 4
CHUNK = 8                            # frames per worker task (consecutive: static frames hit the memo)

THEMES = {
    "dark": dict(bg=(14, 22, 33), ink=(232, 237, 242), muted=(158, 170, 182),
                 accent=(63, 169, 245), good=(108, 192, 74), warn=(255, 159, 28),
                 badge=(27, 79, 114), code_bg=(20, 29, 41), step=(255, 214, 10)),
    "light": dict(bg=(252, 252, 250), ink=(24, 32, 42), muted=(104, 116, 128),
                  accent=(0, 110, 190), good=(46, 125, 50), warn=(198, 104, 0),
                  badge=(221, 232, 242), code_bg=(242, 244, 246), step=(176, 132, 0)),
}

FONT_CANDIDATES = {
    "regular": ["/System/Library/Fonts/Supplemental/Arial.ttf", "/Library/Fonts/Arial.ttf",
                "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
                "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
                "C:/Windows/Fonts/arial.ttf"],
    "bold": ["/System/Library/Fonts/Supplemental/Arial Bold.ttf", "/Library/Fonts/Arial Bold.ttf",
             "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
             "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
             "C:/Windows/Fonts/arialbd.ttf"],
    "mono": ["/System/Library/Fonts/Menlo.ttc", "/System/Library/Fonts/Supplemental/Courier New.ttf",
             "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf", "C:/Windows/Fonts/consola.ttf"],
}
# Arial first, deliberately: Helvetica has no U+2192 (an arrow), which diagram labels use all
# the time, and Pillow draws a blank box instead of falling back to another font.

_FONTS: dict[str, str] = {}


def init_fonts(override=None):
    _FONTS.clear()
    font.cache_clear()
    for role, paths in FONT_CANDIDATES.items():
        p = (override or {}).get(role)
        _FONTS[role] = p if p and Path(p).is_file() else \
            next((c for c in paths if Path(c).is_file()), None)
    if not _FONTS["regular"]:
        raise ExplainerError("No usable TTF font found; set spec fonts.regular to a .ttf path.")
    for role in ("bold", "mono"):
        _FONTS[role] = _FONTS[role] or _FONTS["regular"]


@lru_cache(maxsize=512)
def font(size, bold=False, mono=False):
    role = "mono" if mono else ("bold" if bold else "regular")
    return ImageFont.truetype(_FONTS[role], max(6, int(size)))


# ---------------------------------------------------------------- small math
def lerp(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(int(round(x + (y - x) * t)) for x, y in zip(a, b))


def ease(p):
    p = max(0.0, min(1.0, p))
    return p * p * (3 - 2 * p)


def hex_rgb(h):
    h = (h or "").lstrip("#") if isinstance(h, str) else ""
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    if len(h) != 6:
        return None
    try:
        return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))
    except ValueError:
        return None


def readable(rgb, theme):
    """Lift a diagram colour so it reads on the canvas, keeping its hue: any .drawio palette
    works without a hand-written colour map."""
    if rgb is None:
        return theme["muted"]
    r, g, b = (c / 255 for c in rgb)
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    dark = sum(theme["bg"]) < 384
    if s < 0.12:
        l = 0.72 if dark else 0.34
    else:
        l = max(0.58, min(0.78, l)) if dark else min(0.44, max(0.26, l))
        s = max(0.42, min(0.88, s))
    return tuple(int(round(c * 255)) for c in colorsys.hls_to_rgb(h, l, s))


class Ctx:
    """Frame geometry and theme. Pixel constants are written for a 1080p frame (k = 1) and
    scale with the frame; S() also applies the supersample factor."""

    def __init__(self, W, H, theme, burn):
        self.W, self.H, self.theme, self.burn = W, H, THEMES[theme], burn
        self.k = min(W / 1920, H / 1080)
        self.bg = self.theme["bg"]
        # content area (1x pixels): below the header, above the caption band when burning
        self.box = (80 * self.k, 110 * self.k, W - 80 * self.k,
                    H - (155 if burn else 90) * self.k)

    def S(self, v):
        return v * SS * self.k

    def lw(self, v):
        return max(1, int(round(self.S(v))))

    def area(self):
        """Content area in supersampled pixels (x0, y0, x1, y1)."""
        return tuple(v * SS for v in self.box)


# ---------------------------------------------------------------- stroke primitives
def rounded_perimeter(x, y, w, h, r, n=72):
    pts = [(x + r, y)]
    for cx, cy, a0 in [(x + w - r, y + r, -90), (x + w - r, y + h - r, 0),
                       (x + r, y + h - r, 90), (x + r, y + r, 180)]:
        for k in range(n // 4 + 1):
            a = math.radians(a0 + 90 * k / (n // 4))
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    pts.append((x + r, y))
    return pts


def ellipse_perimeter(x, y, w, h, n=72):
    cx, cy, rx, ry = x + w / 2, y + h / 2, w / 2, h / 2
    return [(cx + rx * math.cos(2 * math.pi * k / n), cy + ry * math.sin(2 * math.pi * k / n))
            for k in range(n + 1)]


def partial(pts, p):
    """Prefix of a polyline covering fraction p of its length: the 'drawing itself' effect."""
    if p >= 1:
        return pts
    L = [math.dist(a, b) for a, b in zip(pts, pts[1:])]
    want = (sum(L) or 1) * p
    out = [pts[0]]
    for (a, b), seg in zip(zip(pts, pts[1:]), L):
        if want <= 0:
            break
        if seg <= want:
            out.append(b)
            want -= seg
        else:
            k = want / seg
            out.append((a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k))
            want = 0
    return out


def dashed(draw, pts, color, width, on=10, off=7):
    if len(pts) < 2:
        return
    drawing, left = True, on
    for a, b in zip(pts, pts[1:]):
        length = math.dist(a, b) or 1e-6
        s = 0.0
        while s < length:
            seg = min(left, length - s)
            if drawing:
                k0, k1 = s / length, (s + seg) / length
                draw.line([(a[0] + (b[0] - a[0]) * k0, a[1] + (b[1] - a[1]) * k0),
                           (a[0] + (b[0] - a[0]) * k1, a[1] + (b[1] - a[1]) * k1)],
                          fill=color, width=width)
            s += seg
            left -= seg
            if left <= 0:
                drawing, left = not drawing, (off if drawing else on)


def arrowhead(draw, a, b, color, size, filled=True):
    ang = math.atan2(b[1] - a[1], b[0] - a[0])
    p1 = (b[0] - size * math.cos(ang - 0.45), b[1] - size * math.sin(ang - 0.45))
    p2 = (b[0] - size * math.cos(ang + 0.45), b[1] - size * math.sin(ang + 0.45))
    if filled:
        draw.polygon([b, p1, p2], fill=color)
    else:
        draw.line([p1, b, p2], fill=color, width=max(2, int(size / 4)))


def split_token(draw, tok, f, width):
    """Pieces of one over-long token that each fit `width`: broken after / . - _ first, then
    anywhere as a last resort."""
    pieces, cur = [], ""
    parts = [p for p in re.split(r"(?<=[/.\-_])", tok) if p]
    for part in parts:
        if draw.textlength(part, font=f) > width:        # one piece alone is too wide
            for ch in part:
                if cur and draw.textlength(cur + ch, font=f) > width:
                    pieces.append(cur)
                    cur = ""
                cur += ch
        elif cur and draw.textlength(cur + part, font=f) > width:
            pieces.append(cur)
            cur = part
        else:
            cur += part
    return pieces + [cur] if cur else pieces


def wrap_text(draw, text, f, width):
    """Greedy word wrap by pixel width. A word wider than the line is broken (split_token)."""
    lines, cur = [], ""
    for word in text.split():
        pieces = [word] if draw.textlength(word, font=f) <= width else \
            split_token(draw, word, f, width)
        for n, piece in enumerate(pieces):
            glue = "" if n else " "                      # continuation pieces join without a space
            cand = cur + glue + piece if cur else piece
            if draw.textlength(cand, font=f) <= width or not cur:
                cur = cand
            else:
                lines.append(cur)
                cur = piece
    return lines + [cur] if cur else lines


def wrap_runs(draw, lines, w, size, pad):
    out = []
    for ln in lines:
        bold = any(r.get("bold") for r in ln)
        f = font(size, bold)
        for text in wrap_text(draw, "".join(r["text"] for r in ln), f, w - 2 * pad) or [""]:
            out.append((text, bold))
    return out


def text_block(draw, lines, cx, cy, w, h, base, color, alpha, bg, align="center",
               valign="middle", pad=6):
    """Multi-line label fitted to a box; shrinks until it fits. alpha fades it in from bg."""
    if not lines or alpha <= 0:
        return
    size = base
    for _ in range(5):
        wrapped = wrap_runs(draw, lines, w, size, pad)
        lh = size * 1.28
        if len(wrapped) * lh <= h - 2 * pad or h <= 0:
            break
        size *= 0.9
    y = cy - len(wrapped) * lh / 2 if valign == "middle" else cy + pad
    col = lerp(bg, color, alpha)
    for txt, bold in wrapped:
        f = font(size, bold)
        tw = draw.textlength(txt, font=f)
        x = (cx - tw / 2 if align == "center"
             else cx - w / 2 + pad if align == "left" else cx + w / 2 - pad - tw)
        draw.text((x, y), txt, font=f, fill=col)
        y += lh


# ---------------------------------------------------------------- diagram elements
def draw_element(draw, el, p, xf, glow, cx, labels):
    """p: eased reveal progress 0..1. xf: (scale, ox, oy) in supersampled pixels."""
    sc, ox, oy = xf
    st, bg, theme = el["st"], cx.bg, cx.theme
    col = readable(hex_rgb(st.get("strokeColor")), theme)

    if el["kind"] == "edge":
        pts = [(ox + x * sc, oy + y * sc) for x, y in el["pts"]]
        width = cx.lw(max(1.4, float(st.get("strokeWidth", 2)) * 1.1))
        part = partial(pts, p)
        col_a = lerp(bg, col, min(1.0, p * 1.5 + 0.2))
        if st.get("dashed") == "1":
            dashed(draw, part, col_a, width, on=cx.S(9), off=cx.S(6))
        else:
            draw.line(part, fill=col_a, width=width, joint="curve")
        if p >= 0.98 and len(part) >= 2 and st.get("endArrow") != "none":
            arrowhead(draw, part[-2], part[-1], col, cx.S(11), filled=st.get("endFill") != "0")
        if el.get("label") and p > 0.6:
            best, blen = (pts[0], pts[1]), -1
            for s_, e_ in zip(pts, pts[1:]):
                length = abs(e_[0] - s_[0]) + abs(e_[1] - s_[1])
                if length > blen:
                    blen, best = length, (s_, e_)
            mx, my = (best[0][0] + best[1][0]) / 2, (best[0][1] + best[1][1]) / 2
            horiz = abs(best[1][1] - best[0][1]) < abs(best[1][0] - best[0][0])
            labels.append((el["label"], mx, my, horiz, ease((p - 0.6) / 0.4), col, sc))
        return

    x, y, w, h = el["box"]
    X, Y, Wd, Hd = ox + x * sc, oy + y * sc, w * sc, h * sc
    kind, lw = el["kind"], cx.lw(2.2)

    if kind == "step":                                  # numbered badge: pops in
        k = ease(min(1.0, p * 1.4))
        r = (Wd / 2) * (1.0 + 0.25 * math.sin(math.pi * k)) * k
        mx, my = X + Wd / 2, Y + Hd / 2
        draw.ellipse([mx - r, my - r, mx + r, my + r], fill=lerp(bg, theme["step"], k))
        if k > 0.5:
            f = font(12 * sc, True)
            t = DX.plain(el["lines"])
            draw.text((mx - draw.textlength(t, font=f) / 2, my - 7.5 * sc), t, font=f,
                      fill=lerp(theme["step"], (16, 20, 26) if sum(bg) < 384
                                else (255, 255, 255), 0.92))
        return

    if kind == "text":
        fc = hex_rgb(st.get("fontColor"))
        text_block(draw, el["lines"], X + Wd / 2, Y + Hd / 2, Wd, max(Hd, 1), 12 * sc,
                   readable(fc, theme) if fc else theme["muted"], p, bg,
                   align=st.get("align", "left"))
        return

    if kind == "actor":                                 # stick figure, limb by limb
        c = lerp(bg, col, p)
        mx, r = X + Wd / 2, Wd * 0.26
        seq = [("ellipse", [mx - r, Y, mx + r, Y + 2 * r]),
               ("line", [(mx, Y + 2 * r), (mx, Y + Hd * 0.66)]),
               ("line", [(X, Y + Hd * 0.42), (X + Wd, Y + Hd * 0.42)]),
               ("line", [(mx, Y + Hd * 0.66), (X, Y + Hd)]),
               ("line", [(mx, Y + Hd * 0.66), (X + Wd, Y + Hd)])]
        for k_, pts in seq[:int(math.ceil(p * len(seq)))]:
            if k_ == "ellipse":
                draw.ellipse(pts, outline=c, width=lw)
            else:
                draw.line(pts, fill=c, width=lw)
        name = [[{"text": DX.plain([ln]), "bold": False}] for ln in el["lines"]]
        text_block(draw, name, mx, Y + Hd + 14 * sc, Wd * 4, 0, 11 * sc, theme["muted"],
                   ease((p - 0.5) / 0.5), bg, valign="top")
        return

    if kind == "group":                                 # dashed frame around a sub-system
        c = lerp(bg, readable(hex_rgb(st.get("strokeColor")) or (160, 170, 180), theme), p)
        dashed(draw, partial(rounded_perimeter(X, Y, Wd, Hd, cx.S(6)), p), c, cx.lw(1.5),
               on=cx.S(8), off=cx.S(6))
        title = DX.plain(el["lines"])
        if title:
            draw.text((X + 12 * sc, Y + 6 * sc), title, font=font(11 * sc, True),
                      fill=lerp(bg, theme["muted"], p))
        return

    fill = lerp(bg, lerp(bg, col, 0.16), p)
    outline = lerp(bg, col, min(1.0, p * 1.2))
    if glow > 0:                                        # brief halo as it lands
        g, o = lerp(bg, col, 0.35 * glow), cx.S(6)
        draw.rounded_rectangle([X - o, Y - o, X + Wd + o, Y + Hd + o], radius=cx.S(10),
                               outline=g, width=cx.lw(5))

    if kind == "folder":
        th, tw_ = 16 * sc, min(70 * sc, Wd * 0.45)
        if p > 0.05:
            draw.rectangle([X, Y + th, X + Wd, Y + Hd], fill=fill)
            draw.rectangle([X, Y, X + tw_, Y + th], fill=fill)
        per = [(X, Y + th), (X, Y), (X + tw_, Y), (X + tw_, Y + th), (X + Wd, Y + th),
               (X + Wd, Y + Hd), (X, Y + Hd), (X, Y + th)]
        draw.line(partial(per, p), fill=outline, width=lw, joint="curve")
        body = (X, Y + th, Wd, Hd - th)
    elif kind == "note":
        s_ = 14 * sc
        per = [(X, Y), (X + Wd - s_, Y), (X + Wd, Y + s_), (X + Wd, Y + Hd), (X, Y + Hd), (X, Y)]
        if p > 0.05:
            draw.polygon(per[:-1], fill=fill)
        draw.line(partial(per, p), fill=outline, width=lw, joint="curve")
        if p >= 1:
            draw.line([(X + Wd - s_, Y), (X + Wd - s_, Y + s_), (X + Wd, Y + s_)],
                      fill=outline, width=lw)
        body = (X, Y, Wd, Hd)
    elif kind == "ellipse":
        if p > 0.05:
            draw.ellipse([X, Y, X + Wd, Y + Hd], fill=fill)
        draw.line(partial(ellipse_perimeter(X, Y, Wd, Hd), p), fill=outline, width=lw,
                  joint="curve")
        body = (X + Wd * 0.1, Y + Hd * 0.12, Wd * 0.8, Hd * 0.76)
    elif kind == "diamond":
        per = [(X + Wd / 2, Y), (X + Wd, Y + Hd / 2), (X + Wd / 2, Y + Hd), (X, Y + Hd / 2),
               (X + Wd / 2, Y)]
        if p > 0.05:
            draw.polygon(per[:-1], fill=fill)
        draw.line(partial(per, p), fill=outline, width=lw, joint="curve")
        body = (X + Wd * 0.16, Y + Hd * 0.14, Wd * 0.68, Hd * 0.72)
    else:
        r = cx.S(8) if st.get("rounded") == "1" else cx.S(2)
        if p > 0.05:
            draw.rounded_rectangle([X, Y, X + Wd, Y + Hd], radius=r, fill=fill)
        per = rounded_perimeter(X, Y, Wd, Hd, max(r, 0.01))
        if st.get("dashed") == "1":
            dashed(draw, partial(per, p), outline, lw, on=cx.S(8), off=cx.S(5))
        else:
            draw.line(partial(per, p), fill=outline, width=lw, joint="curve")
        body = (X, Y, Wd, Hd)

    fc = hex_rgb(st.get("fontColor"))
    bx, by, bw, bh = body
    text_block(draw, el["lines"], bx + bw / 2, by + bh / 2, bw, bh, 13.5 * sc,
               readable(fc, theme) if fc else theme["ink"], ease((p - 0.35) / 0.65), bg,
               align=st.get("align", "center"))


def draw_edge_labels(draw, labels, cx):
    W2 = cx.W * SS
    for txt, mx, my, horiz, a, col, s_ in labels:       # on top of everything, boxed out
        f = font(12 * s_)
        tw, th = draw.textlength(txt, font=f), 14 * s_
        if horiz:
            x0, y0 = mx - tw / 2, my - th - cx.S(4)
        elif mx + cx.S(8) + tw > W2 - cx.S(40):
            x0, y0 = mx - cx.S(8) - tw, my - th / 2
        else:
            x0, y0 = mx + cx.S(8), my - th / 2
        draw.rectangle([x0 - cx.S(3), y0 - cx.S(1), x0 + tw + cx.S(3), y0 + th + cx.S(2)],
                       fill=cx.bg)
        draw.text((x0, y0), txt, font=f, fill=lerp(cx.bg, col, a))


# ---------------------------------------------------------------- chrome, cards, panels
def chrome(draw, seg, cx):
    theme = cx.theme
    badge = seg.badge
    f2 = font(cx.S(15), True)
    right = cx.W * SS - cx.S(60)
    if badge:
        tw = draw.textlength(badge, font=f2)
        x1 = right - tw - cx.S(24)
        draw.rounded_rectangle([x1, cx.S(36), x1 + tw + cx.S(24), cx.S(68)], radius=cx.S(8),
                               fill=theme["badge"])
        draw.text((x1 + cx.S(12), cx.S(43)), badge, font=f2, fill=theme["ink"])
        right = x1 - cx.S(20)
    left = " \u00b7 ".join(x for x in (seg.label, seg.title) if x)
    size = cx.S(22)
    while draw.textlength(left, font=font(size, True)) > right - cx.S(60) and size > cx.S(10):
        size *= 0.93
    draw.text((cx.S(60), cx.S(34)), left, font=font(size, True), fill=theme["ink"])


def draw_card(draw, seg, fade, line_alpha, cx):
    theme, bg, W2, H2 = cx.theme, cx.bg, cx.W * SS, cx.H * SS
    lines = seg.lines
    f = font(cx.S(58), True)
    wrapped = wrap_text(draw, seg.title, f, W2 - cx.S(320))
    y = H2 * (0.34 if lines else 0.42) - len(wrapped) * cx.S(34)
    for w_ in wrapped:
        draw.text(((W2 - draw.textlength(w_, font=f)) / 2, y), w_, font=f,
                  fill=lerp(bg, theme["ink"], fade))
        y += cx.S(70)
    if seg.subtitle:
        f2 = font(cx.S(25))
        for w_ in wrap_text(draw, seg.subtitle, f2, W2 - cx.S(360)):
            draw.text(((W2 - draw.textlength(w_, font=f2)) / 2, y + cx.S(14)), w_, font=f2,
                      fill=lerp(bg, theme["accent"], fade))
            y += cx.S(36)
        y += cx.S(20)
    if lines:
        f3 = font(cx.S(27))
        y0 = y + cx.S(50)
        widest = max(draw.textlength(ln, font=f3) for ln in lines)
        x0 = (W2 - (widest + cx.S(34))) / 2
        for i, (ln, a) in enumerate(zip(lines, line_alpha)):
            if a <= 0:
                continue
            yy = y0 + i * cx.S(58)
            if seg.bullet == "dot":
                draw.ellipse([x0, yy + cx.S(12), x0 + cx.S(14), yy + cx.S(26)],
                             fill=lerp(bg, theme["good"], a))
            else:
                draw.text((x0, yy), f"{i + 1}.", font=font(cx.S(27), True),
                          fill=lerp(bg, theme["accent"], a))
            draw.text((x0 + cx.S(34), yy), ln, font=f3, fill=lerp(bg, theme["ink"], a))


def fit_font_size(draw, lines, size, max_w, mono=False, bold=False):
    """Largest size <= `size` at which the widest line fits `max_w`."""
    widest = max((draw.textlength(ln, font=font(size, bold, mono)) for ln in lines), default=0)
    return size if widest <= max_w else size * max_w / widest


def draw_code(draw, code, size, shown, highlight, cx):
    """Code panel: lines type on, the beat's range stays lit and the rest dims."""
    theme, bg = cx.theme, cx.bg
    X0, Y0, X1, Y1 = cx.area()
    lh = size * 1.55
    top = (Y0 + Y1) / 2 - len(code) * lh / 2
    panel = [X0 + cx.S(10), top - cx.S(30), X1 - cx.S(10), top + len(code) * lh + cx.S(30)]
    draw.rounded_rectangle(panel, radius=cx.S(12), fill=theme["code_bg"])
    x0 = panel[0] + cx.S(96)
    for i, ln in enumerate(code[:shown]):
        lit = (not highlight) or any(a - 1 <= i <= b - 1 for a, b in highlight)
        col = theme["ink"] if lit else theme["muted"]
        if lit and highlight:
            draw.rectangle([panel[0] + cx.S(8), top + i * lh - cx.S(4), panel[2] - cx.S(8),
                            top + (i + 1) * lh - cx.S(4)],
                           fill=lerp(theme["code_bg"], theme["accent"], 0.13))
        draw.text((x0 - cx.S(56), top + i * lh), f"{i + 1:>3}", font=font(size * 0.8, mono=True),
                  fill=lerp(bg, theme["muted"], 0.6))
        draw.text((x0, top + i * lh), ln.rstrip("\n").replace("\t", "    "),
                  font=font(size, mono=True),
                  fill=lerp(theme["code_bg"], col, 1.0 if lit else 0.75))


def bullet_layout(draw, lines, cx):
    """-> (font size, wrapped lines per bullet). Starts at 32 px and shrinks only when the
    whole list would be taller than the content area."""
    X0, Y0, X1, Y1 = cx.area()
    size = cx.S(32)
    while True:
        f = font(size)
        wrapped = [wrap_text(draw, ln, f, X1 - X0 - cx.S(170)) or [""] for ln in lines]
        total = sum(len(w) for w in wrapped) * size * 1.3 + len(lines) * size * 0.45
        if total <= Y1 - Y0 or size <= cx.S(14):
            return size, wrapped
        size *= 0.92


def draw_bullets(draw, layout, shown, cx):
    """shown: [(index, alpha, lit)]; every bullet is placed whether or not it is shown yet."""
    theme, bg = cx.theme, cx.bg
    X0, Y0, X1, Y1 = cx.area()
    size, wrapped = layout
    f, lh, gap = font(size), size * 1.3, size * 0.45
    tops, y = [], 0.0
    for w in wrapped:
        tops.append(y)
        y += len(w) * lh + gap
    top = (Y0 + Y1) / 2 - (y - gap) / 2
    widest = max(draw.textlength(x, font=f) for w in wrapped for x in w)
    bx = (X0 + X1 - (widest + cx.S(50))) / 2
    for i, a, lit in shown:
        yy = top + tops[i]
        d = size * 0.5
        draw.ellipse([bx, yy + lh * 0.3, bx + d, yy + lh * 0.3 + d],
                     fill=lerp(bg, theme["good"] if lit else theme["muted"], a))
        for n, x in enumerate(wrapped[i]):
            draw.text((bx + cx.S(50), yy + n * lh), x, font=f,
                      fill=lerp(bg, theme["ink"] if lit else theme["muted"], a))


def fit_image(im, box_w, box_h):
    k = min(box_w / im.width, box_h / im.height)
    return im.resize((max(1, int(im.width * k)), max(1, int(im.height * k))), Image.LANCZOS)


# ---------------------------------------------------------------- the burned caption
def draw_caption(img, text, cx):
    """Caption box on the 1x frame: white on translucent black, so it reads on both themes,
    inside the safe area (7% side margins, 4% bottom)."""
    d = ImageDraw.Draw(img)
    lines = text.split("\n")
    size = 30 * cx.k
    widest = max(d.textlength(x, font=font(size)) for x in lines)
    if widest > cx.W * 0.86:
        size *= cx.W * 0.86 / widest
    f = font(size)
    widest = max(d.textlength(x, font=f) for x in lines)
    lh, padx, pady = size * 1.4, size * 0.75, size * 0.4
    x0, x1 = (cx.W - widest) / 2 - padx, (cx.W + widest) / 2 + padx
    y1 = cx.H - 0.04 * cx.H
    y0 = y1 - len(lines) * lh - 2 * pady
    box = [int(x0), int(y0), int(x1), int(y1)]
    mask = Image.new("L", (box[2] - box[0] + 1, box[3] - box[1] + 1), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, mask.width - 1, mask.height - 1],
                                           radius=int(size * 0.35), fill=200)
    img.paste((0, 0, 0), (box[0], box[1]), mask)
    y = y0 + pady + (lh - size) / 2 - size * 0.08
    for x in lines:
        d.text(((cx.W - d.textlength(x, font=f)) / 2, y), x, font=f, fill=(255, 255, 255))
        y += lh


# ---------------------------------------------------------------- the renderer
def html_ms(beat, t):
    """Animation time in whole milliseconds: the one rounding shared by capture and drawing."""
    return int(round(T.play_at(beat, t) * 1000))


def frame_for(tl, t):
    """Frame number for time t, clamped to the video: used by capture and drawing alike."""
    return min(max(0, int(round(t * tl.fps))), max(0, int(tl.total * tl.fps) - 1))


def beat_at(seg, t):
    return next((b for b in seg.beats if b.start <= t < b.end), seg.beats[-1])


class Renderer:
    """Frames for a timeline. Build one per process; frame(k) -> raw RGB bytes."""

    def __init__(self, tl, spec, diagrams, html_frames, burn):
        init_fonts(spec.get("fonts"))
        self.tl, self.burn, self.diagrams, self.html_frames = tl, burn, diagrams, html_frames
        self.cx = Ctx(tl.width, tl.height, tl.theme, burn)
        self.cue_starts = [c.start for c in tl.cues]
        self.memo: OrderedDict = OrderedDict()
        self.assets: dict = {}

    # ---- state: everything the base frame depends on
    def state(self, i, seg, t):
        lt = t - seg.start
        if seg.kind == "card":
            fade = min(1.0, lt / 0.5, max(0.0, (seg.end - t) / 0.4))
            return ("card", fade, tuple(ease((lt - 0.6 - n * 0.5) / 0.5) * fade
                                        for n in range(len(seg.lines))))
        blend = min(1.0, lt / 0.5)
        if seg.kind == "drawio":
            shown = []
            for b in seg.beats:
                for r in b.reveal:
                    if t >= r["at"]:
                        done = t - r["at"] - r["dur"]
                        shown.append((r["id"], ease((t - r["at"]) / r["dur"]),
                                      max(0.0, 1.0 - done / 1.2) if done > 0 else 0.0))
            return ("drawio", blend, tuple(shown))
        b = beat_at(seg, t)
        if seg.kind == "image":
            return ("image", blend, self.crop(i, seg, b, t))
        if seg.kind == "bullets":
            shown = tuple((n, ease((t - seg.line_starts[n]) / 0.5),
                           b.lit is None or b.lit == n) for n in range(b.show or 0))
            return ("bullets", blend, shown)
        if seg.kind == "code":
            n = len(seg.source["code_lines"])
            typed = n if lt >= 1.6 else int(n * lt / 1.6)
            return ("code", blend, max(1, typed), tuple(map(tuple, b.highlight or ())))
        if seg.kind == "html":
            return ("html", blend, html_ms(b, t))
        raise ValueError(seg.kind)

    def crop(self, i, seg, b, t):
        """Crop box (ints) in the fitted image for the focus push-in at time t, or None while
        the whole image shows."""
        fx, fy, zoom = T.focus_at(seg.beats, t)
        if zoom <= 1.0001:
            return None
        w, h = self.image(i, seg).size
        cw, ch = w / zoom, h / zoom
        x0 = min(max(fx * w - cw / 2, 0), w - cw)
        y0 = min(max(fy * h - ch / 2, 0), h - ch)
        return (int(x0), int(y0), int(x0 + cw), int(y0 + ch))

    # ---- assets, loaded once per process
    def image(self, i, seg):
        key = ("img", i)
        if key not in self.assets:
            X0, Y0, X1, Y1 = self.cx.area()
            im = Image.open(seg.source["path"]).convert("RGB")
            self.assets[key] = fit_image(im, X1 - X0, Y1 - Y0)
        return self.assets[key]

    def code_size(self, i, seg, draw):
        """Code font size that fits the content area (cached)."""
        key = ("size", i)
        if key not in self.assets:
            cx = self.cx
            X0, Y0, X1, Y1 = cx.area()
            lines = [ln.replace("\t", "    ") for ln in seg.source["code_lines"]]
            size = fit_font_size(draw, lines, cx.S(float(seg.source.get("font_size", 19))),
                                 X1 - X0 - cx.S(150), mono=True)
            self.assets[key] = min(size, (Y1 - Y0 - cx.S(80)) / (len(lines) * 1.55))
        return self.assets[key]

    def bullets(self, i, seg, draw):
        key = ("bullets", i)
        if key not in self.assets:
            self.assets[key] = bullet_layout(draw, seg.source["lines"], self.cx)
        return self.assets[key]

    # ---- the base frame
    def base(self, i, seg, st):
        key = (i, st)
        if key in self.memo:
            self.memo.move_to_end(key)
            return self.memo[key]
        img = self.draw_base(i, seg, st)
        self.memo[key] = img
        if len(self.memo) > MEMO_SIZE:
            self.memo.popitem(last=False)
        return img

    def draw_base(self, i, seg, st):
        cx = self.cx
        img = Image.new("RGB", (cx.W * SS, cx.H * SS), cx.bg)
        draw = ImageDraw.Draw(img)
        kind = st[0]
        if kind == "card":
            draw_card(draw, seg, st[1], st[2], cx)
        else:
            chrome(draw, seg, cx)
            X0, Y0, X1, Y1 = cx.area()
            if kind == "drawio":
                self.draw_diagram(draw, i, seg, st[2])
            elif kind == "image":
                im = self.image(i, seg)
                if st[2]:
                    im = im.crop(st[2]).resize(im.size, Image.LANCZOS)
                img.paste(im, (int((X0 + X1 - im.width) / 2), int((Y0 + Y1 - im.height) / 2)))
            elif kind == "bullets":
                draw_bullets(draw, self.bullets(i, seg, draw), st[2], cx)
            elif kind == "code":
                draw_code(draw, seg.source["code_lines"], self.code_size(i, seg, draw), st[2],
                          st[3], cx)
            elif kind == "html":
                self.paste_html(img, i, seg, st[2])
            if st[1] < 1.0:                           # ease in from the chapter card
                img = Image.blend(Image.new("RGB", img.size, cx.bg), img, st[1])
        return img.reduce(SS)

    def draw_diagram(self, draw, i, seg, shown):
        cx = self.cx
        page = self.diagrams[seg.scene]
        bx0, by0, bx1, by1 = page["bounds"]
        bw, bh = max(bx1 - bx0, 1), max(by1 - by0, 1)
        X0, Y0, X1, Y1 = cx.area()
        sc = min((X1 - X0) / bw, (Y1 - Y0) / bh)
        xf = (sc, X0 + ((X1 - X0) - bw * sc) / 2 - bx0 * sc,
              Y0 + ((Y1 - Y0) - bh * sc) / 2 - by0 * sc)
        els, labels = page["els"], []
        layer = {"group": 0, "edge": 1, "step": 3}
        glowing = ("box", "folder", "note", "ellipse", "diamond")
        for cid, p, glow in sorted(shown, key=lambda s: layer.get(els[s[0]]["kind"], 2)):
            el = els[cid]
            draw_element(draw, el, p, xf, glow if el["kind"] in glowing else 0, cx, labels)
        draw_edge_labels(draw, labels, cx)

    def paste_html(self, img, i, seg, ms):
        X0, Y0, X1, Y1 = self.cx.area()
        path = self.html_frames.get((i, ms))
        if path is None:
            raise ExplainerError(f"scene {seg.scene!r}: html frame at {ms} ms was not captured")
        im = Image.open(path).convert("RGBA")
        if im.width > X1 - X0 + 1 or im.height > Y1 - Y0 + 1:
            im = fit_image(im, X1 - X0, Y1 - Y0)
        # the page's own alpha is the mask: a transparent background shows the theme behind
        img.paste(im.convert("RGB"), (int((X0 + X1 - im.width) / 2), int((Y0 + Y1 - im.height) / 2)),
                  im.getchannel("A"))

    # ---- one frame
    def frame(self, k):
        t = k / self.tl.fps
        i = self.tl.segment_at(t)
        seg = self.tl.segments[i]
        img = self.base(i, seg, self.state(i, seg, t)).copy()
        cx = self.cx
        if seg.kind != "card":                        # progress bar
            h = max(2, round(3 * cx.k))
            ImageDraw.Draw(img).rectangle(
                [0, cx.H - h, int(cx.W * min(1.0, t / max(self.tl.total, 0.1))), cx.H],
                fill=cx.theme["accent"])
        if self.burn:
            n = self.cue_index(t)
            if n is not None:
                draw_caption(img, self.tl.cues[n].text, cx)
        return img.tobytes()

    def cue_index(self, t):
        import bisect
        n = bisect.bisect_right(self.cue_starts, t) - 1
        return n if n >= 0 and t < self.tl.cues[n].end else None

    def png(self, k, path):
        img = Image.frombytes("RGB", (self.cx.W, self.cx.H), self.frame(k))
        img.save(path)


# ---------------------------------------------------------------- html frames
def html_viewport(tl, burn):
    """Default viewport an html animation is captured at: the content area."""
    box = Ctx(tl.width, tl.height, tl.theme, burn).box
    return int(box[2] - box[0]), int(box[3] - box[1])


def html_play_durations(spec):
    """{scene id: window.__duration} for the spec's html scenes (opens a browser, cached)."""
    import html_scene
    out = {}
    for i, sc in enumerate(spec["scenes"], 1):
        if sc["source"]["type"] == "html":
            size = parse_size(sc["source"].get("size"))
            out[sc["id"]] = html_scene.duration(sc["source"]["path"], size or (1280, 720),
                                                f"scene {i} ({sc['id']})")
    return out


def capture_html(tl, frames, burn):
    """Capture every html frame the given frame numbers need.
    -> {(segment index, ms): png path}. Runs in the parent, before any Pool."""
    import html_scene
    need: dict[int, set] = {}
    for k in frames:
        t = k / tl.fps
        i = tl.segment_at(t)
        seg = tl.segments[i]
        if seg.kind == "html":
            beat = beat_at(seg, t)
            if beat.play is None:
                raise ExplainerError(f"scene {seg.scene!r}: html animation length unknown")
            need.setdefault(i, set()).add(html_ms(beat, t))
    vw, vh = html_viewport(tl, burn)
    out = {}
    for i, ms in need.items():
        seg = tl.segments[i]
        size = parse_size(seg.source.get("size")) or (vw, vh)
        paths = html_scene.capture(seg.source["path"], sorted(ms), size, SS,
                                   f"scene {seg.scene!r}")
        out.update({(i, m): p for m, p in paths.items()})
    return out


# ---------------------------------------------------------------- workers and the encoder
_R: Renderer | None = None


def _init(tl, spec, diagrams, html_frames, burn):
    global _R
    _R = Renderer(tl, spec, diagrams, html_frames, burn)


def _work(rng):
    return [_R.frame(k) for k in range(*rng)]


def encode(tl, spec, diagrams, html_frames, out, audio=None, jobs=None, seconds=None,
           burn=True, progress=None):
    """Render frames to `out` (.mp4: H.264 yuv420p, AAC, +faststart). `seconds` cuts it short."""
    fps = tl.fps
    n = max(1, round(min(tl.total, seconds or tl.total) * fps))
    jobs = max(1, jobs or min(8, os.cpu_count() or 4))
    cmd = ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24",
           "-s", f"{tl.width}x{tl.height}", "-framerate", str(fps), "-i", "-"]
    if audio:
        cmd += ["-i", str(audio), "-c:a", "copy", "-shortest"]
    cmd += ["-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
            "-movflags", "+faststart", "-frames:v", str(n), str(out)]
    ff = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    ranges = [(lo, min(n, lo + CHUNK)) for lo in range(0, n, CHUNK)]
    done = 0

    def write(frames):
        nonlocal done
        try:
            for fr in frames:
                ff.stdin.write(fr)
                done += 1
        except BrokenPipeError:
            raise ExplainerError("ffmpeg stopped early: "
                                 + ff.stderr.read().decode(errors="replace")[:500]) from None
        if progress and done % max(1, fps * 10) < CHUNK:
            progress(done / fps, n / fps)

    try:
        args = (tl, spec, diagrams, html_frames, burn)
        if jobs == 1:
            _init(*args)
            for r in ranges:
                write(_work(r))
        else:
            with Pool(jobs, initializer=_init, initargs=args) as pool:
                pending = deque()
                for r in ranges:                      # bounded: at most jobs+1 chunks in flight
                    pending.append(pool.apply_async(_work, (r,)))
                    if len(pending) > jobs:
                        write(pending.popleft().get())
                while pending:
                    write(pending.popleft().get())
        ff.stdin.close()
    except BaseException:
        ff.kill()
        raise
    finally:
        ff.wait()
    err = ff.stderr.read().decode(errors="replace")
    ff.stderr.close()
    if ff.returncode:
        raise ExplainerError(f"ffmpeg failed ({ff.returncode}): {err[:500]}")
    return Path(out)


def still_png(tl, spec, diagrams, html_frames, t, out, burn=True):
    """One frame at time t as a PNG."""
    r = Renderer(tl, spec, diagrams, html_frames, burn)
    r.png(frame_for(tl, t), out)
    return Path(out)
