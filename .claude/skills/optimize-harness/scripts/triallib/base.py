"""Experiment folder, configuration, locks, ports and small helpers."""
import contextlib
import errno
import fcntl
import hashlib
import json
import os
import re
import secrets
import shlex
import shutil
import socket
import subprocess
import sys
import tempfile
import time

CONFIG = "trial.json"
PORTS_PER_RUN = 20
# Words in a path that tell an agent it is being tested.
TELLING = re.compile(
    r"(?i)(?<![a-z])(evals?|evaluations?|experiments?|trials?|tests?|bench(?:marks?)?|baselines?|candidates?|variants?"
    r"|rubrics?|grad(?:ing|er|ers|es)|scor(?:e|es|er|ing)|optimi[sz]\w*|ab-?tests?|harness)(?![a-z])")

TEMPLATE = {
    "runs_dir": "~/work",
    "max_runs": None,
    "permissions": None,
    "agents": {
        "claude": {"tool": "claude", "bin": "claude", "model": "", "effort": "", "args": [], "env": {}},
        "codex": {"tool": "codex", "bin": "codex", "model": "", "effort": "", "args": [], "env": {}},
    },
    "tasks": {
        "example": {
            "seed": "seeds/example", "workspace": "app", "prompt": ["tasks/example.txt"],
            "timeout_s": 7200, "env": {"SERVER_PORT": "{port0}"},
            "setup": None, "teardown": None, "score": None, "scorer_files": [], "relocate": [],
        }
    },
    "variants": {"plain": {"prefix": ""}},
    "build": {
        "repo": "",
        "base_ref": "main",
        "command": "npx -y rosettify-plugins@PIN_A_VERSION --source {tree} --output {out} --release r3 "
                   "--deterministic-hooks false --publish rosetta",
        "shipped": "plugins",
        "products": {"claude": "rosetta-claude", "codex": "rosetta-codex"},
    },
    "rosettify": "npx -y rosettify@latest",
    "prices": {},
    "mask": [],
    "process_paths": [".claude/*", ".codex/*", ".agents/*", "agents/*", "plans/*", "AGENTS.md", "CLAUDE.md"],
    "pass_env": [],
}


class TrialError(Exception):
    """A problem the caller can fix; printed as one line."""


def now():
    return time.strftime("%Y-%m-%dT%H:%M:%S%z")


def read_json(path, default=None):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return default


def write_json(path, data):
    tmp = f"{path}.{os.getpid()}.{secrets.token_hex(3)}"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=1)
    os.replace(tmp, path)


def write_text(path, text):
    with open(path, "w", encoding="utf-8", errors="replace") as f:
        f.write(text)


def read_text(path, default=""):
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            return f.read()
    except FileNotFoundError:
        return default


def sha(text):
    return hashlib.sha256(text.encode("utf-8", "replace")).hexdigest()[:12]


def words(command):
    return list(command) if isinstance(command, list) else shlex.split(command)


def tree_hash(root):
    """Content hash of a folder: names, link targets, file bytes. Returns (hash, {path: hash})."""
    files = {}
    for folder, dirs, names in os.walk(root):
        dirs.sort()
        links = [d for d in dirs if os.path.islink(os.path.join(folder, d))]
        for name in sorted(names) + links:
            path = os.path.join(folder, name)
            rel = os.path.relpath(path, root)
            if name == ".DS_Store":
                continue
            if os.path.islink(path):
                files[rel] = "link:" + os.readlink(path)
            else:
                with open(path, "rb") as f:
                    files[rel] = hashlib.sha256(f.read()).hexdigest()
    return sha(json.dumps(sorted(files.items()))), files


