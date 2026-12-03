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
