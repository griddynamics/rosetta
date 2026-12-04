"""Capture frames of a seekable HTML animation with headless Chromium (Playwright).

The animation contract (see references/html-animation.md):
  window.__ready      truthy once fonts and assets are ready (a promise is awaited too)
  window.__duration   length of the animation in seconds
  window.__seek(t)    show the exact frame at t seconds; sync or async
  ?t=N                the page opened with this query freezes at N seconds

Playwright is imported lazily, only when a frame is captured. The page runs with the network
blocked: only file:, data: and blob: requests are allowed.

Chromium runs with file access between local files allowed (so a page can import a sibling
ES module), the network blocked: http(s) requests are aborted, WebSockets are closed before
they connect, names do not resolve and WebRTC is off.

Captured frames are RGBA: where the page leaves its background transparent the video theme
shows through. They are cached by (file hash, viewport, scale, time in ms) under
$EXPLAINER_HTML_CACHE, else ~/.cache/explainer-html/.
"""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path

from spec import ExplainerError

BROWSER_ARGS = ["--allow-file-access-from-files",            # ES modules next to the page
                "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost",
                "--force-webrtc-ip-handling-policy=disable_non_proxied_udp"]
INSTALL = "venv/bin/pip install playwright && venv/bin/playwright install chromium"
READY_TIMEOUT_MS = 15_000


def cache_root() -> Path:
    return Path(os.environ.get("EXPLAINER_HTML_CACHE")
                or Path.home() / ".cache" / "explainer-html")


OUTPUT_SUFFIXES = (".mp4", ".m4a", ".srt", ".vtt", ".timeline.json", ".chapters.json")  # a render's files


def file_hash(path) -> str:
    """Key of a page: its bytes plus the names, sizes and mtimes of the files in its folder
    (not recursive), so editing a sibling script, font or image invalidates the cache."""
    path = Path(path)
    h = hashlib.sha1(path.read_bytes())
    for f in sorted(path.parent.iterdir()):
        if f != path and f.is_file() and not f.name.lower().endswith(OUTPUT_SUFFIXES):
            st = f.stat()
            h.update(f"{f.name}\0{st.st_size}\0{st.st_mtime_ns}\n".encode())
    return h.hexdigest()[:16]


def _dir(path, size, scale) -> Path:
    return cache_root() / file_hash(path) / f"{size[0]}x{size[1]}@{scale}-rgba"   # RGBA frames


class Page:
    """One open animation. `errors` collects console errors and uncaught page errors."""

    def __init__(self, path, size, scale=1, where="html"):
        self.path, self.size, self.scale, self.where = Path(path), size, scale, where
        self.errors: list[str] = []

    def __enter__(self):
        try:
            from playwright.sync_api import Error, sync_playwright
        except ImportError:
            raise ExplainerError(f"{self.where}: html scenes need Playwright and Chromium. "
                                 f"Install: {INSTALL}") from None
        self._pw = sync_playwright().start()
        try:
            self._browser = self._pw.chromium.launch(args=BROWSER_ARGS)
        except Error as e:
            self._pw.stop()
            raise ExplainerError(f"{self.where}: Chromium did not start ({str(e).splitlines()[0]}). "
                                 f"Install it: {INSTALL}") from None
        ctx = self._browser.new_context(viewport={"width": self.size[0], "height": self.size[1]},
                                        device_scale_factor=self.scale)
        ctx.route("**/*", lambda route: route.continue_() if route.request.url.split(":", 1)[0]
                  in ("file", "data", "blob", "about") else route.abort())
        if hasattr(ctx, "route_web_socket"):                 # routes do not cover WebSockets
            ctx.route_web_socket("**/*", lambda ws: ws.close())
        self.page = ctx.new_page()
        self.page.on("console", lambda m: self.errors.append(f"console: {m.text}")
                     if m.type == "error" else None)
        self.page.on("pageerror", lambda e: self.errors.append(f"page error: {e}"))
        self.page.goto(self.path.resolve().as_uri())
        try:
            self.page.wait_for_function("() => !!window.__ready", timeout=READY_TIMEOUT_MS)
            self.page.evaluate("async () => { if (window.__ready && window.__ready.then) "
                               "await window.__ready; }")
        except Error:
            self.close()
            raise ExplainerError(f"{self.where}: {self.path.name} never set window.__ready "
                                 "(see the animation contract)") from None
        if not self.page.evaluate("() => typeof window.__seek === 'function'"):
            self.close()
            raise ExplainerError(f"{self.where}: {self.path.name} has no window.__seek(t)")
        return self

    def close(self):
        self._browser.close()
        self._pw.stop()

    def __exit__(self, *exc):
        self.close()

    @property
    def duration(self) -> float:
        d = self.page.evaluate("() => window.__duration")
        if not isinstance(d, (int, float)) or d <= 0:
            raise ExplainerError(f"{self.where}: {self.path.name} needs a positive "
                                 f"window.__duration (seconds), got {d!r}")
        return float(d)

    def shot(self, t: float, out: Path, transparent=False):
        self.page.evaluate("""async t => { await window.__seek(t);
            await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); }""", t)
        self.page.screenshot(path=str(out), type="png", omit_background=transparent)


