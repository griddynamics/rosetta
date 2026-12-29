"""One timed run in a clean, isolated copy; and one scoring, never at the same time as a timed run."""
import fnmatch
import glob
import json
import os
import re
import shutil
import signal
import subprocess
import tempfile
import time
import uuid

from . import variant as variants
from .agents import TOOLS, VOID, adapter
from .base import (TELLING, Busy, TrialError, copy_tree, now, quick_hash, read_json, read_text, sha, tree_hash, words, write_json, write_text)
from .proc import MARK, Group, recover

SKIP = ["node_modules/", ".venv/", "__pycache__/", ".DS_Store", "target/", ".gradle/", ".next/"]
FINAL = ("ok", "incomplete", "timeout", "crashed", "unverified", "void", "stopped")
# results of the setup itself; void, crashed and stopped say nothing about it
COUNTED = ("ok", "incomplete", "timeout", "unverified")


class Stopped(BaseException):
    pass


def on_signals():
    def handler(sig, frame):
        for s in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
            signal.signal(s, signal.SIG_IGN)
        raise Stopped()
    for s in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
        signal.signal(s, handler)


# settings of a run ------------------------------------------------------------------

def prefix_of(variant, tool):
    p = variant.get("prefix") or ""
    return (p.get(tool, "") if isinstance(p, dict) else p)


def task_text(exp, name, task):
    text = ""
    for p in ([task["prompt"]] if isinstance(task["prompt"], str) else task["prompt"]):
        path = exp.path(p)
        if not os.path.exists(path):
            raise TrialError(f"task '{name}': no prompt file {path}")
        text += read_text(path)
    return text


def seed_of(exp, name, task):
    seed = os.path.realpath(exp.path(task["seed"]))
    if not os.path.isdir(seed):
        raise TrialError(f"task '{name}': no seed folder {seed}")
    return seed, task.get("workspace") or os.path.basename(seed)


def fill(value, places, strict=True):
    def one(m):
        if m.group(1) not in places and not strict:
            return m.group(0)
        if m.group(1) not in places:
            raise TrialError(f"unknown place {{{m.group(1)}}}; known: {', '.join(k for k in places if not k.startswith('port'))}, port0..port19")
        return str(places[m.group(1)])
    return re.sub(r"(?<!\$)\{(\w+)\}", one, value)


def clean_env(exp, slot, token, task, extra, places):
    """Nothing of the caller's environment gets in, except what is named here."""
    env = {k: os.environ[k] for k in ("HOME", "USER", "LOGNAME", "SHELL", "PATH", *exp.cfg["pass_env"]) if k in os.environ}
    tmp = os.path.join(slot, "tmp")
    env.update(LANG="en_US.UTF-8", TERM="xterm-256color", TMPDIR=tmp, TMP=tmp, TEMP=tmp)
    env[MARK] = token
    for source in (extra, task.get("env", {})):
        env.update({k: fill(str(v), places) for k, v in source.items()})
    return env


def version(binary):
    try:
        out = subprocess.run([binary, "--version"], capture_output=True, text=True, timeout=60).stdout
    except (OSError, subprocess.TimeoutExpired):
        raise TrialError(f"'{binary}' does not start; set agents.<name>.bin")
    found = re.search(r"\d+\.\d+[\w.-]*", out)
    return found.group(0) if found else out.strip()[:40]


def plan(exp, spec):
    """Everything about a run that can be checked before it starts."""
    v, t, a = (exp.pick(k + "s", spec[k]) for k in ("variant", "task", "agent"))
    ad = adapter(a, spec["agent"])
    if exp.cfg["permissions"] not in ("bypass", "restricted"):
        raise TrialError('set "permissions" in trial.json. "bypass": the agent may do anything on this machine as you; only for tasks and '
                         'copies you trust, and only if a person allowed it. "restricted": edits in the workspace, other tools only '
                         'as allowed through agents.<name>.args; denied calls are counted per run')
    seed, workspace = seed_of(exp, spec["task"], t)
    problems = exp.path_problems(workspace)
    if problems:
        raise TrialError("; ".join(problems))
    text = task_text(exp, spec["task"], t)
    build, build_sha = variants.frozen(exp, v, ad.tool)
    prompt = prefix_of(v, ad.tool) + text
    settings = {"prompt": sha(prompt), "build": build_sha, "agent": sha(json.dumps([a, v.get("env"), v.get("args")], sort_keys=True)),
                "task": sha(json.dumps([text, t.get("env"), t.get("setup")], sort_keys=True)),
                "permissions": exp.cfg["permissions"]}
    return {"variant": v, "task": t, "agent": a, "adapter": ad, "seed": seed, "workspace": workspace, "prompt": prompt,
            "build": build, "settings": settings}


