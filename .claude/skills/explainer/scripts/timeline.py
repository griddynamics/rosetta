"""The timeline: spec + narration durations -> what is on screen at every second.

PURE: no file access, no Pillow, no network. Everything the renderer (render.py) and any other
consumer (for example a Remotion composition) needs is in the result, so nothing downstream
re-derives timing. `Timeline.to_dict()` is the `<out>.timeline.json` contract, version 1.

Build it with `build(spec, durations, diagrams, measured=..., fps=..., html_durations=...)`:
  spec            the dict returned by spec.load_spec
  durations       {normalized spoken text: seconds}; a line not in it is estimated from its
                  word count and `spec["wpm"]`
  diagrams        {scene id: {"order": [element ids in page order]}} for drawio scenes
  measured        True when every duration comes from real audio (sets `timing`)
  html_durations  {scene id: seconds}, the html animation's `window.__duration`, optional

timeline.json (all times in seconds from the start of the video)
----------------------------------------------------------------
top level
  version        1
  timing         "measured" (durations come from audio) or "estimated" (words / wpm)
  total          video length
  video          {width, height, fps, theme}
  title, subtitle
  segments[]     contiguous: segments[i].end == segments[i+1].start, first starts at 0 and the
                 last ends at `total`
  speech[]       every spoken line: {start, end, text, caption, scene}. `scene` is a scene id,
                 "intro" or "outro". Where an audio clip is placed; `caption` is what is shown
  cues[]         caption cues {start, end, text}; `text` has "\\n" between its (at most 2) lines
  chapters[]     {id, title, start, end}: "intro", every scene id, "outro" (those that exist);
                 contiguous like segments
  warnings[]     strings: diagram ids never revealed or not on the page, an html `play`
                 window that ends after the animation's duration, etc.
segment
  kind           "card" or the scene's source type: "drawio" | "image" | "bullets" | "code" |
                 "html"
  role           for cards "intro" | "chapter" | "statement" | "checklist" | "outro";
                 for content segments "scene"
  start, end
  scene          scene id ("intro"/"outro" for those cards)
  label, title, subtitle, badge   text shown for the segment (a card shows title + subtitle)
  lines          card list items (statement, checklist, outro), else []
  bullet         "dot" | "number" for card lists
  source         content segments only: the validated source (type, path, page, skip, lines,
                 code_lines, range, font_size, size ...). `path` is relative to the folder of
                 the .timeline.json file (absolute in memory)
  beats[]        content segments only, contiguous, the first starts at the segment start and
                 the last ends at the segment end (it includes the closing pause)
  hidden[]       drawio: element ids never revealed (no beat is "auto")
  unknown[]      drawio: ids named by a beat that are not on the page (ignored)
beat
  start, end
  say, caption   spoken and on-screen text, or null for a silent beat
  speech_start, speech_end   null for a silent beat; speech_end <= end (the rest is the gap)
  reveal[]       drawio: [{id, at, dur}] each element strokes on from `at` for `dur`
  focus          image: [x, y, zoom] or null
  show           bullets: how many lines are visible during the beat
  lit            bullets: index of the highlighted line, null = all lit
  line_starts    on the segment, bullets: time each line first appears
  highlight      code: [[a, b], ...] lines counted on screen, or null
  play           html: [from, to] on the animation's own timeline, stretched over the beat
                 (null when it depends on an unknown animation duration)
"""
from __future__ import annotations

import json
import math
import os
from dataclasses import asdict, dataclass, field
from typing import Optional

import captions as C

VERSION = 1
DEFAULT_WPM = 150.0
ESTIMATE_PAD = 0.25            # seconds added to every estimated line
HOLD = 2.0                     # a beat without speech
CARD_HOLD = 2.5                # a card or checklist without speech
CHAPTER_SECONDS = 2.4
SCENE_TAIL = 0.4               # pause after the last beat of a content scene
REVEAL_LEAD = 1.0              # the last reveal lands this long before the sentence ends
# (lead before the speech starts, tail after it ends) per card role
CARD_TIMING = {"intro": (1.6, 1.0), "statement": (0.4, 1.6), "checklist": (0.5, 1.6),
               "outro": (0.4, 2.2)}


# ---------------------------------------------------------------- data
@dataclass
class Beat:
    start: float
    end: float
    say: Optional[str] = None
    caption: Optional[str] = None
    speech_start: Optional[float] = None
    speech_end: Optional[float] = None
    reveal: list = field(default_factory=list)
    focus: Optional[list] = None
    show: Optional[int] = None
    lit: Optional[int] = None
    highlight: Optional[list] = None
    play: Optional[list] = None


