"""A queue that runs unattended, and one short line per finished job."""
import os
import signal
import subprocess
import sys
import time

from . import runner
from .base import Busy, TrialError, read_json, read_text, write_json

ENTRY = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "trial.py")


def load(exp):
    return read_json(exp.at("jobs", "queue.json"), [])


def update(exp, change):
    with exp.state_lock():
        jobs = load(exp)
        result = change(jobs)
        write_json(exp.at("jobs", "queue.json"), jobs)
    return result


def set_job(exp, jid, **fields):
    def change(jobs):
        for j in jobs:
            if j["id"] == jid:
                j.update(fields)
    update(exp, change)


def add(exp, specs, score):
    """Every spec is checked now, so that a typing error does not surface at night."""
    for s in {tuple(sorted(s.items())) for s in specs}:
        s = dict(s)
        p = runner.plan(exp, s)
        runner.same_as_before(exp, s, p["settings"])
        if score:
            if not p["task"].get("score"):
                raise TrialError(f"task '{s['task']}' has no score command")
            runner.scorer_hash(exp, p["task"])

    def change(jobs):
        n = len(jobs)
        for s in specs:
            n += 1
            jobs.append({"id": f"j{n}", "kind": "run", "spec": s, "state": "waiting"})
            if score:
                n += 1
                jobs.append({"id": f"j{n}", "kind": "score", "of": f"j{n - 1}", "state": "waiting"})
    update(exp, change)


QUIET = 900  # seconds without a line in the log of a run; a long build of an agent can be quiet for some minutes


def signs(exp):
    """The last sign of life of every active run: tells a slow run from a dead one without asking anybody."""
    out = []
    for m in exp.metas():
        if m["status"] == "running":
            try:
                age = int(time.time() - os.path.getmtime(exp.at("runs", m["run"], "stream.jsonl")))
            except OSError:
                out.append(f"{m['run']} {m['variant']} {m['task']}: is being prepared, no log yet")
                continue
            note = f"; QUIET for long: look at it with: show {m['run']}" if age > QUIET else ""
            out.append(f"{m['run']} {m['variant']} {m['task']}: last line in its log {age} s ago{note}")
    return out


def add_scores(exp, runs):
    for r in runs:
        exp.meta(r)

    def change(jobs):
        for r in runs:
            jobs.append({"id": f"j{len(jobs) + 1}", "kind": "score", "run": r, "state": "waiting"})
    update(exp, change)


def drop(exp, ids):
    def change(jobs):
        gone = [j for j in jobs if j["state"] == "waiting" and (not ids or j["id"] in ids or j.get("of") in ids)]
        for j in gone:
            j["state"] = "dropped"
        return len(gone)
    return update(exp, change)


def name(j):
    return " ".join(j["spec"][k] for k in ("variant", "task", "agent")) if j["kind"] == "run" else "score " + (j.get("run") or "of " + j["of"])


def do(exp, jid):
    """Body of one job, in a process of its own."""
    j = next(j for j in load(exp) if j["id"] == jid)
    try:
        if j["kind"] == "run":
            m = runner.run_once(exp, j["spec"])
            set_job(exp, jid, state="done", run=m["run"], status=m["status"])
        else:
            run = j.get("run") or next(x for x in load(exp) if x["id"] == j["of"]).get("run")
            set_job(exp, jid, state="done", run=run, status="scored" if runner.score(exp, run) else "broken")
    except runner.Stopped:
        set_job(exp, jid, state="failed", status="stopped")
        return 1
    except Exception as e:
        set_job(exp, jid, state="failed", status=str(e)[:300])
        exp.event(f"{jid} {name(j)} FAILED before a result: {e if isinstance(e, TrialError) else repr(e)}")
        return 1
    return 0


def worker_alive(exp):
    try:
        with exp.lock("worker", wait=False, folder=exp.at("state")):
            return False
    except Busy:
        return True


def work(exp, parallel):
    try:
        with exp.lock("worker", wait=False, folder=exp.at("state")) as fd:
            os.ftruncate(fd, 0)
            os.write(fd, str(os.getpid()).encode())
            return loop(exp, parallel)
    except Busy:
        raise TrialError("a worker is already running for this experiment")


def pick(exp, jobs, active, parallel):
    """The next job that may start now."""
    by_id = {j["id"]: j for j in jobs}
    if any(j["kind"] == "score" for j in active):
        return None
    for j in jobs:
        if j["state"] != "waiting":
            continue
        if j["kind"] == "score":
            source = by_id.get(j.get("of"))
            if not active and (source is None or source["state"] not in ("waiting", "running")):
                return j
        elif len(active) < parallel:
            seed = seed_key(exp, j)
            if all(seed_key(exp, a) != seed for a in active):
                return j
    return None


