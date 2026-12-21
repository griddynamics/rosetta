import json
import os
import subprocess
import sys
import urllib.request

import pytest

import narration as N
from spec import ExplainerError, load_spec
from timeline import spoken_texts


def test_cache_key_depends_on_everything_and_normalizes_text():
    base = N.Narrator("elevenlabs")
    assert base.digest("hello   world") == base.digest("hello world")
    others = [N.Narrator("elevenlabs", voice="Brian"), N.Narrator("elevenlabs", model="m2"),
              N.Narrator("elevenlabs", settings={"stability": 0.9})]
    assert len({base.digest("hi")} | {o.digest("hi") for o in others}) == 4


def test_cache_key_provider_and_rate(monkeypatch):
    monkeypatch.setattr(sys, "platform", "darwin")
    monkeypatch.setattr(N.shutil, "which", lambda x: "/usr/bin/say")
    a, b = N.Narrator("say"), N.Narrator("say", rate=200)
    assert a.digest("x") != b.digest("x") != N.Narrator("elevenlabs").digest("x")
    assert a.cache_path("x").parent.name == "say" and a.cache_path("x").suffix == ".aiff"


def test_voice_name_and_id_share_a_clip():
    assert N.Narrator("elevenlabs", voice="George").digest("x") == \
        N.Narrator("elevenlabs", voice=N.ELEVEN_VOICES["George"]).digest("x")


def test_elevenlabs_defaults_are_the_recommended_values():
    n = N.Narrator("elevenlabs")
    assert n.voice == "Sarah" and N.ELEVEN_VOICES[n.voice] == "EXAVITQu4vr4xnSDxMaL"
    assert n.model == "eleven_multilingual_v2" and n.settings["speed"] == 0.98
    assert N.Narrator("elevenlabs", settings={"speed": 1.0}).settings["speed"] == 1.0


def test_cache_dir_env_override(tmp_path):
    assert N.Narrator("elevenlabs").cache_path("x").parent == tmp_path / "tts-cache" / "elevenlabs"


def test_say_rejects_dash_voice_and_non_macos(monkeypatch):
    monkeypatch.setattr(sys, "platform", "darwin")
    monkeypatch.setattr(N.shutil, "which", lambda x: "/usr/bin/say")
    with pytest.raises(ExplainerError, match="invalid say voice"):
        N.Narrator("say", voice="-o /etc/passwd")
    monkeypatch.setattr(sys, "platform", "linux")
    with pytest.raises(ExplainerError, match="needs macOS.*--tts none"):
        N.Narrator("say")


def test_unknown_provider():
    with pytest.raises(ExplainerError):
        N.Narrator("polly")


def test_cost_counts_only_uncached_unique_lines_without_network(spec_path):
    spec = load_spec(spec_path)
    texts = spoken_texts(spec) + ["A short fixture that exercises every scene type."]
    n = N.Narrator("elevenlabs")
    first = N.cost(spec, texts)
    assert first["unique"] == len(set(texts)) and first["lines"] == len(texts)
    assert first["new_chars"] == first["chars"] > 0
    cached = n.cache_path(texts[0])
    cached.parent.mkdir(parents=True)
    cached.write_bytes(b"mp3")
    second = N.cost(spec, texts)
    assert second["new_chars"] == first["chars"] - len(texts[0])


def test_cache_only_never_calls_network(monkeypatch):
    called = []
    monkeypatch.setattr(urllib.request, "urlopen", lambda *a, **k: called.append(1))
    n = N.Narrator("elevenlabs", cache_only=True)
    assert n.prepare(["a line"]) == 0
    with pytest.raises(ExplainerError):
        n.synthesize("a line")
    assert not called


def test_elevenlabs_without_key_explains(monkeypatch):
    with pytest.raises(N.NoKey, match="--tts say"):
        N.Narrator("elevenlabs").synthesize("x")