@dataclass
class Segment:
    kind: str
    role: str
    start: float
    end: float
    scene: str
    label: str = ""
    title: str = ""
    subtitle: str = ""
    badge: str = ""
    lines: list = field(default_factory=list)
    bullet: str = "dot"
    source: Optional[dict] = None
    beats: list = field(default_factory=list)
    line_starts: list = field(default_factory=list)
    hidden: list = field(default_factory=list)
    unknown: list = field(default_factory=list)


@dataclass
class Speech:
    start: float
    end: float
    text: str
    caption: str
    scene: str


@dataclass
class Chapter:
    id: str
    title: str
    start: float
    end: float


@dataclass
class Timeline:
    timing: str
    total: float
    width: int
    height: int
    fps: int
    theme: str
    title: str
    subtitle: str
    segments: list
    speech: list
    cues: list
    chapters: list
    warnings: list
    version: int = VERSION

    def to_dict(self, base=None) -> dict:
        """The timeline as plain data. With `base` (the folder of the file it is written to),
        a source's absolute `path` becomes relative to it and `file` is dropped, so no
        machine-specific path lands in a shared file."""
        d = asdict(self)
        d["video"] = {k: d.pop(k) for k in ("width", "height", "fps", "theme")}
        if base is not None:
            for seg in d["segments"]:
                src = seg.get("source")
                if src:
                    src.pop("file", None)
                    if src.get("path"):
                        src["path"] = os.path.relpath(src["path"], base).replace(os.sep, "/")
        return d

    def to_json(self, base=None) -> str:
        return json.dumps(self.to_dict(base), indent=2, ensure_ascii=False) + "\n"

    def segment_at(self, t: float) -> int:
        """Index of the segment showing at time t (the last one for t >= total)."""
        lo, hi = 0, len(self.segments) - 1
        while lo < hi:
            mid = (lo + hi + 1) // 2
            if self.segments[mid].start <= t:
                lo = mid
            else:
                hi = mid - 1
        return lo


def chapters_json(tl: Timeline, video_name: str) -> str:
    data = {"video": video_name, "timing": tl.timing,
            "chapters": [{"id": c.id, "title": c.title, "start": round(c.start, 2),
                          "end": round(c.end, 2)} for c in tl.chapters]}
    return json.dumps(data, indent=2, ensure_ascii=False) + "\n"


# ---------------------------------------------------------------- spoken text
def norm(text: str) -> str:
    return " ".join((text or "").split())


def estimate_seconds(text: str, wpm: float = DEFAULT_WPM) -> float:
    return max(1, len(text.split())) / wpm * 60.0 + ESTIMATE_PAD


def scene_beats(sc: dict) -> list[dict]:
    """The beats that play: none given -> one silent beat; a card speaks its first beat only."""
    beats = sc.get("beats") or [{}]
    return beats[:1] if sc["source"]["type"] == "card" else beats


def spoken_texts(spec: dict) -> list[str]:
    """Every spoken line in playing order, normalized (duplicates kept)."""
    out = [spec.get("intro_narration")]
    for sc in spec["scenes"]:
        out += [b.get("say") for b in scene_beats(sc)]
        out.append((sc.get("checklist") or {}).get("say"))
    out.append(spec.get("outro_narration"))
    return [norm(t) for t in out if t and norm(t)]


# ---------------------------------------------------------------- reveal allocation
def allocate_reveals(beats: list[dict], order: list[str]):
    """-> (ids per beat, unknown ids, hidden ids).

    A list is drawn exactly. "auto" or a missing `reveal` shares the remaining elements in page
    order. "none" reveals nothing. With no automatic beat, remaining elements stay hidden."""
    known = set(order)
    explicit, plan, auto = set(), [], []
    for k, b in enumerate(beats):
        r = b.get("reveal")
        if isinstance(r, list):
            ids = [i for i in dict.fromkeys(r) if i not in explicit]   # first mention wins
            explicit.update(ids)
            plan.append(ids)
        else:
            plan.append([])
            if r != "none":
                auto.append(k)
    unknown = sorted(explicit - known)
    leftover = [i for i in order if i not in explicit]
    if auto and leftover:
        per = math.ceil(len(leftover) / len(auto))
        for k, at in zip(auto, range(0, len(leftover), per)):
            plan[k] = leftover[at:at + per]
    hidden = [] if auto else leftover
    return [[i for i in ids if i in known] for ids in plan], unknown, hidden