def same_as_before(exp, spec, settings):
    """A name means one frozen thing for the whole experiment."""
    what = {"prompt": ("variant", "task", "agent"), "build": ("variant", "agent"), "agent": ("variant", "agent"),
            "task": ("task",), "seed": ("task",), "permissions": ()}
    for m in exp.metas():
        if m.get("status") not in COUNTED:
            continue
        for key, names in what.items():
            if key in settings and key in m["settings"] and all(m[n] == spec[n] for n in names) and m["settings"][key] != settings[key]:
                who = " ".join(spec[n] for n in names)
                raise TrialError(f"{key} of '{who}' changed since {m['run']}; results would be mixed. Give the changed one a new name")


# what the agent changed ----------------------------------------------------------------

class Snapshots:
    """Whole state before and after, kept in private git folders: the workspace and its own git are not touched,
    and work that the agent committed is in the diff too."""

    def __init__(self, workspace, private, seed):
        self.workspace, self.private, self.seed, self.repos = workspace, private, seed, []
        self.add_repos(self.find())
        self.start = self.trees()

    def find(self):
        found = ["."]
        for folder, dirs, files in os.walk(self.workspace):
            rel = os.path.relpath(folder, self.workspace)
            if rel != "." and (".git" in dirs or ".git" in files):
                found.append(rel)
            dirs[:] = [d for d in dirs if d not in (".git", "node_modules", ".venv", "target") and rel.count(os.sep) < 3]
        return found

    def add_repos(self, found):
        workspace, seed = self.workspace, self.seed
        for rel in found:
            tree, store = os.path.normpath(os.path.join(workspace, rel)), os.path.join(self.private, str(len(self.repos)))
            subprocess.run(["git", "init", "-q", "--bare", store], check=True, capture_output=True)
            own = os.path.join(tree, ".git")
            origin = os.path.join(seed, rel, ".git", "objects")
            if os.path.isdir(origin):
                write_text(os.path.join(store, "objects", "info", "alternates"), os.path.realpath(origin) + "\n")
            inner = [os.path.relpath(r, rel) for r in found if r != rel and (rel == "." or r.startswith(rel + os.sep))]
            os.makedirs(os.path.join(store, "info"), exist_ok=True)
            write_text(os.path.join(store, "info", "exclude"), "\n".join(
                ([".DS_Store"] if os.path.exists(own) else SKIP) + ["/" + r + "/" for r in inner]) + "\n" + read_text(os.path.join(own, "info", "exclude")))
            r = (rel, tree, store)
            if os.path.exists(own):  # files that the project tracks although they match an ignore rule
                listed = subprocess.run(["git", "-C", tree, "ls-files", "-z"], capture_output=True).stdout
                names = b"\0".join(n for n in listed.split(b"\0") if n and os.path.lexists(os.path.join(os.fsencode(tree), n)))
                if names:
                    self.git(r, "add", "-f", "--pathspec-from-file=-", "--pathspec-file-nul", data=names)
            self.repos.append(r)

    def git(self, repo, *args, data=None):
        _, tree, store = repo
        env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        r = subprocess.run(["git", "--literal-pathspecs", "--git-dir", store, "--work-tree", tree, "-c", "core.autocrlf=false",
                            "-c", "core.bare=false", "-c", "core.quotepath=false", "-c", "advice.addEmbeddedRepo=false", *args],
                           cwd=tree, input=data, capture_output=True, env=env)
        if r.returncode:
            raise TrialError(f"snapshot failed in {repo[0]}: {r.stderr.decode(errors='replace')[-300:]}")
        return r.stdout

    def trees(self):
        out = []
        for r in self.repos:
            self.git(r, "add", "-A", ".")
            out.append(self.git(r, "write-tree").decode().strip())
        return out

    def diff(self):
        """(patch text, {path: [added, removed]})"""
        known = [r[0] for r in self.repos]
        fresh = [rel for rel in self.find() if rel not in known]  # the agent created a repository inside
        for rel in fresh:
            for r in self.repos:
                if r[0] == "." or rel.startswith(r[0] + os.sep):
                    with open(os.path.join(r[2], "info", "exclude"), "a", encoding="utf-8") as f:
                        f.write("/" + (rel if r[0] == "." else os.path.relpath(rel, r[0])) + "/\n")
        self.add_repos(fresh)
        for r in self.repos[len(known):]:
            self.git(r, "read-tree", "--empty")
            self.start.append(self.git(r, "write-tree").decode().strip())
        patch, files = "", {}
        for r, before, after in zip(self.repos, self.start, self.trees()):
            place = "" if r[0] == "." else r[0] + "/"
            args = ["--no-renames", "--no-ext-diff", "--no-textconv", f"--src-prefix=a/{place}", f"--dst-prefix=b/{place}", before, after]
            patch += self.git(r, "diff", *args).decode(errors="replace")
            for line in self.git(r, "diff", "--numstat", "-z", "--no-renames", before, after).decode(errors="replace").split("\0"):
                if line.count("\t") >= 2:
                    added, removed, path = line.split("\t", 2)
                    files[place + path] = [int(n) if n.isdigit() else 0 for n in (added, removed)]
        return patch, files


