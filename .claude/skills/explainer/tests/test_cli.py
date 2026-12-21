"""Command-line smoke tests, each in a subprocess (macOS spawns worker processes)."""
import json
import os
import shutil
import subprocess
import sys

import pytest

from conftest import SCRIPTS

CLI = str(SCRIPTS / "explainer.py")
needs_render = pytest.mark.skipif(
    not (shutil.which("ffmpeg") and shutil.which("ffprobe")), reason="ffmpeg missing")


def run(*args, ok=0):
    env = {**os.environ, "PYTHONDONTWRITEBYTECODE": "1"}
    r = subprocess.run([sys.executable, CLI, *map(str, args)], capture_output=True, text=True,
                       env=env)
    assert r.returncode == ok, f"{args}\n{r.stdout}\n{r.stderr}"
    return r


def test_speed_out_of_range_fails_before_any_voice(write, raw_spec):
    raw_spec["elevenlabs"] = {"voice_settings": {"speed": 5}}
    r = run("plan", write(raw_spec), ok=2)
    assert "'speed' must be <= 1.2, got 5" in r.stderr and "Traceback" not in r.stderr


def test_unknown_flag_and_abbreviation_are_errors(spec_path):
    r = run("plan", spec_path, "--bogus", ok=2)
    assert "unrecognized arguments" in r.stderr
    run("render", spec_path, "--pre", "3", ok=2)          # no silent --preview abbreviation


def test_spec_errors_exit_2_without_traceback(write, raw_spec):
    raw_spec["scenes"][0]["beats"][0]["say"] = 7
    r = run("plan", write(raw_spec), ok=2)
    assert "scene 1 (flow), beat 1" in r.stderr and "Traceback" not in r.stderr


def test_plan_prints_chapters_and_writes_nothing(spec_path, work):
    before = sorted(p.name for p in work.rglob("*"))
    r = run("plan", spec_path)
    assert "timing estimated" in r.stdout and "flow" in r.stdout and "outro" in r.stdout
    assert sorted(p.name for p in work.rglob("*")) == before


def test_script_is_markdown_with_ids_captions_and_reveals(spec_path):
    out = run("script", spec_path).stdout
    assert "## The flow (flow)" in out and "## Done (outro)" in out
    assert "reveals: grp, a" in out
    assert "caption: Then the graph and the edge." in out
    assert "Then the graph, <b> & the edge." in out          # the spoken text is verbatim


def test_script_to_file(spec_path, tmp_path):
    f = tmp_path / "s.md"
    run("script", spec_path, "--out", f)
    assert f.read_text().startswith("# Fixture video")


def test_cost_no_network(spec_path):
    r = run("cost", spec_path)
    assert "No call was made" in r.stdout and "characters" in r.stdout


def test_drawio_listing(work):
    assert "'one'" in run("drawio", work / "flow.drawio").stdout
    out = run("drawio", work / "flow.drawio", "one").stdout
    assert "e1" in out and "folder" in out


def test_check_never_prints_a_key(monkeypatch):
    monkeypatch.setenv("ELEVENLABS_API_KEY", "sk-very-secret")
    out = run("check").stdout
    assert "key present" in out and "sk-very-secret" not in out


def test_ids(spec_path, tmp_path):
    ids = ["flow", "pic", "points", "code", "statement"]
    content = tmp_path / "c.md"
    content.write_text("# T\n\n<!-- id: intro -->\n" + "".join(
        f"## S {i}\n<!-- id: {i} -->\ntext\n\n" for i in ids) + "### Sub\n<!-- id: ignored -->\n")
    page = tmp_path / "p.md"
    page.write_text("".join(f'<a id="{i}"></a>\n' for i in ids[:-1]) + "## Last {#statement}\n")
    out = run("ids", "--content", content, "--spec", spec_path, "--page", page,
              "--scenes", ",".join(ids)).stdout
    assert out.count("ids match the content page") == 3
    content.write_text(content.read_text().replace("<!-- id: pic -->", "<!-- id: pix -->"))
    r = run("ids", "--content", content, "--spec", spec_path, ok=1)
    assert "missing from the spec (in the content page): pix" in r.stdout
    assert "extra in the spec (not in the content page): pic" in r.stdout
    page.write_text('<a id="flow"></a>')
    r = run("ids", "--content", content, "--page", page, ok=1)
    assert "missing from the page" in r.stdout


def test_ids_works_without_a_spec_and_needs_a_target(tmp_path):
    content = tmp_path / "c.md"
    content.write_text("## One\n<!-- id: one -->\n## Two\n<!-- id: two -->\n")
    assert "match" in run("ids", "--content", content, "--scenes", "two, one").stdout
    r = run("ids", "--content", content, "--scenes", "one", ok=1)
    assert "missing from the scenes (in the content page): two" in r.stdout
    assert "at least one target" in run("ids", "--content", content, ok=2).stderr