# ---------------------------------------------------------------- image focus
FOCUS_SECONDS = 0.3                    # a push-in takes at least this long
FULL = (0.5, 0.5, 1.0)                 # the whole image


def focus_at(beats, t: float):
    """(x, y, zoom) of an image scene at time t. A beat with `focus` moves there from where the
    previous beat ended (the whole image for the first); a beat without `focus` holds it."""
    state = FULL
    for b in beats:
        goal = tuple(b.focus) if b.focus else state
        if t < b.end:
            k = ease((t - b.start) / max(FOCUS_SECONDS, b.end - b.start))
            return tuple(s + (g - s) * k for s, g in zip(state, goal))
        state = goal
    return state


def ease(p: float) -> float:
    p = max(0.0, min(1.0, p))
    return p * p * (3 - 2 * p)


# ---------------------------------------------------------------- html play mapping
def resolve_play(spans, plays, duration=None, scene_span=None):
    """Map each beat to [from, to] on the html animation's own timeline.

    spans   [(start, end)] of the beats; plays  the beats' `play` (list or None)
    A beat with `play` stretches that interval over itself. One without continues from where
    the previous beat ended, at normal speed. With no `play` anywhere, 0..duration is stretched
    over scene_span = (start, end). `duration` (the animation's length) may be None, then
    only explicit intervals resolve and every beat without `play` is None."""
    out = []
    if not any(plays):
        if duration is None or scene_span is None:
            return [None] * len(spans)
        s0, s1 = scene_span
        k = duration / max(s1 - s0, 1e-9)
        return [[round((a - s0) * k, 4), round((b - s0) * k, 4)] for a, b in spans]
    prev = 0.0                                   # None once a beat could not be resolved
    for (a, b), p in zip(spans, plays):
        if not p and (duration is None or prev is None):
            out.append(None)                     # continuing needs a known starting point
            prev = None
            continue
        if p:
            cur = [float(p[0]), float(p[1])]
            if duration is not None:                      # never seek past the end
                cur = [min(cur[0], duration), min(cur[1], duration)]
        else:
            end = prev + (b - a)
            cur = [prev, min(end, duration) if duration is not None else end]
        cur = [round(cur[0], 4), round(cur[1], 4)]
        out.append(cur)
        prev = cur[1]
    return out


def play_at(beat: Beat, t: float) -> float:
    """Animation time for video time t inside a beat that has `play`."""
    a, b = beat.play
    span = max(beat.end - beat.start, 1e-9)
    return a + (b - a) * min(1.0, max(0.0, (t - beat.start) / span))


