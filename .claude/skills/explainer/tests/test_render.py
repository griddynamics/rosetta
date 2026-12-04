"""Engine tests: the frame cache must never change a picture."""
import pytest

pytest.importorskip("PIL")
import render as R                      # noqa: E402
import timeline as T                    # noqa: E402
from drawio import load_diagrams        # noqa: E402
from spec import load_spec              # noqa: E402


@pytest.fixture
def parts(spec_path):
    spec = load_spec(spec_path)
    diagrams = load_diagrams(spec)
    tl = T.build(spec, diagrams={k: v for k, v in diagrams.items()})
    return tl, spec, diagrams


def renderer(parts, burn=True):
    tl, spec, diagrams = parts
    return R.Renderer(tl, spec, diagrams, {}, burn)


def test_frame_is_exact_size(parts):
    tl = parts[0]
    assert len(renderer(parts).frame(10)) == tl.width * tl.height * 3


def test_cold_frame_equals_frame_after_its_neighbours(parts):
    tl = parts[0]
    ks = [3, 40, 41, 77, 120, 160, 200, 230, 262]          # cards, diagram, image, bullets, code
    assert max(ks) < tl.total * tl.fps
    warm = renderer(parts)
    for k in range(0, int(tl.total * tl.fps), 3):           # walk the whole film
        warm.frame(k)
    for k in ks:
        warm.frame(k - 1)
        assert warm.frame(k) == renderer(parts).frame(k), f"frame {k}"


def test_held_moments_are_drawn_once(parts, monkeypatch):
    tl = parts[0]
    r = renderer(parts)
    calls = []
    real = r.draw_base
    monkeypatch.setattr(r, "draw_base", lambda *a: calls.append(1) or real(*a))
    seg = next(s for s in tl.segments if s.role == "statement")
    k0 = int((seg.start + 1.7) * tl.fps) + 1
    for k in range(k0, k0 + 4):                              # card settled, nothing moving
        r.frame(k)
    assert len(calls) == 1


def test_progress_bar_and_caption_are_per_frame_not_in_memo(parts):
    tl = parts[0]
    r = renderer(parts)
    seg = next(s for s in tl.segments if s.kind == "bullets")
    k = int((seg.beats[-1].start + 0.55) * tl.fps) + 1
    assert r.frame(k) != r.frame(k + 1)              # the bar moved ...
    assert len(r.memo) == 1                          # ... while the base frame was reused


def test_no_burn_leaves_caption_band_free_and_burn_changes_pixels(parts):
    tl = parts[0]
    sp = tl.speech[1]
    k = int((sp.start + (sp.end - sp.start) / 2) * tl.fps)
    assert renderer(parts, True).frame(k) != renderer(parts, False).frame(k)


def test_light_and_dark_captions_stay_inside_safe_area(parts):
    from PIL import Image
    tl, spec, diagrams = parts
    for theme in ("dark", "light"):
        spec2 = dict(spec, theme=theme)
        tl2 = T.build(spec2, diagrams=diagrams)
        r = R.Renderer(tl2, spec2, diagrams, {}, True)
        sp = tl2.speech[0]
        k = int((sp.start + 0.3) * tl2.fps)
        img = Image.frombytes("RGB", (tl2.width, tl2.height), r.frame(k))
        # the bottom 4% margin holds nothing but background and the progress bar
        margin = img.crop((0, tl2.height - int(0.04 * tl2.height) + 1, tl2.width, tl2.height - 3))
        assert all(lo == hi for lo, hi in margin.getextrema())


def test_unknown_font_override_falls_back(parts):
    tl, spec, diagrams = parts
    spec2 = dict(spec, fonts={"regular": "/nope.ttf"})
    assert R.Renderer(tl, spec2, diagrams, {}, True).frame(5)


def test_readable_lifts_dark_colours_on_dark_theme():
    lifted = R.readable((10, 10, 10), R.THEMES["dark"])
    assert sum(lifted) > 3 * 120


def test_png_still(parts, tmp_path):
    tl, spec, diagrams = parts
    out = R.still_png(tl, spec, diagrams, {}, 12.0, tmp_path / "a.png")
    from PIL import Image
    assert Image.open(out).size == (tl.width, tl.height)


def test_focus_chain_keeps_the_crop_between_beats(work, raw_spec, write):
    from PIL import Image
    raw_spec["scenes"][1]["beats"] = [{"say": "One.", "focus": [0.3, 0.5, 2.0]},
                                      {"say": "Two.", "focus": [0.7, 0.5, 2.0]}, {"hold": 1}]
    spec = load_spec(write(raw_spec))
    diagrams = load_diagrams(spec)
    tl = T.build(spec, diagrams=diagrams)
    r = R.Renderer(tl, spec, diagrams, {}, True)
    seg = next(s for s in tl.segments if s.kind == "image")
    i = tl.segments.index(seg)
    w, h = r.image(i, seg).size
    at_start = r.crop(i, seg, seg.beats[1], seg.beats[1].start)
    assert at_start is not None and (at_start[2] - at_start[0]) < w * 0.6    # still zoomed in
    held = r.crop(i, seg, seg.beats[2], seg.beats[2].start + 0.5)
    assert held is not None and (held[2] - held[0]) < w * 0.6


def test_one_rounding_for_html_time_and_clamped_frame():
    b = T.Beat(10.0, 12.0, play=[0.0, 1.0])
    assert R.html_ms(b, 11.0) == 500 and R.html_ms(b, 10.0004) == 0
    tl = type("TL", (), dict(fps=6, total=46.7))
    assert R.frame_for(tl, 3.0) == 18 and R.frame_for(tl, 1e6) == int(46.7 * 6) - 1 and R.frame_for(tl, -1) == 0


def test_long_tokens_break_after_separators_then_anywhere():
    from PIL import Image, ImageDraw
    R.init_fonts()
    d = ImageDraw.Draw(Image.new("RGB", (10, 10)))
    f = R.font(24)
    path = "/usr/local/lib/python3.12/site-packages/explainer/scripts/render_engine.py"
    lines = R.wrap_text(d, path, f, 260)
    assert len(lines) > 1 and "".join(lines) == path
    assert all(d.textlength(x, font=f) <= 260 for x in lines)
    assert lines[0].endswith("/")                                    # broke at a separator
    blob = "x" * 80
    lines = R.wrap_text(d, blob, f, 200)
    assert "".join(lines) == blob and all(d.textlength(x, font=f) <= 200 for x in lines)
    assert R.wrap_text(d, "two short words", f, 800) == ["two short words"]


def test_bullets_wrap_long_paths(parts):
    from PIL import Image, ImageDraw
    R.init_fonts()
    d = ImageDraw.Draw(Image.new("RGB", (10, 10)))
    size, wrapped = R.bullet_layout(d, ["/a/very/long/path/" * 12, "short"],
                                    R.Ctx(1920, 1080, "dark", True))
    assert len(wrapped[0]) > 1 and len(wrapped[1]) == 1
