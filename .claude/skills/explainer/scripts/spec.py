"""Load and strictly validate an explainer spec (JSON, "version": 1).

`load_spec(path)` returns a normalized plain dict: defaults applied, every source file
resolved to an absolute `path`, code text read into `code_lines`. Anything unknown, mistyped or
misplaced is an error that names the scene (index and id) and the beat, and all errors found
are reported together.

Paths are relative to the spec's folder or absolute; files may live anywhere.
"""
from __future__ import annotations

import difflib
import json
import re
from pathlib import Path

VERSION = 1
DEFAULT_WPM = 150.0
ID_RE = re.compile(r"^[a-z0-9-]+$")
THEMES = ("dark", "light")
SOURCE_TYPES = ("drawio", "image", "bullets", "code", "card", "html")


class ExplainerError(Exception):
    """A problem the user can fix; the CLI prints it without a traceback."""


class SpecError(ExplainerError):
    pass


# ---------------------------------------------------------------- keys per level
DEFAULTS = dict(theme="dark", wpm=DEFAULT_WPM, captions=True, width=1920, height=1080,
                fps=24, beat_gap=0.45)
TOP_KEYS = {"version", "out", "title", "subtitle", "intro_narration", "intro_caption",
            "outro_narration", "outro_caption", "outro", "badge", "theme", "tts", "say",
            "elevenlabs", "wpm", "captions", "width", "height",
            "fps", "beat_gap", "fonts", "scenes"}
SCENE_KEYS = {"id", "label", "title", "subtitle", "badge", "chapter_card", "chapter_seconds",
              "source", "beats", "checklist"}
SOURCE_KEYS = {
    "drawio": {"type", "file", "page", "skip"},
    "image": {"type", "file"},
    "bullets": {"type", "lines"},
    "code": {"type", "file", "lines", "range", "font_size"},
    "card": {"type", "lines", "bullet"},
    "html": {"type", "file", "size"},
}
BEAT_COMMON = {"say", "caption", "hold"}
BEAT_KEYS = {"drawio": "reveal", "image": "focus", "bullets": "show", "code": "highlight",
             "html": "play"}
CHECKLIST_KEYS = {"say", "caption", "title", "subtitle", "lines", "bullet"}
OUTRO_KEYS = {"title", "subtitle", "lines"}
VOICE_SETTING_KEYS = {"stability", "similarity_boost", "style", "use_speaker_boost", "speed"}


def _is_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def _is_int(v):
    return isinstance(v, int) and not isinstance(v, bool)


def parse_size(v):
    """'WxH' or [w, h] -> (w, h), else None."""
    if isinstance(v, str):
        m = re.fullmatch(r"(\d+)x(\d+)", v.strip())
        return (int(m[1]), int(m[2])) if m and int(m[1]) > 0 and int(m[2]) > 0 else None
    if isinstance(v, (list, tuple)) and len(v) == 2 and all(_is_int(x) and x > 0 for x in v):
        return (v[0], v[1])
    return None


class _Check:
    """Collects errors with a location prefix."""

    def __init__(self):
        self.errors: list[str] = []

    def add(self, where, msg):
        self.errors.append(f"{where}: {msg}" if where else msg)

    def unknown(self, where, d, allowed):
        for k in d:
            if k not in allowed:
                near = difflib.get_close_matches(k, allowed, n=1)
                self.add(where, f"unknown key {k!r}" + (f" (did you mean {near[0]!r}?)"
                                                        if near else ""))

    def typed(self, where, d, key, kind, *, lo=None, hi=None, choices=None):
        """Check d[key] if present. kind: str|bool|int|num|list_str."""
        if key not in d:
            return
        v = d[key]
        ok = {"str": isinstance(v, str), "bool": isinstance(v, bool), "int": _is_int(v),
              "num": _is_num(v),
              "list_str": isinstance(v, list) and all(isinstance(x, str) for x in v)}[kind]
        if not ok:
            self.add(where, f"{key!r} must be {_KIND_NAME[kind]}, got {type(v).__name__}")
            return
        if choices is not None and v not in choices:
            self.add(where, f"{key!r} must be one of {list(choices)}, got {v!r}")
        if lo is not None and kind in ("int", "num") and v < lo:
            self.add(where, f"{key!r} must be >= {lo}, got {v}")
        if hi is not None and kind in ("int", "num") and v > hi:
            self.add(where, f"{key!r} must be <= {hi}, got {v}")


