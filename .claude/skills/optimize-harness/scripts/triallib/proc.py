"""Start programs and stop exactly what they started, also after they detached.

A process belongs to a run only if (a) it was seen as a descendant of a program this tool started, or
(b) its environment carries this run's random mark. Command lines, names and working folders are never
used, so a shell or an editor of a person that merely names the run is never touched. Before a signal is sent,
the start time of the process is compared, so a reused process id is never hit.
"""
import os
import signal
import subprocess
import sys
import time

from .base import read_json, write_json

MARK = "_WS_SESSION"
ENV = dict(os.environ, LC_ALL="C")


def processes():
    """{pid: (ppid, pgid, start, command)} without zombies."""
    out = subprocess.run(["ps", "-axww", "-o", "pid=,ppid=,pgid=,stat=,lstart=,command="],
                         capture_output=True, text=True, errors="replace", env=ENV).stdout
    table = {}
    for line in out.splitlines():
        p = line.split(None, 9)
        if len(p) >= 9 and p[0].isdigit() and not p[3].startswith("Z"):
            table[int(p[0])] = (int(p[1]), int(p[2]), " ".join(p[4:9]), p[9] if len(p) > 9 else "")
    return table


def marked(token, table):
    """Processes whose environment (not command line) holds the mark."""
    want, found = f"{MARK}={token}", set()
    if sys.platform.startswith("linux"):
        for pid in table:
            try:
                with open(f"/proc/{pid}/environ", "rb") as f:
                    if want.encode() in f.read().split(b"\0"):
                        found.add(pid)
            except OSError:
                pass
        return found
    out = subprocess.run(["ps", "-axwwE", "-o", "pid=,command="], capture_output=True, text=True, errors="replace", env=ENV).stdout
    for line in out.splitlines():
        if want not in line:
            continue
        pid, _, rest = line.strip().partition(" ")
        rest = rest.strip()
        row = table.get(int(pid)) if pid.isdigit() else None
        if row and rest.startswith(row[3]) and want in rest[len(row[3]):].split():
            found.add(int(pid))
    return found


class Group:
    """All processes of one run or one scoring."""

    def __init__(self, token, record):
        self.token, self.record = token, record
        self.seen = {}  # pid -> [start, command]
        self.save()

    def save(self):
        write_json(self.record, {"token": self.token, "seen": self.seen})

    def alive(self, table):
        return {pid for pid, (start, _) in self.seen.items() if pid in table and table[pid][2] == start}

    def sample(self, deep=False):
        table = processes()
        mine = self.alive(table)
        own = set()
        pid = os.getpid()
        while pid in table and pid not in own:  # this tool and everything above it
            own.add(pid)
            pid = table[pid][0]
        new = marked(self.token, table) - mine - own if deep else set()
        mine |= new
        grew = True
        while grew:
            groups = {pid for pid in mine if table[pid][1] == pid}
            more = {pid for pid, row in table.items()
                    if pid not in mine and pid not in own and pid > 1 and (row[0] in mine or row[1] in groups)}
            mine |= more
            new |= more
            grew = bool(more)
        for pid in new:
            self.seen[pid] = [table[pid][2], table[pid][3][:200]]
        if new:
            self.save()
        return mine, table

    def run(self, argv, timeout=None, **popen):
        """Run in the foreground; returns (exit code or None after a timeout, seconds)."""
        begin = time.monotonic()
        p = subprocess.Popen(argv, start_new_session=True, **popen)
        first = True
        try:
            while True:
                if first or p.poll() is None:
                    self.adopt(p.pid) if first else self.sample()
                first = False
                left = None if timeout is None else timeout - (time.monotonic() - begin)
                if left is not None and left <= 0:
                    return None, time.monotonic() - begin
                try:
                    code = p.wait(timeout=1 if left is None else min(1, max(left, 0.01)))
                    return code, time.monotonic() - begin
                except subprocess.TimeoutExpired:
                    pass
        finally:
            self.sample(deep=True)
            if p.poll() is None:
                self.stop()
                p.wait()

    def adopt(self, pid):
        row = processes().get(pid)
        if row:
            self.seen[pid] = [row[2], row[3][:200]]
            self.save()

    def stop(self):
        """Stop what is left; returns the command names of what had to be stopped."""
        names = []
        for sig, patience in ((signal.SIGTERM, 5), (signal.SIGKILL, 2), (signal.SIGKILL, 2)):
            left, table = self.sample(deep=True)
            if not left:
                break
            for pid in left:
                name = os.path.basename((table[pid][3].split() or ["?"])[0])
                if sig == signal.SIGTERM:
                    names.append(name)
                try:
                    os.kill(pid, sig)
                except (ProcessLookupError, PermissionError):
                    pass
            end = time.monotonic() + patience
            while time.monotonic() < end and self.alive(processes()):
                time.sleep(0.2)
        return sorted(names)


def recover(record):
    """Stop what a run left behind when this tool itself was killed."""
    data = read_json(record)
    if not data:
        return []
    group = Group.__new__(Group)
    group.token, group.record = data["token"], record
    group.seen = {int(k): v for k, v in data["seen"].items()}
    return group.stop()