@needs_render
def test_silent_render_probe_and_sidecars(spec_path, tmp_path):
    pytest.importorskip("PIL")
    out = tmp_path / "o" / "t.mp4"
    run("render", spec_path, "--out", out, "--jobs", 2, "--quiet")
    tl = json.loads(out.with_name("t.timeline.json").read_text())
    r = run("probe", out, "--expect", "320x180", "--fps", 6, "--duration", tl["total"])
    assert "audio: aac" in r.stdout and "OK" in r.stdout
    for suffix in (".srt", ".vtt", ".chapters.json", ".timeline.json"):
        assert out.with_name("t" + suffix).is_file()
    ch = json.loads(out.with_name("t.chapters.json").read_text())
    assert ch["video"] == "t.mp4" and ch["timing"] == "estimated" and ch["chapters"][1]["id"] == "flow"
    assert out.with_name("t.srt").read_text().startswith("1\n00:00:01,600")
    assert not list(out.parent.glob("*.tmp*"))
    run("probe", out, "--expect", "999x999", ok=1)


@needs_render
def test_single_job_render_matches_pool_render(spec_path, tmp_path):
    pytest.importorskip("PIL")
    a, b = tmp_path / "a.mp4", tmp_path / "b.mp4"
    run("render", spec_path, "--out", a, "--jobs", 1, "--quiet", "--preview", 8)
    run("render", spec_path, "--out", b, "--jobs", 3, "--quiet", "--preview", 8)
    pa, pb = a.with_name("a.preview.mp4"), b.with_name("b.preview.mp4")
    assert pa.is_file() and not a.exists()
    assert not a.with_name("a.srt").exists()                  # a preview writes no sidecars
    ha = subprocess.run(["ffmpeg", "-v", "error", "-i", str(pa), "-f", "md5", "-an", "-"],
                        capture_output=True, text=True).stdout
    hb = subprocess.run(["ffmpeg", "-v", "error", "-i", str(pb), "-f", "md5", "-an", "-"],
                        capture_output=True, text=True).stdout
    assert ha == hb and ha.startswith("MD5=")


@needs_render
def test_audio_only(spec_path, tmp_path):
    out = tmp_path / "x.mp4"
    run("render", spec_path, "--out", out, "--audio-only", "--quiet")
    assert out.with_name("x.m4a").is_file() and not out.exists()
    assert out.with_name("x.timeline.json").is_file()


@needs_render
def test_still_and_sheet(spec_path, tmp_path):
    pytest.importorskip("PIL")
    out = tmp_path / "s.mp4"
    r = run("still", spec_path, 3, 12.5, "--out", out)
    assert "timing estimated" in r.stdout
    a, b = tmp_path / "s.t3.png", tmp_path / "s.t12.5.png"
    assert a.is_file() and b.is_file()
    sheet = tmp_path / "my sheet.png"
    run("sheet", sheet, a, b)
    from PIL import Image
    assert Image.open(sheet).size == (1920, 540)          # 2 cells of 960x540 in one row


def test_still_never_calls_elevenlabs(spec_path, tmp_path):
    pytest.importorskip("PIL")
    out = tmp_path / "e.mp4"
    r = run("still", spec_path, 3, "--tts", "elevenlabs", "--out", out)
    assert "never called" in r.stdout and (tmp_path / "e.t3.png").is_file()


@needs_render
@pytest.mark.skipif(sys.platform != "darwin" or not shutil.which("say"), reason="needs macOS say")
def test_say_render_has_audio_and_matches_timeline(spec_path, tmp_path):
    pytest.importorskip("PIL")
    out = tmp_path / "v.mp4"
    run("render", spec_path, "--tts", "say", "--out", out, "--quiet", "--jobs", 2)
    tl = json.loads(out.with_name("v.timeline.json").read_text())
    assert tl["timing"] == "measured"
    assert "OK" in run("probe", out, "--duration", tl["total"]).stdout


def chromium_ok():
    try:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            p.chromium.launch().close()
        return True
    except Exception:
        return False


needs_browser = pytest.mark.skipif(not chromium_ok(), reason="playwright/chromium missing")


@needs_browser
def test_shot_screenshots_and_console_errors(work, tmp_path):
    out = tmp_path / "shots"
    r = run("shot", work / "anim.html", 0, 2, "--out-dir", out, "--size", "320x180")
    assert "window.__duration: 4 s" in r.stdout
    assert (out / "frame-0.png").is_file() and (out / "frame-2.png").is_file()
    r = run("shot", work / "bad.html", 0, "--out-dir", out, ok=1)
    assert "boom from the page" in r.stderr


