#!/usr/bin/env python3
"""explainer: narrated explainer videos from one JSON spec, plus the helpers around them.

    python3 explainer.py <command> ...        (-h after a command lists its flags)

  check                    what is installed (no network)
  drawio FILE [PAGE]       list a .drawio file's pages, or one page's cells and ids
  script SPEC              the narration as a readable Markdown script
  plan SPEC                chapters, start times, total length, timing measured or estimated
  ids --content MD ...     compare a content page's section ids with --spec, --page, --scenes
  cost SPEC                ElevenLabs characters not yet cached (no network)
  still SPEC T [T ...]     one PNG per time
  render SPEC              the video, with captions, chapters and timeline files
  shot HTML T [T ...]      screenshots of a seekable HTML animation
  sheet OUT.png IMG...     tile images side by side
  probe MP4                print and assert a video's real format

Heavy dependencies (Pillow, numpy, Playwright) are imported only by the commands that need them.
Exit codes: 0 ok, 1 a check failed (ids, probe, shot), 2 a usage or spec error.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

sys.dont_write_bytecode = True               # never write __pycache__ into the skill folder
sys.path.insert(0, str(Path(__file__).resolve().parent))

import captions as C                       # noqa: E402
import drawio                              # noqa: E402
import narration as N                      # noqa: E402
import timeline as T                       # noqa: E402
from spec import ID_RE, ExplainerError, load_spec, parse_size   # noqa: E402


# ---------------------------------------------------------------- shared helpers
def say(args, msg):
    if not getattr(args, "quiet", False):
        print(msg, flush=True)


def provider_of(args, spec):
    return args.tts or spec.get("tts") or "none"


def make_narrator(args, spec, *, cache_only=False):
    """cache_only: never synthesize (ElevenLabs is called by `render` alone)."""
    provider = provider_of(args, spec)
    cfg = spec.get(provider) or {}                  # the block of the active provider
    return N.Narrator(provider, cfg.get("voice"), cfg.get("model"), cfg.get("voice_settings"),
                      cfg.get("rate"), spec.get("wpm"), verbose=not getattr(args, "quiet", False), cache_only=cache_only)


def build_timeline(args, spec, nar, *, synthesize, html=False, fps=None):
    """Narration -> durations -> Timeline.
    Returns (timeline, diagrams, spoken lines with audio, distinct spoken lines)."""
    texts = T.spoken_texts(spec)
    if synthesize:
        todo = nar.missing(texts) if nar.provider != "none" else []
        if todo and nar.provider == "elevenlabs" and not nar.cache_only:
            say(args, f"elevenlabs: synthesizing {len(todo)} lines, "
                      f"{sum(map(len, todo))} characters (billed)")
        nar.prepare(texts, getattr(args, "tts_jobs", N.DEFAULT_TTS_JOBS))
    durations, measured = nar.durations(texts)
    diagrams = drawio.load_diagrams(spec)
    if html:
        import render
        html_d = render.html_play_durations(spec)
    else:                                  # plan/script: only what an earlier render cached
        import html_scene
        html_d = {sc["id"]: d for sc in spec["scenes"] if sc["source"]["type"] == "html"
                  and (d := html_scene.cached_duration(sc["source"]["path"])) is not None}
    tl = T.build(spec, durations, diagrams, measured=measured, fps=fps, html_durations=html_d)
    return tl, diagrams, len(durations), len(set(texts))


def out_path(args, spec):
    out = Path(args.out).expanduser() if getattr(args, "out", None) else \
        Path(spec["_dir"]) / (spec.get("out") or "explainer.mp4")
    return out if out.is_absolute() else Path.cwd() / out


def sidecar(out: Path, suffix: str) -> Path:
    return out.with_name(out.stem + suffix)


def num(t: float) -> str:
    return f"{t:g}"


# ---------------------------------------------------------------- commands
def cmd_check(args):
    import importlib
    import platform
    ok = "ok"
    print(f"python      {platform.python_version()} ({sys.executable})")
    for mod, pip, ver in (("PIL", "pillow", "__version__"), ("numpy", "numpy", "__version__")):
        try:
            m = importlib.import_module(mod)
            print(f"{pip:<11} {ok} {getattr(m, ver, '')}")
        except ImportError:
            print(f"{pip:<11} MISSING (pip install {pip}); needed to render")
    for tool in ("ffmpeg", "ffprobe"):
        print(f"{tool:<11} {shutil.which(tool) or 'MISSING (macOS: brew install ffmpeg)'}")
    print(f"say         {shutil.which('say') or 'not available (macOS only); use --tts none'}")
    try:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            exe = Path(p.chromium.executable_path)
        print("playwright  ok" + ("" if exe.exists() else
                                  "; chromium MISSING (playwright install chromium)")
              + " (optional: only for html scenes and `shot`)")
    except ImportError:
        print("playwright  not installed (optional: only for html scenes and `shot`; "
              "pip install playwright && playwright install chromium)")
    print("elevenlabs  key " + ("present" if N.key_present() else "not set")
          + " (only used by --tts elevenlabs)")
    root = N.cache_root()
    clips = sum(1 for _ in root.rglob("*.aiff")) + sum(1 for _ in root.rglob("*.mp3")) \
        if root.exists() else 0
    print(f"tts cache   {root} ({clips} clips)")
    import html_scene
    print(f"html cache  {html_scene.cache_root()}")
    return 0


def cmd_drawio(args):
    print(drawio.describe(args.file, args.page))
    return 0


def estimate_note(nar, got, want):
    return (f"elevenlabs is never called by this command: {want - got} of {want} lines "
            "have no cached audio and are estimated") if nar.cache_only and got < want else ""


def cmd_plan(args):
    spec = load_spec(args.spec)
    nar = make_narrator(args, spec, cache_only=provider_of(args, spec) == "elevenlabs")
    tl, _, got, want = build_timeline(args, spec, nar, synthesize=True)
    m, s = divmod(tl.total, 60)
    print(f"total {int(m)}:{s:04.1f} ({tl.total:.1f} s) | {len(tl.segments)} segments | "
          f"{len(tl.cues)} caption cues | timing {tl.timing} (tts {nar.provider}, "
          f"{got} of {want} lines measured)")
    for c in tl.chapters:
        print(f"  {c.start:7.1f} - {c.end:7.1f} s  {c.id:<18} {c.title}")
    for w in tl.warnings:
        print(f"  ! {w}")
    if note := estimate_note(nar, got, want):
        print(f"  note: {note}")
    return 0


def cmd_script(args):
    spec = load_spec(args.spec)
    nar = make_narrator(args, spec, cache_only=provider_of(args, spec) == "elevenlabs")
    tl, _, got, want = build_timeline(args, spec, nar, synthesize=True)
    text = T.script_markdown(tl, nar.provider)
    if note := estimate_note(nar, got, want):
        print(f"note: {note}", file=sys.stderr)
    if args.out:
        dest = Path(args.out).expanduser()
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(text, encoding="utf-8")
        print(f"wrote {args.out}")
    else:
        print(text)
    return 0


def cmd_cost(args):
    spec = load_spec(args.spec)
    c = N.cost(spec, T.spoken_texts(spec))
    print(f"{c['lines']} spoken lines ({c['unique']} unique), {c['chars']} characters, "
          f"about {c['minutes']:.1f} min of narration. Voice {c['voice']}, model {c['model']}.")
    print(f"ElevenLabs would bill {c['new_chars']} characters now "
          f"({c['chars'] - c['new_chars']} already cached). No call was made.")
    return 0


ID_COMMENT = re.compile(r"<!--\s*id:\s*(\S+?)\s*-->")


def section_ids(text):
    """Ids in `<!-- id: x -->` comments directly under a `##` heading of a content page."""
    ids, under = [], False
    for line in text.splitlines():
        if re.match(r"^#{1,6}\s", line):
            under = bool(re.match(r"^##\s", line))
        if under:
            ids += ID_COMMENT.findall(line)
    return ids


def anchor_ids(text):
    """Anchors of a doc page: <a id="x"></a> and {#x}."""
    return re.findall(r"<a\s+[^>]*\bid=[\"']([^\"']+)[\"']", text) + \
        re.findall(r"\{#([A-Za-z0-9_-]+)\}", text)


def cmd_ids(args):
    """The content page's section ids are the reference; each target is compared with them."""
    targets = []
    if args.spec:
        targets.append(("spec", args.spec, [sc["id"] for sc in load_spec(args.spec)["scenes"]]))
    if args.page:
        targets.append(("page", args.page, anchor_ids(Path(args.page).read_text(encoding="utf-8"))))
    if args.scenes:
        targets.append(("scenes", "--scenes", [s.strip() for s in args.scenes.split(",") if s.strip()]))
    if not targets:
        raise ExplainerError("give at least one target: --spec, --page or --scenes")
    skip = ("intro", "outro")
    found = list(dict.fromkeys(section_ids(Path(args.content).read_text(encoding="utf-8"))))
    bad = False
    for i in found:
        if i in skip:
            print(f"content {args.content}: {i!r} is reserved (the opening/closing chapter); "
                  "it cannot be a section id")
            bad = True
        elif not ID_RE.match(i):
            print(f"content {args.content}: invalid id {i!r} (lowercase letters, digits and '-')")
            bad = True
    ref = [i for i in found if i not in skip and ID_RE.match(i)]
    for label, where, ids in targets:
        have = [i for i in dict.fromkeys(ids) if i not in skip]
        missing = [i for i in ref if i not in have]
        extra = [i for i in have if i not in ref]
        print(f"{label} {where}: " + ("ids match the content page" if not (missing or extra)
                                      else "ids differ from the content page"))
        if missing:
            print(f"  missing from the {label} (in the content page): " + ", ".join(missing))
        if extra:
            print(f"  extra in the {label} (not in the content page): " + ", ".join(extra))
        bad = bad or bool(missing or extra)
    return 1 if bad else 0


def cmd_still(args):
    import render
    spec = load_spec(args.spec)
    nar = make_narrator(args, spec, cache_only=provider_of(args, spec) == "elevenlabs")
    tl, diagrams, got, want = build_timeline(args, spec, nar, synthesize=True, html=True)
    burn = spec["captions"]
    how = "measured from audio" if tl.timing == "measured" else \
        f"estimated ({got} of {want} lines had audio" + \
        (", elevenlabs is never called for a still" if nar.cache_only else "") + ")"
    out = out_path(args, spec)
    out.parent.mkdir(parents=True, exist_ok=True)
    frames = [render.frame_for(tl, t) for t in args.times]
    html = render.capture_html(tl, frames, burn) if any(s.kind == "html" for s in tl.segments) \
        else {}
    for t in args.times:
        png = sidecar(out, f".t{num(t)}.png")
        render.still_png(tl, spec, diagrams, html, t, png, burn)
        print(f"wrote {png} (t={num(t)} s of {tl.total:.1f} s, timing {how})")
    return 0


def cmd_render(args):
    import audio
    import render
    spec = load_spec(args.spec)
    nar = make_narrator(args, spec)
    if args.audio_only and nar.provider == "none":
        say(args, "note: --tts none has no voice; the .m4a will be silent")
    say(args, f"narration: tts {nar.provider}")
    tl, diagrams, got, want = build_timeline(args, spec, nar, synthesize=True,
                                             html=not args.audio_only, fps=args.fps)
    burn = spec["captions"] and not args.no_burn
    for w in tl.warnings:
        say(args, f"  ! {w}")
    say(args, f"{len(tl.segments)} segments, {tl.total:.1f} s ({tl.timing}), "
              f"{len(tl.cues)} caption cues, {len(tl.chapters)} chapters")
    out = out_path(args, spec)
    out.parent.mkdir(parents=True, exist_ok=True)
    if args.preview:
        out = sidecar(out, ".preview.mp4")

    placements = [(s.start, nar.samples(s.text)) for s in tl.speech] \
        if nar.provider != "none" else []
    m4a = sidecar(out, ".m4a") if args.audio_only else sidecar(out, ".audio.tmp.m4a")
    audio.mix(placements, tl.total, m4a)

    def write_sidecars(video_name):
        sidecar(out, ".srt").write_text(C.srt(tl.cues), encoding="utf-8")
        sidecar(out, ".vtt").write_text(C.vtt(tl.cues), encoding="utf-8")
        sidecar(out, ".chapters.json").write_text(T.chapters_json(tl, video_name),
                                                  encoding="utf-8")
        sidecar(out, ".timeline.json").write_text(tl.to_json(base=out.parent), encoding="utf-8")

    if args.audio_only:
        write_sidecars(m4a.name)
        print(f"wrote {m4a}")
        return 0
    try:
        total = min(tl.total, args.preview) if args.preview else tl.total
        frames = range(max(1, round(total * tl.fps)))
        html = render.capture_html(tl, frames, burn) \
            if any(s.kind == "html" for s in tl.segments) else {}
        say(args, f"rendering {len(frames)} frames at {tl.fps} fps, {tl.width}x{tl.height}")
        render.encode(tl, spec, diagrams, html, out, m4a, args.jobs, args.preview, burn,
                      progress=None if args.quiet else
                      lambda t, tot: print(f"  {t:6.0f} s / {tot:.0f} s", flush=True))
    finally:
        m4a.unlink(missing_ok=True)
    if not args.preview:
        write_sidecars(out.name)
    print(f"wrote {out} ({out.stat().st_size / 1e6:.1f} MB)")
    if not args.preview:
        print("      " + ", ".join(sidecar(out, s).name for s in
                                   (".srt", ".vtt", ".chapters.json", ".timeline.json")))
    return 0


def parse_color(text):
    """'dark' / 'light' (the video themes), '#rgb', '#rrggbb' or a CSS colour name -> RGB."""
    try:
        import render
        from PIL import ImageColor
    except ImportError:
        raise ExplainerError("--bg needs Pillow (pip install pillow)") from None
    if text in render.THEMES:
        return render.THEMES[text]["bg"]
    try:
        return ImageColor.getrgb(text)[:3]
    except ValueError:
        raise ExplainerError(f"--bg {text!r} is not dark, light, #rrggbb or a colour name") from None


def cmd_shot(args):
    import html_scene
    size = parse_size(args.size)
    if size is None:
        raise ExplainerError(f"--size must be WxH, got {args.size!r}")
    bg = parse_color(args.bg) if args.bg else None
    files, errors, duration = html_scene.shot(args.html, args.times, args.out_dir, size, bg)
    for f in files:
        print(f"wrote {f}")
    print("window.__duration: " + (f"{duration:g} s" if duration else "not set"))
    for e in errors:
        print(f"error in the page: {e}", file=sys.stderr)
    return 1 if errors else 0


def ffprobe_json(path, *what):
    if not shutil.which("ffprobe"):
        raise ExplainerError("ffprobe not found (macOS: brew install ffmpeg)")
    r = subprocess.run(["ffprobe", "-v", "error", "-of", "json", *what, str(path)],
                       capture_output=True, text=True)
    if r.returncode:
        raise ExplainerError(f"ffprobe could not read {path}: {r.stderr.strip()[:300]}")
    return json.loads(r.stdout)


SHEET_BG = "0x10161f"                      # dark, neutral cell for padding and letterboxing


def cmd_sheet(args):
    if not shutil.which("ffmpeg"):
        raise ExplainerError("ffmpeg not found (macOS: brew install ffmpeg)")
    imgs = [Path(p) for p in args.images]
    for p in imgs:
        if not p.is_file():
            raise ExplainerError(f"image not found: {p}")
    if args.cols < 1 or args.height < 16:
        raise ExplainerError("--cols must be >= 1 and --height >= 16")
    cols = min(args.cols, len(imgs))
    rows = -(-len(imgs) // cols)
    h = args.height - args.height % 2
    first = ffprobe_json(imgs[0], "-show_entries", "stream=width,height")["streams"][0]
    w = round(first["width"] * h / first["height"])
    w -= w % 2
    cmd = ["ffmpeg", "-v", "error", "-y"]
    for p in imgs:
        cmd += ["-i", str(p)]
    pads = rows * cols - len(imgs)
    for _ in range(pads):
        cmd += ["-f", "lavfi", "-i", f"color=c={SHEET_BG}:s={w}x{h}:d=1"]
    cells = [f"[{i}:v]scale={w}:{h}:force_original_aspect_ratio=decrease,"
             f"pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:color={SHEET_BG},setsar=1,format=rgb24[c{i}];"
             for i in range(len(imgs))]
    cells += [f"[{len(imgs) + k}:v]format=rgb24[c{len(imgs) + k}];" for k in range(pads)]
    graph = "".join(cells)
    for r in range(rows):
        row = "".join(f"[c{r * cols + c}]" for c in range(cols))
        graph += f"{row}hstack=inputs={cols}[r{r}];" if cols > 1 else f"{row}null[r{r}];"
    graph += "".join(f"[r{r}]" for r in range(rows)) + \
        (f"vstack=inputs={rows}" if rows > 1 else "null")
    cmd += ["-filter_complex", graph, "-frames:v", "1", str(args.out)]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        raise ExplainerError(f"ffmpeg failed: {r.stderr.strip()[:300]}")
    print(f"wrote {args.out} ({len(imgs)} images, {cols} per row, {rows} row(s), "
          f"{w}x{h} each)")
    return 0


def cmd_probe(args):
    if not shutil.which("ffprobe"):
        raise ExplainerError("ffprobe not found (macOS: brew install ffmpeg)")
    d = ffprobe_json(args.mp4, "-show_streams", "-show_format")
    v = next((s for s in d["streams"] if s["codec_type"] == "video"), None)
    a = next((s for s in d["streams"] if s["codec_type"] == "audio"), None)
    if v is None:
        raise ExplainerError(f"{args.mp4} has no video stream")
    n, den = (v.get("r_frame_rate") or "0/1").split("/")
    fps = float(n) / float(den or 1)
    dur = float(d["format"].get("duration") or 0)
    res = f"{v['width']}x{v['height']}"
    print(f"{Path(args.mp4).name}: {res} {v['codec_name']} {v.get('pix_fmt', '?')} "
          f"{fps:.4g} fps {dur:.2f} s")
    print("audio: " + (f"{a['codec_name']} {a.get('sample_rate', '?')} Hz" if a else "none"))
    bad = []
    if v["codec_name"] != "h264":
        bad.append(f"codec {v['codec_name']} is not h264")
    if a is None and not args.no_audio_ok:
        bad.append("no audio stream")
    if args.expect and res != args.expect:
        bad.append(f"resolution {res} is not {args.expect}")
    if args.fps is not None and abs(fps - args.fps) >= 0.5:
        bad.append(f"fps {fps:.4g} is not {args.fps:g}")
    if args.duration is not None and abs(dur - args.duration) > 0.5:
        bad.append(f"duration {dur:.2f} s is not {args.duration:g} s (+-0.5)")
    for b in bad:
        print(f"FAIL: {b}")
    if not bad:
        print("OK")
    return 1 if bad else 0


# ---------------------------------------------------------------- argument parsing
def build_parser():
    p = argparse.ArgumentParser(prog="explainer.py", description=__doc__.split("\n\n")[0],
                                allow_abbrev=False)
    sub = p.add_subparsers(dest="cmd", required=True, metavar="command")

    def add(name, fn, help, **kw):
        sp = sub.add_parser(name, help=help, allow_abbrev=False, **kw)
        sp.set_defaults(fn=fn)
        return sp

    def tts_flags(sp, jobs=True):
        sp.add_argument("--tts", choices=N.PROVIDERS,
                        help="narration provider (default: the spec's tts, else none)")
        sp.add_argument("--silent", dest="tts", action="store_const", const="none",
                        help="same as --tts none")
        if jobs:
            sp.add_argument("--tts-jobs", type=int, default=N.DEFAULT_TTS_JOBS, metavar="N",
                            help=f"parallel narration requests (default {N.DEFAULT_TTS_JOBS})")

    add("check", cmd_check, "what is installed")
    sp = add("drawio", cmd_drawio, "list a .drawio file's pages or cells")
    sp.add_argument("file")
    sp.add_argument("page", nargs="?")
    sp = add("script", cmd_script, "the narration as a Markdown script")
    sp.add_argument("spec")
    sp.add_argument("--out", help="write the script here instead of printing it")
    tts_flags(sp)
    sp.add_argument("--quiet", action="store_true")
    sp = add("plan", cmd_plan, "chapters, start times and total length; writes nothing")
    sp.add_argument("spec")
    tts_flags(sp)
    sp.add_argument("--quiet", action="store_true")
    sp = add("ids", cmd_ids, "compare a content page's section ids with a spec, a page or a list")
    sp.add_argument("--content", required=True, metavar="CONTENT.md",
                    help="the reference: ids in <!-- id: x --> comments under ## headings")
    sp.add_argument("--spec", metavar="SPEC", help="compare the spec's scene ids")
    sp.add_argument("--page", metavar="PAGE.md", help='compare page anchors (<a id="x"></a>, {#x})')
    sp.add_argument("--scenes", metavar="ID,ID,...", help="compare an explicit list of scene ids")
    sp = add("cost", cmd_cost, "ElevenLabs characters not yet cached (no network)")
    sp.add_argument("spec")
    sp = add("still", cmd_still, "one PNG per time, <out stem>.t<T>.png")
    sp.add_argument("spec")
    sp.add_argument("times", nargs="+", type=float, metavar="T")
    sp.add_argument("--out", help="output path whose stem names the PNGs (default: the spec's out)")
    tts_flags(sp, jobs=False)
    sp.add_argument("--quiet", action="store_true")
    sp = add("render", cmd_render, "render the video and its sidecar files")
    sp.add_argument("spec")
    tts_flags(sp)
    sp.add_argument("--preview", type=float, metavar="SEC",
                    help="only the first SEC seconds, to <stem>.preview.mp4, no sidecars")
    sp.add_argument("--audio-only", action="store_true", help="write the .m4a and sidecars only")
    sp.add_argument("--fps", type=int, help="frames per second (default: the spec's fps)")
    sp.add_argument("--out", help="output path (default: the spec's out, next to the spec)")
    sp.add_argument("--jobs", type=int, metavar="N", help="worker processes (default min(8, cores))")
    sp.add_argument("--no-burn", action="store_true", help="do not draw captions into the frames")
    sp.add_argument("--quiet", action="store_true")
    sp = add("shot", cmd_shot, "screenshots of a seekable HTML animation")
    sp.add_argument("html")
    sp.add_argument("times", nargs="+", type=float, metavar="T")
    sp.add_argument("--out-dir", default=".", metavar="D")
    sp.add_argument("--size", default="1280x720", metavar="WxH")
    sp.add_argument("--bg", metavar="COLOR",
                    help="composite a transparent page on this colour: dark, light (the video "
                         "themes), #rrggbb or a colour name (default: as the browser shows it)")
    sp = add("sheet", cmd_sheet, "tile images side by side")
    sp.add_argument("out", metavar="OUT.png")
    sp.add_argument("images", nargs="+", metavar="IMG")
    sp.add_argument("--cols", type=int, default=3, metavar="N",
                    help="images per row (default 3, fewer if fewer images)")
    sp.add_argument("--height", type=int, default=540, metavar="H",
                    help="height of every cell in pixels (default 540)")
    sp = add("probe", cmd_probe, "print and assert a video's format")
    sp.add_argument("mp4")
    sp.add_argument("--expect", metavar="WxH")
    sp.add_argument("--fps", type=float)
    sp.add_argument("--duration", type=float, metavar="S")
    sp.add_argument("--no-audio-ok", action="store_true",
                    help="a video without an audio stream passes")
    return p


def main(argv=None) -> int:
    args = build_parser().parse_args(argv)
    try:
        return args.fn(args) or 0
    except ExplainerError as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    except (OSError, UnicodeError) as e:             # unreadable or missing file, bad encoding
        print(f"error: {e}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