_KIND_NAME = {"str": "a string", "bool": "true or false", "int": "an integer",
              "num": "a number", "list_str": "a list of strings"}


def _resolve(root: Path, name: str) -> Path:
    p = Path(name)
    return (p if p.is_absolute() else root / p).resolve()


# ---------------------------------------------------------------- beats
def _intervals(v):
    """highlight: [a,b] or [[a,b],...] -> list of (a,b), or None if malformed."""
    if isinstance(v, list) and len(v) == 2 and all(_is_int(x) for x in v):
        v = [v]
    if not isinstance(v, list) or not v:
        return None
    out = []
    for pair in v:
        if not (isinstance(pair, list) and len(pair) == 2 and all(_is_int(x) for x in pair)
                and 1 <= pair[0] <= pair[1]):
            return None
        out.append((pair[0], pair[1]))
    return out


def _check_beat(ck, where, b, stype, src):
    if not isinstance(b, dict):
        ck.add(where, "a beat must be an object")
        return
    own = BEAT_KEYS.get(stype)
    ck.unknown(where, b, BEAT_COMMON | set(BEAT_KEYS.values()))
    for k in set(BEAT_KEYS.values()) & set(b):
        if k != own:
            owner = next(t for t, v in BEAT_KEYS.items() if v == k)
            ck.add(where, f"key {k!r} belongs to {owner} scenes, not {stype!r}")
    ck.typed(where, b, "say", "str")
    ck.typed(where, b, "caption", "str")
    ck.typed(where, b, "hold", "num", lo=0.1, hi=120)
    if "hold" in b and b.get("say"):
        ck.add(where, "'hold' is only for a beat with no 'say' (speech sets its length)")
    if "caption" in b and not b.get("say"):
        ck.add(where, "'caption' needs 'say' (it is the on-screen form of the spoken text)")
    if own not in b:
        return
    v = b[own]
    if own == "reveal":
        if not (v in ("auto", "none") or (isinstance(v, list)
                                          and all(isinstance(x, str) for x in v))):
            ck.add(where, "'reveal' must be a list of ids, \"auto\" or \"none\"")
    elif own == "focus":
        if not (isinstance(v, list) and len(v) == 3 and all(_is_num(x) for x in v)
                and 0 <= v[0] <= 1 and 0 <= v[1] <= 1 and v[2] >= 1):
            ck.add(where, "'focus' must be [x, y, zoom]: x and y fractions 0..1, zoom >= 1")
    elif own == "show":
        n = len(src.get("lines") or [])
        if not _is_int(v) or v < 0 or v > n:
            ck.add(where, f"'show' must be an integer 0..{n} (the number of bullet lines)")
    elif own == "highlight":
        iv = _intervals(v)
        n = len(src.get("code_lines") or [])
        if iv is None:
            ck.add(where, "'highlight' must be [a, b] or [[a, b], ...] with 1 <= a <= b")
        elif n and any(b_ > n for _, b_ in iv):
            ck.add(where, f"'highlight' goes past the {n} lines on screen "
                          "(lines are counted on screen, after 'range')")
    elif own == "play":
        if not (isinstance(v, list) and len(v) == 2 and all(_is_num(x) for x in v)
                and 0 <= v[0] <= v[1]):
            ck.add(where, "'play' must be [from, to] seconds with 0 <= from <= to")


