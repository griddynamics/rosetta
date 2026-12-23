"""Caption cues from spoken lines, and their .srt / .vtt text. Pure: no I/O, no imports beyond
the standard library.

A cue is at most MAX_LINES lines of at most MAX_CHARS characters. Each spoken line is cut at
sentence ends, then at clause punctuation, then at word breaks, and its duration is shared out
across the pieces in proportion to their length. A piece shorter than MIN_SECONDS is merged
into a neighbour when the result still fits. Cues never overlap.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Iterable

MAX_LINES = 2
MAX_CHARS = 42
MIN_SECONDS = 1.0

_SENTENCE = re.compile(r"(?<=[.!?])\s+")
_CLAUSE = re.compile(r"(?<=[,;:])\s+|\s+(?=[—–]\s)")


@dataclass
class Cue:
    start: float
    end: float
    text: str                 # lines joined with "\n"


def norm(text: str) -> str:
    return " ".join((text or "").split())


def wrap(text: str, width: int = MAX_CHARS) -> list[str]:
    """Greedy word wrap. A word longer than `width` keeps its own line."""
    lines, cur = [], ""
    for w in text.split():
        cand = f"{cur} {w}" if cur else w
        if len(cand) <= width or not cur:
            cur = cand
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def fits(text: str) -> bool:
    lines = wrap(text)
    return len(lines) <= MAX_LINES and all(len(x) <= MAX_CHARS for x in lines)


def _pack(units: list[str]) -> list[str]:
    """Join consecutive units while the result still fits in one cue."""
    out, cur = [], ""
    for u in units:
        cand = f"{cur} {u}" if cur else u
        if not cur or fits(cand):
            cur = cand
        else:
            out.append(cur)
            cur = u
    if cur:
        out.append(cur)
    return out


def chunk(text: str) -> list[str]:
    """Cut one caption text into pieces that each fit a cue. Never joins two sentences."""
    pieces: list[str] = []
    for sentence in _SENTENCE.split(norm(text)):
        if not sentence:
            continue
        units: list[str] = []
        for clause in _CLAUSE.split(sentence):
            if fits(clause):
                units.append(clause)
            else:                                   # a clause too long: fall back to words
                units.extend(_pack(clause.split()))
        pieces.extend(_pack(units))
    return pieces


def _merge_short(cues: list[Cue]) -> list[Cue]:
    cues = list(cues)
    while True:
        short = [i for i, c in enumerate(cues) if c.end - c.start < MIN_SECONDS]
        done = True
        for i in short:
            # candidate pairs (index of the first cue, merged one-line text)
            pairs = [(a, norm(f"{cues[a].text} {cues[a + 1].text}"))
                     for a in (i - 1, i) if 0 <= a < len(cues) - 1]
            options = [(a, flat) for a, flat in pairs if fits(flat)]
            if not options:
                continue
            a, flat = min(options, key=lambda o: len(o[1]))
            cues[a:a + 2] = [Cue(cues[a].start, cues[a + 1].end, "\n".join(wrap(flat)))]
            done = False
            break
        if done:
            return cues


def cues_for(start: float, duration: float, text: str) -> list[Cue]:
    """Cues covering [start, start+duration] for one spoken line."""
    parts = chunk(text)
    if not parts or duration <= 0:
        return []
    total = sum(len(p) for p in parts)
    cues, cur = [], start
    for p in parts:
        d = duration * len(p) / total
        cues.append(Cue(cur, cur + d, "\n".join(wrap(p))))
        cur += d
    cues[-1].end = start + duration
    return _merge_short(cues)


def build_cues(lines: Iterable[tuple[float, float, str]]) -> list[Cue]:
    """lines: (start, duration, caption text), in any order -> sorted cues, no overlap."""
    cues = [c for s, d, t in sorted(lines, key=lambda x: x[0]) for c in cues_for(s, d, t)]
    for a, b in zip(cues, cues[1:]):
        a.end = min(a.end, b.start)
    return [c for c in cues if c.end > c.start]


# ---------------------------------------------------------------- file text
def _ts(sec: float, sep: str) -> str:
    ms = int(round(max(0.0, sec) * 1000))
    h, ms = divmod(ms, 3_600_000)
    m, ms = divmod(ms, 60_000)
    s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d}{sep}{ms:03d}"


def srt(cues: list[Cue]) -> str:
    blocks = [f"{i}\n{_ts(c.start, ',')} --> {_ts(c.end, ',')}\n{c.text}\n"
              for i, c in enumerate(cues, 1)]
    return "\n".join(blocks)


def _vtt_escape(text: str) -> str:
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def vtt(cues: list[Cue]) -> str:
    blocks = [f"{_ts(c.start, '.')} --> {_ts(c.end, '.')}\n{_vtt_escape(c.text)}\n"
              for c in cues]
    return "WEBVTT\n\n" + "\n".join(blocks)