# ---------------------------------------------------------------- build
def build(spec: dict, durations: Optional[dict] = None, diagrams: Optional[dict] = None, *,
          measured: bool = False, fps: Optional[int] = None,
          html_durations: Optional[dict] = None) -> Timeline:
    durations = {norm(k): v for k, v in (durations or {}).items()}
    diagrams = diagrams or {}
    html_durations = html_durations or {}
    wpm = float(spec.get("wpm") or DEFAULT_WPM)
    gap = float(spec["beat_gap"])
    segments: list[Segment] = []
    speech: list[Speech] = []
    chapters: list[Chapter] = []
    warnings: list[str] = []
    t = 0.0

    def seconds(text):
        return durations.get(text, estimate_seconds(text, wpm))

    def say(start, text, caption, scene):
        """Register a spoken line starting at `start`; -> its duration."""
        text = norm(text)
        d = seconds(text)
        speech.append(Speech(start, start + d, text, norm(caption) or text, scene))
        return d

    def card(role, scene, title, subtitle="", lines=(), bullet="dot", text=None, caption=None,
             hold=CARD_HOLD, seconds=None, **extra):
        nonlocal t
        lead, tail = CARD_TIMING.get(role, (0.0, 0.0))
        d = hold
        if text:
            d = say(t + lead, text, caption, scene)
        dur = seconds if seconds is not None else lead + d + tail
        segments.append(Segment("card", role, t, t + dur, scene, title=title or "",
                                subtitle=subtitle or "", lines=list(lines), bullet=bullet,
                                **extra))
        t += dur

    # ---- intro
    first = t
    if spec.get("intro_narration") or spec.get("title") or spec.get("subtitle"):
        card("intro", "intro", spec.get("title"), spec.get("subtitle"),
             text=spec.get("intro_narration"), caption=spec.get("intro_caption"), hold=0.0)
        chapters.append(Chapter("intro", spec.get("title") or "Introduction", first, t))

    # ---- scenes
    for sc in spec["scenes"]:
        sid, src = sc["id"], sc["source"]
        stype = src["type"]
        label, title = sc.get("label", ""), sc.get("title", "")
        badge = sc.get("badge", spec.get("badge", ""))
        ch_start = t
        want_card = sc.get("chapter_card", stype != "card")
        if want_card and (title or label):
            card("chapter", sid, title or label, sc.get("subtitle") or (label if title else ""),
                 seconds=float(sc.get("chapter_seconds", CHAPTER_SECONDS)), label=label,
                 badge=badge)
        beats_in = scene_beats(sc)

        if stype == "card":
            b0 = beats_in[0]
            card("statement", sid, title or label, sc.get("subtitle", ""), src.get("lines", ()),
                 src.get("bullet", "dot"), text=b0.get("say"), caption=b0.get("caption"),
                 hold=float(b0.get("hold", CARD_HOLD)), label=label, badge=badge)
        else:
            seg = _content(sid, stype, src, beats_in, t, gap, say, diagrams, html_durations,
                           warnings)
            seg.label, seg.title, seg.subtitle, seg.badge = label, title, sc.get("subtitle", ""), badge
            segments.append(seg)
            t = seg.end

        cl = sc.get("checklist")
        if cl:
            card("checklist", sid, cl.get("title") or (f"{label}: what it needs" if label
                                                       else "What it needs"),
                 cl.get("subtitle") or title, cl.get("lines", ()), cl.get("bullet", "dot"),
                 text=cl.get("say"), caption=cl.get("caption"), hold=3.0, label=label,
                 badge=badge)
        chapters.append(Chapter(sid, title or label or sid, ch_start, t))

    # ---- outro
    if spec.get("outro_narration") or spec.get("outro"):
        o = spec.get("outro") or {}
        start = t
        card("outro", "outro", o.get("title") or spec.get("title"), o.get("subtitle"),
             o.get("lines", ()), "dot", text=spec.get("outro_narration"),
             caption=spec.get("outro_caption"), hold=0.0)
        chapters.append(Chapter("outro", o.get("title") or "Summary", start, t))

    cues = C.build_cues((s.start, s.end - s.start, s.caption) for s in speech)
    spoken = [s.text for s in speech]
    all_measured = measured and bool(spoken) and all(x in durations for x in spoken)
    return Timeline(
        timing="measured" if all_measured else "estimated", total=t, width=spec["width"],
        height=spec["height"], fps=int(fps or spec["fps"]), theme=spec["theme"],
        title=spec.get("title", ""), subtitle=spec.get("subtitle", ""), segments=segments,
        speech=speech, cues=cues, chapters=chapters, warnings=warnings)


def _content(sid, stype, src, beats_in, t, gap, say, diagrams, html_durations, warnings):
    """One content segment (drawio/image/bullets/code/html) starting at t."""
    seg = Segment(stype, "scene", t, t, sid, source=dict(src))
    order = None
    if stype == "drawio":
        if sid not in diagrams:
            raise ValueError(f"scene {sid!r}: no diagram elements given to timeline.build")
        order = diagrams[sid]["order"]
        plan, seg.unknown, seg.hidden = allocate_reveals(beats_in, order)
        if seg.unknown:
            warnings.append(f"scene {sid!r}: ids not on the page: " + ", ".join(seg.unknown))
        if seg.hidden:
            warnings.append(f"scene {sid!r}: never revealed (add them to a beat or use "
                            '"auto"): ' + ", ".join(seg.hidden))
    n_lines = len(src.get("lines") or [])
    cur = t
    for k, b in enumerate(beats_in):
        beat = Beat(cur, cur)
        d = float(b.get("hold", HOLD))
        if b.get("say"):
            d = say(cur, b["say"], b.get("caption"), sid)
            beat.say, beat.caption = norm(b["say"]), norm(b.get("caption")) or norm(b["say"])
            beat.speech_start, beat.speech_end = cur, cur + d
        beat.end = cur + d + gap
        if stype == "drawio":
            ids = plan[k]
            step = max(0.0, d - REVEAL_LEAD) / max(1, len(ids))
            dur = round(min(0.9, max(0.35, step * 0.9)), 4)
            beat.reveal = [{"id": i, "at": round(cur + n * step, 4), "dur": dur}
                           for n, i in enumerate(ids)]
        elif stype == "image":
            beat.focus = b.get("focus")
        elif stype == "bullets":
            explicit = b.get("show")
            beat.show = explicit if explicit is not None else min(k + 1, n_lines)
            beat.lit = None if explicit is not None else min(k, n_lines - 1)
        elif stype == "code":
            hl = b.get("highlight")
            beat.highlight = ([hl] if hl and isinstance(hl[0], int) else hl) if hl else None
        seg.beats.append(beat)
        cur = beat.end
    cur += SCENE_TAIL
    seg.beats[-1].end = seg.end = cur
    if stype == "bullets":
        seg.line_starts = [next((bt.start for bt in seg.beats if (bt.show or 0) > i), cur)
                           for i in range(n_lines)]
    if stype == "html":
        if not any(b.get("say") or "hold" in b for b in beats_in):
            warnings.append(f"scene {sid!r}: no beat has 'say' or 'hold', so the whole animation "
                            f"plays inside the default {HOLD:g} s hold; add narration or a hold")
        plays = resolve_play([(bt.start, bt.end) for bt in seg.beats],
                             [b.get("play") for b in beats_in],
                             html_durations.get(sid), (seg.start, seg.end))
        for n, (bt, p, raw) in enumerate(zip(seg.beats, plays, beats_in), 1):
            bt.play = p
            d_html = html_durations.get(sid)
            if d_html is not None and raw.get("play") and raw["play"][1] > d_html + 1e-9:
                warnings.append(f"scene {sid!r}, beat {n}: play window {raw['play'][0]:g}-"
                                f"{raw['play'][1]:g} s ends after the animation's {d_html:g} s "
                                "(clamped to the end)")
    return seg


