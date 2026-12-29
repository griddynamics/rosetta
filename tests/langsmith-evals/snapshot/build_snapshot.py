#!/usr/bin/env python3
"""Build the eval toolchain snapshot.

Boots a sandbox from `system/default`, uploads the local Curiocity source, runs
`setup.sh` in it, and captures the result as a named snapshot. Every eval trial then
boots from that snapshot, so trials start from the same clean toolchain.

The snapshot holds tooling only (agent CLIs, Curiocity, tracing plugins, JDK). Rosetta
itself is NOT in it: each trial mounts the Rosetta repository at a Git ref instead.

Usage: python build_snapshot.py [--name rosetta-eval-toolchain]
"""
from __future__ import annotations

import argparse
import io
import subprocess
import tarfile
import time
from pathlib import Path

from langsmith.sandbox import Sandboxes

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parents[2]
CURIOCITY = REPO_ROOT / "src" / "curiocity"

CLAUDE_CODE_VERSION = "2.1.353"
CODEX_VERSION = "0.179.0"


def curiocity_tarball() -> bytes:
    """Tar the Curiocity files git knows about (tracked + untracked, not ignored)."""
    files = subprocess.run(
        ["git", "ls-files", "--cached", "--others", "--exclude-standard", "."],
        cwd=CURIOCITY, capture_output=True, text=True, check=True,
    ).stdout.split("\n")
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tar:
        for rel in filter(None, files):
            path = CURIOCITY / rel
            if path.is_file():
                tar.add(path, arcname=rel)
    return buf.getvalue()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--name", default="rosetta-eval-toolchain")
    args = parser.parse_args()

    sandboxes = Sandboxes()
    sandbox = sandboxes.create_sandbox(
        name=f"rosetta-snapshot-build-{int(time.time())}", timeout=300,
        idle_ttl_seconds=1800, delete_after_stop_seconds=600,
    )
    try:
        sandbox.write("/tmp/curiocity-src.tgz", curiocity_tarball(), timeout=120)
        sandbox.write("/tmp/setup.sh", (HERE / "setup.sh").read_text())
        result = sandbox.run(
            "bash /tmp/setup.sh", timeout=1800, idle_timeout=-1, ttl_seconds=2400,
            env={"CLAUDE_CODE_VERSION": CLAUDE_CODE_VERSION, "CODEX_VERSION": CODEX_VERSION},
            on_stdout=lambda chunk: print(chunk, end=""),
            on_stderr=lambda chunk: print(chunk, end=""),
        )
        if result.exit_code != 0:
            raise SystemExit(f"setup.sh failed with exit code {result.exit_code}")
        # A rebuild replaces the snapshot: the eval job refers to it by name.
        for existing in sandboxes.list_snapshots(name_contains=args.name):
            if existing.name == args.name:
                sandboxes.delete_snapshot(existing.id)
                print(f"deleted previous snapshot {args.name}")
        snapshot = sandbox.capture_snapshot(args.name, timeout=900)
        print(f"snapshot ready: {args.name} ({snapshot.id})")
    finally:
        sandbox.delete()


if __name__ == "__main__":
    main()
