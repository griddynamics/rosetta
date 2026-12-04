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


def test_cache_key_follows_sibling_files(work):
    page = work / "modpage.html"
    k1 = H.file_hash(page)
    assert H.file_hash(page) == k1
    (work / "mod.mjs").write_text("export const width = (t) => 99;")          # edit a sibling
    k2 = H.file_hash(page)
    assert k2 != k1
    (work / "new.png").write_bytes(b"x")
    assert H.file_hash(page) != k2
    k3 = H.file_hash(page)
    (work / "out.mp4").write_bytes(b"render output")                       # outputs are ignored
    (work / "x.timeline.json").write_text("{}")
    assert H.file_hash(page) == k3


needs_chromium = pytest.mark.skipif(not _chromium_ok(), reason="playwright/chromium missing")


@needs_chromium
def test_es_module_import_next_to_the_page_works(work, tmp_path):
    files, errors, duration = H.shot(work / "modpage.html", [0, 2], tmp_path / "s", (200, 100))
    assert not errors and duration == 2
    from PIL import Image
    wide = Image.open(files[1]).convert("RGB")
    assert wide.getpixel((60, 50)) == (0x22, 0xcc, 0x66)       # the module drove the layout


@needs_chromium
def test_shot_bg_composites_a_transparent_page(work, tmp_path):
    from PIL import Image
    files, _, _ = H.shot(work / "clear.html", [0], tmp_path / "s", (200, 100), bg=(14, 22, 33))
    im = Image.open(files[0]).convert("RGB")
    assert im.getpixel((2, 2)) == (14, 22, 33)
    plain, _, _ = H.shot(work / "clear.html", [0], tmp_path / "p", (200, 100))
    assert Image.open(plain[0]).convert("RGB").getpixel((2, 2)) == (255, 255, 255)


@needs_chromium
def test_websocket_attempts_never_reach_a_server(work, tmp_path):
    import socket
    import threading
    srv = socket.socket()
    srv.bind(("127.0.0.1", 0))
    srv.listen(5)
    srv.settimeout(1.5)
    hits = []

    def accept():
        try:
            hits.append(srv.accept())
        except OSError:
            pass
    th = threading.Thread(target=accept)
    th.start()
    page = work / "ws.html"
    page.write_text("<!doctype html><script>window.__duration=1;window.__seek=()=>{};"
                    f"try{{new WebSocket('ws://127.0.0.1:{srv.getsockname()[1]}/')}}catch(e){{}};"
                    "window.__ready=true;</script>")
    with H.Page(page, (100, 50)) as p:
        p.page.wait_for_timeout(800)
    th.join()
    srv.close()
    assert hits == []                                          # the server never saw a connection