# ---------------------------------------------------------------- the readable script
def _clock(sec: float) -> str:
    m, s = divmod(int(round(sec)), 60)
    return f"{m}:{s:02d}"


def script_markdown(tl: Timeline, tts: str = "none") -> str:
    """The narration as a document: the spoken text of every beat, its caption when it differs,
    what it reveals and how long it takes. A generated view of the spec's `say` fields."""
    est = "~" if tl.timing == "estimated" else ""
    out = [f"# {tl.title or 'Narration script'}", "",
           f"Timing {tl.timing} (tts: {tts}). Total {_clock(tl.total)} ({est}{tl.total:.1f} s), "
           f"{len(tl.cues)} caption cues.", ""]
    titles = {c.id: c.title for c in tl.chapters}
    seen: list[str] = []
    for seg in tl.segments:
        if seg.scene not in seen:
            seen.append(seg.scene)
            out += [f"## {titles.get(seg.scene, seg.scene)} ({seg.scene})", ""]
        speech = [s for s in tl.speech if seg.start <= s.start < seg.end]
        if seg.kind == "card":
            shown = " / ".join(x for x in (seg.title, seg.subtitle) if x)
            what = {"chapter": "Chapter card", "intro": "Opening card", "outro": "Closing card",
                    "statement": "Statement card", "checklist": "Checklist card"}[seg.role]
            out.append(f"_{what}: {shown}_" + (f" (list: {'; '.join(seg.lines)})" if seg.lines else ""))
            for s in speech:
                out += _line(s.start, s.end - s.start, s.text, s.caption, est, None)
            out.append("")
            continue
        out += [f"_{seg.kind} scene, {_clock(seg.end - seg.start)}_", ""]
        for n, b in enumerate(seg.beats, 1):
            extra = []
            if seg.kind == "drawio":
                extra.append("reveals: " + (", ".join(r["id"] for r in b.reveal) or "nothing"))
            if b.focus:
                extra.append(f"focus: x {b.focus[0]}, y {b.focus[1]}, zoom {b.focus[2]}")
            if seg.kind == "bullets":
                extra.append(f"shows {b.show} line(s)")
            if b.highlight:
                extra.append("highlights lines " + ", ".join(f"{a}-{z}" for a, z in b.highlight))
            if b.play:
                extra.append(f"plays animation {b.play[0]:g}-{b.play[1]:g} s")
            if b.say:
                out += _line(b.speech_start, b.speech_end - b.speech_start, b.say, b.caption,
                             est, n, extra)
            else:
                out += [f"{n}. [{_clock(b.start)}] (silent hold, {b.end - b.start:.1f} s)"
                        + "".join(f"\n   - {x}" for x in extra)]
        out.append("")
    if tl.warnings:
        out += ["## Warnings", ""] + [f"- {w}" for w in tl.warnings] + [""]
    return "\n".join(out)


def _line(start, dur, text, caption, est, n, extra=()):
    head = f"{n}. " if n else "- "
    lines = [f"{head}[{_clock(start)}, {est}{dur:.1f} s] {text}"]
    if caption != text:
        lines.append(f"   - caption: {caption}")
    lines += [f"   - {x}" for x in extra]
    return lines