def quick_hash(root):
    """Cheap fingerprint of a big folder: names, sizes, times; `.git` counts only through its HEAD."""
    digest = hashlib.sha256()
    for folder, dirs, names in os.walk(root):
        if ".git" in dirs:
            dirs.remove(".git")
            digest.update(read_text(os.path.join(folder, ".git", "HEAD")).encode())
        dirs.sort()
        for name in sorted(names):
            if name == ".DS_Store":
                continue
            path = os.path.join(folder, name)
            st = os.lstat(path)
            digest.update(f"{os.path.relpath(path, root)}\0{st.st_size}\0{int(st.st_mtime)}\n".encode("utf-8", "replace"))
    return digest.hexdigest()[:12]


def copy_tree(src, dst):
    """Full copy with links and times kept; uses copy-on-write where the file system has it."""
    tries = [["cp", "-cpR", src, dst], ["cp", "-pR", src, dst]] if sys.platform == "darwin" else \
            [["cp", "-a", "--reflink=auto", src, dst], ["cp", "-pR", src, dst]]
    for i, cmd in enumerate(tries):
        r = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
        if r.returncode == 0:
            return
        if os.path.exists(dst):
            shutil.rmtree(dst, ignore_errors=True)
    raise TrialError(f"copy failed: {src}: {r.stderr.strip()[:200]}")


def find_root(given):
    root = given or os.environ.get("TRIAL_ROOT")
    if root:
        root = os.path.realpath(os.path.expanduser(root))
        if not os.path.exists(os.path.join(root, CONFIG)):
            raise TrialError(f"no {CONFIG} in {root}; create it with: trial.py --root {root} init")
        return root
    here = os.getcwd()
    while True:
        if os.path.exists(os.path.join(here, CONFIG)):
            return os.path.realpath(here)
        if os.path.dirname(here) == here:
            raise TrialError(f"no {CONFIG} here or above; pass --root <experiment folder>, or set TRIAL_ROOT")
        here = os.path.dirname(here)