def shared_tmp():
    """Names in the machine's shared temp folders, which no setting can give each run for itself."""
    found = {}
    for folder in {"/tmp", tempfile.gettempdir()}:
        try:
            for e in os.scandir(folder):
                if e.stat(follow_symlinks=False).st_uid == os.getuid():
                    found[e.path] = e.name
        except OSError:
            pass
    return found


# numbers from the session ------------------------------------------------------------------

def analyse(exp, tool, main):
    """Ask rosettify; returns facts or raises TrialError."""
    steps = sorted({int(tier.get("above", 0)) for tiers in exp.cfg["prices"].values()
                    for tier in (tiers if isinstance(tiers, list) else [tiers])} - {0})
    argv = words(exp.cfg["rosettify"]) + ["transcript", "stats", tool, main, "--sections", "sessions,token_classes", "--top-n", "500"]
    argv += ["--context-steps", ",".join(map(str, steps))] if steps else []
    argv += ["--codex-root", os.path.dirname(main)] if tool == "codex" else []
    try:
        r = subprocess.run(argv, capture_output=True, text=True, timeout=300, stdin=subprocess.DEVNULL)
        data = json.loads(r.stdout)
        data = data.get("result", data)
        rows = {k: [dict(zip(data[k]["cols"], row)) for row in data[k]["rows"]] for k in ("sessions", "token_classes")}
        s = rows["sessions"][0]
        if len(rows["token_classes"]) < data["token_classes"]["total"]:
            raise ValueError("token table is cut")
        late = s.get("late_subagents")
        if late is None and s["threads"] == 1:  # the column is left out when there was no subagent
            late = 0
        if late is None:
            raise ValueError("late_subagents not recorded")
    except (OSError, subprocess.TimeoutExpired, ValueError, KeyError, IndexError, TypeError) as e:
        raise TrialError(f"rosettify gave no usable stats ({type(e).__name__}: {str(e)[:120]}); check the setting 'rosettify'")
    tokens = {k: sum(row.get(k) or 0 for row in rows["token_classes"]) for k in ("input", "cache_read", "cache_write", "output")}
    return {"late": late, "subagents": s["threads"] - 1, "tool_calls": s.get("tool_calls"), "failed_calls": s.get("failed"), "tokens": tokens,
            "models": s.get("models"), "cost_priced": priced(exp.cfg["prices"], rows["token_classes"])}


def priced(prices, rows):
    """Dollars from per-million prices; None when a model has no price."""
    total = 0.0
    for row in rows:
        names = [n for n in prices if n in row["model"]]
        if not names:
            return None
        tiers = prices[max(names, key=len)]
        tiers = tiers if isinstance(tiers, list) else [tiers]
        fit = [t for t in tiers if int(t.get("above", 0)) <= (row.get("from_context") or 0)]
        p = max(fit, key=lambda t: int(t.get("above", 0)))
        hour = row.get("of_which_1h") or 0
        total += (row["input"] or 0) * p["input"] + (row["cache_read"] or 0) * p["cache_read"] + (row["output"] or 0) * p["output"]
        total += ((row["cache_write"] or 0) - hour) * p.get("cache_write", p["input"]) + hour * p.get("cache_write_1h", p.get("cache_write", p["input"]))
    return round(total / 1e6, 4)