@needs_browser
@needs_render
def test_html_scene_in_a_video(spec_path, raw_spec, write, tmp_path):
    pytest.importorskip("PIL")
    raw_spec["scenes"][1] = {"id": "anim", "title": "Anim",
                             "source": {"type": "html", "file": "anim.html"},
                             "beats": [{"say": "Watch.", "play": [0, 2]}, {"say": "Done."}]}
    out = tmp_path / "h.mp4"
    run("render", write(raw_spec), "--out", out, "--quiet", "--jobs", 2)
    tl = json.loads(out.with_name("h.timeline.json").read_text())
    seg = next(s for s in tl["segments"] if s["kind"] == "html")
    assert seg["beats"][0]["play"] == [0, 2] and seg["beats"][1]["play"][0] == 2
    run("probe", out, "--expect", "320x180")


@needs_render
def test_sheet_grid_pads_last_row_and_scales_cells(tmp_path):
    from PIL import Image
    imgs = []
    for i in range(7):
        p = tmp_path / f"i {i}.png"
        Image.new("RGB", (320, 180), (200, 30 * i, 80)).save(p)
        imgs.append(p)
    out = tmp_path / "grid.png"
    r = run("sheet", out, *imgs, "--cols", 3, "--height", 100)
    im = Image.open(out).convert("RGB")
    assert im.size == (178 * 3, 300) and "3 per row, 3 row(s)" in r.stdout
    assert all(abs(a - b) <= 3 for a, b in zip(im.getpixel((178 * 2 + 89, 250)), (0x10, 0x16, 0x1f)))  # padding cell
    assert im.getpixel((89, 50)) == (200, 0, 80)
    run("sheet", tmp_path / "two.png", imgs[0], imgs[1], "--cols", 5, "--height", 100)
    assert Image.open(tmp_path / "two.png").size == (356, 100)
    run("sheet", tmp_path / "bad.png", imgs[0], "--cols", 0, ok=2)


@needs_render
def test_probe_no_audio_ok(tmp_path):
    mute = tmp_path / "mute.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "color=c=blue:s=64x64:d=1",
                    "-pix_fmt", "yuv420p", "-c:v", "libx264", str(mute)], check=True)
    r = run("probe", mute, ok=1)
    assert "no audio stream" in r.stdout
    assert "OK" in run("probe", mute, "--no-audio-ok").stdout


def test_running_the_cli_leaves_no_bytecode(spec_path):
    run("plan", spec_path)
    assert not list(SCRIPTS.glob("__pycache__"))


def test_user_errors_exit_2_never_a_traceback(spec_path, tmp_path):
    r = run("ids", "--content", tmp_path / "nope.md", "--scenes", "a", ok=2)
    assert r.stderr.startswith("error:") and "Traceback" not in r.stderr
    bad = tmp_path / "bin.md"
    bad.write_bytes(b"\xff\xfe\x00bad")
    assert "Traceback" not in run("ids", "--content", bad, "--scenes", "a", ok=2).stderr
    run("probe", tmp_path / "nope.mp4", ok=2)
    run("sheet", tmp_path / "o.png", tmp_path / "nope.png", ok=2)
    out = tmp_path / "new" / "dir" / "s.md"
    run("script", spec_path, "--out", out)                        # creates the folder
    assert out.is_file()


def test_ids_reports_reserved_and_invalid_section_ids(tmp_path):
    c = tmp_path / "c.md"
    c.write_text("## A\n<!-- id: intro -->\n## B\n<!-- id: Bad_Id -->\n## C\n<!-- id: ok-1 -->\n")
    r = run("ids", "--content", c, "--scenes", "ok-1", ok=1)
    assert "'intro' is reserved" in r.stdout and "invalid id 'Bad_Id'" in r.stdout


def test_plan_and_script_never_synthesize_with_elevenlabs(spec_path):
    r = run("plan", spec_path, "--tts", "elevenlabs")
    assert "never called by this command" in r.stdout and "timing estimated" in r.stdout
    r = run("script", spec_path, "--tts", "elevenlabs")
    assert "never called by this command" in r.stderr and "Timing estimated" in r.stdout


def test_check_shows_html_cache_dir():
    assert "html cache" in run("check").stdout


@needs_render
def test_timeline_file_has_relative_paths(spec_path, tmp_path):
    pytest.importorskip("PIL")
    out = tmp_path / "o" / "t.mp4"
    run("render", spec_path, "--out", out, "--quiet", "--preview", 3)
    run("render", spec_path, "--out", out, "--quiet", "--audio-only")
    text = out.with_name("t.timeline.json").read_text()
    assert str(tmp_path) not in text and "../" in text


def test_still_beyond_the_end_is_clamped(spec_path, tmp_path):
    pytest.importorskip("PIL")
    out = tmp_path / "z.mp4"
    run("still", spec_path, 9999, "--out", out)
    assert (tmp_path / "z.t9999.png").is_file()