def seed_key(exp, j):
    task = exp.cfg["tasks"].get(j["spec"]["task"])
    return runner.key_of(runner.seed_of(exp, j["spec"]["task"], task)[0]) if task else None


def loop(exp, parallel):
    stop = exp.at("state", "stop")
    if os.path.exists(stop):
        os.unlink(stop)
    runner.repair(exp)

    def lost(jobs):
        for j in jobs:
            if j["state"] == "running":
                j.update(state="failed", status="its worker was killed")
    update(exp, lost)
    children, bad = {}, 0
    try:
        while True:
            for jid, p in list(children.items()):
                if p.poll() is None:
                    continue
                del children[jid]
                j = next(j for j in load(exp) if j["id"] == jid)
                if j["state"] == "running":
                    runner.repair(exp)
                    set_job(exp, jid, state="failed", status="died")
                    exp.event(f"{jid} {name(j)} DIED: {' '.join(read_text(exp.at('jobs', jid + '.log'))[-200:].split())}")
                    j["status"] = "died"
                if j["kind"] == "run":
                    bad = 0 if j.get("status") in runner.COUNTED else bad + 1
            jobs = load(exp)
            waiting = [j for j in jobs if j["state"] == "waiting"]
            active = [j for j in jobs if j["id"] in children]
            halt = os.path.exists(stop) or bad >= 2
            if not children and (halt or not waiting):
                if waiting:
                    why = "2 runs in a row gave no usable result" if bad >= 2 else "stopped by request"
                    exp.event(f"PAUSED: {why}; {len(waiting)} jobs wait. Continue with: work")
                return 1 if waiting else 0
            j = None if halt else pick(exp, jobs, active, parallel)
            if j is None:
                time.sleep(1)
                continue
            source = next((x for x in jobs if x["id"] == j.get("of")), None)
            if source and source.get("status") not in runner.COUNTED:
                set_job(exp, j["id"], state="dropped", status=f"its run ended as {source.get('status')}")
                continue
            set_job(exp, j["id"], state="running")
            with open(exp.at("jobs", j["id"] + ".log"), "wb") as log:
                children[j["id"]] = subprocess.Popen([sys.executable, ENTRY, "--root", exp.root, "_job", j["id"]], stdin=subprocess.DEVNULL,
                                                     stderr=log, start_new_session=True)
    except runner.Stopped:
        for p in children.values():
            p.send_signal(signal.SIGTERM)
        for p in children.values():
            p.wait()
        left = sum(j["state"] == "waiting" for j in load(exp))
        exp.event(f"STOPPED by request; {left} jobs wait. Continue with: work")
        return 1


def detach(exp, parallel):
    if worker_alive(exp):
        raise TrialError("a worker is already running for this experiment")
    with open(exp.at("jobs", "worker.log"), "ab") as log:
        p = subprocess.Popen([sys.executable, ENTRY, "--root", exp.root, "work", "--parallel", str(parallel)], stdin=subprocess.DEVNULL,
                             stdout=log, stderr=log, start_new_session=True)
    for _ in range(50):
        time.sleep(0.1)
        if worker_alive(exp) or p.poll() == 0:
            return print("worker started; follow with: wait")
        if p.poll() is not None:
            break
    raise TrialError("the worker did not start: " + read_text(exp.at("jobs", "worker.log"))[-300:])


def stop(exp, at_once):
    if not worker_alive(exp):
        runner.repair(exp)
        return print("no worker is running")
    if at_once:
        os.kill(int(read_text(exp.at("state", "worker.lock"))), signal.SIGTERM)
        while worker_alive(exp):
            time.sleep(0.5)
        return print("worker and its runs stopped")
    open(exp.at("state", "stop"), "w").close()
    print("worker stops after the active jobs")


def wait(exp, timeout):
    """Block until something finished since the last call; print only that."""
    cursor, log = exp.at("state", "wait.json"), exp.at("events.log")
    seen, end = read_json(cursor, 0), time.monotonic() + timeout if timeout else None
    while True:
        alive = worker_alive(exp)  # before reading, so that a last line is not missed
        with open(log, "ab+") as f:
            f.seek(seen)
            new = f.read()
        if new:
            write_json(cursor, seen + len(new))
            print(new.decode(errors="replace").rstrip())
        jobs = load(exp)
        waiting = sum(j["state"] == "waiting" for j in jobs)
        if not alive:
            active = [m["run"] for m in exp.metas() if m["status"] == "running"]
            if waiting:
                print(f"no worker is running, {waiting} jobs wait; continue with: work --detach")
                return 3
            if not active:
                print("queue finished")
                return 0
        if new:
            return 0
        if end and time.monotonic() > end:
            print(f"still running: {'; '.join(name(j) for j in jobs if j['state'] == 'running') or '-'}; {waiting} jobs wait")
            return 2
        time.sleep(1)