def judge(code, facts, late, problems):
    """(status, reason). Anything that could not be checked is never 'ok'."""
    error = facts.get("error")
    if problems:
        return "void", "; ".join(problems)
    if code is None and not (error and VOID.search(error)):
        return "timeout", "stopped at the time limit"
    if error and VOID.search(error):
        return "void", error
    if code != 0 or error:
        return "crashed", f"exit code {code}; {error or ''}"
    if facts.get("unfinished"):
        return "incomplete", facts["unfinished"]
    if isinstance(late, int) and late > 0:
        return "incomplete", f"main ended before {late} subagent(s)"
    if not isinstance(late, int):
        return "unverified", str(late)
    return "ok", ""


# a run ------------------------------------------------------------------------------------------

def new_run(exp):
    limit = exp.cfg.get("max_runs")
    with exp.state_lock():
        ids = exp.run_ids()
        used = sum(m["status"] == "running" or "session" in m for m in exp.metas())  # a run stopped by the preflight costs nothing
        if limit is not None and used >= limit:
            raise TrialError(f"run budget used: {used} of {limit} (max_runs)")
        run = "r%03d" % (int(ids[-1][1:]) + 1 if ids else 1)
        os.makedirs(exp.at("runs", run, "transcript"))
    return run


def key_of(seed):
    return "seed-" + sha(seed)


def prepare(p, slot, places):
    """The workspace: a fresh copy of the seed, with absolute paths pointing to the copy."""
    ws = os.path.join(slot, p["workspace"])
    if os.path.exists(ws):
        shutil.rmtree(ws)
    copy_tree(p["seed"], ws)
    for pattern in p["task"].get("relocate", []):
        for path in glob.glob(os.path.join(ws, pattern), recursive=True):
            if os.path.isfile(path) and not os.path.islink(path):
                data = open(path, "rb").read()
                if b"\0" not in data and p["seed"].encode() in data:
                    with open(path, "r+b") as f:
                        f.write(data.replace(p["seed"].encode(), ws.encode()))
                        f.truncate()
    plugin = p["adapter"].place(p["build"], slot, ws) if p["build"] else None
    return ws, plugin


def run_once(exp, spec, dry=False):
    p = plan(exp, spec)
    task, agent, ad = p["task"], p["agent"], p["adapter"]
    cli = version(agent.get("bin", ad.tool))
    extra = p["variant"].get("args", [])
    if dry:
        cmd = ad.command(agent, extra, exp.cfg["permissions"], "<plugin>" if p["build"] else None, f"<slot>/{p['workspace']}", "<last>", "<id>")
        env = clean_env(exp, "<slot>", "<mark>", task, dict(ad.env, **agent.get("env", {}), **p["variant"].get("env", {})),
                        dict({f"port{i}": f"<port{i}>" for i in range(20)}, slot="<slot>", workspace="<ws>", seed=p["seed"]))
        print(" ".join(cmd))
        print("cli version:", cli, "\nenv names:", " ".join(sorted(env)), "\nprompt starts:", repr(p["prompt"][:200]))
        return None
    where = {"run": None}
    with exp.lock("machine", shared=True, note="waiting: a scoring is active; a timed run never overlaps one"), \
            exp.lock(key_of(p["seed"]), note="waiting: a run or scoring of the same seed is active"):
        p["settings"]["seed"] = quick_hash(p["seed"])
        same_as_before(exp, spec, p["settings"])
        with exp.ports() as ports:
            run = where["run"] = new_run(exp)
            rec = exp.at("runs", run)
            token, slot = exp.new_slot()
            os.makedirs(os.path.join(slot, "tmp"))
            meta = {"run": run, **spec, "tool": ad.tool, "model": agent["model"], "effort": agent.get("effort"), "status": "running",
                    "why": "", "started": now(), "cli": cli, "settings": p["settings"], "slot": slot,
                    "load_start": round(os.getloadavg()[0], 1)}
            group = Group(token, os.path.join(rec, "processes.json"))
            stopped = False
            alive = exp.lock("alive", folder=rec)
            alive.__enter__()  # held until this process ends; `repair` finds dead runs by it
            write_json(os.path.join(rec, "meta.json"), meta)
            try:
                timed(exp, p, meta, rec, slot, token, ports, group)
            except Stopped:
                stopped = True
                meta.update(status="stopped", why="stopped by request")
            except Exception as e:  # the record must exist whatever happened
                meta.update(status="void", why=f"tool or setup problem: {type(e).__name__}: {e}")
            finally:
                meta["stopped_processes"] = group.stop()
                meta["ended"] = now()
                shutil.rmtree(os.path.join(rec, "private"), ignore_errors=True)
                write_json(os.path.join(rec, "meta.json"), meta)
                alive.__exit__(None, None, None)
    exp.event(line_of(meta))
    if stopped:
        raise Stopped()
    return meta


