#!/usr/bin/env python3
"""Remove the Bifrost key, its host name and credential-shaped text from anything the CI job shows or saves.

The values come from the environment, so the script never contains them:
  BIFROST_API_KEY, ANTHROPIC_API_KEY      the key; its last 20 characters too, because Claude shows them
                                          in its "use this API key?" dialog
  BIFROST_HOST_NAME                       the host name
  CURIOCITY_CLAUDE_BASE_URL, ANTHROPIC_BASE_URL   the gateway address, and the host name inside it

Modes (one per call):
  --stream [--tee FILE] [--timestamp]     stdin to stdout line by line. --tee also writes the redacted
                                          text to FILE; --timestamp puts a UTC time before each line
  --annotation TITLE                      stdin as one GitHub notice annotation (last 12000 characters)
  --files DIR...                          rewrite every text file under the folders in place; remove a
                                          binary file that holds a secret
Every replacement is "***".
"""
import os
import re
import sys
import time
from pathlib import Path
from urllib.parse import urlsplit

KEY_VARS = ("BIFROST_API_KEY", "ANTHROPIC_API_KEY")
HOST_VARS = ("BIFROST_HOST_NAME",)
URL_VARS = ("CURIOCITY_CLAUDE_BASE_URL", "ANTHROPIC_BASE_URL")
MIN_LENGTH = 8
PATTERN = re.compile(r"sk-ant-[\w-]{12,}|(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{20,}|(?i:bearer)\s+[A-Za-z0-9._~+/=-]{20,}")
ANSI = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]")


def secrets(env=None):
    env = os.environ if env is None else env
    found = set()
    for name in KEY_VARS:
        value = env.get(name, "")
        found.update((value, value[-20:]))
    for name in HOST_VARS:
        found.add(env.get(name, ""))
    for name in URL_VARS:
        value = env.get(name, "")
        found.add(value)
        found.add(urlsplit(value).hostname or "")
    return sorted((s for s in found if len(s) >= MIN_LENGTH), key=len, reverse=True)


def redact(text, values):
    for value in values:
        text = text.replace(value, "***")
    return PATTERN.sub("***", text)


def stream(values, tee=None, timestamp=False):
    sink = open(tee, "w", encoding="utf-8") if tee else None
    try:
        for line in sys.stdin:
            clean = redact(line, values)
            if sink:
                sink.write(clean)
                sink.flush()
            prefix = time.strftime("%H:%M:%S ", time.gmtime()) if timestamp else ""
            sys.stdout.write(prefix + clean)
            sys.stdout.flush()
    finally:
        if sink:
            sink.close()


def annotation(title, values):
    text = redact(ANSI.sub("", sys.stdin.read()), values)[-12000:]
    text = text.replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A")
    print(f"::notice title={title}::{text}")


def files(folders, values):
    needles = [v.encode() for v in values]
    changed = 0
    for folder in folders:
        for path in sorted(Path(folder).rglob("*")):
            if not path.is_file() or path.is_symlink():
                continue
            data = path.read_bytes()
            try:
                text = data.decode("utf-8")
            except UnicodeDecodeError:
                if any(n in data for n in needles) or PATTERN.search(data.decode("latin-1")):
                    path.unlink()
                    print(f"::warning::Removed binary file with credential-shaped content: {path.name}")
                    changed += 1
                continue
            clean = redact(text, values)
            if clean != text:
                path.write_text(clean, encoding="utf-8")
                print(f"::warning::Redacted credential-shaped content in {path.relative_to(folder)}")
                changed += 1
    return changed


def main(argv):
    values = secrets()
    mode = argv[0] if argv else ""
    if mode == "--stream":
        options = argv[1:]
        tee = options[options.index("--tee") + 1] if "--tee" in options else None
        stream(values, tee, "--timestamp" in options)
    elif mode == "--annotation" and len(argv) == 2:
        annotation(argv[1], values)
    elif mode == "--files" and len(argv) >= 2:
        files(argv[1:], values)
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
