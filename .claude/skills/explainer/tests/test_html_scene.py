import pytest

import html_scene as H
from spec import ExplainerError


def test_cache_key_has_file_hash_size_and_scale(work, tmp_path):
    a = H._dir(work / "anim.html", (100, 50), 2)
    b = H._dir(work / "anim.html", (100, 60), 2)
    c = H._dir(work / "bad.html", (100, 50), 2)
    assert len({a, b, c, H._dir(work / "anim.html", (100, 50), 1)}) == 4
    assert str(a).startswith(str(tmp_path / "html-cache"))


def test_missing_playwright_is_a_clear_error(work, monkeypatch):
    import builtins
    real = builtins.__import__

    def deny(name, *a, **k):
        if name.startswith("playwright"):
            raise ImportError(name)
        return real(name, *a, **k)
    monkeypatch.setattr(builtins, "__import__", deny)
    with pytest.raises(ExplainerError, match=r"scene 2 \(pic\).*playwright install chromium"):
        H.capture(work / "anim.html", [0], (100, 50), 1, "scene 2 (pic)")


def test_cached_frames_need_no_browser(work):
    folder = H._dir(work / "anim.html", (100, 50), 1)
    folder.mkdir(parents=True)
    (folder / "500.png").write_bytes(b"png")
    out = H.capture(work / "anim.html", [500], (100, 50), 1)
    assert out == {500: folder / "500.png"}


def _chromium_ok():
    try:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            p.chromium.launch().close()
        return True
    except Exception:
        return False


@pytest.mark.skipif(not _chromium_ok(), reason="playwright/chromium missing")
def test_transparent_page_keeps_alpha_and_shows_the_theme(work):
    Image = pytest.importorskip("PIL.Image")
    import render as R
    out = H.capture(work / "clear.html", [1000], (200, 100), 1)
    frame = Image.open(out[1000]).convert("RGBA")
    assert frame.getpixel((2, 2))[3] == 0                 # page background: transparent
    assert frame.getpixel((60, 50)) == (255, 51, 102, 255)   # the bar: opaque
    # compose it the way the renderer does, over the dark theme
    bg = R.THEMES["dark"]["bg"]
    base = Image.new("RGB", (200, 100), bg)
    base.paste(frame.convert("RGB"), (0, 0), frame.getchannel("A"))
    assert base.getpixel((2, 2)) == bg and base.getpixel((60, 50)) == (255, 51, 102)
    # an opaque page still comes through untouched
    opaque = Image.open(H.capture(work / "anim.html", [0], (200, 100), 1)[0]).convert("RGBA")
    assert opaque.getpixel((150, 90))[3] == 255


def test_frame_cache_dir_carries_the_rgba_tag(work):
    assert H._dir(work / "anim.html", (10, 10), 1).name.endswith("-rgba")