def test_elevenlabs_call_is_quoted_cached_and_key_not_printed(monkeypatch, capsys):
    monkeypatch.setenv("ELEVENLABS_API_KEY", "sk-secret-value")
    seen = {}

    class Resp:
        def read(self):
            return b"ID3fake"

    def fake(req, timeout=0):
        seen["url"], seen["headers"] = req.full_url, dict(req.header_items())
        return Resp()
    monkeypatch.setattr(urllib.request, "urlopen", fake)
    n = N.Narrator("elevenlabs", voice="a/b c")
    n.synthesize("hello there")
    assert "/text-to-speech/a%2Fb%20c?" in seen["url"]
    assert seen["headers"]["Xi-api-key"] == "sk-secret-value"
    assert n.is_cached("hello there")
    n.synthesize("hello there")                       # second call is a cache hit
    out = capsys.readouterr()
    assert "sk-secret-value" not in out.out + out.err


@pytest.mark.parametrize("code,hint", [(401, "key"), (422, "voice or model"), (429, "rate limit")])
def test_elevenlabs_errors_explained(monkeypatch, code, hint):
    import io
    import urllib.error
    monkeypatch.setenv("ELEVENLABS_API_KEY", "k")

    def boom(req, timeout=0):
        raise urllib.error.HTTPError(req.full_url, code, "x", {}, io.BytesIO(b"{}"))
    monkeypatch.setattr(urllib.request, "urlopen", boom)
    with pytest.raises(ExplainerError, match=hint):
        N.Narrator("elevenlabs").synthesize("x")


def test_key_file_permission_warning_never_prints_key(tmp_path, capsys):
    f = N.key_file()
    f.parent.mkdir(parents=True)
    f.write_text("sk-from-file\n")
    os.chmod(f, 0o644)
    assert N.resolve_key() == "sk-from-file" and N.key_present()
    err = capsys.readouterr().err
    assert "chmod 600" in err and "sk-from-file" not in err


def test_prepare_synthesizes_unique_lines_once_in_bounded_pool(monkeypatch):
    n = N.Narrator("elevenlabs", verbose=False)
    calls = []
    monkeypatch.setattr(n, "synthesize", lambda t: calls.append(t))
    assert n.prepare(["a", "b", "a", " a "], jobs=2) == 2
    assert sorted(calls) == ["a", "b"]


def test_none_provider_needs_nothing():
    n = N.Narrator("none")
    assert n.prepare(["x"]) == 0 and n.durations(["x"]) == ({}, False)
    assert n.estimate("one two three") == pytest.approx(3 / 150 * 60 + 0.25)


def test_cost_and_check_work_without_numpy_and_pillow(spec_path):
    from conftest import SCRIPTS
    code = (
        "import sys; sys.dont_write_bytecode=True; sys.modules['numpy']=None; sys.modules['PIL']=None\n"
        f"sys.path.insert(0, {str(SCRIPTS)!r}); import explainer\n"
        f"sys.exit(explainer.main(['cost', {str(spec_path)!r}]) or explainer.main(['check']))\n")
    r = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True,
                       env={**os.environ})
    assert r.returncode == 0, r.stderr
    assert "characters" in r.stdout and "numpy" in r.stdout


def test_cli_narrator_takes_the_block_of_the_active_provider(spec_path, raw_spec, write, monkeypatch):
    import argparse
    import explainer
    raw_spec["say"] = {"voice": "Samantha", "rate": 170}
    raw_spec["elevenlabs"] = {"voice": "Brian", "model": "mm"}
    s = load_spec(write(raw_spec))
    el = explainer.make_narrator(argparse.Namespace(tts="elevenlabs", quiet=True), s)
    assert (el.voice, el.model) == ("Brian", "mm") and el.rate is None
    monkeypatch.setattr(sys, "platform", "darwin")
    monkeypatch.setattr(N.shutil, "which", lambda x: "/usr/bin/say")
    sy = explainer.make_narrator(argparse.Namespace(tts="say", quiet=True), s)
    assert (sy.voice, sy.rate, sy.model) == ("Samantha", 170, None)
    assert N.cost(s, ["x"])["voice"] == "Brian"
