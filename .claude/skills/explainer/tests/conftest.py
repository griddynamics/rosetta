"""Shared fixtures. Every test runs with HOME and the narration cache pointed at a temp folder
and with the network closed, so nothing can reach a real key, cache or ElevenLabs."""
import json
import os
import shutil
import sys
import urllib.request
from pathlib import Path

import pytest

SCRIPTS = Path(__file__).resolve().parent.parent / "scripts"
FIXTURES = Path(__file__).resolve().parent / "fixtures"
sys.dont_write_bytecode = True
sys.path.insert(0, str(SCRIPTS))
# browsers live under the real home; the sandbox below moves HOME away from them
_PW = [p for p in (Path.home() / "Library/Caches/ms-playwright", Path.home() / ".cache/ms-playwright")
       if p.is_dir()]


@pytest.fixture(autouse=True)
def sandbox(tmp_path, monkeypatch):
    home = tmp_path / "home"
    home.mkdir()
    monkeypatch.setenv("HOME", str(home))
    monkeypatch.setenv("EXPLAINER_TTS_CACHE", str(tmp_path / "tts-cache"))
    monkeypatch.setenv("EXPLAINER_HTML_CACHE", str(tmp_path / "html-cache"))
    monkeypatch.delenv("ELEVENLABS_API_KEY", raising=False)
    if _PW and "PLAYWRIGHT_BROWSERS_PATH" not in os.environ:
        monkeypatch.setenv("PLAYWRIGHT_BROWSERS_PATH", str(_PW[0]))

    def no_network(*a, **k):
        raise AssertionError("a test tried to reach the network")
    monkeypatch.setattr(urllib.request, "urlopen", no_network)


@pytest.fixture
def work(tmp_path):
    """A writable copy of the fixture folder."""
    d = tmp_path / "work"
    shutil.copytree(FIXTURES, d)
    return d


@pytest.fixture
def spec_path(work):
    return work / "spec.json"


@pytest.fixture
def raw_spec(spec_path):
    return json.loads(spec_path.read_text())


def write_spec(work, raw, name="s.json"):
    p = work / name
    p.write_text(json.dumps(raw))
    return p


@pytest.fixture
def write(work):
    return lambda raw, name="s.json": write_spec(work, raw, name)