def hook(command, places, group, ws, env, log, phase, timeout=1800):
    """setup and teardown of a task: outside the measured time."""
    if not command:
        return
    with open(log, "ab") as out:
        code, _ = group.run(["bash", "-c", fill(command, places, strict=False)], timeout=timeout, cwd=ws, env=dict(env, PHASE=phase), stdin=subprocess.DEVNULL,
                            stdout=out, stderr=out)
    if code != 0:
        raise TrialError(f"{phase} command failed ({code}): {' '.join(read_text(log)[-200:].split())}")


def timed(exp, p, meta, rec, slot, token, ports, group):
    task, agent, ad = p["task"], p["agent"], p["adapter"]
    places = {f"port{i}": n for i, n in enumerate(ports)}
    places.update(slot=slot, seed=p["seed"], workspace=os.path.join(slot, p["workspace"]))
    env = clean_env(exp, slot, token, task, dict(ad.env, **agent.get("env", {}), **p["variant"].get("env", {})), places)
    ws, plugin = prepare(p, slot, places)
    meta.update(workspace=ws, ports=ports[0])
    write_text(os.path.join(rec, "prompt.txt"), p["prompt"])
    private = os.path.join(rec, "private")
    os.makedirs(private)
    snap = Snapshots(ws, private, p["seed"])
    args = (agent, p["variant"].get("args", []), exp.cfg["permissions"], plugin, ws, os.path.join(rec, "last.md"))
    expected, problems = None, []
    if hasattr(ad, "preflight"):  # free: no model call
        with open(os.path.join(rec, "preflight.jsonl"), "wb") as out:
            ask = os.path.join(slot, "tmp", "in")
            write_text(ask, "/context")
            with open(ask, "rb") as i:
                group.run(ad.command(*args, None), timeout=180, cwd=ws, env=env, stdin=i, stdout=out, stderr=subprocess.STDOUT)
            os.unlink(ask)
        expected, problems = ad.preflight(os.path.join(rec, "preflight.jsonl"), plugin, ws)
        if problems:
            meta.update(status="void", why="preflight, nothing paid: " + "; ".join(problems))
            return
        if snap.trees() != snap.start:  # hooks of the preflight wrote into the workspace
            shutil.rmtree(os.path.join(slot, "plugins"), ignore_errors=True)
            prepare(p, slot, places)
    log = os.path.join(rec, "setup.log")
    hook(task.get("setup"), places, group, ws, env, log, "setup")
    shutil.rmtree(private)
    snap = Snapshots(ws, private, p["seed"])
    tmp_before = shared_tmp()
    sid, begin = str(uuid.uuid4()), time.time()
    meta["session"] = sid
    cmd = ad.command(*args, sid)
    write_json(os.path.join(rec, "command.json"), cmd)
    write_json(os.path.join(rec, "meta.json"), meta)
    code = None
    try:
        with open(os.path.join(rec, "prompt.txt"), "rb") as i, open(os.path.join(rec, "stream.jsonl"), "wb") as o, \
                open(os.path.join(rec, "stderr.log"), "wb") as e:
            code, wall = group.run(cmd, timeout=task.get("timeout_s", 7200), cwd=ws, env=env, stdin=i, stdout=o, stderr=e)
        meta.update(exit=code, wall_s=round(wall, 1), load_end=round(os.getloadavg()[0], 1))
    finally:
        meta["tmp_new"] = sorted(set(shared_tmp()) - set(tmp_before))[:40]
        main = ad.transcripts(env, sid, ws, begin, os.path.join(rec, "transcript"))
        meta["transcript"] = main
    try:
        hook(task.get("teardown"), places, group, ws, env, log, "teardown")
    except TrialError as e:
        meta["note"] = str(e)
    meta["stopped_early"] = group.stop()
    try:
        patch, files = snap.diff()
        write_text(os.path.join(rec, "diff.patch"), patch)
        meta["files"] = files
    except TrialError as e:  # the run is paid; keep it and say what is missing
        meta["note"] = f"no diff: {e}"
    final, facts = ad.result(rec, code)
    write_text(os.path.join(rec, "last.md"), final)
    problems = [] if facts.get("error") and not main else ad.after(rec, plugin, ws, expected, main)
    if main and saw(os.path.join(rec, "transcript"), exp.root):
        problems.append("the agent saw the path of the experiment folder")
    if quick_hash(p["seed"]) != p["settings"]["seed"]:
        problems.append("the seed changed during the run")
    late = "no transcript"
    if main:
        try:
            numbers = analyse(exp, ad.tool, main)
            late = numbers.pop("late")
            meta.update(numbers, late_subagents=late)
        except TrialError as e:
            late = str(e)
    meta.update({k: v for k, v in facts.items() if v is not None})
    meta["cost"] = facts.get("cost_cli") if facts.get("cost_cli") else meta.get("cost_priced")
    meta["status"], meta["why"] = judge(code, facts, late, problems)


