"""Audio plumbing: decode a narration clip to samples, mix clips into one .m4a.

Needs numpy and ffmpeg; imported only when audio is actually decoded or mixed.
"""
from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

import numpy as np

from spec import ExplainerError

SR = 44100


def need_ffmpeg(tool="ffmpeg"):
    if not shutil.which(tool):
        raise ExplainerError(f"{tool} not found. Install ffmpeg (macOS: brew install ffmpeg).")


def decode(path, sr=SR):
    """Audio file -> mono int16 samples at `sr`."""
    need_ffmpeg()
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-f", "s16le", "-ac", "1",
                        "-ar", str(sr), "-"], capture_output=True)
    if r.returncode:
        raise ExplainerError(f"ffmpeg could not decode {path}: "
                             f"{r.stderr.decode(errors='replace')[:300]}")
    return np.frombuffer(r.stdout, dtype=np.int16).copy()


def mix(placements, total_seconds, out_path, sr=SR):
    """placements: [(start seconds, int16 samples)] -> AAC file exactly `total_seconds` long.
    Overlapping clips are summed and scaled down only if they would clip."""
    need_ffmpeg()
    buf = np.zeros(int(round(total_seconds * sr)), dtype=np.float32)
    for start, samples in placements:
        i = int(round(start * sr))
        part = samples.astype(np.float32)[:max(0, len(buf) - i)]
        buf[i:i + len(part)] += part
    peak = float(np.abs(buf).max()) if len(buf) else 0.0
    if peak > 32000:
        buf *= 32000 / peak
    pcm = np.clip(buf, -32767, 32767).astype(np.int16)
    r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ac", "1", "-ar", str(sr),
                        "-i", "-", "-c:a", "aac", "-b:a", "160k", str(Path(out_path))],
                       input=pcm.tobytes(), capture_output=True)
    if r.returncode:
        raise ExplainerError(f"ffmpeg audio encode failed: {r.stderr.decode(errors='replace')[:300]}")
    return Path(out_path)
