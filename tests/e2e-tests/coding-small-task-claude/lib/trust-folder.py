"""Accept Claude's folder-trust dialog using its own config writer. No prompt is submitted."""
import fcntl
import json
import os
import pty
import re
import select
import struct
import subprocess
import sys
import termios
import time
from pathlib import Path


def main(binary, directory, config):
    master, slave = pty.openpty()
    try:
        fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", 40, 140, 0, 0))
        child = subprocess.Popen([binary, "--setting-sources", "", "--strict-mcp-config",
                                  "--disable-slash-commands", "--dangerously-skip-permissions",
                                  "--settings", '{"skipDangerousModePermissionPrompt":true}'],
                                 cwd=directory, stdin=slave, stdout=slave, stderr=slave)
    finally:
        os.close(slave)
    try:
        deadline = time.monotonic() + 30
        screen = b""
        sent = False
        while time.monotonic() < deadline:
            try:
                if json.loads(Path(config).read_text()).get("projects", {}).get(directory, {}).get("hasTrustDialogAccepted"):
                    return 0
            except (OSError, ValueError):
                pass
            if child.poll() is not None:
                break
            if select.select([master], [], [], 0.2)[0]:
                try:
                    screen = (screen + os.read(master, 65536))[-131072:]
                except OSError:
                    break
            plain = re.sub(rb"\x1b\[[0-?]*[ -/]*[@-~]", b"", screen)
            # Ink may position words using cursor movements instead of spaces.
            compact = re.sub(rb"\s+", b"", plain).lower()
            if not sent and b"no,exit" in compact and b"yes,itrustthisfolder" in compact:
                time.sleep(1.2)
                os.write(master, b"\x1b[B")
                time.sleep(0.1)
                os.write(master, b"\r")
                sent = True
        return 1
    finally:
        child.terminate()
        try:
            child.wait(timeout=3)
        except subprocess.TimeoutExpired:
            child.kill()
            child.wait()
        os.close(master)


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:]))