def duration(path, size, where="html") -> float:
    """window.__duration of the animation, cached next to its frames."""
    meta = cache_root() / file_hash(path) / "meta.json"
    if meta.is_file():
        return json.loads(meta.read_text())["duration"]
    with Page(path, size, 1, where) as p:
        d = p.duration
    meta.parent.mkdir(parents=True, exist_ok=True)
    meta.write_text(json.dumps({"duration": d}))
    return d


def cached_duration(path):
    """The cached window.__duration, or None: lets `plan` check play windows without a browser."""
    meta = cache_root() / file_hash(path) / "meta.json"
    return json.loads(meta.read_text())["duration"] if meta.is_file() else None


def _check_errors(p: Page):
    if p.errors:
        raise ExplainerError(f"{p.where}: {p.path.name} reported errors:\n  "
                             + "\n  ".join(p.errors[:10]))


def capture(path, times_ms, size, scale=1, where="html") -> dict:
    """Capture frames at `times_ms` (animation time in ms). -> {ms: png path}, cached."""
    folder = _dir(path, size, scale)
    out = {ms: folder / f"{ms}.png" for ms in times_ms}
    todo = [ms for ms, f in out.items() if not f.is_file()]
    if todo:
        folder.mkdir(parents=True, exist_ok=True)
        tmps = {ms: folder / f"{ms}.part.png" for ms in todo}
        try:
            with Page(path, size, scale, where) as p:
                for ms in todo:
                    p.shot(ms / 1000.0, tmps[ms], transparent=True)
                _check_errors(p)              # before caching: a broken page leaves no frames
            for ms in todo:
                os.replace(tmps[ms], out[ms])
        finally:
            for f in tmps.values():
                f.unlink(missing_ok=True)
    return out


def shot(path, times, out_dir, size, bg=None):
    """Screenshots at `times` seconds -> (files, console/page errors, window.__duration or None).

    Without `bg` the page is shown as a browser shows it. With `bg` (an RGB tuple) the page is
    captured transparent and composited on that colour, as it will appear over a video."""
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    files = []
    with Page(path, size, 1, "shot") as p:
        for t in times:
            f = out_dir / f"frame-{t:g}.png"
            p.shot(t, f, transparent=bg is not None)
            if bg is not None:
                from PIL import Image
                im = Image.open(f).convert("RGBA")
                base = Image.new("RGB", im.size, tuple(bg))
                base.paste(im.convert("RGB"), (0, 0), im.getchannel("A"))
                base.save(f)
            files.append(f)
        try:
            duration = p.duration
        except ExplainerError:
            duration = None
        return files, list(p.errors), duration