def recheck(exp, run):
    """Check a paid run again after the setting "rosettify" was repaired."""
    m = exp.meta(run)
    if m["status"] != "unverified" or not m.get("transcript"):
        raise TrialError(f"{run} is {m['status']}; only an unverified run with a transcript can be checked again")
    numbers = analyse(exp, m["tool"], m["transcript"])
    late = numbers.pop("late")
    facts = TOOLS[m["tool"]].result(exp.at("runs", run), m["exit"])[1]
    m.update(numbers, late_subagents=late)
    m["cost"] = facts.get("cost_cli") or m.get("cost_priced")
    m["status"], m["why"] = judge(m["exit"], facts, late, [])
    write_json(exp.at("runs", run, "meta.json"), m)
    exp.event(line_of(m))


def saw(folder, text):
    """True when a session file mentions the text."""
    for path in glob.glob(os.path.join(folder, "**", "*"), recursive=True):
        if os.path.isfile(path) and text in read_text(path):
            return True
    return False


def human(n):
    return f"{n / 1e6:.2f}M" if n >= 1e6 else f"{n / 1e3:.0f}K"


def line_of(m):
    parts = [m["run"], m["variant"], m["task"], m["agent"], m["status"]]
    if m.get("wall_s") is not None:
        parts.append(f"{m['wall_s']:.0f}s")
    if m.get("cost") is not None:
        parts.append(f"${m['cost']:.3f}")
    if m.get("tokens"):
        parts.append(human(sum(m["tokens"].values())) + " tokens")
        parts.append(f"{m['subagents']} subagents")
    if m.get("files") is not None:
        parts.append(f"{len(m['files'])} files +{sum(a for a, _ in m['files'].values())} -{sum(b for _, b in m['files'].values())}")
    for key, word in (("denied", "denied calls"), ("stopped_early", "leftover processes stopped")):
        n = m.get(key) or 0
        n = len(n) if isinstance(n, list) else n
        if n:
            parts.append(f"{n} {word}")
    if m.get("why"):
        parts.append("| " + m["why"])
    if m.get("note"):
        parts.append("| " + m["note"])
    return " ".join(parts)


def repair(exp):
    """Runs whose tool was killed: stop what is left of them and say so."""
    for m in exp.metas():
        if m.get("status") != "running":
            continue
        rec = exp.at("runs", m["run"])
        try:
            with exp.lock("alive", folder=rec, wait=False):
                left = recover(os.path.join(rec, "processes.json"))
        except Busy:
            continue
        shutil.rmtree(os.path.join(rec, "private"), ignore_errors=True)
        m.update(status="stopped", why=f"the tool was killed; {len(left)} processes of the run stopped now", ended=now())
        write_json(os.path.join(rec, "meta.json"), m)
        exp.event(line_of(m))


# scoring --------------------------------------------------------------------------------------------

