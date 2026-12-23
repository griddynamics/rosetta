"""Narration: three providers, one cache, keys never printed.

  none        no audio. Durations are estimated from word count (words / wpm). Free, offline.
  say         macOS `say`. Free, offline, nothing leaves the machine.
  elevenlabs  ElevenLabs cloud voice. Sends the text to ElevenLabs and is billed per character.
              Chosen only on the command line, never from a spec.

One cache for all providers: $EXPLAINER_TTS_CACHE, else ~/.cache/explainer-tts/<provider>/.
A clip's name is the sha1 of provider, voice, model, settings, rate and the normalized text, so
re-rendering re-spends nothing and only edited lines are synthesized again.

ElevenLabs key, first match wins; it is never printed:
  1. $ELEVENLABS_API_KEY   2. ~/.config/elevenlabs/api_key

This module imports no numpy: `cost` and `check` work without the render dependencies.
"""
from __future__ import annotations

import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from spec import ExplainerError
from timeline import DEFAULT_WPM, estimate_seconds, norm

PROVIDERS = ("none", "say", "elevenlabs")
DEFAULT_TTS_JOBS = 3

ELEVEN_VOICES = {
    "George": "JBFqnCBsd6RMkjVDRZzb",      # warm, measured male narrator
    "Brian": "nPczCjzI2devNBz1zQrb",       # deep, documentary male
    "Daniel": "onwK4e9ZLuTAKqWW03F9",      # British male, news
    "Bill": "pqHfZKP75CvOlQylNhV4",        # older male, authoritative
    "Chris": "iP95p4xoKVk53GoZ742B",       # casual male, tutorials
    "Rachel": "21m00Tcm4TlvDq8ikWAM",      # calm female narrator
    "Alice": "Xb7hH8MSUJpSbSDYk0k2",       # British female, clear
    "Lily": "pFZP5JQG7iQjIQuC4Bku",        # warm British female
    "Sarah": "EXAVITQu4vr4xnSDxMaL",       # soft female, explainer (default)
    "Matilda": "XrExE9yKIg1WjnnlVkGX",     # friendly female
    "Jessica": "cgSgspJ2msm6clMCkdW9",     # expressive female
    "Charlotte": "XB0fDUnXU5powFXDhCwa",   # even female, e-learning
}
ELEVEN_DEFAULT_VOICE = "Sarah"
ELEVEN_DEFAULT_MODEL = "eleven_multilingual_v2"
ELEVEN_DEFAULT_SETTINGS = {"stability": 0.5, "similarity_boost": 0.75, "style": 0.25,
                           "use_speaker_boost": True, "speed": 0.98}


class NoKey(ExplainerError):
    pass


def cache_root() -> Path:
    return Path(os.environ.get("EXPLAINER_TTS_CACHE")
                or Path.home() / ".cache" / "explainer-tts")


def key_file() -> Path:
    return Path.home() / ".config" / "elevenlabs" / "api_key"


def resolve_key() -> str:
    k = (os.environ.get("ELEVENLABS_API_KEY") or "").strip()
    if k:
        return k
    f = key_file()
    if f.is_file():
        if f.stat().st_mode & 0o077:
            print(f"  ! {f} can be read by other users; run: chmod 600 {f}", file=sys.stderr)
        k = f.read_text().strip()
        if k:
            return k
    raise NoKey("No ElevenLabs API key. Set $ELEVENLABS_API_KEY for this shell, or store it in "
                "~/.config/elevenlabs/api_key (chmod 600). Without a key use --tts say or "
                "--tts none.")


def key_present() -> bool:
    """True when a key is available. Never returns or prints the value."""
    if (os.environ.get("ELEVENLABS_API_KEY") or "").strip():
        return True
    f = key_file()
    return f.is_file() and bool(f.read_text().strip())