# ---------------------------------------------------------------- sources
def _check_source(ck, where, src, root):
    """Validates a source and returns the normalized copy (or None)."""
    if not isinstance(src, dict):
        ck.add(where, "'source' must be an object")
        return None
    stype = src.get("type")
    if stype not in SOURCE_TYPES:
        ck.add(where, f"source 'type' must be one of {list(SOURCE_TYPES)}, got {stype!r}")
        return None
    ck.unknown(where + f" source({stype})", src, SOURCE_KEYS[stype])
    out = dict(src)
    w = where + f" source({stype})"
    if stype in ("drawio", "image", "html") or (stype == "code" and "file" in src):
        f = src.get("file")
        if not isinstance(f, str) or not f:
            ck.add(w, "'file' is required and must be a string")
        else:
            p = _resolve(root, f)
            if not p.is_file():
                ck.add(w, f"missing file {p}")
            out["path"] = str(p)
    if stype == "drawio":
        ck.typed(w, src, "page", "str")
        ck.typed(w, src, "skip", "list_str")
    elif stype == "bullets":
        ck.typed(w, src, "lines", "list_str")
        if not src.get("lines"):
            ck.add(w, "'lines' is required and must not be empty")
    elif stype == "card":
        ck.typed(w, src, "lines", "list_str")
        ck.typed(w, src, "bullet", "str", choices=("dot", "number"))
    elif stype == "html":
        if "size" in src and parse_size(src["size"]) is None:
            ck.add(w, "'size' must be [width, height] or \"WxH\"")
    elif stype == "code":
        ck.typed(w, src, "font_size", "num", lo=6, hi=80)
        if ("file" in src) == ("lines" in src):
            ck.add(w, "give exactly one of 'file' or 'lines'")
        ck.typed(w, src, "lines", "list_str")
        r = src.get("range")
        if r is not None and not (isinstance(r, list) and len(r) == 2 and all(map(_is_int, r))
                                  and 1 <= r[0] <= r[1]):
            ck.add(w, "'range' must be [a, b] with 1 <= a <= b")
        text = None
        if "path" in out and Path(out["path"]).is_file():
            text = Path(out["path"]).read_text(encoding="utf-8", errors="replace").splitlines()
        elif isinstance(src.get("lines"), list):
            text = list(src["lines"])
        if text is not None:
            if isinstance(r, list) and len(r) == 2 and all(map(_is_int, r)) and r[0] >= 1:
                text = text[r[0] - 1:r[1]]
            if not text:
                ck.add(w, "no code lines to show (empty file or 'range' outside it)")
            out["code_lines"] = text
    return out


# ---------------------------------------------------------------- top level
def _block(ck, raw, name, keys):
    """A provider block: an object with only `keys`. -> the dict, or None."""
    v = raw.get(name)
    if v is None:
        return None
    if not isinstance(v, dict):
        ck.add("spec", f"{name!r} must be an object")
        return None
    ck.unknown(f"spec {name}", v, keys)
    return v


def _check_text_block(ck, where, d, allowed):
    ck.unknown(where, d, allowed)
    for k in ("say", "caption", "title", "subtitle"):
        ck.typed(where, d, k, "str")
    ck.typed(where, d, "lines", "list_str")
    ck.typed(where, d, "bullet", "str", choices=("dot", "number"))