VERDICT = re.compile(r"^(\S+)\s+(PASS|FAIL|MANUAL|INCONCLUSIVE)\b\s*(.*)$")


def verdicts(text):
    return [m.groups() for m in map(VERDICT.match, text.splitlines()) if m]


def scorer_hash(exp, task):
    parts = [task["score"]]
    for f in task.get("scorer_files", []):
        path = exp.path(f)
        if not os.path.exists(path):
            raise TrialError(f"scorer_files: no {path}")
        parts.append(tree_hash(path)[0] if os.path.isdir(path) else sha(read_text(path)))
    return sha(json.dumps(parts))


def score(exp, run):
    m = exp.meta(run)
    task = exp.pick("tasks", m["task"])
    if m["status"] == "running":
        raise TrialError(f"{run} is still running")
    if m["status"] in ("void", "stopped"):
        raise TrialError(f"{run} is {m['status']}; it has nothing to score")
    if not task.get("score"):
        raise TrialError(f"task '{m['task']}' has no score command")
    ws = m["workspace"]
    keep = ws + ".kept"
    if not os.path.isdir(ws) and not os.path.isdir(keep):
        raise TrialError(f"the workspace of {run} was removed")
    with exp.lock("machine", note="waiting: a timed run is active; scoring never overlaps one"), exp.ports() as ports:
        out = exp.at("scores", run)
        work = exp.at("scores", f".{run}-{os.getpid()}")
        shutil.rmtree(work, ignore_errors=True)
        os.makedirs(work)
        token = os.path.basename(m["slot"]) + "s"
        group = Group(token, os.path.join(work, "processes.json"))
        # score a copy at the original path: scoring can be repeated, and absolute paths in the workspace stay right
        if os.path.isdir(keep):
            shutil.rmtree(ws, ignore_errors=True)
        else:
            os.rename(ws, keep)
        try:
            copy_tree(keep, ws)
            places = {f"port{i}": n for i, n in enumerate(ports)}
            places.update(slot=m["slot"], workspace=ws, seed=os.path.realpath(exp.path(task["seed"])))
            env = clean_env(exp, m["slot"], token, task, {}, places)
            env.update(WORKSPACE=ws, OUT=work, SEED=places["seed"], ROOT=exp.root, DIFF=exp.at("runs", run, "diff.patch"),
                       FINAL=exp.at("runs", run, "last.md"), PHASE="score")
            hook(task.get("setup"), places, group, ws, env, os.path.join(work, "setup.log"), "setup")
            with open(os.path.join(work, "results.txt"), "wb") as o, open(os.path.join(work, "score.log"), "wb") as e:
                code, wall = group.run(["bash", "-c", fill(task["score"], dict(places, run=run, root=exp.root), strict=False)], timeout=task.get("score_timeout_s", 3600),
                                       cwd=ws, env=env, stdin=subprocess.DEVNULL, stdout=o, stderr=e)
            hook(task.get("teardown"), places, group, ws, env, os.path.join(work, "setup.log"), "teardown")
        finally:
            group.stop()
            shutil.rmtree(ws, ignore_errors=True)
            os.rename(keep, ws)
        rows = verdicts(read_text(os.path.join(work, "results.txt")))
        ok = code == 0 and bool(rows)
        write_json(os.path.join(work, "score.json"), {"run": run, "ok": ok, "exit": code, "wall_s": round(wall), "scorer": scorer_hash(exp, task),
                                                      "scored": now(), "verdicts": [[a, b] for a, b, _ in rows]})
        shutil.rmtree(out, ignore_errors=True)
        os.rename(work, out)
    count = {v: sum(b == v for _, b, _ in rows) for v in ("PASS", "FAIL", "MANUAL", "INCONCLUSIVE")}
    text = " ".join(f"{k}={n}" for k, n in count.items() if n)
    failed = " ".join(a for a, b, _ in rows if b == "FAIL")
    exp.event(f"{run} score {'done' if ok else 'BROKEN, not counted (exit ' + str(code) + ', ' + str(len(rows)) + ' verdicts)'} {text}"
              + (f" | failed: {failed}" if failed else ""))
    return ok


def telling_words(text):
    return sorted({m.group(0).lower() for m in TELLING.finditer(text)})


def in_patterns(path, patterns):
    return any(fnmatch.fnmatch(path, p) or fnmatch.fnmatch(path, "*/" + p) for p in patterns)