class Experiment:
    """The experiment folder: settings and records. Agents under test never get its path."""

    def __init__(self, root):
        self.root = root
        try:
            self.cfg = read_json(os.path.join(root, CONFIG))
        except ValueError as e:
            raise TrialError(f"{CONFIG} is not valid JSON: {e}")
        for key, value in TEMPLATE.items():
            self.cfg.setdefault(key, {} if key in ("agents", "tasks", "variants", "build") else value)
        self.runs_dir = os.path.realpath(self.path(self.cfg["runs_dir"]))
        for name in ("runs", "scores", "grades", "builds", "variants", "state", "jobs"):
            os.makedirs(os.path.join(root, name), exist_ok=True)

    def path(self, p):
        return os.path.normpath(os.path.join(self.root, os.path.expanduser(p)))

    def at(self, *parts):
        return os.path.join(self.root, *parts)

    def pick(self, kind, name):
        items = self.cfg[kind]
        if name not in items:
            raise TrialError(f"unknown {kind[:-1]} '{name}'; {CONFIG} has: {', '.join(items) or 'none'}")
        return items[name]

    def save_config(self):
        write_json(self.at(CONFIG), self.cfg)

    # runs -----------------------------------------------------------------
    def run_ids(self):
        return sorted((d for d in os.listdir(self.at("runs")) if re.fullmatch(r"r\d+", d)), key=lambda d: int(d[1:]))

    def meta(self, run):
        m = read_json(self.at("runs", run, "meta.json"))
        if m is None:
            raise TrialError(f"no run '{run}'")
        return m

    def metas(self):
        return [m for m in (read_json(self.at("runs", r, "meta.json")) for r in self.run_ids()) if m]

    # places for agents ------------------------------------------------------
    def prepare_runs_dir(self):
        """Create the neutral folder. Without the read bit an agent cannot list its neighbours' solutions."""
        marker = os.path.join(self.runs_dir, ".state")
        if not os.path.isdir(self.runs_dir):  # made aside and moved, as two runs may get here together
            os.makedirs(os.path.dirname(self.runs_dir), exist_ok=True)
            aside = tempfile.mkdtemp(dir=os.path.dirname(self.runs_dir))
            os.mkdir(os.path.join(aside, ".state"))
            try:
                os.rename(aside, self.runs_dir)
            except OSError:
                shutil.rmtree(aside)
        if not os.path.isdir(marker):
            raise TrialError(f"runs_dir {self.runs_dir} exists and was not made by this tool; name a folder that does not exist yet")
        os.chmod(self.runs_dir, 0o311)
        return marker

    def new_slot(self):
        self.prepare_runs_dir()
        while True:
            token = "".join(secrets.choice("bcdfghjkmnpqrstvwxz23456789") for _ in range(6))
            slot = os.path.join(self.runs_dir, token)
            with contextlib.suppress(FileExistsError):
                os.mkdir(slot)
                return token, slot

    def path_problems(self, workspace=None):
        """Why an agent could tell from its own path that it is tested, or load somebody else's instructions."""
        out = []
        home = os.path.realpath(os.path.expanduser("~"))
        shown = self.runs_dir[len(home):] if self.runs_dir.startswith(home + os.sep) else self.runs_dir
        for what, text in (("runs_dir", shown), ("workspace name", workspace or "")):
            hit = TELLING.search(text)
            if hit:
                out.append(f"{what} '{text}' tells the agent it is a test ('{hit.group(0)}'); choose a neutral name")
        if (self.runs_dir + os.sep).startswith(self.root + os.sep):
            out.append("runs_dir is inside the experiment folder; the agent would see it in its path")
        here = self.runs_dir
        while True:
            for name in ("CLAUDE.md", "CLAUDE.local.md", ".claude/CLAUDE.md", "AGENTS.md", "AGENTS.override.md", ".git"):
                if os.path.exists(os.path.join(here, name)):
                    out.append(f"{os.path.join(here, name)} would be seen by every run; choose another runs_dir")
            if os.path.dirname(here) == here:
                return out
            here = os.path.dirname(here)

    # locks: kept by the kernel, released when the process dies ----------------
    @contextlib.contextmanager
    def lock(self, name, shared=False, wait=True, note=None, folder=None):
        path = os.path.join(folder or self.prepare_runs_dir(), f"{name}.lock")
        fd = os.open(path, os.O_RDWR | os.O_CREAT, 0o600)
        mode = fcntl.LOCK_SH if shared else fcntl.LOCK_EX
        try:
            try:
                fcntl.flock(fd, mode | fcntl.LOCK_NB)
            except OSError as e:
                if e.errno not in (errno.EAGAIN, errno.EACCES):
                    raise
                if not wait:
                    raise Busy(name)
                if note:
                    print(note, file=sys.stderr, flush=True)
                fcntl.flock(fd, mode)
            yield fd
        finally:
            os.close(fd)

    def state_lock(self):
        return self.lock("state", folder=self.at("state"))

    @contextlib.contextmanager
    def ports(self):
        """A block of free ports that no other run of this machine holds."""
        for first in range(21000, 31000, PORTS_PER_RUN):
            try:
                with self.lock(f"ports-{first}", wait=False):
                    block = list(range(first, first + PORTS_PER_RUN))
                    if all(port_free(p) for p in block):
                        yield block
                        return
            except Busy:
                continue
        raise TrialError("no free block of ports between 21000 and 31000")

    # events: one short line per finished thing ----------------------------------
    def event(self, line):
        line = " ".join(line.split())[:400]
        with self.state_lock():
            with open(self.at("events.log"), "a", encoding="utf-8") as f:
                f.write(line + "\n")
        print(line, flush=True)


class Busy(Exception):
    pass


def port_free(port):
    """Nobody listens on the port. Binds to this computer only; connecting also finds a server on all interfaces."""
    for family, host in ((socket.AF_INET, "127.0.0.1"), (socket.AF_INET6, "::1")):
        try:
            with socket.socket(family, socket.SOCK_STREAM) as s:
                s.settimeout(1)
                if s.connect_ex((host, port)) == 0:
                    return False
            with socket.socket(family, socket.SOCK_STREAM) as s:
                s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
                s.bind((host, port))
        except OSError as e:
            if e.errno == errno.EADDRINUSE:
                return False
    return True