def validate(raw: dict, root: Path) -> dict:
    """Validate a parsed spec; return the normalized spec or raise SpecError."""
    ck = _Check()
    if not isinstance(raw, dict):
        raise SpecError("the spec must be a JSON object")
    ck.unknown("spec", raw, TOP_KEYS)
    if raw.get("version") != VERSION:
        ck.add("spec", f'"version": {VERSION} is required')
    for k in ("out", "title", "subtitle", "intro_narration", "intro_caption",
              "outro_narration", "outro_caption", "badge"):
        ck.typed("spec", raw, k, "str")
    ck.typed("spec", raw, "theme", "str", choices=THEMES)
    if raw.get("tts") == "elevenlabs":
        ck.add("spec", "'tts': \"elevenlabs\" is not allowed in a spec. Cloud narration is "
                       "chosen only on the command line (--tts elevenlabs), after the user "
                       "agreed to the cost and to the text leaving the machine")
    else:
        ck.typed("spec", raw, "tts", "str", choices=("none", "say"))
    ck.typed("spec", raw, "wpm", "num", lo=30, hi=500)
    ck.typed("spec", raw, "captions", "bool")
    for k in ("width", "height"):
        ck.typed("spec", raw, k, "int", lo=64, hi=7680)
        if _is_int(raw.get(k)) and raw[k] % 2:
            ck.add("spec", f"{k!r} must be even (H.264 yuv420p)")
    ck.typed("spec", raw, "fps", "int", lo=1, hi=120)
    ck.typed("spec", raw, "beat_gap", "num", lo=0, hi=30)
    say_cfg = _block(ck, raw, "say", {"voice", "rate"})
    if say_cfg is not None:
        ck.typed("spec say", say_cfg, "voice", "str")
        ck.typed("spec say", say_cfg, "rate", "num", lo=1, hi=1000)
        if str(say_cfg.get("voice", "")).startswith("-"):
            ck.add("spec say", "'voice' must not start with '-'")
    el = _block(ck, raw, "elevenlabs", {"voice", "model", "voice_settings"})
    if el is not None:
        ck.typed("spec elevenlabs", el, "voice", "str")
        ck.typed("spec elevenlabs", el, "model", "str")
        vs = el.get("voice_settings")
        if vs is not None:
            if not isinstance(vs, dict):
                ck.add("spec elevenlabs", "'voice_settings' must be an object")
            else:
                ck.unknown("spec elevenlabs voice_settings", vs, VOICE_SETTING_KEYS)
                for k in ("stability", "similarity_boost", "style"):
                    ck.typed("spec elevenlabs voice_settings", vs, k, "num", lo=0, hi=1)
                ck.typed("spec elevenlabs voice_settings", vs, "use_speaker_boost", "bool")
                ck.typed("spec elevenlabs voice_settings", vs, "speed", "num", lo=0.7, hi=1.2)
    fonts = raw.get("fonts")
    if fonts is not None:
        if not isinstance(fonts, dict):
            ck.add("spec", "'fonts' must be an object")
        else:
            ck.unknown("spec fonts", fonts, {"regular", "bold", "mono"})
            for k, f in fonts.items():
                if not isinstance(f, str):
                    ck.add("spec fonts", f"{k!r} must be a path string")
                elif not _resolve(root, f).is_file():
                    ck.add("spec fonts", f"missing font file {_resolve(root, f)}")
    outro = raw.get("outro")
    if outro is not None:
        if not isinstance(outro, dict):
            ck.add("spec", "'outro' must be an object")
        else:
            ck.unknown("spec outro", outro, OUTRO_KEYS)
            ck.typed("spec outro", outro, "title", "str")
            ck.typed("spec outro", outro, "subtitle", "str")
            ck.typed("spec outro", outro, "lines", "list_str")

    scenes_in = raw.get("scenes")
    scenes = []
    if not isinstance(scenes_in, list) or not scenes_in:
        ck.add("spec", "'scenes' is required and must be a non-empty list")
        scenes_in = []
    seen: dict[str, int] = {}
    for i, sc in enumerate(scenes_in, 1):
        sid = sc.get("id") if isinstance(sc, dict) else None
        where = f"scene {i} ({sid})" if sid else f"scene {i}"
        if not isinstance(sc, dict):
            ck.add(where, "a scene must be an object")
            continue
        ck.unknown(where, sc, SCENE_KEYS)
        if not isinstance(sid, str) or not ID_RE.match(sid):
            ck.add(where, "'id' is required: lowercase letters, digits and '-' "
                          "(it is the content page's section id)")
        elif sid in ("intro", "outro"):
            ck.add(where, f"id {sid!r} is reserved for the opening/closing chapter")
        elif sid in seen:
            ck.add(where, f"duplicate id (also scene {seen[sid]})")
        else:
            seen[sid] = i
        for k in ("label", "title", "subtitle", "badge"):
            ck.typed(where, sc, k, "str")
        ck.typed(where, sc, "chapter_card", "bool")
        ck.typed(where, sc, "chapter_seconds", "num", lo=0.5, hi=30)
        src = _check_source(ck, where, sc.get("source", {"type": "card"}), root)
        stype = src["type"] if src else "card"
        beats = sc.get("beats", [])
        if not isinstance(beats, list):
            ck.add(where, "'beats' must be a list")
            beats = []
        if stype == "card" and len(beats) > 1:
            ck.add(where, "a card speaks its first beat only; give it one beat")
        for j, b in enumerate(beats, 1):
            _check_beat(ck, f"{where}, beat {j}", b, stype, src or {})
        cl = sc.get("checklist")
        if cl is not None:
            if not isinstance(cl, dict):
                ck.add(where, "'checklist' must be an object")
            else:
                _check_text_block(ck, f"{where}, checklist", cl, CHECKLIST_KEYS)
        scenes.append({**sc, "source": src or {"type": "card"}, "beats": beats})

    if ck.errors:
        shown = ck.errors[:30]
        more = len(ck.errors) - len(shown)
        raise SpecError("\n".join(f"  - {e}" for e in shown)
                        + (f"\n  ... and {more} more" if more else ""))
    out = {**DEFAULTS, **{k: v for k, v in raw.items() if k != "scenes"}}
    out["scenes"] = scenes
    if fonts:
        out["fonts"] = {k: str(_resolve(root, v)) for k, v in fonts.items()}
    return out


def load_spec(path) -> dict:
    p = Path(path).resolve()
    if not p.is_file():
        raise SpecError(f"spec not found: {p}")
    try:
        raw = json.loads(p.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        raise SpecError(f"{p}: not valid JSON ({e})") from e
    try:
        spec = validate(raw, p.parent)
    except SpecError as e:
        raise SpecError(f"{p.name}: invalid spec\n{e}") from None
    spec["_dir"] = str(p.parent)
    spec["_file"] = str(p)
    return spec