class Narrator:
    """Turns spoken lines into cached audio and durations. The provider comes from the
    command line (or a spec's none|say); voice, model, settings and rate from the spec."""

    def __init__(self, provider="none", voice=None, model=None, settings=None, rate=None,
                 wpm=None, verbose=True, cache_only=False):
        if provider not in PROVIDERS:
            raise ExplainerError(f"tts provider must be one of {list(PROVIDERS)}, got {provider!r}")
        self.provider, self.verbose, self.cache_only = provider, verbose, cache_only
        self.wpm = float(wpm or DEFAULT_WPM)
        self.rate = int(rate) if rate and provider == "say" else None
        self.voice = self.model = None
        self.settings: dict = {}
        if provider == "elevenlabs":
            self.voice = voice or ELEVEN_DEFAULT_VOICE
            self.model = model or ELEVEN_DEFAULT_MODEL
            self.settings = {**ELEVEN_DEFAULT_SETTINGS, **(settings or {})}
        elif provider == "say":
            if sys.platform != "darwin" or not shutil.which("say"):
                raise ExplainerError("The 'say' provider needs macOS. Use --tts none here.")
            if voice and str(voice).startswith("-"):
                raise ExplainerError(f"invalid say voice {voice!r}")
            self.voice = voice or None            # None = the system voice
        self._samples: dict = {}

    # ---- cache
    def digest(self, text: str) -> str:
        voice = ELEVEN_VOICES.get(self.voice, self.voice) if self.provider == "elevenlabs" \
            else self.voice
        blob = json.dumps([self.provider, voice, self.model, self.settings, self.rate,
                           norm(text)], sort_keys=True)
        return hashlib.sha1(blob.encode()).hexdigest()[:20]

    def cache_path(self, text: str) -> Path:
        ext = "mp3" if self.provider == "elevenlabs" else "aiff"
        return cache_root() / self.provider / f"{self.digest(text)}.{ext}"

    def is_cached(self, text: str) -> bool:
        p = self.cache_path(text)
        return p.is_file() and p.stat().st_size > 0

    def missing(self, texts) -> list[str]:
        """Unique lines with no cached clip, in order."""
        return [t for t in dict.fromkeys(map(norm, texts)) if not self.is_cached(t)]

    # ---- synthesis
    def _part(self, text, ext) -> Path:
        out = self.cache_path(text)
        out.parent.mkdir(parents=True, exist_ok=True)
        return out.with_name(f"{out.stem}.{uuid.uuid4().hex[:8]}.part.{ext}")

    def _say(self, text):
        part = self._part(text, "aiff")
        with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False,
                                         encoding="utf-8") as f:
            f.write(text)
        cmd = ["say", "-o", str(part), "-f", f.name]
        if self.voice:
            cmd[1:1] = ["-v", self.voice]
        if self.rate:
            cmd[1:1] = ["-r", str(self.rate)]
        try:
            subprocess.run(cmd, check=True, capture_output=True)
        except subprocess.CalledProcessError as e:
            part.unlink(missing_ok=True)
            raise ExplainerError(f"say failed: {e.stderr.decode(errors='replace')[:300]}\n"
                                 "List voices with: say -v '?'") from None
        finally:
            os.unlink(f.name)
        os.replace(part, self.cache_path(text))

    def _elevenlabs(self, text):
        key = resolve_key()
        vid = urllib.parse.quote(ELEVEN_VOICES.get(self.voice, self.voice), safe="")
        body = json.dumps({"text": text, "model_id": self.model,
                           "voice_settings": self.settings}).encode()
        req = urllib.request.Request(
            f"https://api.elevenlabs.io/v1/text-to-speech/{vid}?output_format=mp3_44100_128",
            data=body, headers={"xi-api-key": key, "Content-Type": "application/json"})
        try:
            data = urllib.request.urlopen(req, timeout=180).read()
        except urllib.error.HTTPError as e:
            detail = e.read().decode(errors="replace")[:300]
            hint = {401: "the API key is wrong or revoked", 422: "unknown voice or model, or "
                    "invalid settings", 429: "rate limit: retry later or lower --tts-jobs"}.get(
                e.code, "out of characters (quota)" if "quota" in detail.lower() else "")
            raise ExplainerError(f"ElevenLabs HTTP {e.code}: {hint or 'request failed'}\n"
                                 f"  {detail}") from None
        except urllib.error.URLError as e:
            raise ExplainerError(f"ElevenLabs unreachable: {e.reason}") from None
        part = self._part(text, "mp3")
        part.write_bytes(data)
        os.replace(part, self.cache_path(text))

    def synthesize(self, text: str):
        """Make sure the clip for `text` is cached. Never calls the network in cache_only mode."""
        text = norm(text)
        if self.provider == "none" or self.is_cached(text):
            return
        if self.cache_only:
            raise ExplainerError("not cached and this mode never synthesizes")
        (self._elevenlabs if self.provider == "elevenlabs" else self._say)(text)
        if self.verbose:
            print(f"  tts {self.provider}: {len(text):>5} chars  {text[:48]!r}")

    def prepare(self, texts, jobs=DEFAULT_TTS_JOBS) -> int:
        """Synthesize every unique missing line, a bounded number at a time. -> count."""
        if self.provider == "none" or self.cache_only:
            return 0
        todo = self.missing(texts)
        if todo:
            with ThreadPoolExecutor(max_workers=max(1, int(jobs))) as pool:
                list(pool.map(self.synthesize, todo))     # re-raises the first failure
        return len(todo)

    # ---- durations and samples
    def durations(self, texts):
        """-> ({line: seconds} for lines with a cached clip, all_measured). For `none` the
        dict is empty: the timeline estimates. Keeps the decoded samples for the mixer."""
        if self.provider == "none":
            return {}, False
        import audio
        out = {}
        for t in dict.fromkeys(map(norm, texts)):
            if self.is_cached(t):
                if t not in self._samples:
                    self._samples[t] = audio.decode(self.cache_path(t))
                out[t] = len(self._samples[t]) / audio.SR
        return out, len(out) == len(set(map(norm, texts)))

    def samples(self, text):
        return self._samples[norm(text)]

    def estimate(self, text):
        return estimate_seconds(norm(text), self.wpm)


# ---------------------------------------------------------------- cost
def cost(spec, texts):
    """ElevenLabs characters for the spec's unique lines, cached vs new. No network, no numpy."""
    cfg = spec.get("elevenlabs") or {}
    n = Narrator("elevenlabs", cfg.get("voice"), cfg.get("model"), cfg.get("voice_settings"),
                 cache_only=True, verbose=False)
    uniq = list(dict.fromkeys(texts))
    total = sum(len(t) for t in uniq)
    new = sum(len(t) for t in n.missing(uniq))
    minutes = sum(len(t.split()) for t in texts) / float(spec.get("wpm") or DEFAULT_WPM)
    return dict(lines=len(texts), unique=len(uniq), chars=total, new_chars=new, minutes=minutes,
                voice=n.voice, model=n.model)
